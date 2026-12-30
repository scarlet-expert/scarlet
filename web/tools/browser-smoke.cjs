#!/usr/bin/env node
"use strict";

// Run against an ephemeral, read-only server so the smoke test never touches
// a developer's API database or browser profile. Playwright is supplied by the
// caller (CI installs it outside the checkout and sets NODE_PATH).
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require("playwright");

const distDir = path.resolve(__dirname, "../dist");
const emptyState = JSON.stringify({
  facts: [],
  rules: [],
  wizard_intent: "",
  wizard_filled_slots: [],
  wizard_history: [],
  wizard_done: false,
});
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
      send(res, 200, "[]", "application/json; charset=utf-8", head);
      return;
    }
    if (url.pathname === "/state") {
      send(res, 200, emptyState, "application/json; charset=utf-8", head);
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
    initialGETs: [],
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
      if (pathname === "/projects" || pathname === "/state") {
        report.initialGETs.push({ method: response.request().method(), path: pathname, status: response.status() });
      }
    });

    await page.goto(baseURL, { waitUntil: "load" });
    await page.waitForSelector(".shell", { timeout: 20000 });
    await page.waitForFunction(() => document.querySelector("h1")?.textContent === "Projects");
    await page.waitForFunction(() => document.body.innerText.includes("No projects yet"));
    report.navigation.push("initial Projects rendering");

    for (const pathName of ["/projects", "/state"]) {
      const matching = report.initialGETs.filter(entry => entry.path === pathName);
      if (matching.length === 0 || matching.some(entry => entry.method !== "GET" || entry.status !== 200)) {
        throw new Error(`initial GET ${pathName} did not succeed: ${JSON.stringify(matching)}`);
      }
    }

    await page.getByRole("button", { name: "Rules", exact: true }).click();
    await page.waitForFunction(() => document.querySelector("h1")?.textContent === "Rules — Admin Console");
    report.navigation.push("Projects → Rules");
    await page.getByRole("button", { name: "Projects", exact: true }).click();
    await page.waitForFunction(() => document.querySelector("h1")?.textContent === "Projects");
    report.navigation.push("Rules → Projects");
    await page.waitForLoadState("networkidle");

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
