#!/usr/bin/env node
"use strict";

// Run against an ephemeral, read-only server so the smoke test never touches
// a developer's API database or browser profile. Playwright is supplied by the
// caller (CI installs it outside the checkout and sets NODE_PATH).
//
// Fixtures: two projects with distinct state snapshots. The island auto-selects
// the first project on mount (GET /projects/1/state); clicking the second
// project in the sidebar selector must fire GET /projects/2/state and render
// only that project's facts. The legacy /state endpoint is deliberately NOT
// served: any request to it is recorded and fails the run.
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require("playwright");

const distDir = path.resolve(__dirname, "../dist");
const projects = JSON.stringify([
  { id: 1, name: "Default Project", status: "active", due: null },
  { id: 2, name: "Beta", status: "active", due: null },
]);
function snapshot(fact) {
  return JSON.stringify({
    facts: fact ? [fact] : [],
    rules: [],
    wizard_intent: "",
    wizard_filled_slots: [],
    wizard_history: [],
    wizard_done: false,
  });
}
const stateFixtures = {
  "/projects/1/state": snapshot("smoke_alpha"),
  "/projects/2/state": snapshot("smoke_beta"),
};
const trackedApiPaths = ["/projects", "/projects/1/state", "/projects/2/state", "/state"];
const mime = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
};

function send(res, status, body, type = "application/json; charset=utf-8", head = false) {
  res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" });
  res.end(head ? undefined : body);
}

function makeServer() {
  return http.createServer((req, res) => {
    const method = req.method || "GET";
    const head = method === "HEAD";
    if (method !== "GET" && !head) {
      res.writeHead(405, { Allow: "GET, HEAD", "Content-Type": "text/plain; charset=utf-8" });
      res.end("read-only smoke server\n");
      return;
    }

    let url;
    try {
      url = new URL(req.url || "/", "http://127.0.0.1");
    } catch {
      send(res, 400, "bad request\n", "text/plain; charset=utf-8", head);
      return;
    }
    if (url.pathname === "/projects") {
      send(res, 200, projects, "application/json; charset=utf-8", head);
      return;
    }
    if (Object.prototype.hasOwnProperty.call(stateFixtures, url.pathname)) {
      send(res, 200, stateFixtures[url.pathname], "application/json; charset=utf-8", head);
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
  });
}

async function main() {
  if (!fs.existsSync(path.join(distDir, "starter.wasm"))) {
    throw new Error(`missing ${path.join(distDir, "starter.wasm")}; run web/build.sh first`);
  }
  const server = makeServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  const baseURL = `http://127.0.0.1:${address.port}`;
  let browser;
  const report = {
    baseURL,
    apiGETs: [],
    navigation: [],
    console: [],
    consoleErrors: [],
    pageErrors: [],
    requestFailures: [],
    mutatingRequests: [],
  };
  try {
    const launchOptions = { headless: true };
    if (process.env.SMOKE_CHROMIUM_EXECUTABLE) launchOptions.executablePath = process.env.SMOKE_CHROMIUM_EXECUTABLE;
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
      report.requestFailures.push({ method: request.method(), url: request.url(), error: request.failure()?.errorText || "unknown" });
    });
    page.on("request", request => {
      if (request.method() !== "GET" && request.method() !== "HEAD") {
        report.mutatingRequests.push({ method: request.method(), url: request.url() });
      }
    });
    page.on("response", response => {
      const pathname = new URL(response.url()).pathname;
      if (trackedApiPaths.includes(pathname)) {
        report.apiGETs.push({ method: response.request().method(), path: pathname, status: response.status() });
      }
    });

    const expectGet = (pathname, label) => {
      const matching = report.apiGETs.filter(entry => entry.path === pathname);
      if (matching.length === 0 || matching.some(entry => entry.method !== "GET" || entry.status !== 200)) {
        throw new Error(`${label}: expected a successful GET ${pathname}, got ${JSON.stringify(matching)}`);
      }
    };

    await page.goto(baseURL, { waitUntil: "load" });
    await page.waitForSelector(".shell", { timeout: 20000 });
    await page.waitForFunction(() => document.querySelector("h1")?.textContent === "Projects");
    // The project list loads and the sidebar selector renders both projects.
    await page.waitForFunction(() => document.body.innerText.includes("Default Project") && document.body.innerText.includes("Beta"));
    report.navigation.push("initial Projects rendering with two-project selector");
    // Mount auto-selects the first project and loads its scoped state.
    expectGet("/projects", "initial projects list");
    expectGet("/projects/1/state", "auto-selected first project state");

    await page.getByRole("button", { name: "Rules", exact: true }).click();
    await page.waitForFunction(() => document.querySelector("h1")?.textContent === "Rules — Admin Console");
    await page.waitForFunction(() => document.body.innerText.includes("smoke_alpha"));
    report.navigation.push("Projects → Rules (project 1 facts render)");

    // Select the second project: a scoped state load fires and only its facts render.
    await page.getByRole("button", { name: "Beta", exact: true }).click();
    await page.waitForFunction(() => document.body.innerText.includes("smoke_beta"));
    await page.waitForFunction(() => !document.body.innerText.includes("smoke_alpha"));
    expectGet("/projects/2/state", "second project selection");
    report.navigation.push("selector: Default Project → Beta (scoped state swap)");

    // Select the first project again: its own facts come back.
    await page.getByRole("button", { name: "Default Project", exact: true }).click();
    await page.waitForFunction(() => document.body.innerText.includes("smoke_alpha"));
    await page.waitForFunction(() => !document.body.innerText.includes("smoke_beta"));
    report.navigation.push("selector: Beta → Default Project (scoped state swap back)");

    await page.getByRole("button", { name: "Projects", exact: true }).click();
    await page.waitForFunction(() => document.querySelector("h1")?.textContent === "Projects");
    report.navigation.push("Rules → Projects");
    await page.waitForLoadState("networkidle");

    // The legacy /state alias must never be requested by the island.
    const legacy = report.apiGETs.filter(entry => entry.path === "/state");
    if (legacy.length > 0) {
      throw new Error(`island requested the legacy /state endpoint: ${JSON.stringify(legacy)}`);
    }
    if (report.consoleErrors.length || report.pageErrors.length || report.requestFailures.length || report.mutatingRequests.length) {
      throw new Error("browser smoke found console, request, or read-only violations");
    }
    report.ok = true;
    console.log(JSON.stringify(report, null, 2));
  } catch (error) {
    report.ok = false;
    report.error = String(error && error.stack || error);
    const artifactDir = process.env.SMOKE_ARTIFACT_DIR;
    if (artifactDir) {
      fs.mkdirSync(artifactDir, { recursive: true });
      fs.writeFileSync(path.join(artifactDir, "browser-smoke-report.json"), JSON.stringify(report, null, 2));
      if (browser) {
        const pages = browser.contexts().flatMap(context => context.pages());
        if (pages.length > 0) await pages[0].screenshot({ path: path.join(artifactDir, "browser-smoke-failure.png"), fullPage: true }).catch(() => {});
      }
    }
    console.error(JSON.stringify(report, null, 2));
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => {
  console.error(error && error.stack || error);
  process.exitCode = 1;
});
