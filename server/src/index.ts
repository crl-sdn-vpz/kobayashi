import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { App } from "./app/app.ts";
import { Challenges } from "./challenge/challenges.ts";
import { Kits } from "./challenge/kits.ts";
import {
  APP_MODE,
  EXAMPLES_DIR,
  KITS_DIR,
  KOBAYASHI_HOME,
  OPEN_BROWSER,
  PRESETS_DIR,
  UI_DIR,
  UI_PORT,
  UI_TOKEN,
} from "./config.ts";
import { ActiveRounds } from "./engine/active-rounds.ts";
import { systemClock } from "./engine/clock.ts";
import { Inbox } from "./engine/inbox.ts";
import { loadPresets } from "./presets.ts";
import { SessionStore } from "./store/session-store.ts";
import type { ToolDeps } from "./tools/context.ts";
import { registerListen } from "./tools/listen.ts";
import { registerPlanSave } from "./tools/plan-save.ts";
import { registerResearchSave } from "./tools/research-save.ts";
import { registerRoundEnd } from "./tools/round-end.ts";
import { registerArtifactGet } from "./tools/artifact-get.ts";
import { registerChallengeSave } from "./tools/challenge-save.ts";
import { registerPrepSave } from "./tools/prep-save.ts";
import { registerProblemSet } from "./tools/problem-set.ts";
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
const kits = new Kits({ bundledDir: KITS_DIR, home: KOBAYASHI_HOME });
const challenges = new Challenges({ store, kitsDir: kits.root, examplesDir: EXAMPLES_DIR });
app = new App({
  store,
  rounds,
  inbox,
  broadcast: (message) => ui.broadcast(message),
  appMode: APP_MODE,
  challenges,
  kits,
  hostPreview: (html) => ui.hostPreview(html),
  presets: loadPresets(PRESETS_DIR),
});

/**
 * Opens the page in the browser at most once a minute: the launcher's early open and Claude's
 * ui_open must not stack up tabs while the first one is still loading.
 */
let lastOpenedAt = Number.NEGATIVE_INFINITY;
async function openPage(url: string): Promise<boolean> {
  if (!OPEN_BROWSER || performance.now() - lastOpenedAt < 60_000) return false;
  lastOpenedAt = performance.now();
  return openBrowser(url);
}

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
    open: openPage,
  },
  clock: systemClock,
  challenges,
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
    registerProblemSet,
    registerPrepSave,
    registerChallengeSave,
    registerArtifactGet,
    registerSay,
    registerListen,
    registerRoundEnd,
  ]) {
    register(server, deps);
  }
  return server;
});

// App mode: serve and open the page right away, so it is up while Claude is still starting.
if (APP_MODE) {
  ui.url()
    .then(openPage)
    .catch((error: unknown) => {
      process.stderr.write(`kobayashi: could not start the simulator page: ${String(error)}\n`);
    });
}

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
