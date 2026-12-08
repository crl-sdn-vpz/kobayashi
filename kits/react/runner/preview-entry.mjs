// First module of the live preview: fetch answers from the mock API before the app loads. The
// routes come from the page (window.__kobayashiRoutes), set by an earlier inline script.
import { createMockFetch } from "../../shared/mock-api.mjs";

const mock = { routes: window.__kobayashiRoutes ?? [], requests: [] };
window.fetch = createMockFetch(
  mock,
  () => new DOMException("The operation was aborted.", "AbortError"),
);
