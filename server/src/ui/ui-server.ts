import { randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join, normalize, resolve, sep } from "node:path";
import {
  type ClientMessage,
  clientMessageSchema,
  RESOURCE_MAX_BYTES,
  RESOURCE_MAX_FILES,
  type ServerMessage,
} from "@kobayashi/protocol";
import { type WebSocket, WebSocketServer } from "ws";

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

/**
 * Largest message the page may send: a whiteboard update carries a PNG of up to 4 MB, and the
 * briefing up to RESOURCE_MAX_FILES uploads of RESOURCE_MAX_BYTES, as base64.
 */
const WS_MAX_PAYLOAD = Math.ceil((RESOURCE_MAX_FILES * RESOURCE_MAX_BYTES * 4) / 3) + 1024 * 1024;

/** Built previews kept for the page; older ones are dropped. */
const PREVIEWS_KEPT = 3;

/**
 * A preview is the candidate's own app: a sandboxed, opaque origin (no access to the simulator or
 * its socket), inline script and styles only, and no network at all; framed by the simulator only.
 */
const PREVIEW_CSP =
  "sandbox allow-scripts allow-forms allow-modals; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; frame-ancestors 'self'";

export interface UiServerOptions {
  /** The built UI (ui/dist). */
  staticDir: string;
  /** A validated message from a page. Throwing sends the error's message back to that page. */
  onMessage: (message: ClientMessage) => void;
  /** A page connected; return what it should receive first. */
  onConnect: () => ServerMessage[];
  /** Fixed port and token, set by the kobayashi launcher so it can print the URL; random otherwise. */
  port?: number;
  token?: string;
}

/**
 * The simulator page's server: static files and one WebSocket, on 127.0.0.1 only. Every request
 * must name this host and port (DNS rebinding), and the WebSocket also needs this process's token
 * and a same-origin page (browsers let any site open a WebSocket to localhost).
 */
export class UiServer {
  readonly #opts: UiServerOptions;
  readonly #token: string;
  readonly #sockets = new Set<WebSocket>();
  readonly #previews = new Map<string, string>();
  #server: Server | null = null;
  #starting: Promise<void> | null = null;
  #port = 0;

  constructor(opts: UiServerOptions) {
    this.#opts = opts;
    this.#token = opts.token ?? randomBytes(16).toString("hex");
  }

  get clientCount(): number {
    return this.#sockets.size;
  }

  /** Starts the server on first use; returns the page's URL (it carries the token). */
  async url(): Promise<string> {
    this.#starting ??= this.#start();
    await this.#starting;
    return `http://localhost:${this.#port}/?t=${this.#token}`;
  }

  /** Serves a built preview at an unguessable path, which it returns. */
  hostPreview(html: string): string {
    const id = randomBytes(16).toString("hex");
    this.#previews.set(id, html);
    for (const old of [...this.#previews.keys()].slice(0, -PREVIEWS_KEPT))
      this.#previews.delete(old);
    return `/preview/${id}`;
  }

  broadcast(message: ServerMessage): void {
    const data = JSON.stringify(message);
    for (const socket of this.#sockets) socket.send(data);
  }

  /** Tells every page the server is going away, then stops. */
  async shutdown(): Promise<void> {
    this.broadcast({ type: "shutdown" });
    // Give the message a moment to leave before the sockets are cut.
    await new Promise((done) => setTimeout(done, 200));
    await this.close();
  }

  async close(): Promise<void> {
    for (const socket of this.#sockets) socket.terminate();
    await new Promise<void>((done) => (this.#server ? this.#server.close(() => done()) : done()));
    this.#server = null;
  }

  async #start(): Promise<void> {
    if (!existsSync(join(this.#opts.staticDir, "index.html"))) {
      throw new Error(
        `the simulator page is not built: ${this.#opts.staticDir} has no index.html (run just build)`,
      );
    }
    const wss = new WebSocketServer({ noServer: true, maxPayload: WS_MAX_PAYLOAD });
    const server = createServer((req, res) => {
      this.#serveFile(req, res).catch((error: unknown) => {
        process.stderr.write(`kobayashi: ui request failed: ${String(error)}\n`);
        if (!res.headersSent) res.writeHead(500).end();
      });
    });
    server.on("upgrade", (req, socket, head) => {
      if (!this.#allowedSocket(req)) {
        socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => this.#accept(ws));
    });
    await new Promise<void>((done, fail) => {
      server.once("error", fail);
      server.listen(this.#opts.port ?? 0, "127.0.0.1", () => done());
    });
    this.#server = server;
    this.#port = (server.address() as AddressInfo).port;
  }

  #accept(ws: WebSocket): void {
    this.#sockets.add(ws);
    ws.on("close", () => this.#sockets.delete(ws));
    ws.on("message", (raw) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(String(raw));
      } catch {
        this.#send(ws, { type: "error", message: "message is not JSON" });
        return;
      }
      const message = clientMessageSchema.safeParse(parsed);
      if (!message.success) {
        this.#send(ws, { type: "error", message: `message refused: ${message.error.message}` });
        return;
      }
      try {
        this.#opts.onMessage(message.data);
      } catch (error) {
        this.#send(ws, {
          type: "error",
          message: error instanceof Error ? error.message : String(error),
        });
      }
    });
    for (const message of this.#opts.onConnect()) this.#send(ws, message);
  }

  #send(ws: WebSocket, message: ServerMessage): void {
    ws.send(JSON.stringify(message));
  }

  #allowedHost(req: IncomingMessage): boolean {
    return (
      req.headers.host === `localhost:${this.#port}` ||
      req.headers.host === `127.0.0.1:${this.#port}`
    );
  }

  #allowedSocket(req: IncomingMessage): boolean {
    if (!this.#allowedHost(req)) return false;
    const origin = req.headers.origin;
    if (origin !== `http://localhost:${this.#port}` && origin !== `http://127.0.0.1:${this.#port}`)
      return false;
    const token = new URL(req.url ?? "/", "http://localhost").searchParams.get("t") ?? "";
    const expected = Buffer.from(this.#token);
    const given = Buffer.from(token);
    return given.length === expected.length && timingSafeEqual(given, expected);
  }

  async #serveFile(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!this.#allowedHost(req)) {
      res.writeHead(403).end();
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405).end();
      return;
    }
    const root = resolve(this.#opts.staticDir);
    const pathname = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname);
    if (pathname.startsWith("/preview/")) {
      const html = this.#previews.get(pathname.slice("/preview/".length));
      if (html === undefined) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "content-security-policy": PREVIEW_CSP,
        "x-content-type-options": "nosniff",
        "referrer-policy": "no-referrer",
      });
      res.end(req.method === "HEAD" ? undefined : html);
      return;
    }
    let file = resolve(root, normalize(`.${pathname}`));
    if (file !== root && !file.startsWith(root + sep)) {
      res.writeHead(404).end();
      return;
    }
    if (!(await stat(file).catch(() => null))?.isFile()) file = join(root, "index.html");
    const body = await readFile(file);
    res.writeHead(200, {
      "content-type": CONTENT_TYPES[extname(file)] ?? "application/octet-stream",
      "cache-control": file.endsWith("index.html") ? "no-store" : "max-age=31536000, immutable",
      "content-security-policy":
        "default-src 'self'; connect-src 'self' ws://localhost:* ws://127.0.0.1:*; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; frame-ancestors 'none'",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
    });
    res.end(req.method === "HEAD" ? undefined : body);
  }
}
