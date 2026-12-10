import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import type { ChallengeStack, KitView } from "@kobayashi/protocol";
import { CHALLENGE_STACKS } from "@kobayashi/protocol";
import { KobayashiError } from "../errors.ts";

/**
 * The packages a challenge kit runs with (docs/adr/0004). A clone set up with `just setup` has
 * them beside the kits. An installed plugin has none: the user installs each stack's kit once,
 * from the page, into the sessions folder (docs/adr/0009). Nothing is downloaded without that click.
 */

/** Node kits run with the shared runner, so they need its packages too. */
const SHARED = "shared";
/** Written while a kit installs; a kit with it left behind is treated as not installed. */
const INSTALLING = ".kobayashi-installing";
/** Left out of the content hash and the copy: what installing creates. */
const BUILT = new Set(["node_modules", ".venv", "__pycache__", INSTALLING]);

interface KitFile {
  runner?: string;
  requires?: string;
  approxMb?: number;
}

/** Runs one install command in a kit folder; rejects with what it printed if it fails. */
export type KitInstaller = (command: string, args: string[], cwd: string) => Promise<void>;

interface KitsOptions {
  /** The kits as shipped: the repo's kits/ folder. */
  bundledDir: string;
  /** The sessions folder (KOBAYASHI_HOME); installed kits go under kits/ in it. */
  home: string;
  /** Tests replace npm and uv. */
  installer?: KitInstaller;
}

export class Kits {
  /** Where ready kits are read from: the shipped folder after `just setup`, otherwise the home. */
  readonly root: string;
  readonly #bundledDir: string;
  readonly #installer: KitInstaller;
  readonly #states = new Map<
    ChallengeStack,
    { state: "installing" } | { state: "failed"; error: string }
  >();

  constructor({ bundledDir, home, installer = runInstaller }: KitsOptions) {
    this.#bundledDir = bundledDir;
    this.#installer = installer;
    // A clone set up with `just setup` runs its kits in place; it never copies them.
    this.root = isReady(bundledDir, SHARED)
      ? bundledDir
      : join(home, "kits", contentHash(bundledDir));
  }

  /** Why a stack's problems cannot run yet, or null if they can. */
  missing(stack: ChallengeStack): string | null {
    return stackMissing(this.root, stack);
  }

  view(): KitView[] {
    return CHALLENGE_STACKS.map((stack) => {
      const approxMb = readKitFile(this.#bundledDir, stack).approxMb ?? 0;
      if (this.#ready(stack)) return { stack, state: "ready", approxMb };
      const current = this.#states.get(stack);
      if (current) return { stack, approxMb, ...current };
      return { stack, state: "missing", approxMb };
    });
  }

  /**
   * Installs a stack's kit, with the exact versions its lockfile pins and no install scripts.
   * Resolves when it is ready; rejects, and keeps the error for the page, if it fails.
   */
  async install(stack: ChallengeStack): Promise<void> {
    if (this.#ready(stack)) return;
    if (this.#states.get(stack)?.state === "installing") {
      throw new KobayashiError(`the ${stack} kit is already installing`);
    }
    this.#states.set(stack, { state: "installing" });
    try {
      for (const kit of kitsFor(stack)) {
        if (!isReady(this.root, kit)) await this.#installKit(kit);
        if (!isReady(this.root, kit))
          throw new KobayashiError(`the ${kit} kit is incomplete after installing it`);
      }
      this.#states.delete(stack);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.#states.set(stack, { state: "failed", error: message });
      throw error;
    }
  }

  #ready(stack: ChallengeStack): boolean {
    return kitsFor(stack).every((kit) => isReady(this.root, kit));
  }

  async #installKit(kit: string): Promise<void> {
    const dir = join(this.root, kit);
    if (this.root === this.#bundledDir && kit !== "python") {
      // A clone's Node kits come from pnpm; npm would replace its links.
      throw new KobayashiError(`the ${kit} kit is not set up: run \`just setup\` in Kobayashi`);
    }
    if (this.root !== this.#bundledDir) {
      rmSync(dir, { recursive: true, force: true });
      cpSync(join(this.#bundledDir, kit), dir, {
        recursive: true,
        filter: (from) => !BUILT.has(from.split(/[/\\]/).pop() ?? ""),
      });
    }
    writeFileSync(join(dir, INSTALLING), "");
    if (existsSync(join(dir, "pyproject.toml"))) {
      await this.#installer("uv", ["sync", "--locked", "--project", dir], dir);
    } else if (existsSync(join(dir, "package-lock.json"))) {
      await this.#installer("npm", ["ci", "--ignore-scripts", "--no-audit", "--no-fund"], dir);
    }
    rmSync(join(dir, INSTALLING));
  }
}

/** Why a stack's problems cannot run with the kits in `kitsDir`, or null if they can. */
export function stackMissing(kitsDir: string, stack: ChallengeStack): string | null {
  return kitsFor(stack).every((kit) => isReady(kitsDir, kit))
    ? null
    : `the ${stack} kit is not installed`;
}

/** The kit folders a stack runs with. */
function kitsFor(stack: ChallengeStack): string[] {
  return stack === "python" ? [stack] : [SHARED, stack];
}

function readKitFile(kitsDir: string, kit: string): KitFile {
  return JSON.parse(readFileSync(join(kitsDir, kit, "kit.json"), "utf8")) as KitFile;
}

function isReady(kitsDir: string, kit: string): boolean {
  const dir = join(kitsDir, kit);
  if (!existsSync(join(dir, "kit.json")) || existsSync(join(dir, INSTALLING))) return false;
  const { requires } = readKitFile(kitsDir, kit);
  return !requires || existsSync(join(dir, requires));
}

/** A short hash of the shipped kits, so an update that changes them installs them afresh. */
function contentHash(kitsDir: string): string {
  const hash = createHash("sha256");
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      if (BUILT.has(entry.name)) continue;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else hash.update(relative(kitsDir, path)).update("\0").update(readFileSync(path));
    }
  };
  walk(kitsDir);
  return hash.digest("hex").slice(0, 12);
}

const runInstaller: KitInstaller = (command, args, cwd) =>
  new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => {
      stderr = (stderr + chunk.toString()).slice(-2000);
    });
    child.on("error", (error: NodeJS.ErrnoException) => {
      reject(
        new KobayashiError(
          error.code === "ENOENT"
            ? `${command} is not installed: ${command === "uv" ? "install uv (docs.astral.sh/uv)" : "install Node.js with npm"} and try again`
            : `${command} failed to start: ${error.message}`,
        ),
      );
    });
    child.on("close", (code) => {
      if (code === 0) resolve();
      else
        reject(new KobayashiError(`${command} ${args[0]} failed (exit ${code}): ${stderr.trim()}`));
    });
  });
