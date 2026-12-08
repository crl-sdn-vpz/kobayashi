// Loaded with --import before a challenge's tests: a browser DOM (jsdom), the mock HTTP API in place
// of fetch, and the hooks Testing Library expects. Runs inside the limited test process.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach } from "node:test";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><html><head></head><body></body></html>", {
  url: "http://localhost/",
  pretendToBeVisual: true,
});
const { window } = dom;

// Node has its own Event, EventTarget and navigator; components and Testing Library expect the DOM's.
const OVERRIDE = new Set([
  "Event",
  "EventTarget",
  "CustomEvent",
  "navigator",
  "location",
  "history",
]);
for (const key of Object.getOwnPropertyNames(window)) {
  if (key.startsWith("_") || (key in globalThis && !OVERRIDE.has(key))) continue;
  Object.defineProperty(globalThis, key, {
    configurable: true,
    get: () => window[key],
    set: (value) => {
      window[key] = value;
    },
  });
}
Object.defineProperty(globalThis, "window", { configurable: true, value: window });
Object.defineProperty(globalThis, "document", { configurable: true, value: window.document });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// Testing Library registers its cleanup only when a global afterEach exists.
globalThis.afterEach = afterEach;

const defaultRoutes = process.env.KOBAYASHI_MOCK
  ? JSON.parse(readFileSync(process.env.KOBAYASHI_MOCK, "utf8")).routes
  : [];
const mock = { routes: defaultRoutes, requests: [] };
globalThis.__kobayashiMock = mock;
beforeEach(() => {
  mock.routes = defaultRoutes;
  mock.requests = [];
});

function matchPath(pattern, path) {
  const want = pattern.split("/").filter(Boolean);
  const got = path.split("/").filter(Boolean);
  if (want.length !== got.length) return null;
  const params = {};
  for (let i = 0; i < want.length; i++) {
    if (want[i].startsWith(":")) params[want[i].slice(1)] = decodeURIComponent(got[i]);
    else if (want[i] !== got[i]) return null;
  }
  return params;
}

function findRoute(method, url) {
  for (const route of mock.routes) {
    if ((route.method ?? "GET").toUpperCase() !== method) continue;
    if (!matchPath(route.path, url.pathname)) continue;
    const query = route.query ?? {};
    if (Object.entries(query).every(([k, v]) => url.searchParams.get(k) === String(v)))
      return route;
  }
  return null;
}

function abortError() {
  return new window.DOMException("The operation was aborted.", "AbortError");
}

async function mockFetch(input, init = {}) {
  const request = typeof input === "string" || input instanceof URL ? null : input;
  const url = new URL(request ? request.url : String(input), "http://localhost/");
  const method = (init.method ?? request?.method ?? "GET").toUpperCase();
  const signal = init.signal ?? request?.signal;
  let body = init.body ?? null;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      // Not JSON: keep the text.
    }
  }
  mock.requests.push({
    method,
    path: url.pathname,
    query: Object.fromEntries(url.searchParams),
    body,
  });
  if (signal?.aborted) throw abortError();
  const route = findRoute(method, url);
  if (route?.delayMs) {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, route.delayMs);
      signal?.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(abortError());
      });
    });
  }
  if (!route) {
    return new Response(JSON.stringify({ error: `no mock route for ${method} ${url.pathname}` }), {
      status: 404,
      headers: { "content-type": "application/json" },
    });
  }
  const text = typeof route.body === "string" ? route.body : JSON.stringify(route.body ?? null);
  return new Response(route.status === 204 ? null : text, {
    status: route.status ?? 200,
    headers: { "content-type": typeof route.body === "string" ? "text/plain" : "application/json" },
  });
}
globalThis.fetch = mockFetch;
window.fetch = mockFetch;
