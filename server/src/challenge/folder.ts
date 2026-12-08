import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { type Challenge, challengeSchema } from "@kobayashi/protocol";

/**
 * A challenge on disk, readable by people as well as by the server:
 * challenge.json (title, statement, requirements, stack), files/, tests/visible/, tests/hidden/,
 * solution/ and mock/api.json.
 */
export function writeChallenge(dir: string, challenge: Challenge, example?: string): void {
  rmSync(dir, { recursive: true, force: true });
  const { title, statement, requirements, stack } = challenge;
  const meta = { title, statement, requirements, stack, ...(example ? { example } : {}) };
  write(join(dir, "challenge.json"), `${JSON.stringify(meta, null, 2)}\n`);
  for (const f of challenge.files) write(join(dir, "files", f.path), f.content);
  for (const f of challenge.solution) write(join(dir, "solution", f.path), f.content);
  for (const t of challenge.visibleTests) write(join(dir, "tests", "visible", t.name), t.content);
  for (const t of challenge.hiddenTests) write(join(dir, "tests", "hidden", t.name), t.content);
  if (challenge.mock)
    write(join(dir, "mock", "api.json"), `${JSON.stringify(challenge.mock, null, 2)}\n`);
}

/** The built-in example a fallback challenge came from; undefined for one Claude wrote. */
export function challengeExample(dir: string): string | undefined {
  const meta = JSON.parse(readFileSync(join(dir, "challenge.json"), "utf8"));
  return typeof meta.example === "string" ? meta.example : undefined;
}

export function readChallenge(dir: string): Challenge {
  // challengeSchema drops the `example` key.
  const meta = JSON.parse(readFileSync(join(dir, "challenge.json"), "utf8"));
  const mockPath = join(dir, "mock", "api.json");
  return challengeSchema.parse({
    ...meta,
    files: sources(join(dir, "files")),
    solution: sources(join(dir, "solution")),
    visibleTests: tests(join(dir, "tests", "visible")),
    hiddenTests: tests(join(dir, "tests", "hidden")),
    ...(existsSync(mockPath) ? { mock: JSON.parse(readFileSync(mockPath, "utf8")) } : {}),
  });
}

function write(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function sources(root: string): { path: string; content: string }[] {
  if (!existsSync(root)) return [];
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => {
      const full = join(e.parentPath, e.name);
      return {
        path: full
          .slice(root.length + 1)
          .split("\\")
          .join("/"),
        content: readFileSync(full, "utf8"),
      };
    })
    .sort((a, b) => a.path.localeCompare(b.path));
}

function tests(root: string): { name: string; content: string }[] {
  if (!existsSync(root)) return [];
  return readdirSync(root)
    .sort()
    .map((name) => ({ name, content: readFileSync(join(root, name), "utf8") }));
}
