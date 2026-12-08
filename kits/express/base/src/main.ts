// Scratch file: Run executes it and shows what it prints. It starts the app on a free port,
// sends a request and stops: change the request to try your routes.
import { app } from "./app";

const server = app.listen(0, "127.0.0.1", async () => {
  const { port } = server.address() as { port: number };
  const res = await fetch(`http://127.0.0.1:${port}/health`);
  console.log(res.status, await res.text());
  server.close();
});
