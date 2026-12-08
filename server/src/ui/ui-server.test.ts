import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import type { ClientMessage } from "@kobayashi/protocol";
import { WebSocket } from "ws";
import { browserCommand } from "./open-browser.ts";
import { UiServer } from "./ui-server.ts";

const dir = mkdtempSync(join(tmpdir(), "kobayashi-ui-"));
writeFileSync(join(dir, "index.html"), "<!doctype html><title>k</title>");
writeFileSync(join(dir, "app.js"), "console.log(1)");
const received: ClientMessage[] = [];
const server = new UiServer({
  staticDir: dir,
  onMessage: (m) => {
    if (m.type === "end_round") throw new Error("no round is running");
    received.push(m);
  },
  onConnect: () => [{ type: "error", message: "hello" }],
});
let url: URL;

before(async () => {
  url = new URL(await server.url());
});
after(async () => {
  await server.close();
  rmSync(dir, { recursive: true, force: true });
});

function get(path: string, host = url.host): Promise<number> {
  return new Promise((done, fail) => {
    request({ host: "127.0.0.1", port: url.port, path, headers: { host } }, (res) => {
      res.resume();
      done(res.statusCode ?? 0);
    })
      .on("error", fail)
      .end();
  });
}

type Received = { type: string; message?: string };

/** Connects and buffers every message from the start, so none arrives before a test waits for it. */
function connect(
  token: string,
  origin = url.origin,
): Promise<{ ws: WebSocket; next: () => Promise<Received> }> {
  return new Promise((done, fail) => {
    const ws = new WebSocket(`ws://${url.host}/ws?t=${token}`, { origin });
    const inbox: Received[] = [];
    const waiters: ((m: Received) => void)[] = [];
    ws.on("message", (data) => {
      const message = JSON.parse(String(data)) as Received;
      const waiter = waiters.shift();
      if (waiter) waiter(message);
      else inbox.push(message);
    });
    const next = () => {
      const queued = inbox.shift();
      return queued
        ? Promise.resolve(queued)
        : new Promise<Received>((resolve) => waiters.push(resolve));
    };
    ws.once("open", () => done({ ws, next }));
    ws.once("error", fail);
  });
}

describe("UiServer", () => {
  it("serves files and falls back to index.html, only for its own host", async () => {
    assert.equal(await get("/app.js"), 200);
    assert.equal(await get("/plan"), 200);
    assert.equal(await get("/../../etc/passwd"), 200); // resolved inside the root: index.html
    assert.equal(await get("/app.js", "evil.example:80"), 403);
  });

  it("accepts a socket with the token and same origin, and validates messages", async () => {
    const token = url.searchParams.get("t") ?? "";
    const { ws, next } = await connect(token);
    assert.equal((await next()).message, "hello");
    ws.send(JSON.stringify({ type: "plan_accept", sessionId: "2026-12-08-acme-1234" }));
    ws.send(JSON.stringify({ type: "plan_accept", sessionId: "../x" }));
    assert.match((await next()).message ?? "", /message refused/);
    ws.send(JSON.stringify({ type: "end_round" }));
    assert.equal((await next()).message, "no round is running");
    assert.deepEqual(received, [{ type: "plan_accept", sessionId: "2026-12-08-acme-1234" }]);
    assert.equal(server.clientCount, 1);
    ws.close();
  });

  it("refuses sockets without the token or from another origin", async () => {
    const token = url.searchParams.get("t") ?? "";
    await assert.rejects(connect("0".repeat(32)), /403/);
    await assert.rejects(connect(token, "https://evil.example"), /403/);
  });
});

describe("browserCommand", () => {
  it("uses the platform's opener", () => {
    const u = "http://localhost:1/?t=ab";
    assert.equal(browserCommand(u, "darwin", false)[0], "open");
    assert.equal(browserCommand(u, "linux", false)[0], "xdg-open");
    assert.deepEqual(browserCommand(u, "linux", true), [
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", `Start-Process '${u}'`],
    ]);
  });
});
