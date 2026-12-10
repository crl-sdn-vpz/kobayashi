import assert from "node:assert/strict";
import { after, test } from "node:test";
import { listen } from "kobayashi/test";
import { app } from "../../src/app";

const server = await listen(app);
after(() => server.close());

const post = (body: unknown) =>
  fetch(`${server.url}/bookmarks`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

test("R1: creates bookmarks with growing ids and default tags", async () => {
  const first = await post({ url: "https://a.example", title: "A", tags: ["news"] });
  assert.equal(first.status, 201);
  assert.deepEqual(await first.json(), {
    id: 1,
    url: "https://a.example",
    title: "A",
    tags: ["news"],
  });
  const second = await post({ url: "http://b.example", title: "B" });
  assert.deepEqual(await second.json(), { id: 2, url: "http://b.example", title: "B", tags: [] });
});

test("R2: rejects a bad url or a missing title", async () => {
  for (const body of [
    { title: "No url" },
    { url: "ftp://x.example", title: "Ftp" },
    { url: "https://x.example" },
    { url: "https://x.example", title: "" },
  ]) {
    const res = await post(body);
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.equal(typeof (await res.json()).error, "string");
  }
});

test("R3: lists bookmarks oldest first and filters by tag", async () => {
  const all = await (await fetch(`${server.url}/bookmarks`)).json();
  assert.deepEqual(
    all.map((b: { id: number }) => b.id),
    [1, 2],
  );
  const news = await (await fetch(`${server.url}/bookmarks?tag=news`)).json();
  assert.deepEqual(
    news.map((b: { id: number }) => b.id),
    [1],
  );
});

test("R4: gets one bookmark or 404", async () => {
  const res = await fetch(`${server.url}/bookmarks/2`);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).title, "B");
  const missing = await fetch(`${server.url}/bookmarks/99`);
  assert.equal(missing.status, 404);
  assert.equal(typeof (await missing.json()).error, "string");
});

test("R5: deletes a bookmark, then 404", async () => {
  const res = await fetch(`${server.url}/bookmarks/1`, { method: "DELETE" });
  assert.equal(res.status, 204);
  assert.equal((await fetch(`${server.url}/bookmarks/1`)).status, 404);
  assert.equal((await fetch(`${server.url}/bookmarks/1`, { method: "DELETE" })).status, 404);
});
