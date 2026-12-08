// Scratch file: Run executes it and shows what it prints. It starts the app on a free port,
// sends requests and stops: change them to try your routes.
import { app } from "./app";

const server = app.listen(0, "127.0.0.1", async () => {
  const { port } = server.address() as { port: number };
  const base = `http://127.0.0.1:${port}`;
  const created = await fetch(`${base}/bookmarks`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ url: "https://example.com", title: "Example" }),
  });
  console.log("POST /bookmarks", created.status, await created.text());
  const list = await fetch(`${base}/bookmarks`);
  console.log("GET /bookmarks", list.status, await list.text());
  server.close();
});
