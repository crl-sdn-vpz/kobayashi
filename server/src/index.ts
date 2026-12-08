import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { App } from "./app/app.ts";
import { APP_MODE, KOBAYASHI_HOME, OPEN_BROWSER, UI_DIR, UI_PORT, UI_TOKEN } from "./config.ts";
import { ActiveRounds } from "./engine/active-rounds.ts";
import { systemClock } from "./engine/clock.ts";
import { Inbox } from "./engine/inbox.ts";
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
import { registerUiOpen } from "./tools/ui-open.ts";
import { openBrowser } from "./ui/open-browser.ts";
import { UiServer } from "./ui/ui-server.ts";

const store = new SessionStore(KOBAYASHI_HOME);
const rounds = new ActiveRounds();
const inbox = new Inbox(systemClock);
// The page server and the app refer to each other; the server is created first and calls back late.
let app: App | null = null;
const ui = new UiServer({
  staticDir: UI_DIR,
  onMessage: (message) => app?.handle(message),
  onConnect: () => (app ? [{ type: "state", state: app.state() }] : []),
  ...(UI_PORT !== undefined ? { port: UI_PORT } : {}),
  ...(UI_TOKEN !== undefined ? { token: UI_TOKEN } : {}),
});
app = new App({
  store,
  rounds,
  inbox,
  broadcast: (message) => ui.broadcast(message),
  appMode: APP_MODE,
});

const deps: ToolDeps = {
  store,
  rounds,
  inbox,
  app,
  page: {
    url: () => ui.url(),
    get clientCount() {
      return ui.clientCount;
    },
    open: OPEN_BROWSER ? openBrowser : async () => false,
  },
  clock: systemClock,
};

serveStdio(() => {
  const server = new McpServer({ name: "kobayashi", version: "0.2.0" });
  for (const register of [
    registerSessionCreate,
    registerSessionList,
    registerSessionLoad,
    registerUiOpen,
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

// When Claude exits, stdin closes. Stop with it, so no server or page outlives the session, and
// tell any open page why it went quiet.
let stopping = false;
async function stop(): Promise<void> {
  if (stopping) return;
  stopping = true;
  await ui.shutdown();
  process.exit(0);
}
process.stdin.once("end", stop);
process.stdin.once("close", stop);
process.once("SIGTERM", stop);
process.once("SIGINT", stop);
