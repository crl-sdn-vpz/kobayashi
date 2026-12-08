// The mock HTTP API a challenge's code reaches through fetch: in tests (setup-dom.mjs) and in the
// page's live preview (preview-entry.mjs). `mock` holds the routes and records the requests.

function matchPath(pattern, path) {
  const want = pattern.split("/").filter(Boolean);
  const got = path.split("/").filter(Boolean);
  if (want.length !== got.length) return false;
  return want.every((part, i) => part.startsWith(":") || part === got[i]);
}

function findRoute(routes, method, url) {
  for (const route of routes) {
    if ((route.method ?? "GET").toUpperCase() !== method) continue;
    if (!matchPath(route.path, url.pathname)) continue;
    const query = route.query ?? {};
    if (Object.entries(query).every(([k, v]) => url.searchParams.get(k) === String(v)))
      return route;
  }
  return null;
}

/** A fetch that answers from `mock.routes` and appends each request to `mock.requests`. */
export function createMockFetch(mock, abortError) {
  return async function mockFetch(input, init = {}) {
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
    const route = findRoute(mock.routes, method, url);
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
      return new Response(
        JSON.stringify({ error: `no mock route for ${method} ${url.pathname}` }),
        {
          status: 404,
          headers: { "content-type": "application/json" },
        },
      );
    }
    const text = typeof route.body === "string" ? route.body : JSON.stringify(route.body ?? null);
    return new Response(route.status === 204 ? null : text, {
      status: route.status ?? 200,
      headers: {
        "content-type": typeof route.body === "string" ? "text/plain" : "application/json",
      },
    });
  };
}
