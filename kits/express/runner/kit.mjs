// What an Express challenge's tests import as "kobayashi/test": start the candidate's app on a
// free local port, and start a mock upstream API for code that calls other services.
import { once } from "node:events";
import { createServer } from "node:http";
import { createMockFetch } from "../../shared/mock-api.mjs";

/** Starts `app` (an Express app or any request listener) on 127.0.0.1; close it when done. */
export async function listen(app) {
  const server = createServer(app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

/**
 * A local HTTP server that answers from mock routes (the shape of a challenge's mock/api.json
 * routes) and records the requests it got: method, path, query and parsed body.
 */
export async function startMock(routes) {
  const mock = { routes, requests: [] };
  const answer = createMockFetch(mock, () => new Error("aborted"));
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length ? Buffer.concat(chunks).toString("utf8") : undefined;
    const response = await answer(`http://localhost${req.url}`, { method: req.method, body });
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}`,
    requests: mock.requests,
    setRoutes: (next) => {
      mock.routes = next;
    },
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
