// Loaded with --import before a challenge's tests: a browser DOM (jsdom), the mock HTTP API in place
// of fetch, and the hooks Testing Library expects. Runs inside the limited test process.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach } from "node:test";
import { JSDOM } from "jsdom";
import { createMockFetch } from "../../shared/mock-api.mjs";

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

const mockFetch = createMockFetch(
  mock,
  () => new window.DOMException("The operation was aborted.", "AbortError"),
);
globalThis.fetch = mockFetch;
window.fetch = mockFetch;
