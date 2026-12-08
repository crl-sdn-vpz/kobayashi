import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { KOBAYASHI_HOME, STILL_WAITING_MS } from "./config.ts";
import { ActiveRounds } from "./engine/active-rounds.ts";
import { systemClock } from "./engine/clock.ts";
import { SessionStore } from "./store/session-store.ts";
import type { ToolDeps } from "./tools/context.ts";
import { registerListen } from "./tools/listen.ts";
import { registerPlanSave } from "./tools/plan-save.ts";
import { registerResearchSave } from "./tools/research-save.ts";
import { registerRoundEnd } from "./tools/round-end.ts";
import { registerRoundStart } from "./tools/round-start.ts";
import { registerSay } from "./tools/say.ts";
import { registerSessionCreate } from "./tools/session-create.ts";
import { registerSessionList } from "./tools/session-list.ts";
import { registerSessionLoad } from "./tools/session-load.ts";

const deps: ToolDeps = {
  store: new SessionStore(KOBAYASHI_HOME),
  rounds: new ActiveRounds(),
  clock: systemClock,
  stillWaitingMs: STILL_WAITING_MS,
};

serveStdio(() => {
  const server = new McpServer({ name: "kobayashi", version: "0.1.0" });
  for (const register of [
    registerSessionCreate,
    registerSessionList,
    registerSessionLoad,
    registerResearchSave,
    registerPlanSave,
    registerRoundStart,
    registerSay,
    registerListen,
    registerRoundEnd,
  ]) {
    register(server, deps);
  }
  return server;
});

// stdout carries the protocol; diagnostics go to stderr and never include session content.
process.stderr.write(`kobayashi: sessions in ${KOBAYASHI_HOME}\n`);
