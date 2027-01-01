#!/usr/bin/env node
"use strict";

// Local-only graph contrast and label-fit regression smoke. Playwright is
// supplied externally through NODE_PATH. Demo load may save the golden snapshot
// once; one run-phase save of that snapshot is also permitted, although the
// current RunForward action is local and normally emits no save.
//
// Fixtures follow the frozen scoped contract: one project ("Default Project",
// id 1) that the island auto-selects on mount (GET /projects/1/state), and
// saves are expected as PUT /projects/1/state carrying the golden snapshot.
// The legacy /state endpoint is deliberately NOT served: any request to it is
// recorded as an unexpected mutation and fails the run.
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require("playwright");

const distDir = path.resolve(__dirname, "../dist");
const webRoot = path.resolve(__dirname, "..");
const projects = JSON.stringify([
  { id: 1, name: "Default Project", status: "active", due: null },
]);
const scopedStatePath = "/projects/1/state";
const categories = ["fact", "derived", "derivable", "unknown"];
const emptyState = {
  facts: [],
  rules: [],
  wizard_intent: "",
  wizard_filled_slots: [],
  wizard_history: [],
  wizard_done: false,
};
const goldenFixture = {
  facts: ["raining", "going_outside"],
  rules: [
    {
      name: "Rain wets the ground",
      conditions: [{ atom: "raining", negated: false }],
      conclusion: "ground_wet",
    },
    {
      name: "Wet ground means umbrella",
      conditions: [
        { atom: "ground_wet", negated: false },
        { atom: "going_outside", negated: false },
      ],
      conclusion: "need_umbrella",
    },
    {
      name: "Dry weather needs no umbrella",
      conditions: [
        { atom: "raining", negated: true },
        { atom: "going_outside", negated: false },
      ],
      conclusion: "no_umbrella_needed",
    },
  ],
};
const mime = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function clamp(value, min = 0, max = 1) {
  return Math.min(max, Math.max(min, value));
}

function parseColor(value) {
  const input = String(value || "").trim();
  const oklch = input.match(/^oklch\(([^)]+)\)$/i);
  if (oklch) {
    const components = oklch[1].split("/")[0].trim().split(/\s+/);
    if (components.length < 3) throw new Error(`invalid OKLCH color: ${input}`);
    const lightness = Number.parseFloat(components[0]) /
      (components[0].endsWith("%") ? 100 : 1);
    return {
      space: "oklch",
      l: lightness,
      c: Number.parseFloat(components[1]),
      h: Number.parseFloat(components[2]),
    };
  }
  const rgb = input.match(/^rgba?\(([^)]+)\)$/i);
  if (rgb) {
    const components = rgb[1].split("/")[0].trim().split(/[\s,]+/).filter(Boolean);
    if (components.length < 3) throw new Error(`invalid RGB color: ${input}`);
    return {
      space: "rgb",
      channels: components.slice(0, 3).map(component =>
        Number.parseFloat(component) / (component.endsWith("%") ? 100 : 255)),
    };
  }
  const srgb = input.match(/^color\(srgb\s+([^)]+)\)$/i);
  if (srgb) {
    const components = srgb[1].split("/")[0].trim().split(/\s+/);
    return { space: "rgb", channels: components.slice(0, 3).map(Number) };
  }
  throw new Error(`unsupported computed color: ${input}`);
}

function linearRgb(value) {
  const color = parseColor(value);
  if (color.space === "rgb") {
    return color.channels.map(channel => {
      const normalized = clamp(channel);
      return normalized <= 0.04045 ?
        normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
    });
  }
  const hue = color.h * Math.PI / 180;
  const a = color.c * Math.cos(hue);
  const b = color.c * Math.sin(hue);
  const lRoot = color.l + 0.3963377774 * a + 0.2158037573 * b;
  const mRoot = color.l - 0.1055613458 * a - 0.0638541728 * b;
  const sRoot = color.l - 0.0894841775 * a - 1.291485548 * b;
  const l = lRoot ** 3;
  const m = mRoot ** 3;
  const s = sRoot ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map(channel => clamp(channel));
}

function luminance(value) {
  const [r, g, b] = linearRgb(value);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(first, second) {
  const a = luminance(first);
  const b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function ratioOrNull(first, second) {
  if (!first || !second) return null;
  try {
    return contrast(first, second);
  } catch {
    return null;
  }
}

function colorsEqual(first, second) {
  if (!first || !second) return false;
  try {
    const a = linearRgb(first);
    const b = linearRgb(second);
    return a.every((channel, index) => Math.abs(channel - b[index]) < 0.000001);
  } catch {
    return false;
  }
}

function rounded(value) {
  return value === null ? null : Number(value.toFixed(3));
}

function send(res, status, body, type = "application/json; charset=utf-8", head = false) {
  res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" });
  res.end(head ? undefined : body);
}

function recordMutation(report, req, pathname, kind, reason) {
  const entry = {
    method: req.method || "",
    path: pathname,
    phase: report.phase,
    kind,
    expected: Boolean(kind),
    reason,
  };
  report.mutations.push(entry);
  if (kind) report.expectedStatePuts.push(entry);
  else report.unexpectedMutations.push(entry);
}

async function requestBody(req) {
  let body = "";
  for await (const chunk of req) body += chunk;
  return body;
}

function isGoldenSnapshot(value) {
  if (!value || typeof value !== "object") return false;
  return JSON.stringify(value.facts) === JSON.stringify(goldenFixture.facts) &&
    JSON.stringify(value.rules) === JSON.stringify(goldenFixture.rules);
}

function permittedSaveKind(report) {
  const demoSaves = report.expectedStatePuts.filter(entry => entry.kind === "demo").length;
  const runSaves = report.expectedStatePuts.filter(entry => entry.kind === "run").length;
  if (report.phase === "demo" && demoSaves === 0) return "demo";
  if (report.phase === "run" && demoSaves === 1 && runSaves === 0) return "run";
  return null;
}

async function handleRequest(req, res, report) {
  const method = req.method || "GET";
  const head = method === "HEAD";
  let url;
  try {
    url = new URL(req.url || "/", "http://127.0.0.1");
  } catch {
    if (method !== "GET" && !head) {
      recordMutation(report, req, req.url || "", null, "malformed mutation URL");
    }
    send(res, 400, "bad request\n", "text/plain; charset=utf-8", head);
    return;
  }

  if (url.pathname === "/state") {
    // Legacy endpoint: the island must never request it under the scoped
    // contract. Record and fail the run via the unexpected-mutation assert.
    recordMutation(report, req, url.pathname, null, "legacy /state endpoint requested");
    send(res, 404, "legacy /state is not served\n", "text/plain; charset=utf-8", head);
    return;
  }

  if (method === "PUT" && url.pathname === scopedStatePath) {
    const body = await requestBody(req);
    let parsed;
    try {
      parsed = JSON.parse(body);
    } catch {
      parsed = null;
    }
    const kind = isGoldenSnapshot(parsed) ? permittedSaveKind(report) : null;
    recordMutation(
      report,
      req,
      url.pathname,
      kind,
      kind ? `${kind}-related golden state save` : "unexpected or duplicate state save",
    );
    if (kind) send(res, 200, body, "application/json; charset=utf-8", head);
    else send(res, 422, "unexpected state mutation\n", "text/plain; charset=utf-8", head);
    return;
  }

  if (method !== "GET" && !head) {
    recordMutation(report, req, url.pathname, null, "only documented demo/run scoped state saves are permitted");
    send(res, 405, "mutation rejected\n", "text/plain; charset=utf-8", head);
    return;
  }

  if (url.pathname === "/projects") {
    send(res, 200, projects, "application/json; charset=utf-8", head);
    return;
  }
  if (url.pathname === scopedStatePath) {
    send(res, 200, JSON.stringify(emptyState), "application/json; charset=utf-8", head);
    return;
  }
  if (url.pathname === "/fixture/golden") {
    send(res, 200, JSON.stringify(goldenFixture), "application/json; charset=utf-8", head);
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    send(res, 400, "bad request\n", "text/plain; charset=utf-8", head);
    return;
  }
  if (pathname === "/") pathname = "/index.html";
  const file = path.resolve(distDir, `.${pathname}`);
  if (file !== distDir && !file.startsWith(`${distDir}${path.sep}`)) {
    send(res, 403, "forbidden\n", "text/plain; charset=utf-8", head);
    return;
  }
  let body;
  try {
    body = fs.readFileSync(file);
  } catch {
    send(res, 404, "not found\n", "text/plain; charset=utf-8", head);
    return;
  }
  send(res, 200, body, mime[path.extname(file)] || "application/octet-stream", head);
}

function makeServer(report) {
  return http.createServer((req, res) => {
    handleRequest(req, res, report).catch(error => {
      recordMutation(report, req, req.url || "", null, String(error));
      if (!res.headersSent) send(res, 500, "mock server error\n", "text/plain; charset=utf-8");
      else res.end();
    });
  });
}

async function rawCapture(page) {
  return page.evaluate(() => {
    const styles = getComputedStyle(document.documentElement);
    const token = name => styles.getPropertyValue(name).trim();
    const tokens = { legacyText: token("--graph-node-text") };
    for (const category of ["fact", "derived", "derivable", "unknown"]) {
      tokens[category] = {
        fill: token(`--graph-${category}`),
        text: token(`--graph-${category}-text`),
      };
    }
    const nodes = Array.from(document.querySelectorAll(".rule-graph g"))
      .filter(group => group.querySelector("circle") && group.querySelector("text"))
      .map(group => {
        const circle = group.querySelector("circle");
        const text = group.querySelector("text");
        const circleStyle = getComputedStyle(circle);
        const textStyle = getComputedStyle(text);
        const box = text.getBBox();
        const cx = Number(circle.getAttribute("cx"));
        const cy = Number(circle.getAttribute("cy"));
        const radius = Number(circle.getAttribute("r"));
        const corners = [
          [box.x, box.y],
          [box.x + box.width, box.y],
          [box.x, box.y + box.height],
          [box.x + box.width, box.y + box.height],
        ];
        const maxCornerDistance = Math.max(...corners.map(([x, y]) => Math.hypot(x - cx, y - cy)));
        return {
          label: text.textContent,
          fill: circleStyle.fill,
          textFill: textStyle.fill,
          fontSize: textStyle.fontSize,
          fontWeight: textStyle.fontWeight,
          textAttributes: {
            fontSize: text.getAttribute("font-size"),
            fontWeight: text.getAttribute("font-weight"),
          },
          circle: { cx, cy, radius },
          textBox: { x: box.x, y: box.y, width: box.width, height: box.height },
          maxCornerDistance,
          safetyMargin: radius - maxCornerDistance,
        };
      });
    return {
      theme: document.documentElement.getAttribute("data-theme") || "light",
      tokens,
      legacyTokenPresent: Boolean(tokens.legacyText),
      nodes,
    };
  });
}

function summarizeCapture(raw) {
  const tokenPairs = categories.map(category => {
    const text = raw.tokens[category].text;
    return {
      category,
      fill: raw.tokens[category].fill,
      text,
      textVariable: `--graph-${category}-text`,
      ratio: ratioOrNull(raw.tokens[category].fill, text),
    };
  });
  const nodes = raw.nodes.map(node => {
    const category = categories.find(candidate =>
      colorsEqual(node.fill, raw.tokens[candidate].fill)) || null;
    const expectedTextFill = category ? raw.tokens[category].text : null;
    return {
      ...node,
      category,
      expectedTextFill,
      ratio: ratioOrNull(node.fill, node.textFill),
    };
  });
  return { ...raw, tokenPairs, nodes };
}

async function setTheme(page, theme) {
  await page.getByRole("button", { name: theme === "dark" ? "Dark" : "Light", exact: true }).click();
  await page.waitForFunction(expected =>
    (document.documentElement.getAttribute("data-theme") || "light") === expected, theme);
  await page.evaluate(() => new Promise(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function captureTheme(page, report, phase, theme, artifactDir) {
  await setTheme(page, theme);
  const capture = summarizeCapture(await rawCapture(page));
  report.captures[phase][theme] = capture;
  if (artifactDir) {
    fs.mkdirSync(artifactDir, { recursive: true });
    await page.locator(".rule-graph").screenshot({
      path: path.join(artifactDir, `${phase}-${theme}.png`),
    });
  }
}

function validateCapture(capture, phase, theme) {
  const prefix = `${phase}/${theme}`;
  assert(capture, `missing ${prefix} capture`);
  assert(!capture.legacyTokenPresent, `${prefix} still exposes --graph-node-text`);
  for (const pair of capture.tokenPairs) {
    assert(pair.textVariable === `--graph-${pair.category}-text`,
      `${prefix} ${pair.category} uses ${pair.textVariable}`);
    assert(pair.ratio !== null && pair.ratio >= 4.5,
      `${prefix} ${pair.category} token contrast is ${pair.ratio}`);
  }
  for (const node of capture.nodes) {
    assert(node.category, `${prefix} node ${node.label} has an unrecognized fill`);
    assert(node.ratio !== null && node.ratio >= 4.5,
      `${prefix} node ${node.label} contrast is ${node.ratio}`);
    assert(colorsEqual(node.textFill, node.expectedTextFill),
      `${prefix} node ${node.label} uses the wrong category text color`);
    assert(node.fontSize === "11px" && node.textAttributes.fontSize === "11",
      `${prefix} node ${node.label} does not use font-size 11`);
    assert(node.fontWeight === "600" && node.textAttributes.fontWeight === "600",
      `${prefix} node ${node.label} does not use font-weight 600`);
    assert(node.safetyMargin >= 2,
      `${prefix} node ${node.label} overflows its circle; safety margin ${node.safetyMargin}`);
  }
}

function makeSummary(report) {
  const summary = {};
  for (const phase of ["before", "after"]) {
    for (const theme of ["light", "dark"]) {
      const capture = report.captures[phase][theme];
      if (!capture) continue;
      summary[`${phase}-${theme}`] = {
        tokenRatios: Object.fromEntries(capture.tokenPairs.map(pair =>
          [pair.category, rounded(pair.ratio)])),
        nodes: capture.nodes.map(node => ({
          label: node.label,
          category: node.category,
          ratio: rounded(node.ratio),
          safetyMargin: rounded(node.safetyMargin),
          fontSize: node.fontSize,
          fontWeight: node.fontWeight,
        })),
      };
    }
  }
  return summary;
}

async function main() {
  const artifactDir = process.env.CONTRAST_ARTIFACT_DIR ?
    path.resolve(process.env.CONTRAST_ARTIFACT_DIR) : null;
  if (artifactDir && (artifactDir === webRoot || artifactDir.startsWith(`${webRoot}${path.sep}`))) {
    throw new Error("CONTRAST_ARTIFACT_DIR must be outside the web checkout");
  }
  if (!fs.existsSync(path.join(distDir, "starter.wasm"))) {
    throw new Error(`missing ${path.join(distDir, "starter.wasm")}; run web/build.sh first`);
  }

  const report = {
    baseURL: "",
    phase: "boot",
    apiResponses: [],
    console: [],
    consoleErrors: [],
    pageErrors: [],
    requestFailures: [],
    mutations: [],
    expectedStatePuts: [],
    unexpectedMutations: [],
    captures: { before: { light: null, dark: null }, after: { light: null, dark: null } },
    summary: null,
    ok: false,
  };
  const server = makeServer(report);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  report.baseURL = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    const launchOptions = { headless: true };
    if (process.env.SMOKE_CHROMIUM_EXECUTABLE) {
      launchOptions.executablePath = process.env.SMOKE_CHROMIUM_EXECUTABLE;
    }
    browser = await chromium.launch(launchOptions);
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    page.on("console", message => {
      const entry = { type: message.type(), text: message.text() };
      report.console.push(entry);
      if (entry.type === "error") report.consoleErrors.push(entry);
    });
    page.on("pageerror", error => report.pageErrors.push(String(error)));
    page.on("requestfailed", request => {
      report.requestFailures.push({
        method: request.method(),
        url: request.url(),
        error: request.failure()?.errorText || "unknown",
      });
    });
    page.on("response", response => {
      const pathname = new URL(response.url()).pathname;
      if (["/projects", scopedStatePath, "/fixture/golden", "/state"].includes(pathname)) {
        report.apiResponses.push({
          method: response.request().method(),
          path: pathname,
          status: response.status(),
        });
      }
    });

    // Mount auto-selects the first project: its scoped state load must
    // succeed before the demo load, otherwise the empty snapshot could
    // arrive after the demo and wipe it.
    const initialStateGet = page.waitForResponse(response =>
      response.request().method() === "GET" && new URL(response.url()).pathname === scopedStatePath);
    await page.goto(report.baseURL, { waitUntil: "load" });
    await page.waitForSelector(".shell", { timeout: 20000 });
    await page.waitForFunction(() => document.querySelector("h1")?.textContent === "Projects");
    assert((await initialStateGet).status() === 200, "active project state load failed");
    await page.getByRole("button", { name: "Rules", exact: true }).click();
    await page.waitForFunction(() => document.querySelector("h1")?.textContent === "Rules — Admin Console");

    report.phase = "demo";
    const demoPut = page.waitForResponse(response =>
      response.request().method() === "PUT" && new URL(response.url()).pathname === scopedStatePath);
    await page.getByRole("button", { name: "Load demo", exact: true }).click();
    await page.waitForFunction(() => document.body.innerText.includes("Demo loaded: 3 rules, 2 facts"));
    assert((await demoPut).status() === 200, "demo state save was rejected");
    await page.waitForLoadState("networkidle");

    report.phase = "before";
    await captureTheme(page, report, "before", "light", artifactDir);
    await captureTheme(page, report, "before", "dark", artifactDir);

    await setTheme(page, "light");
    report.phase = "run";
    await page.getByRole("button", { name: "Run forward chaining", exact: true }).click();
    await page.waitForFunction(() => document.body.innerText.toLowerCase().includes("derived facts ("));
    await page.waitForLoadState("networkidle");

    report.phase = "after";
    await captureTheme(page, report, "after", "light", artifactDir);
    await captureTheme(page, report, "after", "dark", artifactDir);

    for (const phase of ["before", "after"]) {
      for (const theme of ["light", "dark"]) {
        validateCapture(report.captures[phase][theme], phase, theme);
      }
      assert(report.captures[phase].light.nodes.some(node => node.category === "derivable") ||
        phase === "after", `${phase}/light has no derivable node`);
      assert(report.captures[phase].dark.nodes.some(node => node.category === "derivable") ||
        phase === "after", `${phase}/dark has no derivable node`);
    }
    for (const theme of ["light", "dark"]) {
      assert(report.captures.before[theme].nodes.some(node => node.category === "derivable"),
        `before/${theme} has no amber derivable node`);
      assert(report.captures.after[theme].nodes.some(node => node.category === "derived"),
        `after/${theme} has no green derived node`);
    }
    assert(report.expectedStatePuts.filter(entry => entry.kind === "demo").length === 1,
      "expected exactly one demo state save");
    assert(report.unexpectedMutations.length === 0, "unexpected mutations were attempted");
    assert(report.consoleErrors.length === 0, "browser console errors were reported");
    assert(report.pageErrors.length === 0, "browser page errors were reported");
    assert(report.requestFailures.length === 0, "browser request failures were reported");
    assert(report.apiResponses.some(entry => entry.method === "GET" &&
      entry.path === scopedStatePath && entry.status === 200), "scoped project state GET did not succeed");
    assert(report.apiResponses.some(entry => entry.method === "GET" &&
      entry.path === "/fixture/golden" && entry.status === 200), "golden fixture GET did not succeed");
    report.phase = "done";
    report.ok = true;
  } catch (error) {
    report.error = String(error && error.stack || error);
  } finally {
    report.summary = makeSummary(report);
    if (artifactDir) {
      fs.mkdirSync(artifactDir, { recursive: true });
      fs.writeFileSync(path.join(artifactDir, "contrast-smoke-report.json"), JSON.stringify(report, null, 2));
    }
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
  console.log(JSON.stringify({
    baseURL: report.baseURL,
    ok: report.ok,
    error: report.error,
    summary: report.summary,
    expectedStatePuts: report.expectedStatePuts,
    unexpectedMutations: report.unexpectedMutations,
    consoleErrors: report.consoleErrors,
    pageErrors: report.pageErrors,
    requestFailures: report.requestFailures,
  }, null, 2));
  if (!report.ok) process.exitCode = 1;
}

main().catch(error => {
  console.error(error && error.stack || error);
  process.exitCode = 1;
});
