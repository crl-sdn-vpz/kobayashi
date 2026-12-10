import {
  type ActiveRoundState,
  type AppState,
  type ClientMessage,
  type CurrentSession,
  type Preset,
  RUNNABLE_ROUND_TYPES,
  type ServerMessage,
  type StoredEvent,
  type TranscriptEntry,
  type ViewName,
} from "@kobayashi/protocol";
import type { Challenges } from "../challenge/challenges.ts";
import type { Kits } from "../challenge/kits.ts";
import type { ActiveRound, ActiveRounds } from "../engine/active-rounds.ts";
import type { Inbox } from "../engine/inbox.ts";
import { integrityReport } from "../engine/integrity.ts";
import { KobayashiError } from "../errors.ts";
import { presetSummary } from "../presets.ts";
import type { SessionStore } from "../store/session-store.ts";

/** Where the page is pointed: the session it shows and the view the server last asked for. */
interface Focus {
  sessionId: string | null;
  view: ViewName;
  round: number | null;
  seq: number;
}

export interface AppOptions {
  store: SessionStore;
  rounds: ActiveRounds;
  inbox: Inbox;
  /** Sends a message to every connected page. */
  broadcast: (message: ServerMessage) => void;
  /** Started by the kobayashi command (see AppState.appMode). */
  appMode?: boolean;
  /** Runnable coding rounds: test runs and previews. */
  challenges?: Challenges;
  /** The challenge kits on this machine, which the user installs from the page. */
  kits?: Kits;
  /** Serves a built preview page; returns its same-origin path. */
  hostPreview?: (html: string) => string;
  /** Loops designed ahead (docs/adr/0005). */
  presets?: Preset[];
}

/**
 * Glue between the model's tools, the store and the simulator page: builds the page's state,
 * publishes it after every change, and turns page actions into events for `listen`.
 */
export class App {
  readonly #opts: AppOptions;
  #focus: Focus = { sessionId: null, view: "briefing", round: null, seq: 0 };
  #listening = 0;
  #spoken = 0;
  #claudeTurns = 0;
  #claudeArrived = false;
  #stopped = false;
  /** A round the user asked to start that has not started yet. */
  #starting: { sessionId: string; round: number } | null = null;

  constructor(opts: AppOptions) {
    this.#opts = opts;
  }

  /** Points the page at a session and view, and publishes. */
  show(view: ViewName, sessionId: string | null, round: number | null = null): void {
    if (view === "round") this.#starting = null;
    this.#focus = { sessionId, view, round, seq: this.#focus.seq + 1 };
    this.publish();
  }

  /** The page's current session, if it shows one. */
  focusedSession(): string | null {
    return this.#focus.sessionId;
  }

  publish(): void {
    this.#opts.broadcast({ type: "state", state: this.state() });
  }

  speak(text: string): void {
    this.#spoken += 1;
    this.#opts.broadcast({ type: "speak", id: this.#spoken, text });
  }

  /**
   * Wraps a `listen` call so the page can show that Claude is waiting (and using no tokens), and
   * counts each return as a turn handed back to Claude. A `session_ended` result marks Claude as
   * stopped until it listens again.
   */
  async whileListening<T extends { type: string }>(wait: () => Promise<T>): Promise<T> {
    this.#listening += 1;
    this.#claudeArrived = true;
    this.#stopped = false;
    this.publish();
    try {
      const result = await wait();
      this.#claudeTurns += 1;
      if (result.type === "session_ended") this.#stopped = true;
      return result;
    } finally {
      this.#listening -= 1;
      this.publish();
    }
  }

  handle(message: ClientMessage): void {
    const { store, rounds, inbox } = this.#opts;
    switch (message.type) {
      case "briefing_submit": {
        const session = store.create(message.briefing, message.copiedFrom ?? null);
        for (const file of message.resources ?? [])
          store.saveResource(session.id, file.name, Buffer.from(file.data, "base64"));
        this.show("plan", session.id);
        inbox.push({
          type: "briefing_submitted",
          sessionId: session.id,
          researchCopied: store.readText(session.id, "research.md") !== null,
        });
        return;
      }
      case "open_session": {
        store.session(message.sessionId);
        this.show("plan", message.sessionId);
        inbox.push({ type: "session_opened", sessionId: message.sessionId });
        return;
      }
      case "preset_use": {
        const preset = (this.#opts.presets ?? []).find((p) => p.id === message.presetId);
        if (!preset) throw new KobayashiError(`no preset "${message.presetId}"`);
        const session = store.create({
          role: preset.role,
          seniority: preset.seniority,
          pace: message.pace,
          topics: preset.rounds.map((r) => r.title),
          notes: `From the preset "${preset.title}" (version ${preset.version}).`,
          ...(message.company ? { company: message.company } : {}),
        });
        store.savePlan(session.id, {
          status: "accepted",
          source: "generic",
          basis: `${preset.summary} A preset by ${preset.author.name}.`,
          rounds: preset.rounds,
          preset: { id: preset.id, version: preset.version },
        });
        this.show("plan", session.id);
        inbox.push({ type: "plan_accepted", sessionId: session.id });
        return;
      }
      case "archive_session": {
        store.setArchived(message.sessionId, message.archived);
        this.publish();
        return;
      }
      case "plan_accept": {
        store.acceptPlan(message.sessionId);
        this.publish();
        inbox.push({ type: "plan_accepted", sessionId: message.sessionId });
        return;
      }
      case "plan_change": {
        if (store.plan(message.sessionId)?.status !== "proposed") {
          throw new KobayashiError("only a proposed plan can be changed");
        }
        inbox.push({
          type: "plan_change_requested",
          sessionId: message.sessionId,
          request: message.request,
        });
        return;
      }
      case "round_request": {
        this.#checkRoundRequest(message.sessionId, message.round);
        this.#starting = { sessionId: message.sessionId, round: message.round };
        this.publish();
        inbox.push({
          type: "round_start_requested",
          sessionId: message.sessionId,
          round: message.round,
        });
        return;
      }
      case "answer": {
        const active = rounds.current();
        if (!active) throw new KobayashiError("no round is running");
        active.run.submitAnswer({
          text: message.text,
          source: "speech",
          alternatives: message.alternatives,
          speakingMs: message.speakingMs,
          ...(message.startDelayMs !== undefined ? { startDelayMs: message.startDelayMs } : {}),
        });
        this.publish();
        return;
      }
      case "practise_again": {
        if (rounds.current()) throw new KobayashiError("end the running round first");
        const copy = store.practiceCopy(message.sessionId, message.questions === "same");
        this.show("plan", copy.id);
        if (message.round !== undefined) {
          this.#checkRoundRequest(copy.id, message.round);
          this.#starting = { sessionId: copy.id, round: message.round };
          this.publish();
          inbox.push({ type: "round_start_requested", sessionId: copy.id, round: message.round });
        }
        return;
      }
      case "project_update": {
        const active = rounds.current();
        if (!active) throw new KobayashiError("no round is running");
        active.run.updateProject(message.files, message.active, message.autocomplete);
        return;
      }
      case "run_tests": {
        this.#runTests(this.#runnable());
        return;
      }
      case "preview_request": {
        this.#preview(this.#runnable());
        return;
      }
      case "run_script": {
        this.#runScript(this.#runnable());
        return;
      }
      case "code_update": {
        const active = rounds.current();
        if (!active) throw new KobayashiError("no round is running");
        active.run.updateCode(message.code, message.language, message.autocomplete);
        return;
      }
      case "board_update": {
        const active = rounds.current();
        if (!active) throw new KobayashiError("no round is running");
        active.run.updateBoard(message.scene, message.image);
        return;
      }
      case "board_checkpoint": {
        const active = rounds.current();
        if (!active) throw new KobayashiError("no round is running");
        active.run.boardCheckpoint(
          {
            text: message.text,
            source: "speech",
            alternatives: message.alternatives,
            speakingMs: message.speakingMs,
          },
          message.scene,
          message.selection,
          message.image,
        );
        this.publish();
        return;
      }
      case "talk": {
        const active = rounds.current();
        if (!active) throw new KobayashiError("no round is running");
        active.run.setTalking(message.talking);
        if (active.run.codingState() || active.run.boardState()) this.publish();
        return;
      }
      case "checkpoint": {
        const active = rounds.current();
        if (!active) throw new KobayashiError("no round is running");
        active.run.checkpoint(
          {
            text: message.text,
            source: "speech",
            alternatives: message.alternatives,
            speakingMs: message.speakingMs,
          },
          message.code,
          message.language,
          message.selection,
          message.autocomplete,
          message.file && message.files ? { file: message.file, files: message.files } : undefined,
        );
        this.publish();
        return;
      }
      case "no_start": {
        const active = rounds.current();
        if (!active) throw new KobayashiError("no round is running");
        active.run.noStart(message.afterMs);
        this.publish();
        return;
      }
      case "kit_install": {
        const { kits } = this.#opts;
        if (!kits) throw new KobayashiError("challenge kits are not available");
        const done = kits.install(message.stack);
        this.publish();
        done
          .then(
            () => inbox.push({ type: "kit_installed", stack: message.stack }),
            () => {},
          )
          .finally(() => this.publish());
        return;
      }
      case "kit_skip": {
        const dropped = store.dropStack(message.sessionId, message.stack);
        this.publish();
        if (dropped.length > 0)
          inbox.push({
            type: "kit_skipped",
            sessionId: message.sessionId,
            stack: message.stack,
            rounds: dropped,
          });
        return;
      }
      case "end_session": {
        if (rounds.current()) throw new KobayashiError("end the round before ending the session");
        this.#starting = null;
        inbox.push({ type: "session_ended" });
        return;
      }
      // Integrity signals: recorded while a round runs; one arriving just after it ended is moot.
      case "focus": {
        rounds.current()?.run.focus(message.away);
        return;
      }
      case "paste": {
        rounds.current()?.run.paste(message.where, message.chars, message.lines, message.startLine);
        this.publish();
        return;
      }
      case "typing_burst": {
        rounds.current()?.run.typingBurst(message.chars, message.ms);
        return;
      }
      case "self_declare": {
        const active = rounds.find(message.sessionId, message.round);
        if (active) active.run.selfDeclare(message.noHelp);
        else {
          // Answered on the debrief, after the verdict: the log still takes it.
          const events = store.events(message.sessionId, message.round);
          if (events.length === 0)
            throw new KobayashiError(`round ${message.round} has not started`);
          store.appendEvent(message.sessionId, message.round, {
            type: "self_declared",
            elapsedMs: events.at(-1)?.elapsedMs ?? 0,
            noHelp: message.noHelp,
          });
        }
        this.publish();
        return;
      }
      case "end_round": {
        const active = rounds.current();
        if (!active) throw new KobayashiError("no round is running");
        active.run.endByUser();
        this.publish();
        return;
      }
    }
  }

  state(): AppState {
    const { store } = this.#opts;
    return {
      modelState:
        this.#listening > 0
          ? "listening"
          : this.#stopped
            ? "stopped"
            : this.#claudeArrived || !this.#opts.appMode
              ? "working"
              : "starting",
      claudeTurns: this.#claudeTurns,
      appMode: this.#opts.appMode ?? false,
      sessions: store.list().map((s) => {
        const states = store.roundStates(s.id);
        const lastDone = states.lastIndexOf("done");
        return {
          ...s,
          rounds: { planned: states.length, done: states.filter((r) => r === "done").length },
          lastVerdict: lastDone < 0 ? null : (store.verdict(s.id, lastDone + 1)?.verdict ?? null),
          briefing: store.briefing(s.id),
        };
      }),
      presets: (this.#opts.presets ?? []).map(presetSummary),
      current: this.#focus.sessionId ? this.#current(this.#focus.sessionId) : null,
      kits: this.#opts.kits?.view() ?? [],
      view: { name: this.#focus.view, round: this.#focus.round, seq: this.#focus.seq },
    };
  }

  #current(sessionId: string): CurrentSession {
    const { store, rounds } = this.#opts;
    const plan = store.plan(sessionId);
    const active = rounds.current();
    return {
      session: store.session(sessionId),
      briefing: store.briefing(sessionId),
      researchSaved: store.readText(sessionId, "research.md") !== null,
      // A preset's questions are the interviewer's: the page never gets them.
      plan: plan && { ...plan, rounds: plan.rounds.map(({ script: _, ...round }) => round) },
      rounds: store.roundStates(sessionId).map((state, i) => ({
        round: i + 1,
        state,
        verdict: state === "done" ? store.verdict(sessionId, i + 1) : null,
        prep: store.prep(sessionId, i + 1),
        challenge: plan?.rounds[i]?.stack
          ? (store.challengeStatus(sessionId, i + 1) ?? "preparing")
          : null,
        integrity: state === "not_started" ? null : integrityReport(store.events(sessionId, i + 1)),
      })),
      resources: store.resources(sessionId),
      startingRound:
        this.#starting?.sessionId === sessionId && !active ? this.#starting.round : null,
      active:
        active && active.sessionId === sessionId
          ? this.#activeRound(sessionId, active.round)
          : null,
    };
  }

  #activeRound(sessionId: string, round: number): ActiveRoundState | null {
    const { store, rounds } = this.#opts;
    const planned = store.plan(sessionId)?.rounds[round - 1];
    const active = rounds.find(sessionId, round);
    if (!planned || !active) return null;
    const events = store.events(sessionId, round);
    const lastStart = events.findLastIndex((e) => e.type === "round_started");
    const transcript = events.slice(lastStart).flatMap(toTranscript);
    return {
      sessionId,
      round,
      type: planned.type,
      title: planned.title,
      minutes: planned.minutes,
      pace: store.briefing(sessionId)?.pace ?? "relaxed",
      remainingMs: active.run.remainingMs(),
      ending: active.run.isEnding(),
      questions: transcript.filter((t) => t.kind === "question").length,
      vocabulary: planned.vocabulary ?? [],
      transcript,
      coding: active.run.codingState(),
      board: active.run.boardState(),
      integrity: integrityReport(events),
    };
  }

  /** The running round, if it is a runnable coding round, with its problem and services. */
  #runnable(): { active: ActiveRound; challenges: Challenges } {
    const { rounds, store, challenges } = this.#opts;
    const active = rounds.current();
    if (!active) throw new KobayashiError("no round is running");
    if (
      !challenges ||
      !active.run.projectFiles() ||
      !store.challenge(active.sessionId, active.round)
    )
      throw new KobayashiError("this round has no runnable project");
    return { active, challenges };
  }

  /** Whether `active` is still the running round (a slow run may outlive it). */
  #stillRunning(active: ActiveRound): boolean {
    return this.#opts.rounds.find(active.sessionId, active.round)?.run === active.run;
  }

  #runTests({ active, challenges }: { active: ActiveRound; challenges: Challenges }): void {
    const challenge = this.#opts.store.challenge(active.sessionId, active.round);
    const files = active.run.projectFiles();
    if (!challenge || !files || !active.run.startTests()) return;
    this.publish();
    challenges
      .runVisibleTests(challenge, files)
      .catch((error: unknown) => ({
        built: false,
        buildErrors: [{ text: `the test runner failed: ${String(error)}` }],
        tests: [],
        output: "",
        timedOut: false,
      }))
      .then((view) => {
        if (!this.#stillRunning(active)) return;
        active.run.finishTests(view);
        this.publish();
      });
  }

  #runScript({ active, challenges }: { active: ActiveRound; challenges: Challenges }): void {
    const challenge = this.#opts.store.challenge(active.sessionId, active.round);
    const files = active.run.projectFiles();
    if (!challenge || !files || !active.run.startScript()) return;
    this.publish();
    challenges
      .runScript(challenge, files)
      .catch((error: unknown) => ({
        built: false,
        buildErrors: [{ text: `the script runner failed: ${String(error)}` }],
        output: "",
        exitCode: null,
        timedOut: false,
      }))
      .then((result) => {
        if (!this.#stillRunning(active)) return;
        active.run.finishScript(result);
        this.publish();
      });
  }

  #preview({ active, challenges }: { active: ActiveRound; challenges: Challenges }): void {
    const { store, hostPreview } = this.#opts;
    const challenge = store.challenge(active.sessionId, active.round);
    const files = active.run.projectFiles();
    if (!challenge || !files || !hostPreview || !active.run.startPreview()) return;
    this.publish();
    challenges
      .preview(challenge, files)
      .catch((error: unknown) => ({
        ok: false as const,
        errors: [{ text: `the preview builder failed: ${String(error)}` }],
      }))
      .then((result) => {
        if (!this.#stillRunning(active)) return;
        active.run.finishPreview(
          result.ok ? { url: hostPreview(result.html) } : { errors: result.errors },
        );
        this.publish();
      });
  }

  #checkRoundRequest(sessionId: string, round: number): void {
    const { store, rounds } = this.#opts;
    const plan = store.plan(sessionId);
    const planned = plan?.rounds[round - 1];
    if (!plan || !planned) throw new KobayashiError(`there is no round ${round} in this plan`);
    if (plan.status !== "accepted")
      throw new KobayashiError("accept the plan before starting a round");
    if (!RUNNABLE_ROUND_TYPES.includes(planned.type)) {
      throw new KobayashiError(`${planned.type} rounds are not available yet`);
    }
    if (store.roundStates(sessionId)[round - 1] === "done")
      throw new KobayashiError(`round ${round} is already done`);
    const kitMissing = planned.stack && this.#opts.kits?.missing(planned.stack);
    if (kitMissing)
      throw new KobayashiError(`${kitMissing}: install it or run the round without it first`);
    if (rounds.current()) throw new KobayashiError("another round is running");
    if (this.#starting)
      throw new KobayashiError(`round ${this.#starting.round} is already starting`);
  }
}

function toTranscript(event: StoredEvent): TranscriptEntry[] {
  if (event.type === "interviewer_said" && typeof event.text === "string") {
    const kind = event.kind === "question" || event.kind === "follow_up" ? event.kind : "other";
    return [{ speaker: "interviewer", text: event.text, elapsedMs: event.elapsedMs, kind }];
  }
  if (event.type === "answer" && typeof event.text === "string") {
    const speakingMs = typeof event.speakingMs === "number" ? event.speakingMs : undefined;
    const startDelayMs = typeof event.startDelayMs === "number" ? event.startDelayMs : undefined;
    return [
      {
        speaker: "candidate",
        text: event.text,
        elapsedMs: event.elapsedMs,
        ...(speakingMs ? { speakingMs } : {}),
        ...(startDelayMs !== undefined ? { startDelayMs } : {}),
      },
    ];
  }
  if (event.type === "checkpoint" && typeof event.text === "string") {
    const selection = event.selection as TranscriptEntry["checkpoint"];
    return [
      {
        speaker: "candidate",
        text: event.text,
        elapsedMs: event.elapsedMs,
        checkpoint: selection ?? null,
        ...(typeof event.speakingMs === "number" && event.speakingMs
          ? { speakingMs: event.speakingMs }
          : {}),
      },
    ];
  }
  if (event.type === "board_checkpoint" && typeof event.text === "string") {
    const region = Array.isArray(event.region) ? event.region.map(String) : null;
    return [
      {
        speaker: "candidate",
        text: event.text,
        elapsedMs: event.elapsedMs,
        region,
        ...(typeof event.speakingMs === "number" && event.speakingMs
          ? { speakingMs: event.speakingMs }
          : {}),
      },
    ];
  }
  if (event.type === "quiet" && typeof event.quietMs === "number") {
    const minutes = Math.round(event.quietMs / 60_000);
    return [{ speaker: "note", text: `Quiet for ${minutes} min`, elapsedMs: event.elapsedMs }];
  }
  if (event.type === "autocomplete" && typeof event.on === "boolean") {
    const text = event.on ? "Autocomplete turned on" : "Autocomplete turned off";
    return [{ speaker: "note", text, elapsedMs: event.elapsedMs }];
  }
  if (event.type === "no_start" && typeof event.afterMs === "number") {
    return [{ speaker: "note", text: "No answer started in time", elapsedMs: event.elapsedMs }];
  }
  return [];
}
