#!/usr/bin/env node
"use strict";

// Local-only legend regression smoke. Playwright is supplied externally through
// NODE_PATH. The port-0 server never touches a developer server or database.
//
// Fixtures follow the frozen scoped contract: one project ("Default Project",
// id 1) that the island auto-selects on mount (GET /projects/1/state), and the
// demo save is expected as PUT /projects/1/state carrying the golden snapshot.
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
const expectedLabels = ["asserted", "derived", "derivable", "unknown origin"];
const expectedDots = ["fact", "derived", "derivable", "unknown"];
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

function send(res, status, body, type = "application/json; charset=utf-8", head = false) {
  res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" });
  res.end(head ? undefined : body);
}

function recordMutation(report, req, pathname, expected, reason) {
  const entry = { method: req.method || "", path: pathname, expected, reason };
  report.mutations.push(entry);
  if (expected) report.expectedStatePuts.push(entry);
  else report.unexpectedMutations.push(entry);
}

async function requestBody(req) {
  let body = "";
  for await (const chunk of req) body += chunk;
  return body;
}

function isDemoSnapshot(value) {
  if (!value || typeof value !== "object") return false;
  return JSON.stringify(value.facts) === JSON.stringify(goldenFixture.facts) &&
    JSON.stringify(value.rules) === JSON.stringify(goldenFixture.rules);
}

async function handleRequest(req, res, report) {
  const method = req.method || "GET";
  const head = method === "HEAD";
  let url;
  try {
    url = new URL(req.url || "/", "http://127.0.0.1");
  } catch {
    if (method !== "GET" && !head) {
      recordMutation(report, req, req.url || "", false, "malformed mutation URL");
    }
    send(res, 400, "bad request\n", "text/plain; charset=utf-8", head);
    return;
  }

  if (url.pathname === "/state") {
    // Legacy endpoint: the island must never request it under the scoped
    // contract. Record and fail the run via the unexpected-mutation assert.
    recordMutation(report, req, url.pathname, false, "legacy /state endpoint requested");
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
    const expected = report.expectedStatePuts.length === 0 && isDemoSnapshot(parsed);
    recordMutation(
      report,
      req,
      url.pathname,
      expected,
      expected ? "demo fixture state save" : "unexpected or duplicate state save",
    );
    if (expected) send(res, 200, body, "application/json; charset=utf-8", head);
    else send(res, 422, "unexpected state mutation\n", "text/plain; charset=utf-8", head);
    return;
  }

  if (method !== "GET" && !head) {
    recordMutation(report, req, url.pathname, false, "only the demo PUT /projects/{id}/state is permitted");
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
      recordMutation(report, req, req.url || "", false, String(error));
      if (!res.headersSent) send(res, 500, "mock server error\n", "text/plain; charset=utf-8");
      else res.end();
    });
  });
}

async function captureLayout(page) {
  return page.evaluate(() => {
    const legend = document.querySelector(".graph-legend") ||
      Array.from(document.querySelectorAll(".inline"))
        .find(element => element.textContent.includes("unknown origin"));
    if (!legend) return null;
    const rect = element => {
      const box = element.getBoundingClientRect();
      return {
        x: box.x,
        y: box.y,
        top: box.top,
        bottom: box.bottom,
        width: box.width,
        height: box.height,
      };
    };
    const box = element => {
      const computed = getComputedStyle(element);
      return {
        classes: Array.from(element.classList),
        rect: rect(element),
        computed: {
          display: computed.display,
          alignItems: computed.alignItems,
          flexWrap: computed.flexWrap,
          whiteSpace: computed.whiteSpace,
          width: computed.width,
          height: computed.height,
          flex: computed.flex,
          borderRadius: computed.borderRadius,
          backgroundColor: computed.backgroundColor,
        },
      };
    };
    const items = Array.from(legend.querySelectorAll(".legend-item"));
    return {
      container: {
        ...box(legend),
        text: legend.textContent.trim().replace(/\s+/g, " "),
      },
      items: items.map(element => ({
        ...box(element),
        text: element.textContent.trim().replace(/\s+/g, " "),
        dotCount: element.querySelectorAll(".legend-dot").length,
        labelCount: element.querySelectorAll(".legend-label").length,
        badgeCount: element.querySelectorAll(".badge").length,
      })),
      dots: Array.from(legend.querySelectorAll(".legend-dot")).map(box),
      labels: Array.from(legend.querySelectorAll(".legend-label")).map(element => ({
        ...box(element),
        text: element.textContent.trim().replace(/\s+/g, " "),
        clientRects: Array.from(element.getClientRects()).map(clientRect => ({
          x: clientRect.x,
          y: clientRect.y,
          width: clientRect.width,
          height: clientRect.height,
        })),
      })),
      badges: Array.from(legend.querySelectorAll(".badge")).map(element => ({
        ...box(element),
        text: element.textContent.trim(),
      })),
    };
  });
}

function validateLayout(report) {
  const layout = report.layout;
  assert(layout, "no graph legend found after demo load");
  assert(layout.container.classes.includes("graph-legend"), "legacy .inline legend is still present");
  assert(layout.container.computed.display === "flex", "legend container is not flex");
  assert(layout.container.computed.alignItems === "center", "legend container does not center items");
  assert(layout.container.computed.flexWrap === "wrap", "legend container does not wrap whole items");
  assert(layout.items.length === 4, `expected four legend items, got ${layout.items.length}`);
  assert(layout.dots.length === 4, `expected four legend dots, got ${layout.dots.length}`);
  assert(layout.labels.length === 4, `expected four legend labels, got ${layout.labels.length}`);
  assert(layout.badges.length === 0, "graph legend still contains badges");

  layout.items.forEach((item, index) => {
    assert(item.dotCount === 1 && item.labelCount === 1 && item.badgeCount === 0,
      `legend item ${index} does not contain exactly one dot and label`);
    assert(item.computed.display === "inline-flex" || item.computed.display === "flex",
      `legend item ${index} has no flex display`);
    assert(item.computed.alignItems === "center", `legend item ${index} is not centered`);
    assert(item.computed.whiteSpace === "nowrap", `legend item ${index} can wrap its label`);
    assert(layout.dots[index].classes.includes(expectedDots[index]),
      `legend dot ${index} has the wrong modifier`);
    assert(layout.labels[index].text === expectedLabels[index],
      `legend label ${index} is ${layout.labels[index].text}`);
  });

  layout.dots.forEach((dot, index) => {
    assert(dot.computed.width === "12px" && dot.computed.height === "12px",
      `legend dot ${index} is not computed at 12x12`);
    assert(Math.abs(dot.rect.width - 12) < 0.01 && Math.abs(dot.rect.height - 12) < 0.01,
      `legend dot ${index} does not have a 12x12 client rect`);
  });
  layout.labels.forEach((label, index) => {
    assert(label.clientRects.length === 1, `legend label ${index} wraps across client rects`);
  });

  const itemHeights = layout.items.map(item => item.rect.height);
  const itemTops = layout.items.map(item => item.rect.top);
  const heightSpread = Math.max(...itemHeights) - Math.min(...itemHeights);
  const topSpread = Math.max(...itemTops) - Math.min(...itemTops);
  assert(heightSpread <= 1, `legend item heights differ by ${heightSpread}px`);
  assert(topSpread <= 1, `desktop legend wraps across rows by ${topSpread}px`);
  assert(layout.container.rect.height <= 24, `desktop legend is not compact: ${layout.container.rect.height}px`);
  report.layoutSummary = {
    container: layout.container.rect,
    itemHeights,
    itemTops,
    dotSizes: layout.dots.map(dot => ({ width: dot.rect.width, height: dot.rect.height })),
    labelClientRects: layout.labels.map(label => label.clientRects.length),
  };
}

async function main() {
  const artifactDir = process.env.LEGEND_ARTIFACT_DIR ?
    path.resolve(process.env.LEGEND_ARTIFACT_DIR) : null;
  if (artifactDir && (artifactDir === webRoot || artifactDir.startsWith(`${webRoot}${path.sep}`))) {
    throw new Error("LEGEND_ARTIFACT_DIR must be outside the web checkout");
  }
  if (!fs.existsSync(path.join(distDir, "starter.wasm"))) {
    throw new Error(`missing ${path.join(distDir, "starter.wasm")}; run web/build.sh first`);
  }

  const report = {
    baseURL: "",
    apiResponses: [],
    console: [],
    consoleErrors: [],
    pageErrors: [],
    requestFailures: [],
    mutations: [],
    expectedStatePuts: [],
    unexpectedMutations: [],
    layout: null,
    layoutSummary: null,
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
    const statePut = page.waitForResponse(response =>
      response.request().method() === "PUT" && new URL(response.url()).pathname === scopedStatePath);
    await page.getByRole("button", { name: "Load demo", exact: true }).click();
    await page.waitForFunction(() => document.body.innerText.includes("Demo loaded: 3 rules, 2 facts"));
    assert((await statePut).status() === 200, "demo state save was rejected");
    await page.waitForLoadState("networkidle");

    report.layout = await captureLayout(page);
    assert(await page.locator(".graph-legend").count() === 1, "expected exactly one .graph-legend");
    validateLayout(report);
    assert(report.expectedStatePuts.length === 1, "expected exactly one demo PUT /projects/{id}/state");
    assert(report.unexpectedMutations.length === 0, "unexpected mutations were attempted");
    assert(report.consoleErrors.length === 0, "browser console errors were reported");
    assert(report.pageErrors.length === 0, "browser page errors were reported");
    assert(report.requestFailures.length === 0, "browser request failures were reported");
    assert(report.apiResponses.some(entry => entry.method === "GET" &&
      entry.path === scopedStatePath && entry.status === 200), "scoped project state GET did not succeed");
    assert(report.apiResponses.some(entry => entry.method === "GET" &&
      entry.path === "/fixture/golden" && entry.status === 200), "golden fixture GET did not succeed");
    report.ok = true;
  } catch (error) {
    report.error = String(error && error.stack || error);
  } finally {
    if (artifactDir) {
      fs.mkdirSync(artifactDir, { recursive: true });
      if (browser) {
        const pages = browser.contexts().flatMap(context => context.pages());
        if (pages.length > 0) {
          const legend = pages[0].locator(".graph-legend, .inline")
            .filter({ hasText: "unknown origin" }).first();
          if (await legend.count() > 0) {
            await legend.screenshot({ path: path.join(artifactDir, "legend-smoke.png") });
          } else {
            await pages[0].screenshot({ path: path.join(artifactDir, "legend-smoke.png"), fullPage: true });
          }
        }
      }
      fs.writeFileSync(path.join(artifactDir, "legend-smoke-report.json"), JSON.stringify(report, null, 2));
    }
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
  console.log(JSON.stringify(report, null, 2));
  if (!report.ok) process.exitCode = 1;
}

main().catch(error => {
  console.error(error && error.stack || error);
  process.exitCode = 1;
});
