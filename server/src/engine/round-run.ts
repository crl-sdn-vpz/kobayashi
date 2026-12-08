import type {
  Alternative,
  CodeLanguage,
  CodingState,
  LineRange,
  Problem,
  SayKind,
} from "@kobayashi/protocol";
import type { Clock } from "./clock.ts";
import { lineDiff } from "./line-diff.ts";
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
    } & Answer)
  | { type: "nudge_due"; sinceCheckpointMs: number }
  | { type: "quiet"; quietMs: number }
  | { type: "autocomplete"; on: boolean }
  | { type: "final_code"; code: string; language: CodeLanguage; autocomplete: boolean };

/** Coding rounds: what the model gets with a checkpoint or a nudge. */
export interface CodeView {
  language: CodeLanguage;
  /** Unified diff since the last checkpoint (or the starter code); empty if nothing changed. */
  diffSinceCheckpoint: string;
  totalLines: number;
  /** The candidate turned on autocomplete in the editor: reported, never penalised. */
  autocomplete: boolean;
}

/** Coding rounds: the code as it stands when the round ends, for the final review. */
export interface FinalCode {
  language: CodeLanguage;
  code: string;
  diffSinceCheckpoint: string;
  autocomplete: boolean;
}

/** What `listen` returns to the model during a round. */
export type RoundListenResult =
  | ({ type: "answer"; remainingSeconds: number } & Answer)
  | { type: "ended_by_user"; remainingSeconds: number; finalCode?: FinalCode }
  | { type: "no_start"; afterMs: number; remainingSeconds: number }
  | ({
      type: "checkpoint";
      remainingSeconds: number;
      selection: (LineRange & { code: string }) | null;
    } & Answer &
      CodeView)
  | ({ type: "nudge_due"; minutesSinceCheckpoint: number; remainingSeconds: number } & CodeView)
  | ({ type: "quiet"; quietMinutes: number; remainingSeconds: number } & CodeView)
  | { type: "time_up"; remainingSeconds: 0; finalCode?: FinalCode };

type Arrival =
  | ({ type: "answer" } & Answer)
  | { type: "ended_by_user" }
  | { type: "no_start"; afterMs: number }
  | ({
      type: "checkpoint";
      selection: (LineRange & { code: string }) | null;
    } & Answer &
      CodeView);

export interface RoundRunOptions {
  clock: Clock;
  durationMs: number;
  /** Appends one event to the round's log; called synchronously, in order. */
  log: (event: RoundEventInput, elapsedMs: number) => void;
  /**
   * Coding rounds: the problem; how long without a checkpoint before `nudge_due`; how long
   * without anyone speaking (typing does not count) before `quiet`.
   */
  coding?: { problem: Problem; nudgeAfterMs: number; quietAfterMs: number };
}

interface CodingRun {
  problem: Problem;
  nudgeAfterMs: number;
  code: string;
  language: CodeLanguage;
  /** The code at the last checkpoint: diffs are taken against it. */
  checkpointCode: string;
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
  readonly #coding: CodingRun | null;

  constructor(opts: RoundRunOptions, roundType: string, minutes: number) {
    this.#opts = opts;
    this.#startedAt = opts.clock.now();
    this.#arrivals = new WaitQueue(opts.clock);
    this.#log({ type: "round_started", roundType, minutes });
    this.#coding = null;
    if (opts.coding) {
      const { problem, nudgeAfterMs, quietAfterMs } = opts.coding;
      const code = problem.starterCode ?? "";
      this.#coding = {
        problem,
        nudgeAfterMs,
        code,
        language: problem.language,
        checkpointCode: code,
        checkpoints: 0,
        checkpointAt: this.#startedAt,
        nudgedAt: this.#startedAt,
        quietAfterMs,
        spokeAt: this.#startedAt,
        talking: false,
        autocomplete: false,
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
    const c = this.#coding;
    if (!c) return null;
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
    };
  }

  /** Coding rounds: the whole file now, numbered, for `artifact_get`. */
  codeArtifact(): { language: CodeLanguage; code: string; totalLines: number } | null {
    const c = this.#coding;
    if (!c) return null;
    const lines = c.code === "" ? [] : c.code.split("\n");
    return { language: c.language, code: numbered(lines, 1), totalLines: lines.length };
  }

  /** The interviewer changed or extended the problem (a new requirement, part 2). */
  setProblem(problem: Problem): void {
    const c = this.#requireCoding();
    c.problem = problem;
    this.#log({ type: "problem_set", problem });
  }

  /** The editor's latest content. Kept in memory; the log gets it at checkpoints and the end. */
  updateCode(code: string, language: CodeLanguage, autocomplete: boolean): void {
    if (this.isEnding()) return;
    const c = this.#requireCoding();
    c.code = code;
    c.language = language;
    this.#setAutocomplete(autocomplete);
  }

  /** The candidate pressed or released the talk key: talking is never quiet. */
  setTalking(talking: boolean): void {
    const c = this.#coding;
    if (!c || this.isEnding()) return;
    c.talking = talking;
    this.#spoke();
  }

  /** The candidate explains a piece of code: the model gets the words, the lines and the diff. */
  checkpoint(
    answer: Answer,
    code: string,
    language: CodeLanguage,
    selection: LineRange | null,
    autocomplete: boolean,
  ): void {
    const c = this.#requireCoding();
    this.#spoke();
    this.#setAutocomplete(autocomplete);
    if (this.isEnding()) {
      this.#log({ type: "checkpoint", ...answer, code, language, selection });
      return;
    }
    c.code = code;
    c.language = language;
    const view = this.#codeView();
    const lines = code.split("\n");
    const clipped = selection
      ? { startLine: selection.startLine, endLine: Math.min(selection.endLine, lines.length) }
      : null;
    c.checkpointCode = code;
    c.checkpoints += 1;
    c.checkpointAt = this.#opts.clock.now();
    c.nudgedAt = c.checkpointAt;
    this.#log({ type: "checkpoint", ...answer, code, language, selection: clipped });
    this.#arrivals.push({
      type: "checkpoint",
      ...answer,
      ...view,
      selection: clipped
        ? {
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
    // Once the candidate has ended the round, every listen says so at once: nothing else is coming.
    if (this.#endDelivered)
      return { type: "ended_by_user", remainingSeconds: this.remainingSeconds(), ...this.#final() };
    for (;;) {
      // Arrivals first, even after the deadline: a late answer is still the candidate's.
      const arrival = await this.#arrivals.next(
        signal,
        this.#endRequestedAt === null
          ? Math.max(0, Math.min(this.remainingMs(), this.#untilCodingEvent()))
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
      const c = this.#coding;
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
          ...this.#codeView(),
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
          ...this.#codeView(),
        };
      }
      // Woken early (the candidate started talking moved the quiet deadline): wait again.
    }
    this.#markTimeUp();
    return { type: "time_up", remainingSeconds: 0, ...this.#final() };
  }

  /** Coding rounds: time until the next nudge or quiet report; Infinity otherwise. */
  #untilCodingEvent(): number {
    const c = this.#coding;
    if (!c) return Number.POSITIVE_INFINITY;
    const now = this.#opts.clock.now();
    const nudge = c.nudgedAt + c.nudgeAfterMs - now;
    const quiet = c.talking ? Number.POSITIVE_INFINITY : c.spokeAt + c.quietAfterMs - now;
    return Math.min(nudge, quiet);
  }

  #spoke(): void {
    if (this.#coding) this.#coding.spokeAt = this.#opts.clock.now();
  }

  #setAutocomplete(on: boolean): void {
    const c = this.#requireCoding();
    if (c.autocomplete === on) return;
    c.autocomplete = on;
    this.#log({ type: "autocomplete", on });
  }

  #requireCoding(): CodingRun {
    if (!this.#coding) throw new Error("this is not a coding round");
    return this.#coding;
  }

  #codeView(): CodeView {
    const c = this.#requireCoding();
    return {
      language: c.language,
      diffSinceCheckpoint: lineDiff(c.checkpointCode, c.code),
      totalLines: c.code === "" ? 0 : c.code.split("\n").length,
      autocomplete: c.autocomplete,
    };
  }

  /** Coding rounds: the final code, logged once, for the model's final review. */
  #final(): { finalCode?: FinalCode } {
    const c = this.#coding;
    if (!c) return {};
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
