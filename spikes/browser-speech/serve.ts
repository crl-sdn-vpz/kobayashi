// Serves index.html on localhost only. localhost is a secure context, so the microphone works over http.
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";

const port = Number(process.env.PORT ?? 5179);
const page = new URL("./index.html", import.meta.url);

createServer(async (req, res) => {
  if (req.url !== "/" && req.url !== "/index.html") {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(await readFile(page));
}).listen(port, "127.0.0.1", () => {
  console.log(`speech spike on http://localhost:${port}  (open in Chrome)`);
});
