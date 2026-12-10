import assert from "node:assert/strict";
import { after, test } from "node:test";
import { listen } from "kobayashi/test";
import { app } from "../../src/app";

const server = await listen(app);
after(() => server.close());

test("R1: creates a bookmark", async () => {
  const res = await fetch(`${server.url}/bookmarks`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ url: "https://example.com", title: "Example" }),
  });
  assert.equal(res.status, 201);
  assert.deepEqual(await res.json(), {
    id: 1,
    url: "https://example.com",
    title: "Example",
    tags: [],
  });
});
