import { fileURLToPath } from "node:url";
import { homedir } from "node:os";
import { join } from "node:path";

/** Where sessions live. KOBAYASHI_HOME overrides it (tests, demos). */
export const KOBAYASHI_HOME = process.env.KOBAYASHI_HOME ?? join(homedir(), ".kobayashi");

/**
 * While `listen` waits, it sends an MCP progress notification this often. Claude Code drops a stdio
 * tool call after 30 minutes without activity; progress counts as activity and costs no model
 * tokens (docs/adr/0002-no-idle-wakeups.md).
 */
export const KEEPALIVE_MS = 5 * 60_000;

/**
 * The built simulator page. Both server/src/index.ts and the bundle server/dist/kobayashi.mjs sit
 * two folders below the repo root, so the same relative path works for both.
 */
export const UI_DIR = fileURLToPath(new URL("../../ui/dist/", import.meta.url));

/** Base projects, test setup and pinned packages per challenge stack (docs/adr/0004). */
export const KITS_DIR = fileURLToPath(new URL("../../kits/", import.meta.url));

/** Hand-written challenges: models for Claude, the fallback, and fixtures for the checks. */
export const EXAMPLES_DIR = fileURLToPath(new URL("../../challenges/examples/", import.meta.url));

/** Preset loops, one folder each (docs/adr/0005). */
export const PRESETS_DIR = fileURLToPath(new URL("../../presets/", import.meta.url));

/** Started by the kobayashi launcher: ending the session in the page also stops Claude. */
export const APP_MODE = process.env.KOBAYASHI_APP === "1";

/** KOBAYASHI_OPEN_BROWSER=0 keeps the server from opening a browser (remote machines, tests). */
export const OPEN_BROWSER = process.env.KOBAYASHI_OPEN_BROWSER !== "0";

/**
 * Set by the kobayashi launcher (bin/kobayashi.mjs), which picks the page's port and token so it can
 * print the URL itself. Unset: a random free port and a random token.
 */
export const UI_PORT = optionalPort(process.env.KOBAYASHI_UI_PORT);
export const UI_TOKEN = optionalToken(process.env.KOBAYASHI_UI_TOKEN);

function optionalPort(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error(`KOBAYASHI_UI_PORT must be a port number from 1024 to 65535, got "${value}"`);
  }
  return port;
}

function optionalToken(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  if (!/^[0-9a-f]{32,}$/.test(value)) {
    throw new Error("KOBAYASHI_UI_TOKEN must be at least 32 lowercase hex characters");
  }
  return value;
}
