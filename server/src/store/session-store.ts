import { randomBytes } from "node:crypto";
import {
  appendFileSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import {
  type Briefing,
  briefingSchema,
  type Challenge,
  type ChallengeStack,
  type Plan,
  type Prep,
  planSchema,
  prepSchema,
  RESOURCE_EXTENSIONS,
  RESOURCE_MAX_BYTES,
  SESSION_ID,
  type Session,
  WARMUP_MAX_MINUTES,
  type StoredEvent,
  sessionSchema,
  storedEventSchema,
  type VerdictFile,
} from "@kobayashi/protocol";
import { challengeExample, readChallenge, writeChallenge } from "../challenge/folder.ts";
import { KobayashiError } from "../errors.ts";

export type RoundState = "not_started" | "started" | "done";

export interface Source {
  title?: string | undefined;
  url: string;
}

const ID_ATTEMPTS = 20;

/**
 * Plain-file storage under `<home>/sessions/<id>/` (KICKOFF.md "Session files").
 * `rounds/<n>/events.jsonl` is append-only and is the source of truth for a round.
 */
export class SessionStore {
  readonly #sessionsDir: string;
  readonly #now: () => Date;
  readonly #suffix: () => string;

  constructor(
    home: string,
    now: () => Date = () => new Date(),
    suffix: () => string = () => randomBytes(2).toString("hex"),
  ) {
    this.#sessionsDir = join(home, "sessions");
    this.#now = now;
    this.#suffix = suffix;
  }

  /**
   * Creates a session. With `copiedFrom`, it records the original, keeps its uploaded study
   * material and, when the company is the same, reuses its research so Claude does not search again.
   */
  create(briefing: Briefing, copiedFrom: string | null = null): Session {
    const original = copiedFrom ? this.session(copiedFrom) : null;
    const created = this.#now();
    const slug = slugify(briefing.company ?? briefing.role);
    const id = this.#claimId(`${created.toISOString().slice(0, 10)}-${slug}`);
    const session: Session = {
      id,
      role: briefing.role,
      seniority: briefing.seniority,
      company: briefing.company ?? null,
      created: created.toISOString(),
      status: "briefed",
      copiedFrom,
      repeatQuestions: false,
      archived: false,
    };
    const dir = this.#dir(id);
    mkdirSync(join(dir, "resources"));
    writeJson(join(dir, "session.json"), session);
    writeFileSync(join(dir, "briefing.md"), renderBriefing(briefing));
    writeJson(join(dir, "briefing.json"), briefing);
    if (briefing.links?.length)
      writeFileSync(join(dir, "resources", "links.md"), renderLinks("Links", briefing.links));
    const research = original ? this.readText(original.id, "research.md") : null;
    if (original && research !== null && original.company === session.company) {
      writeFileSync(join(dir, "research.md"), research);
    }
    if (original) {
      for (const name of this.resources(original.id))
        copyFileSync(this.resourcePath(original.id, name), join(dir, "resources", name));
    }
    return session;
  }

  list(): Session[] {
    if (!existsSync(this.#sessionsDir)) return [];
    return readdirSync(this.#sessionsDir)
      .filter(
        (name) =>
          SESSION_ID.test(name) && existsSync(join(this.#sessionsDir, name, "session.json")),
      )
      .map((name) => this.session(name))
      .sort((a, b) => b.created.localeCompare(a.created));
  }

  session(id: string): Session {
    const file = join(this.#dir(id), "session.json");
    if (!existsSync(file))
      throw new KobayashiError(`no session "${id}"; call session_list to see sessions`);
    return sessionSchema.parse(JSON.parse(readFileSync(file, "utf8")));
  }

  setStatus(id: string, status: Session["status"]): void {
    writeJson(join(this.#dir(id), "session.json"), { ...this.session(id), status });
  }

  setArchived(id: string, archived: boolean): void {
    writeJson(join(this.#dir(id), "session.json"), { ...this.session(id), archived });
  }

  /**
   * Practise again: a new session with the same briefing, research and accepted plan, and no rounds
   * run. No model work is needed to create it.
   */
  practiceCopy(id: string, repeatQuestions: boolean): Session {
    const briefing = this.briefing(id);
    const plan = this.plan(id);
    if (!briefing || !plan) throw new KobayashiError(`session ${id} has no plan to practise again`);
    const copy = this.create(briefing, id);
    const session = { ...copy, repeatQuestions };
    writeJson(join(this.#dir(copy.id), "session.json"), session);
    this.savePlan(copy.id, { ...plan, status: "accepted" });
    if (repeatQuestions)
      plan.rounds.forEach((_, i) => {
        const from = join(this.roundDir(id, i + 1), "challenge");
        if (existsSync(from))
          cpSync(from, join(this.roundDir(copy.id, i + 1), "challenge"), { recursive: true });
      });
    return this.session(copy.id);
  }

  /**
   * The main questions asked in this round in the closest earlier session it was copied from that
   * ran the round (latest attempt), in order; empty if none did.
   */
  previousQuestions(id: string, round: number): string[] {
    for (let from = this.session(id).copiedFrom; from; from = this.session(from).copiedFrom) {
      const events = this.events(from, round);
      const attempt = events.slice(events.findLastIndex((e) => e.type === "round_started"));
      const questions = attempt
        .filter((e) => e.type === "interviewer_said" && e.kind === "question")
        .map((e) => String(e.text));
      if (questions.length > 0) return questions;
    }
    return [];
  }

  /** Saves uploaded study material in resources/; the name is already validated. */
  saveResource(id: string, name: string, data: Buffer): string {
    if (data.length > RESOURCE_MAX_BYTES)
      throw new KobayashiError(`${name} is over ${RESOURCE_MAX_BYTES / 1024 / 1024} MB`);
    const dir = join(this.#dir(id), "resources");
    mkdirSync(dir, { recursive: true });
    const path = join(dir, name);
    writeFileSync(path, data);
    return path;
  }

  /** Uploaded study material (not links.md), by file name. */
  resources(id: string): string[] {
    const dir = join(this.#dir(id), "resources");
    if (!existsSync(dir)) return [];
    return readdirSync(dir)
      .filter(
        (n) => n !== "links.md" && RESOURCE_EXTENSIONS.some((e) => n.toLowerCase().endsWith(e)),
      )
      .sort();
  }

  resourcePath(id: string, name: string): string {
    return join(this.#dir(id), "resources", name);
  }

  savePrep(id: string, round: number, prep: Prep): string {
    if (!this.plan(id)?.rounds[round - 1])
      throw new KobayashiError(`session ${id} has no planned round ${round}`);
    const dir = this.roundDir(id, round);
    mkdirSync(dir, { recursive: true });
    const path = join(dir, "prep.json");
    writeJson(path, prep);
    return path;
  }

  prep(id: string, round: number): Prep | null {
    const path = join(this.roundDir(id, round), "prep.json");
    return existsSync(path) ? prepSchema.parse(JSON.parse(readFileSync(path, "utf8"))) : null;
  }

  /**
   * rounds/<n>/challenge/: the runnable problem for a coding round, saved once it passed the
   * server's checks; `example` names the built-in example used as the fallback.
   */
  saveChallenge(id: string, round: number, challenge: Challenge, example?: string): string {
    const dir = join(this.roundDir(id, round), "challenge");
    writeChallenge(dir, challenge, example);
    return dir;
  }

  challenge(id: string, round: number): Challenge | null {
    const dir = join(this.roundDir(id, round), "challenge");
    return existsSync(join(dir, "challenge.json")) ? readChallenge(dir) : null;
  }

  /** ready: Claude's problem passed the checks; example: the fallback; null: none saved yet. */
  challengeStatus(id: string, round: number): "ready" | "example" | null {
    const dir = join(this.roundDir(id, round), "challenge");
    if (!existsSync(join(dir, "challenge.json"))) return null;
    return challengeExample(dir) ? "example" : "ready";
  }

  /** Each challenge_save check, so the number of failed attempts survives a restart. */
  recordChallengeCheck(
    id: string,
    round: number,
    check: { ok: boolean; failures: string[] },
  ): void {
    const dir = this.roundDir(id, round);
    mkdirSync(dir, { recursive: true });
    const line = { t: this.#now().toISOString(), ...check };
    appendFileSync(join(dir, "challenge-checks.jsonl"), `${JSON.stringify(line)}\n`);
  }

  failedChallengeChecks(id: string, round: number): number {
    const path = join(this.roundDir(id, round), "challenge-checks.jsonl");
    if (!existsSync(path)) return 0;
    return readFileSync(path, "utf8")
      .split("\n")
      .filter(Boolean)
      .filter((line) => !(JSON.parse(line) as { ok: boolean }).ok).length;
  }

  /** rounds/<n>/workspace/: a runnable round's final project (its artifact). */
  saveWorkspace(id: string, round: number, files: { path: string; content: string }[]): string {
    const dir = join(this.roundDir(id, round), "workspace");
    for (const f of files) {
      const path = join(dir, f.path);
      mkdirSync(join(path, ".."), { recursive: true });
      writeFileSync(path, f.content);
    }
    return dir;
  }

  /** rounds/<n>/artifact.*: the final code or board. */
  saveArtifact(id: string, round: number, name: string, content: string): string {
    const dir = this.roundDir(id, round);
    mkdirSync(dir, { recursive: true });
    const path = join(dir, name);
    writeFileSync(path, content);
    return path;
  }

  /**
   * Titles of the problems this round used in the sessions this one was copied from, latest
   * first, without repeats: a retry with a new problem avoids them.
   */
  previousProblems(id: string, round: number): string[] {
    const titles: string[] = [];
    for (let from = this.session(id).copiedFrom; from; from = this.session(from).copiedFrom) {
      for (const e of this.events(from, round).reverse()) {
        const title = e.type === "problem_set" ? (e.problem as { title?: unknown })?.title : null;
        if (typeof title === "string" && !titles.includes(title)) titles.push(title);
      }
    }
    return titles;
  }

  /** The briefing as submitted; null for sessions from before briefing.json existed. */
  briefing(id: string): Briefing | null {
    const path = join(this.#dir(id), "briefing.json");
    return existsSync(path) ? briefingSchema.parse(JSON.parse(readFileSync(path, "utf8"))) : null;
  }

  readText(id: string, file: "briefing.md" | "research.md"): string | null {
    const path = join(this.#dir(id), file);
    return existsSync(path) ? readFileSync(path, "utf8") : null;
  }

  saveResearch(id: string, findings: string, sources: Source[]): string {
    this.session(id);
    const path = join(this.#dir(id), "research.md");
    writeFileSync(path, `${findings.trim()}\n\n${renderLinks("Sources", sources)}`);
    return path;
  }

  plan(id: string): Plan | null {
    const path = join(this.#dir(id), "plan.json");
    return existsSync(path) ? planSchema.parse(JSON.parse(readFileSync(path, "utf8"))) : null;
  }

  savePlan(id: string, plan: Plan): string {
    this.session(id);
    const started = this.roundStates(id).findIndex((s) => s !== "not_started");
    if (started >= 0)
      throw new KobayashiError(`the plan is locked: round ${started + 1} has already started`);
    const path = join(this.#dir(id), "plan.json");
    writeJson(path, plan);
    this.setStatus(id, plan.status === "accepted" ? "planned" : "briefed");
    return path;
  }

  /** The user accepted the proposed plan. */
  acceptPlan(id: string): void {
    const plan = this.plan(id);
    if (!plan) throw new KobayashiError(`session ${id} has no plan yet`);
    if (plan.status === "accepted") return;
    writeJson(join(this.#dir(id), "plan.json"), { ...plan, status: "accepted" });
    this.setStatus(id, "planned");
  }

  /**
   * The user chose to run this stack's rounds without its kit (docs/adr/0009): rounds not started
   * yet lose their `stack` and become plain coding rounds. Returns their numbers.
   */
  dropStack(id: string, stack: ChallengeStack): number[] {
    const plan = this.plan(id);
    if (!plan) throw new KobayashiError(`session ${id} has no plan yet`);
    const states = this.roundStates(id);
    const dropped: number[] = [];
    const rounds = plan.rounds.map((round, i) => {
      if (round.stack !== stack || states[i] !== "not_started") return round;
      dropped.push(i + 1);
      const { stack: _dropped, ...rest } = round;
      return rest;
    });
    writeJson(join(this.#dir(id), "plan.json"), { ...plan, rounds });
    return dropped;
  }

  /** State of each planned round, in plan order. */
  roundStates(id: string): RoundState[] {
    const plan = this.plan(id);
    if (!plan) return [];
    return plan.rounds.map((_, i) => {
      const dir = this.roundDir(id, i + 1);
      if (existsSync(join(dir, "verdict.json"))) return "done";
      return existsSync(join(dir, "events.jsonl")) ? "started" : "not_started";
    });
  }

  roundDir(id: string, round: number): string {
    return join(this.#dir(id), "rounds", String(round));
  }

  appendEvent(
    id: string,
    round: number,
    event: { type: string; elapsedMs: number; [key: string]: unknown },
  ): StoredEvent {
    const dir = this.roundDir(id, round);
    mkdirSync(dir, { recursive: true });
    const stored = {
      seq: this.events(id, round).length + 1,
      t: this.#now().toISOString(),
      ...event,
    };
    appendFileSync(join(dir, "events.jsonl"), `${JSON.stringify(stored)}\n`);
    return stored;
  }

  events(id: string, round: number): StoredEvent[] {
    const path = join(this.roundDir(id, round), "events.jsonl");
    if (!existsSync(path)) return [];
    return readFileSync(path, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => storedEventSchema.parse(JSON.parse(line)));
  }

  verdict(id: string, round: number): VerdictFile | null {
    const path = join(this.roundDir(id, round), "verdict.json");
    return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as VerdictFile) : null;
  }

  saveVerdict(id: string, round: number, verdict: VerdictFile): string {
    const path = join(this.roundDir(id, round), "verdict.json");
    if (existsSync(path)) throw new KobayashiError(`round ${round} already has a verdict`);
    writeJson(path, verdict);
    return path;
  }

  /**
   * A new session id: the prefix and a random suffix, with its folder created here. Creating the
   * folder fails if it exists, so two sessions never share one; a taken id gets a new suffix.
   */
  #claimId(prefix: string): string {
    mkdirSync(this.#sessionsDir, { recursive: true });
    for (let attempt = 0; attempt < ID_ATTEMPTS; attempt++) {
      const id = `${prefix}-${this.#suffix()}`;
      try {
        mkdirSync(this.#dir(id));
        return id;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      }
    }
    throw new Error(`no free session id for ${prefix} after ${ID_ATTEMPTS} attempts`);
  }

  #dir(id: string): string {
    if (!SESSION_ID.test(id)) throw new KobayashiError(`"${id}" is not a Kobayashi session id`);
    return join(this.#sessionsDir, id);
  }
}

function slugify(text: string): string {
  const slug = text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return slug || "session";
}

function writeJson(path: string, data: unknown): void {
  writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`);
}

function renderLinks(heading: string, links: Source[]): string {
  const lines = links.map((l) => `- ${l.title ? `[${l.title}](${l.url})` : l.url}`);
  return `## ${heading}\n\n${lines.length ? lines.join("\n") : "- none"}\n`;
}

function renderBriefing(b: Briefing): string {
  const parts = [
    "# Briefing",
    "",
    `ROLE: ${b.role}`,
    `SENIORITY: ${b.seniority}`,
    `COMPANY: ${b.company ?? "none"}`,
  ];
  if (b.warmup)
    parts.push(`FORMAT: quick warm-up, one round of at most ${WARMUP_MAX_MINUTES} minutes`);
  if (b.jobDescription) parts.push("", "## Job description", "", b.jobDescription.trim());
  if (b.topics?.length) parts.push("", "## Topics", "", ...b.topics.map((t) => `- ${t}`));
  if (b.knownQuestions?.length)
    parts.push("", "## Known questions", "", ...b.knownQuestions.map((q) => `- ${q}`));
  if (b.notes) parts.push("", "## Notes", "", b.notes.trim());
  if (b.links?.length) parts.push("", "Links saved in resources/links.md.");
  return `${parts.join("\n")}\n`;
}
