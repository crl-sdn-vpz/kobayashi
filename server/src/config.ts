import { fileURLToPath } from "node:url";
import { homedir } from "node:os";
import { join } from "node:path";

/** Where sessions live. KOBAYASHI_HOME overrides it (tests, demos). */
export const KOBAYASHI_HOME = process.env.KOBAYASHI_HOME ?? join(homedir(), ".kobayashi");

/**
 * `listen` returns `still_waiting` after this long with nothing to report. Claude Code moves MCP
 * calls running past 2 minutes to the background, which breaks the say/listen loop
 * (docs/spikes/01-blocking-listen.md).
 */
export const STILL_WAITING_MS = 90_000;

/**
 * The built simulator page. Both server/src/index.ts and the bundle server/dist/kobayashi.mjs sit
 * two folders below the repo root, so the same relative path works for both.
 */
export const UI_DIR = fileURLToPath(new URL("../../ui/dist/", import.meta.url));

/** KOBAYASHI_OPEN_BROWSER=0 keeps the server from opening a browser (remote machines, tests). */
export const OPEN_BROWSER = process.env.KOBAYASHI_OPEN_BROWSER !== "0";
