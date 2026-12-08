import type {
  Alternative,
  BoardElement,
  BoardState,
  ChallengeStack,
  CodeLanguage,
  CodingState,
  LineRange,
  Problem,
  ProjectFile,
  ProjectState,
  SayKind,
  ScriptRunView,
  TestRunView,
} from "@kobayashi/protocol";
import { FOCUS_LOSS_MIN_MS, languageOfPath, STACKS } from "@kobayashi/protocol";
import { describeBoard, regionLabels } from "./board.ts";
import type { Clock } from "./clock.ts";
import { lineDiff } from "./line-diff.ts";
import { projectDiff } from "./project-diff.ts";
import { WaitQueue } from "./wait-queue.ts";

export type AnswerSource = "speech" | "text";

export interface Answer {
  text: string;
  source: AnswerSource;
  /** Other readings from speech recognition, best first; empty for typed answers. */
  alternatives: Alternative[];
  speakingMs?: number;
  /** From the end of the interviewer's spoken line to the candidate pressing to talk. */
  startDelayMs?: number;
}

/** What a round writes to its event log; the store adds seq and t. */
export type RoundEventInput =
  | { type: "round_started"; roundType: string; minutes: number }
  | { type: "interviewer_said"; text: string; kind: SayKind }
  | ({ type: "answer"; late: boolean } & Answer)
  | { type: "ended_by_user" }
  | { type: "no_start"; afterMs: number }
  | { type: "time_up" }
  | { type: "round_ended"; verdict: string; endedBy: string }
  | { type: "problem_set"; problem: Problem }
  | ({
      type: "checkpoint";
      code: string;
      language: CodeLanguage;
      selection: LineRange | null;
      file?: string;
      files?: ProjectFile[];
    } & Answer)
  | { type: "nudge_due"; sinceCheckpointMs: number }
  | { type: "quiet"; quietMs: number }
  | { type: "autocomplete"; on: boolean }
  | { type: "final_code"; code: string; language: CodeLanguage; autocomplete: boolean }
  | { type: "final_project"; files: ProjectFile[]; autocomplete: boolean }
  | { type: "tests_run"; built: boolean; passed: number; failed: number; failing: string[] }
  | { type: "preview_run"; built: boolean }
  | { type: "script_run"; built: boolean; exitCode: number | null; timedOut: boolean }
  | { type: "final_tests"; built: boolean; passed: number; failed: number; failing: string[] }
  | ({
      type: "board_checkpoint";
      board: string;
      region: string[] | null;
      scene: BoardElement[];
    } & Answer)
  | { type: "final_board"; board: string; scene: BoardElement[] }
  | { type: "focus_lost"; awayMs: number }
  | { type: "paste"; where: "code" | "board"; chars: number; lines: number; startLine?: number }
  | { type: "typing_burst"; chars: number; ms: number }
  | { type: "self_declared"; noHelp: boolean };

/** Whiteboard rounds: what the model gets with a checkpoint, a nudge or a quiet report. */
export interface BoardView {
  /** The whole board as text: boxes, connections, notes. */
  board: string;
  /** Line diff of that text since the last checkpoint; empty if nothing changed. */
  diffSinceCheckpoint: string;
  elements: number;
}

/** Whiteboard rounds: the board when the round ends, for the final review. */
export interface FinalBoard {
  board: string;
  diffSinceCheckpoint: string;
  /** PNG of the whole board, base64; the listen tool sends it as an image. */
  image?: string;
}

export type WorkView = CodeView | BoardView;

/** Coding rounds: what the model gets with a checkpoint or a nudge. */
export interface CodeView {
  language: CodeLanguage;
  /** Unified diff since the last checkpoint (or the starter code); empty if nothing changed. */
  diffSinceCheckpoint: string;
  totalLines: number;
  /** The candidate turned on autocomplete in the editor: reported, never penalised. */
  autocomplete: boolean;
  /** Runnable rounds: the project's files and their sizes; the diff covers all of them. */
  files?: { path: string; lines: number }[];
}

/** Coding rounds: the code as it stands when the round ends, for the final review. */
export interface FinalCode {
  language: CodeLanguage;
  code: string;
  diffSinceCheckpoint: string;
  autocomplete: boolean;
}

/** Runnable rounds: the project when the round ends, numbered, for the final review. */
export interface FinalProject {
  files: { path: string; code: string }[];
  diffSinceCheckpoint: string;
  autocomplete: boolean;
}

/**
 * What `listen` returns to the model during a round. `integrity` lists what the page noticed since
 * the last listen (left the page, pasted, burst typing): for the interviewer to react to in
 * character if it wants; it never decides anything.
 */
export type RoundListenResult = RoundListenEvent & { integrity?: string[]; tests?: string[] };

type RoundListenEvent =
  | ({ type: "answer"; remainingSeconds: number } & Answer)
  | {
      type: "ended_by_user";
      remainingSeconds: number;
      finalCode?: FinalCode;
      finalBoard?: FinalBoard;
      finalProject?: FinalProject;
    }
  | { type: "no_start"; afterMs: number; remainingSeconds: number }
  | ({
      type: "checkpoint";
      remainingSeconds: number;
      selection: (LineRange & { code: string; file?: string }) | null;
    } & Answer &
      CodeView)
  | ({ type: "checkpoint"; remainingSeconds: number } & BoardCheckpoint)
  | ({ type: "nudge_due"; minutesSinceCheckpoint: number; remainingSeconds: number } & WorkView)
  | ({ type: "quiet"; quietMinutes: number; remainingSeconds: number } & WorkView)
  | {
      type: "time_up";
      remainingSeconds: 0;
      finalCode?: FinalCode;
      finalBoard?: FinalBoard;
      finalProject?: FinalProject;
    };

/** A whiteboard checkpoint: the region's shapes as text, and a PNG of the region if the page sent one. */
type BoardCheckpoint = {
  selection: { region: string[]; elements: string } | null;
  image?: string;
} & Answer &
  BoardView;

type Arrival =
  | ({ type: "answer" } & Answer)
  | { type: "ended_by_user" }
  | { type: "no_start"; afterMs: number }
  | ({
      type: "checkpoint";
      selection: (LineRange & { code: string; file?: string }) | null;
    } & Answer &
      CodeView)
  | ({ type: "checkpoint" } & BoardCheckpoint);

/** A coding or whiteboard round's problem and timers. */
export interface WorkOptions {
  problem: Problem;
  /** How long without a checkpoint before `nudge_due`. */
  nudgeAfterMs: number;
  /** How long without anyone speaking (typing or drawing does not count) before `quiet`. */
  quietAfterMs: number;
  /** Runnable coding rounds: the starting project and the tests the candidate can run. */
  project?: {
    stack: ChallengeStack;
    files: ProjectFile[];
    visibleTests: { name: string; content: string }[];
  };
}

export interface RoundRunOptions {
  clock: Clock;
  durationMs: number;
  /** Appends one event to the round's log; called synchronously, in order. */
  log: (event: RoundEventInput, elapsedMs: number) => void;
  coding?: WorkOptions;
  whiteboard?: WorkOptions;
}

/** The shared pad of a coding round (code) or a whiteboard round (board). */
interface Workspace {
  kind: "code" | "board";
  problem: Problem;
  nudgeAfterMs: number;
  code: string;
  language: CodeLanguage;
  /** The code at the last checkpoint: diffs are taken against it. */
  checkpointCode: string;
  scene: BoardElement[];
  /** The latest PNG of the whole board the page sent. */
  image: string | null;
  /** The board's description at the last checkpoint. */
  checkpointBoard: string;
  checkpoints: number;
  /** When the last checkpoint (or the start) happened: the nudge counts from here. */
  checkpointAt: number;
  /** The nudge counts from the later of the last checkpoint and the last nudge. */
  nudgedAt: number;
  quietAfterMs: number;
  /** When someone last spoke (the candidate or the interviewer), or the quiet was last reported. */
  spokeAt: number;
  /** The candidate is holding the talk key right now. */
  talking: boolean;
  autocomplete: boolean;
  project: ProjectWork | null;
}

/** A runnable round's project: files by path, kept in memory and logged at checkpoints and the end. */
interface ProjectWork {
  stack: ChallengeStack;
  files: Map<string, string>;
  /** The files at the last checkpoint (or the start): diffs are taken against them. */
  checkpointFiles: Map<string, string>;
  active: string;
  visibleTests: { name: string; content: string }[];
  testing: boolean;
  lastTests: TestRunView | null;
  script: ProjectState["script"];
  preview: ProjectState["preview"];
}

/** One running round: its timer and what the candidate has said that `listen` has not returned yet. */
export class RoundRun {
  readonly #opts: RoundRunOptions;
  readonly #startedAt: number;
  readonly #stopped = new AbortController();
  readonly #arrivals: WaitQueue<Arrival>;
  #timeUpLogged = false;
  /** When the candidate asked to end: the clock stops there. */
  #endRequestedAt: number | null = null;
  #endDelivered = false;
  #finalLogged = false;
  readonly #work: Workspace | null;
  /** When the page lost focus, if it has not come back yet. */
  #awayAt: number | null = null;
  /** Integrity notes not yet handed to the model. */
  #integrity: string[] = [];
  /** Test run summaries not yet handed to the model. */
  #tests: string[] = [];
  /** Since when the candidate holds the talk key or has an answer about to be sent; null if not. */
  #talkingSince: number | null = null;

  constructor(opts: RoundRunOptions, roundType: string, minutes: number) {
    this.#opts = opts;
    this.#startedAt = opts.clock.now();
    this.#arrivals = new WaitQueue(opts.clock);
    this.#log({ type: "round_started", roundType, minutes });
    this.#work = null;
    const work = opts.coding ?? opts.whiteboard;
    if (work) {
      const { problem, nudgeAfterMs, quietAfterMs } = work;
      const project = opts.coding?.project ? startProject(opts.coding.project) : null;
      const code = project
        ? (project.files.get(project.active) ?? "")
        : (problem.starterCode ?? "");
      this.#work = {
        kind: opts.coding ? "code" : "board",
        problem,
        nudgeAfterMs,
        code,
        language: project ? languageOfPath(project.active) : (problem.language ?? "python"),
        checkpointCode: code,
        scene: [],
        image: null,
        checkpointBoard: describeBoard([]),
        checkpoints: 0,
        checkpointAt: this.#startedAt,
        nudgedAt: this.#startedAt,
        quietAfterMs,
        spokeAt: this.#startedAt,
        talking: false,
        autocomplete: false,
        project,
      };
      this.#log({ type: "problem_set", problem });
    }
    opts.clock.sleep(opts.durationMs, this.#stopped.signal).then(
      () => this.#markTimeUp(),
      () => {},
    );
  }

  elapsedMs(): number {
    return (this.#endRequestedAt ?? this.#opts.clock.now()) - this.#startedAt;
  }

  /** True once the candidate asked to end or time ran out: only the verdict is left. */
  isEnding(): boolean {
    return this.#endRequestedAt !== null || this.isTimeUp();
  }

  remainingMs(): number {
    return Math.max(0, this.#opts.durationMs - this.elapsedMs());
  }

  remainingSeconds(): number {
    return Math.ceil(this.remainingMs() / 1000);
  }

  isTimeUp(): boolean {
    return this.remainingMs() === 0;
  }

  say(text: string, kind: SayKind): void {
    this.#log({ type: "interviewer_said", text, kind });
    this.#spoke();
  }

  submitAnswer(answer: Answer): void {
    this.#spoke();
    this.#log({ type: "answer", late: this.isTimeUp(), ...answer });
    // Words that arrive after the candidate ended the round are kept in the log, not asked about.
    if (this.#endRequestedAt === null) this.#arrivals.push({ type: "answer", ...answer });
  }

  /** The candidate ended the round: the clock stops now. Pressing End again changes nothing. */
  endByUser(): void {
    if (this.#endRequestedAt !== null) return;
    this.#endRequestedAt = this.#opts.clock.now();
    this.#stopped.abort();
    this.#log({ type: "ended_by_user" });
    this.#arrivals.push({ type: "ended_by_user" });
  }

  /** Coding rounds: what the page shows for the editor. */
  codingState(): CodingState | null {
    const c = this.#work;
    if (c?.kind !== "code") return null;
    return {
      problem: c.problem,
      code: c.code,
      language: c.language,
      checkpoints: c.checkpoints,
      sinceCheckpointMs: Math.round(this.#opts.clock.now() - c.checkpointAt),
      nudgeAfterMs: c.nudgeAfterMs,
      quietMs: c.talking ? 0 : Math.round(this.#opts.clock.now() - c.spokeAt),
      quietAfterMs: c.quietAfterMs,
      autocomplete: c.autocomplete,
      project: c.project ? projectState(c.project) : null,
    };
  }

  /** Whiteboard rounds: what the page shows for the board. */
  boardState(): BoardState | null {
    const c = this.#work;
    if (c?.kind !== "board") return null;
    return {
      problem: c.problem,
      scene: c.scene,
      checkpoints: c.checkpoints,
      sinceCheckpointMs: Math.round(this.#opts.clock.now() - c.checkpointAt),
      nudgeAfterMs: c.nudgeAfterMs,
      quietMs: c.talking ? 0 : Math.round(this.#opts.clock.now() - c.spokeAt),
      quietAfterMs: c.quietAfterMs,
    };
  }

  /** Whiteboard rounds: the board now, as text and the latest image, for `artifact_get`. */
  boardArtifact(): { board: string; elements: number; image: string | null } | null {
    const c = this.#work;
    if (c?.kind !== "board") return null;
    return { board: describeBoard(c.scene), elements: liveCount(c.scene), image: c.image };
  }

  /**
   * Coding rounds: the whole file now, numbered, for `artifact_get`. Runnable rounds: one file of
   * the project (`path`, or the one open in the editor) and the list of files.
   */
  codeArtifact(path?: string): {
    language: CodeLanguage;
    code: string;
    totalLines: number;
    file?: string;
    files?: { path: string; lines: number }[];
  } | null {
    const c = this.#work;
    if (c?.kind !== "code") return null;
    if (c.project) {
      const file = path ?? c.project.active;
      const content = c.project.files.get(file);
      if (content === undefined)
        throw new Error(
          `the project has no file "${file}"; files: ${[...c.project.files.keys()].join(", ")}`,
        );
      const lines = content === "" ? [] : content.split("\n");
      return {
        language: c.language,
        file,
        code: numbered(lines, 1),
        totalLines: lines.length,
        files: fileSizes(c.project.files),
      };
    }
    const lines = c.code === "" ? [] : c.code.split("\n");
    return { language: c.language, code: numbered(lines, 1), totalLines: lines.length };
  }

  /** The interviewer changed or extended the problem (a new requirement, part 2). */
  setProblem(problem: Problem): void {
    const c = this.#work;
    if (!c) throw new Error("this round has no problem: it is not a coding or whiteboard round");
    c.problem = problem;
    this.#log({ type: "problem_set", problem });
  }

  /** Runnable rounds: the project's latest files and the one open in the editor. */
  updateProject(files: ProjectFile[], active: string, autocomplete: boolean): void {
    if (this.isEnding()) return;
    const c = this.#requireWork("code");
    const p = requireProject(c);
    p.files = new Map(files.map((f) => [f.path, f.content]));
    p.active = p.files.has(active) ? active : (files[0]?.path ?? active);
    c.code = p.files.get(p.active) ?? "";
    this.#setAutocomplete(autocomplete);
  }

  /** Runnable rounds: the project's files now (for running tests and building the preview). */
  projectFiles(): ProjectFile[] | null {
    const p = this.#work?.project;
    return p ? [...p.files].map(([path, content]) => ({ path, content })) : null;
  }

  /** Runnable rounds: a visible test run started; false if one is already running or the round is ending. */
  startTests(): boolean {
    const p = this.#work?.project;
    if (!p || p.testing || this.isEnding()) return false;
    p.testing = true;
    return true;
  }

  /** Runnable rounds: the visible tests finished; Claude gets a one-line summary with the next listen. */
  finishTests(view: TestRunView): void {
    const p = this.#work?.project;
    if (!p) return;
    p.testing = false;
    p.lastTests = view;
    const failing = view.tests.filter((t) => !t.passed).map((t) => t.name);
    const passed = view.tests.length - failing.length;
    this.#log({ type: "tests_run", built: view.built, passed, failed: failing.length, failing });
    if (this.isEnding()) return;
    this.#tests.push(testSummary(view));
  }

  /** Runnable rounds: every test on the final project, for the log. */
  recordFinalTests(result: { built: boolean; tests: { name: string; passed: boolean }[] }): void {
    const failing = result.tests.filter((t) => !t.passed).map((t) => t.name);
    this.#log({
      type: "final_tests",
      built: result.built,
      passed: result.tests.length - failing.length,
      failed: failing.length,
      failing,
    });
  }

  /** Runnable rounds without a UI: a run of src/main.ts started; false if one is running. */
  startScript(): boolean {
    const p = this.#work?.project;
    if (!p || p.script.running || this.isEnding()) return false;
    p.script = { ...p.script, running: true };
    return true;
  }

  finishScript(result: ScriptRunView): void {
    const p = this.#work?.project;
    if (!p) return;
    p.script = { running: false, result };
    this.#log({
      type: "script_run",
      built: result.built,
      exitCode: result.exitCode,
      timedOut: result.timedOut,
    });
  }

  /** Runnable rounds: a preview build started; false if one is already running. */
  startPreview(): boolean {
    const p = this.#work?.project;
    if (!p || p.preview.building || this.isEnding()) return false;
    p.preview = { ...p.preview, building: true };
    return true;
  }

  finishPreview(result: { url: string } | { errors: ProjectState["preview"]["errors"] }): void {
    const p = this.#work?.project;
    if (!p) return;
    const built = "url" in result;
    p.preview = {
      building: false,
      url: built ? result.url : p.preview.url,
      errors: built ? [] : result.errors,
      seq: p.preview.seq + 1,
    };
    this.#log({ type: "preview_run", built });
  }

  /** The editor's latest content. Kept in memory; the log gets it at checkpoints and the end. */
  updateCode(code: string, language: CodeLanguage, autocomplete: boolean): void {
    if (this.isEnding()) return;
    const c = this.#requireWork("code");
    c.code = code;
    c.language = language;
    this.#setAutocomplete(autocomplete);
  }

  /** The board's latest scene and, now and then, a PNG of it. */
  updateBoard(scene: BoardElement[], image: string | null): void {
    if (this.isEnding()) return;
    const c = this.#requireWork("board");
    c.scene = scene;
    if (image) c.image = image;
  }

  /** The candidate explains a region of the board (or all of it, with no selection). */
  boardCheckpoint(
    answer: Answer,
    scene: BoardElement[],
    selected: string[],
    image: string | null,
  ): void {
    const c = this.#requireWork("board");
    this.#spoke();
    const ids = new Set(selected);
    const region = selected.length ? regionLabels(scene, ids) : null;
    const board = describeBoard(scene);
    if (this.isEnding()) {
      this.#log({ type: "board_checkpoint", ...answer, board, region, scene });
      return;
    }
    c.scene = scene;
    const view = this.#boardView();
    c.checkpointBoard = board;
    c.checkpoints += 1;
    c.checkpointAt = this.#opts.clock.now();
    c.nudgedAt = c.checkpointAt;
    this.#log({ type: "board_checkpoint", ...answer, board, region, scene });
    this.#arrivals.push({
      type: "checkpoint",
      ...answer,
      ...view,
      selection: region ? { region, elements: describeBoard(scene, ids) } : null,
      ...(image ? { image } : {}),
    });
  }

  /**
   * The candidate started talking, or their turn ended (the answer was sent or discarded).
   * Talking is never quiet, and the interviewer waits for it (`candidateTalking`).
   */
  setTalking(talking: boolean): void {
    if (this.isEnding()) return;
    this.#talkingSince = talking ? (this.#talkingSince ?? this.#opts.clock.now()) : null;
    const c = this.#work;
    if (!c) return;
    c.talking = talking;
    this.#spoke();
  }

  /**
   * The candidate is talking or about to send an answer, so a line from the interviewer would
   * talk over them. Ignored after CANDIDATE_TURN_MAX_MS, in case the page never said it ended.
   */
  candidateTalking(): boolean {
    return (
      this.#talkingSince !== null &&
      this.#opts.clock.now() - this.#talkingSince < CANDIDATE_TURN_MAX_MS
    );
  }

  /** The candidate explains a piece of code: the model gets the words, the lines and the diff. */
  checkpoint(
    answer: Answer,
    code: string,
    language: CodeLanguage,
    selection: LineRange | null,
    autocomplete: boolean,
    project?: { file: string; files: ProjectFile[] },
  ): void {
    const c = this.#requireWork("code");
    this.#spoke();
    this.#setAutocomplete(autocomplete);
    const where = project ? { file: project.file, files: project.files } : {};
    if (this.isEnding()) {
      this.#log({ type: "checkpoint", ...answer, code, language, selection, ...where });
      return;
    }
    if (c.project && project) {
      c.project.files = new Map(project.files.map((f) => [f.path, f.content]));
      c.project.files.set(project.file, code);
      c.project.active = project.file;
    }
    c.code = code;
    c.language = language;
    const view = this.#codeView();
    const lines = code.split("\n");
    const clipped = selection
      ? { startLine: selection.startLine, endLine: Math.min(selection.endLine, lines.length) }
      : null;
    c.checkpointCode = code;
    if (c.project) c.project.checkpointFiles = new Map(c.project.files);
    c.checkpoints += 1;
    c.checkpointAt = this.#opts.clock.now();
    c.nudgedAt = c.checkpointAt;
    this.#log({ type: "checkpoint", ...answer, code, language, selection: clipped, ...where });
    this.#arrivals.push({
      type: "checkpoint",
      ...answer,
      ...view,
      selection: clipped
        ? {
            ...(project ? { file: project.file } : {}),
            ...clipped,
            code: numbered(lines.slice(clipped.startLine - 1, clipped.endLine), clipped.startLine),
          }
        : null,
    });
  }

  /** Realistic pace: the candidate did not start answering within the window after a question. */
  noStart(afterMs: number): void {
    if (this.isEnding()) return;
    this.#log({ type: "no_start", afterMs });
    this.#arrivals.push({ type: "no_start", afterMs });
  }

  /**
   * Resolves at the earlier of something the candidate did and the round deadline (`time_up`).
   * Nothing else wakes it: the model costs nothing while the candidate thinks. Rejects if `signal`
   * aborts.
   */
  async listen(signal: AbortSignal): Promise<RoundListenResult> {
    const result: RoundListenResult = await this.#listen(signal);
    const integrity = this.#integrity;
    const tests = this.#tests;
    this.#integrity = [];
    this.#tests = [];
    return {
      ...result,
      ...(integrity.length ? { integrity } : {}),
      ...(tests.length ? { tests } : {}),
    };
  }

  /** Integrity: the page lost focus (away) or got it back. Short absences are not reported. */
  focus(away: boolean): void {
    if (this.isEnding()) return;
    const now = this.#opts.clock.now();
    if (away) {
      this.#awayAt ??= now;
      return;
    }
    if (this.#awayAt === null) return;
    const awayMs = Math.round(now - this.#awayAt);
    this.#awayAt = null;
    if (awayMs < FOCUS_LOSS_MIN_MS) return;
    this.#log({ type: "focus_lost", awayMs });
    this.#integrity.push(`left the page for ${Math.round(awayMs / 1000)} s`);
  }

  /** Integrity: something was pasted into the editor or onto the board. */
  paste(where: "code" | "board", chars: number, lines: number, startLine?: number): void {
    if (this.isEnding()) return;
    this.#log({ type: "paste", where, chars, lines, ...(startLine ? { startLine } : {}) });
    this.#integrity.push(
      where === "code"
        ? `pasted ${lines} line${lines === 1 ? "" : "s"} (${chars} characters) into the editor${startLine ? ` at line ${startLine}` : ""}`
        : `pasted ${chars} characters onto the board`,
    );
  }

  /** Integrity: single-key typing far above hand speed. */
  typingBurst(chars: number, ms: number): void {
    if (this.isEnding()) return;
    this.#log({ type: "typing_burst", chars, ms });
    this.#integrity.push(`typed ${chars} characters in ${(ms / 1000).toFixed(1)} s`);
  }

  /** Integrity: the candidate's statement, asked while the verdict is being written. */
  selfDeclare(noHelp: boolean): void {
    this.#log({ type: "self_declared", noHelp });
  }

  /** The final code or board, for rounds/<n>/artifact.*; null for rounds without one. */
  artifactFile(): { name: string; content: string } | null {
    const c = this.#work;
    if (!c) return null;
    if (c.kind === "code" && c.project) return null;
    if (c.kind === "code") return { name: `artifact.${EXTENSIONS[c.language]}`, content: c.code };
    const scene = {
      type: "excalidraw",
      version: 2,
      source: "kobayashi",
      elements: c.scene,
      appState: { viewBackgroundColor: "#EDEADC" },
    };
    return { name: "artifact.excalidraw", content: `${JSON.stringify(scene, null, 2)}\n` };
  }

  async #listen(signal: AbortSignal): Promise<RoundListenEvent> {
    // Once the candidate has ended the round, every listen says so at once: nothing else is coming.
    if (this.#endDelivered)
      return { type: "ended_by_user", remainingSeconds: this.remainingSeconds(), ...this.#final() };
    for (;;) {
      // Arrivals first, even after the deadline: a late answer is still the candidate's.
      const arrival = await this.#arrivals.next(
        signal,
        this.#endRequestedAt === null
          ? Math.max(0, Math.min(this.remainingMs(), this.#untilWorkEvent()))
          : 0,
      );
      if (arrival?.type === "ended_by_user") {
        this.#endDelivered = true;
        return {
          type: "ended_by_user",
          remainingSeconds: this.remainingSeconds(),
          ...this.#final(),
        };
      }
      if (arrival) return { ...arrival, remainingSeconds: this.remainingSeconds() };
      if (this.#endRequestedAt !== null) {
        this.#endDelivered = true;
        return {
          type: "ended_by_user",
          remainingSeconds: this.remainingSeconds(),
          ...this.#final(),
        };
      }
      if (this.isTimeUp()) break;
      const c = this.#work;
      if (!c) continue;
      const now = this.#opts.clock.now();
      if (now >= c.nudgedAt + c.nudgeAfterMs) {
        c.nudgedAt = now;
        const sinceCheckpointMs = Math.round(now - c.checkpointAt);
        this.#log({ type: "nudge_due", sinceCheckpointMs });
        return {
          type: "nudge_due",
          minutesSinceCheckpoint: Math.round(sinceCheckpointMs / 60_000),
          remainingSeconds: this.remainingSeconds(),
          ...this.#view(),
        };
      }
      if (!c.talking && now >= c.spokeAt + c.quietAfterMs) {
        const quietMs = Math.round(now - c.spokeAt);
        c.spokeAt = now;
        this.#log({ type: "quiet", quietMs });
        return {
          type: "quiet",
          quietMinutes: Math.round(quietMs / 60_000),
          remainingSeconds: this.remainingSeconds(),
          ...this.#view(),
        };
      }
      // Woken early (the candidate started talking moved the quiet deadline): wait again.
    }
    this.#markTimeUp();
    return { type: "time_up", remainingSeconds: 0, ...this.#final() };
  }

  /** Coding rounds: time until the next nudge or quiet report; Infinity otherwise. */
  #untilWorkEvent(): number {
    const c = this.#work;
    if (!c) return Number.POSITIVE_INFINITY;
    const now = this.#opts.clock.now();
    const nudge = c.nudgedAt + c.nudgeAfterMs - now;
    const quiet = c.talking ? Number.POSITIVE_INFINITY : c.spokeAt + c.quietAfterMs - now;
    return Math.min(nudge, quiet);
  }

  #spoke(): void {
    if (this.#work) this.#work.spokeAt = this.#opts.clock.now();
  }

  #setAutocomplete(on: boolean): void {
    const c = this.#requireWork("code");
    if (c.autocomplete === on) return;
    c.autocomplete = on;
    this.#log({ type: "autocomplete", on });
  }

  #requireWork(kind: Workspace["kind"]): Workspace {
    if (this.#work?.kind !== kind)
      throw new Error(`this is not a ${kind === "code" ? "coding" : "whiteboard"} round`);
    return this.#work;
  }

  #view(): WorkView {
    return this.#work?.kind === "board" ? this.#boardView() : this.#codeView();
  }

  #boardView(): BoardView {
    const c = this.#requireWork("board");
    return {
      board: describeBoard(c.scene),
      diffSinceCheckpoint: lineDiff(c.checkpointBoard, describeBoard(c.scene)),
      elements: liveCount(c.scene),
    };
  }

  #codeView(): CodeView {
    const c = this.#requireWork("code");
    if (c.project) {
      const files = fileSizes(c.project.files);
      return {
        language: c.language,
        diffSinceCheckpoint: projectDiff(c.project.checkpointFiles, c.project.files),
        totalLines: files.reduce((sum, f) => sum + f.lines, 0),
        autocomplete: c.autocomplete,
        files,
      };
    }
    return {
      language: c.language,
      diffSinceCheckpoint: lineDiff(c.checkpointCode, c.code),
      totalLines: c.code === "" ? 0 : c.code.split("\n").length,
      autocomplete: c.autocomplete,
    };
  }

  /** Coding rounds: the final code, logged once, for the model's final review. */
  #final(): { finalCode?: FinalCode; finalBoard?: FinalBoard; finalProject?: FinalProject } {
    const c = this.#work;
    if (!c) return {};
    if (c.kind === "board") {
      const board = describeBoard(c.scene);
      if (!this.#finalLogged) {
        this.#finalLogged = true;
        this.#log({ type: "final_board", board, scene: c.scene });
      }
      return {
        finalBoard: {
          board,
          diffSinceCheckpoint: lineDiff(c.checkpointBoard, board),
          ...(c.image ? { image: c.image } : {}),
        },
      };
    }
    if (c.project) {
      const files = [...c.project.files].map(([path, content]) => ({ path, content }));
      if (!this.#finalLogged) {
        this.#finalLogged = true;
        this.#log({ type: "final_project", files, autocomplete: c.autocomplete });
      }
      return {
        finalProject: {
          files: files.map((f) => ({ path: f.path, code: numbered(f.content.split("\n"), 1) })),
          diffSinceCheckpoint: projectDiff(c.project.checkpointFiles, c.project.files),
          autocomplete: c.autocomplete,
        },
      };
    }
    if (!this.#finalLogged) {
      this.#finalLogged = true;
      this.#log({
        type: "final_code",
        code: c.code,
        language: c.language,
        autocomplete: c.autocomplete,
      });
    }
    return {
      finalCode: {
        language: c.language,
        code: numbered(c.code.split("\n"), 1),
        diffSinceCheckpoint: lineDiff(c.checkpointCode, c.code),
        autocomplete: c.autocomplete,
      },
    };
  }

  /** Records the end and stops the timer. */
  end(verdict: string, endedBy: string): void {
    this.#log({ type: "round_ended", verdict, endedBy });
    this.#stopped.abort();
  }

  #markTimeUp(): void {
    if (this.#timeUpLogged) return;
    this.#timeUpLogged = true;
    this.#log({ type: "time_up" });
  }

  #log(event: RoundEventInput): void {
    this.#opts.log(event, Math.round(this.elapsedMs()));
  }
}

/** Code with line numbers ("12| ..."), so the model points at the lines the candidate sees. */
function numbered(lines: string[], first: number): string {
  const width = String(first + lines.length - 1).length;
  return lines.map((line, i) => `${String(first + i).padStart(width)}| ${line}`).join("\n");
}

/** Longer than any one spoken answer: a turn still open after this was left open by mistake. */
const CANDIDATE_TURN_MAX_MS = 3 * 60_000;

const liveCount = (scene: BoardElement[]) => scene.filter((e) => !e.isDeleted).length;

function startProject(project: NonNullable<WorkOptions["project"]>): ProjectWork {
  const files = new Map(project.files.map((f) => [f.path, f.content]));
  return {
    stack: project.stack,
    files,
    checkpointFiles: new Map(files),
    // The problem's own file: App.tsx in React, otherwise the first file that is not the entry.
    active: files.has("src/App.tsx")
      ? "src/App.tsx"
      : ((project.files.find((f) => f.path !== STACKS[project.stack].entry) ?? project.files[0])
          ?.path ?? STACKS[project.stack].entry),
    visibleTests: project.visibleTests,
    testing: false,
    lastTests: null,
    script: { running: false, result: null },
    preview: { building: false, url: null, errors: [], seq: 0 },
  };
}

function projectState(p: ProjectWork): ProjectState {
  return {
    stack: p.stack,
    files: [...p.files].map(([path, content]) => ({ path, content })),
    active: p.active,
    visibleTests: p.visibleTests,
    testing: p.testing,
    lastTests: p.lastTests,
    runs: STACKS[p.stack].run,
    entry: STACKS[p.stack].entry,
    script: p.script,
    preview: p.preview,
  };
}

function requireProject(c: Workspace): ProjectWork {
  if (!c.project) throw new Error("this coding round has no runnable project");
  return c.project;
}

function fileSizes(files: Map<string, string>): { path: string; lines: number }[] {
  return [...files]
    .map(([path, content]) => ({ path, lines: content === "" ? 0 : content.split("\n").length }))
    .sort((a, b) => a.path.localeCompare(b.path));
}

/** One line for Claude: how the candidate's own test run went. */
function testSummary(view: TestRunView): string {
  if (!view.built) {
    const first = view.buildErrors[0];
    const where = first?.file ? `${first.file}${first.line ? `:${first.line}` : ""}: ` : "";
    return `ran the visible tests: the project does not build (${where}${first?.text ?? "build failed"})`;
  }
  if (view.timedOut) return "ran the visible tests: they did not finish within the time limit";
  const failing = view.tests.filter((t) => !t.passed);
  const passing = view.tests.length - failing.length;
  const names = failing.map((t) => `"${t.name}"`).join(", ");
  return `ran the visible tests: ${passing} of ${view.tests.length} passing${failing.length ? `; failing: ${names}` : ""}`;
}

/** File extensions for rounds/<n>/artifact.* */
const EXTENSIONS: Record<CodeLanguage, string> = {
  python: "py",
  typescript: "ts",
  javascript: "js",
  java: "java",
  go: "go",
  cpp: "cpp",
  csharp: "cs",
  rust: "rs",
  kotlin: "kt",
  swift: "swift",
  ruby: "rb",
  php: "php",
};
