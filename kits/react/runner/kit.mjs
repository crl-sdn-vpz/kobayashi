// What a challenge's tests import as "kobayashi/test": the mock HTTP API, for tests that need
// other answers than mock/api.json gives, or that check which requests the component made.

/** The requests made so far in this test: method, path, query and the parsed body. */
export function mockRequests() {
  return [...globalThis.__kobayashiMock.requests];
}

/** Replace the mock API's routes for the current test only. */
export function setMockRoutes(routes) {
  globalThis.__kobayashiMock.routes = routes;
}
