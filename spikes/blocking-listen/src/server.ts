// Toy MCP server for spike 1. `wait` blocks for N seconds, optionally sending progress, and logs
// every lifecycle step (start, progress token, cancellation, completion) as JSON lines to the file in
// SPIKE_LOG (default: stderr) so each Claude Code run can be timed from the server's side.
import { appendFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import * as z from "zod/v4";

const logFile = process.env.SPIKE_LOG;
const started = Date.now();

function log(event: string, data: Record<string, unknown> = {}): void {
  const line = `${JSON.stringify({ t: new Date().toISOString(), event, ...data })}\n`;
  if (logFile) appendFileSync(logFile, line);
  else process.stderr.write(line);
}

log("process_start", { pid: process.pid });
process.on("exit", () => log("process_exit", { aliveSeconds: (Date.now() - started) / 1000 }));

serveStdio(() => {
  const server = new McpServer({ name: "spike-listen", version: "0.0.0" });
  server.registerTool(
    "wait",
    {
      title: "Wait",
      description:
        "Blocks for the given number of seconds, then returns. Stands in for Kobayashi's `listen`.",
      inputSchema: z.object({
        seconds: z.number().int().min(1).max(7200),
        progressEverySeconds: z.number().int().min(1).optional(),
      }),
    },
    async ({ seconds, progressEverySeconds }, ctx) => {
      const req = ctx.mcpReq;
      const progressToken = req._meta?.progressToken;
      const t0 = Date.now();
      const elapsed = () => (Date.now() - t0) / 1000;
      log("call_start", { id: req.id, seconds, progressEverySeconds, progressToken });
      req.signal.addEventListener("abort", () =>
        log("call_aborted", { id: req.id, elapsed: elapsed(), reason: String(req.signal.reason) }),
      );

      const step = progressEverySeconds ?? seconds;
      for (let done = 0; done < seconds; done += step) {
        try {
          await sleep(Math.min(step, seconds - done) * 1000, undefined, { signal: req.signal });
        } catch (error) {
          log("call_cancelled", { id: req.id, elapsed: elapsed() });
          throw error;
        }
        if (progressEverySeconds && progressToken !== undefined && done + step < seconds) {
          await req.notify({
            method: "notifications/progress",
            params: {
              progressToken,
              progress: done + step,
              total: seconds,
              message: "still waiting",
            },
          });
          log("progress_sent", { id: req.id, elapsed: elapsed() });
        }
      }
      log("call_end", { id: req.id, elapsed: elapsed() });
      return {
        content: [{ type: "text", text: `waited ${seconds}s (server measured ${elapsed()}s)` }],
      };
    },
  );
  return server;
});
