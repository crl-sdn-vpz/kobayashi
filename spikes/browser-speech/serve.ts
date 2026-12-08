// Serves the spike page on localhost only. localhost is a secure context, so the microphone works over http.
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";

const port = Number(process.env.PORT ?? 5179);
const files: Record<string, { file: string; type: string }> = {
  "/": { file: "index.html", type: "text/html; charset=utf-8" },
  "/score.js": { file: "score.js", type: "text/javascript; charset=utf-8" },
};

createServer(async (req, res) => {
  const entry = files[req.url ?? ""];
  if (!entry) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { "content-type": entry.type });
  res.end(await readFile(new URL(entry.file, import.meta.url)));
}).listen(port, "127.0.0.1", () => {
  console.log(`speech spike on http://localhost:${port}  (open in Chrome)`);
});
