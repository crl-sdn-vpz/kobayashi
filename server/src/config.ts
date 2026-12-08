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
