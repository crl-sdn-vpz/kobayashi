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

/** KOBAYASHI_OPEN_BROWSER=0 keeps the server from opening a browser (remote machines, tests). */
export const OPEN_BROWSER = process.env.KOBAYASHI_OPEN_BROWSER !== "0";
