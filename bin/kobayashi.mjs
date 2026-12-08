#!/usr/bin/env node
// The kobayashi command: runs Kobayashi as an app. It starts Claude Code headless with this plugin,
// opens the simulator page and shows progress here. Ending the session in the page stops Claude and
// this command; so does Ctrl+C. For an interactive Claude Code session instead, run `just play` and
// say "start a Kobayashi session".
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
// Claude Code warns about claude.ai connectors when another auth source is set. Kobayashi uses no
// connectors, so the line is noise here; the billing note below says what matters.
const IRRELEVANT_STDERR = /claude\.ai connectors are disabled/;

for (const built of ["server/dist/kobayashi.mjs", "ui/dist/index.html"]) {
  if (!existsSync(join(root, built))) {
    console.error(`kobayashi: ${built} is missing. Run \`just build\` in ${root} first.`);
    process.exit(1);
  }
}

const port = await freePort();
const token = randomBytes(16).toString("hex");
const url = `http://localhost:${port}/?t=${token}`;

console.log("Kobayashi");
if (process.env.ANTHROPIC_API_KEY) {
  console.log(
    "Note: ANTHROPIC_API_KEY is set, so Claude Code uses that key (API billing) instead of your\n" +
      "claude.ai login. Unset it before running kobayashi to use your plan instead.",
  );
}

const status = progress();
status.start("Starting Claude Code and the simulator");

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
    stdio: ["pipe", "pipe", "pipe"],
  },
);
claude.on("error", (error) => {
  status.fail(`Could not start Claude Code (is \`claude\` on your PATH?): ${error.message}`);
  process.exit(1);
});
claude.stdin.end(PROMPT);

createInterface({ input: claude.stderr }).on("line", (line) => {
  if (line.trim() && !IRRELEVANT_STDERR.test(line)) status.print(line);
});

let claudeSpoke = false;
createInterface({ input: claude.stdout }).on("line", (line) => {
  let event;
  try {
    event = JSON.parse(line);
  } catch {
    status.print(`kobayashi: unexpected output from Claude Code: ${line}`);
    return;
  }
  if (event.type === "assistant") {
    for (const part of event.message?.content ?? []) {
      if (part.type !== "text" || !part.text.trim()) continue;
      if (!claudeSpoke) {
        claudeSpoke = true;
        status.done("Claude is ready");
      }
      status.print(`› ${part.text.trim()}`);
    }
  } else if (event.type === "result" && event.is_error) {
    status.print(`kobayashi: Claude Code stopped with an error: ${event.result ?? event.subtype}`);
  }
});

waitForPage(url, 90_000).then((ready) => {
  if (ready) {
    status.done("Simulator ready, opening in your browser. If it doesn't open, use this link:");
    status.print(`  ${url}`);
    if (!claudeSpoke)
      status.start("Claude is getting ready (you can start filling in the briefing)");
  } else {
    status.fail("The simulator page did not come up within 90 seconds. Check the messages above.");
  }
});

process.once("SIGINT", () => claude.kill("SIGINT"));
process.once("SIGTERM", () => claude.kill("SIGTERM"));
claude.on("exit", (code, signal) => {
  status.done("Kobayashi has stopped.");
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

/** Polls the page until it answers, so the link is only shown once it works. */
async function waitForPage(pageUrl, timeoutMs) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    try {
      if ((await fetch(pageUrl)).ok) return true;
    } catch {
      // Not listening yet: Claude Code is still starting the plugin's server.
    }
    await new Promise((done) => setTimeout(done, 500));
  }
  return false;
}

/** One status line with a spinner on a terminal; plain lines otherwise. */
function progress() {
  const tty = process.stdout.isTTY;
  const frames = ["◐", "◓", "◑", "◒"];
  let timer = null;
  let text = "";
  let frame = 0;
  const clear = () => {
    if (timer) {
      clearInterval(timer);
      timer = null;
      if (tty) process.stdout.write("\r\x1b[2K");
    }
  };
  return {
    start(message) {
      clear();
      text = message;
      if (!tty) {
        console.log(`… ${message}`);
        return;
      }
      timer = setInterval(() => {
        frame = (frame + 1) % frames.length;
        process.stdout.write(`\r\x1b[2K${frames[frame]} ${text}…`);
      }, 120);
    },
    print(message) {
      const resume = timer ? text : null;
      clear();
      console.log(message);
      if (resume) this.start(resume);
    },
    done(message) {
      clear();
      console.log(`✓ ${message}`);
    },
    fail(message) {
      clear();
      console.error(`✗ ${message}`);
    },
  };
}
