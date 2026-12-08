#!/usr/bin/env node
// Kobayashi always runs Claude Code on the user's claude.ai login, never on an API key: an
// exported ANTHROPIC_API_KEY would otherwise take over and bill every round to the API.
// Imported by the kobayashi command; run directly (by `just play`) it only checks the login.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

/** Variables that make Claude Code bill an API account instead of the claude.ai login. */
export const API_AUTH_VARS = ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN"];

/** This environment without the API auth variables, and which of them were set. */
export function claudeAiEnv(env = process.env) {
  const clean = { ...env };
  const ignored = API_AUTH_VARS.filter((name) => name in clean);
  for (const name of ignored) delete clean[name];
  return { env: clean, ignored };
}

/** Null when Claude Code is logged in to claude.ai in `env`; otherwise what the user should do. */
export function loginProblem(env) {
  const result = spawnSync("claude", ["auth", "status", "--json"], { env, encoding: "utf8" });
  if (result.error)
    return `could not run \`claude\` (is it on your PATH?): ${result.error.message}`;
  let status;
  try {
    status = JSON.parse(result.stdout);
  } catch {
    return "could not read `claude auth status`; run `claude` and check `/status`.";
  }
  if (!status.loggedIn)
    return "Claude Code is not logged in to claude.ai. Run `claude`, then `/login`, and try again.";
  if (status.authMethod !== "claude.ai")
    return `Claude Code is set to use "${status.authMethod}" instead of your claude.ai login. Kobayashi only runs on the claude.ai login; run \`claude\`, then \`/login\`.`;
  return null;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { env, ignored } = claudeAiEnv();
  const problem = loginProblem(env);
  if (problem) {
    console.error(`kobayashi: ${problem}`);
    process.exit(1);
  }
  if (ignored.length) console.log(`Using your claude.ai login (${ignored.join(" and ")} ignored).`);
}
