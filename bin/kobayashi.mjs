#!/usr/bin/env node
// Runs Kobayashi as an app: starts Claude Code headless with this plugin, opens the simulator page
// and prints Claude's short status lines. Ending the session in the page stops Claude and this
// command. Ctrl+C stops everything too. For an interactive Claude Code session instead, run
// `just play` and say "start a Kobayashi session".
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const TOOLS = [
  "mcp__plugin_kobayashi_kobayashi",
  "Skill",
  "Read",
  "WebSearch",
  "WebFetch",
  "ToolSearch",
];
const PROMPT = "Start a Kobayashi session in app mode.";

for (const built of ["server/dist/kobayashi.mjs", "ui/dist/index.html"]) {
  if (!existsSync(join(root, built))) {
    console.error(`kobayashi: ${built} is missing. Run \`just build\` in ${root} first.`);
    process.exit(1);
  }
}

const port = await freePort();
const token = randomBytes(16).toString("hex");
console.log("Kobayashi is starting. The simulator opens in your browser; if it doesn't, open:");
console.log(`  http://localhost:${port}/?t=${token}`);
console.log("End the session in the page, or press Ctrl+C here, to stop.\n");

const claude = spawn(
  "claude",
  [
    "-p",
    "--plugin-dir",
    root,
    "--allowedTools",
    TOOLS.join(","),
    "--output-format",
    "stream-json",
    "--verbose",
  ],
  {
    env: {
      ...process.env,
      KOBAYASHI_APP: "1",
      KOBAYASHI_UI_PORT: String(port),
      KOBAYASHI_UI_TOKEN: token,
    },
    stdio: ["pipe", "pipe", "inherit"],
  },
);
claude.on("error", (error) => {
  console.error(
    `kobayashi: could not start Claude Code (is \`claude\` on your PATH?): ${error.message}`,
  );
  process.exit(1);
});
claude.stdin.end(PROMPT);

createInterface({ input: claude.stdout }).on("line", (line) => {
  let event;
  try {
    event = JSON.parse(line);
  } catch {
    console.error(`kobayashi: unexpected output from Claude Code: ${line}`);
    return;
  }
  if (event.type === "assistant") {
    for (const part of event.message?.content ?? []) {
      if (part.type === "text" && part.text.trim()) console.log(`› ${part.text.trim()}`);
    }
  } else if (event.type === "result" && event.is_error) {
    console.error(`kobayashi: Claude Code stopped with an error: ${event.result ?? event.subtype}`);
  }
});

process.once("SIGINT", () => claude.kill("SIGINT"));
process.once("SIGTERM", () => claude.kill("SIGTERM"));
claude.on("exit", (code, signal) => {
  console.log("\nKobayashi has stopped.");
  process.exit(signal ? 0 : (code ?? 0));
});

/** A free localhost port, found by letting the OS pick one. */
function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}
