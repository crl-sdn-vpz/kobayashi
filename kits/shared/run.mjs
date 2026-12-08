#!/usr/bin/env node
// Builds and runs a challenge project with a kit:
//   node run.mjs <project> --kit <kit> --out <dir> [--mock <file>] [--timeout <ms>]
//     runs every tests/**/*.test.{ts,tsx,js,jsx} with node:test;
//   node run.mjs <project> --kit <kit> --out <dir> --script <src/main.ts> [--timeout <ms>]
//     runs one file and reports what it printed.
// The kit's kit.json may name a setup module loaded first, import aliases and packages left out
// of the bundle. Prints one JSON result on stdout. The code runs in a separate Node process under
// the permission model: it reads only the build output and the kits, writes nothing, starts nothing.
import { spawn } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { parseArgs } from "node:util";
import { build } from "esbuild";
import { MARKER } from "./reporter.mjs";

const SHARED = import.meta.dirname;
const MAX_OUTPUT = 20_000;
const TEST_FILE = /\.test\.(ts|tsx|js|jsx)$/;

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    kit: { type: "string" },
    out: { type: "string" },
    mock: { type: "string" },
    script: { type: "string" },
    timeout: { type: "string", default: "30000" },
  },
});
if (!positionals[0] || !values.out || !values.kit) {
  process.stderr.write(
    "usage: run.mjs <project> --kit <dir> --out <dir> [--mock <file>] [--script <file>] [--timeout <ms>]\n",
  );
  process.exit(2);
}
const project = resolve(positionals[0]);
const kit = resolve(values.kit);
const out = resolve(values.out);
const timeoutMs = Number(values.timeout);
const config = JSON.parse(readFileSync(join(kit, "kit.json"), "utf8"));
const kitModules = join(kit, "node_modules");

function testFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((f) => TEST_FILE.test(f))
    .map((f) => join(dir, f))
    .sort();
}

/** Folders the code may read: the build, the kits, and the installed packages the setup loads. */
function readable() {
  const paths = [out, SHARED, kit];
  const marker = `${sep}node_modules${sep}.pnpm${sep}`;
  for (const name of config.external ?? []) {
    const real = realpathSync(join(kitModules, name));
    const at = real.indexOf(marker);
    paths.push(kitModules, at === -1 ? real : real.slice(0, at + marker.length - 1));
  }
  return [...new Set(paths)];
}

async function bundle(entries) {
  try {
    const result = await build({
      entryPoints: entries,
      outdir: join(out, "bundle"),
      outbase: project,
      bundle: true,
      platform: "node",
      format: "esm",
      target: "node22",
      jsx: "automatic",
      sourcemap: "inline",
      logLevel: "silent",
      nodePaths: [kitModules],
      alias: Object.fromEntries(
        Object.entries(config.alias ?? {}).map(([name, file]) => [name, join(kit, file)]),
      ),
      define: { "process.env.NODE_ENV": '"development"' },
      loader: { ".css": "empty", ".svg": "dataurl", ".png": "dataurl" },
      external: config.external ?? [],
    });
    return { ok: true, errors: [], warnings: result.warnings.length };
  } catch (error) {
    const errors = (error.errors ?? [{ text: String(error) }]).map((e) => ({
      file: e.location ? relative(project, resolve(e.location.file)) : undefined,
      line: e.location?.line,
      text: e.text,
    }));
    return { ok: false, errors };
  }
}

/** Runs Node on the bundled files with the limits; resolves with what it printed. */
function runNode(args) {
  const permission = [
    "--permission",
    ...readable().map((p) => `--allow-fs-read=${p}`),
    ...(config.setup ? ["--import", join(kit, config.setup)] : []),
  ];
  // COLORS and DEBUG_PRINT_LIMIT: Testing Library's DOM dumps in failures, plain and short.
  const env = {
    NODE_ENV: "development",
    NO_COLOR: "1",
    COLORS: "false",
    DEBUG_PRINT_LIMIT: "1500",
  };
  if (values.mock) {
    env.KOBAYASHI_MOCK = join(out, "mock.json");
    copyFileSync(resolve(values.mock), env.KOBAYASHI_MOCK);
  }
  return new Promise((done) => {
    const child = spawn(process.execPath, [...permission, ...args], {
      cwd: out,
      env,
      detached: true,
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk) => {
      if (stderr.length < MAX_OUTPUT) stderr += chunk.toString("utf8");
    });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        child.kill("SIGKILL");
      }
    }, timeoutMs);
    child.on("close", (code) => {
      clearTimeout(timer);
      done({ code, timedOut, stdout, stderr });
    });
  });
}

function parseTest(line) {
  const test = JSON.parse(line);
  const file = test.file
    ? relative(join(out, "bundle"), test.file).replace(/\.js$/, "")
    : undefined;
  return { ...test, file };
}

/** Bundled output path of a source file, relative to `out` (node --test needs relative paths). */
const bundled = (file) => join("bundle", relative(project, file)).replace(/\.(ts|tsx|jsx)$/, ".js");

async function runTests() {
  const entries = testFiles(join(project, "tests"));
  if (!entries.length)
    return {
      build: { ok: false, errors: [{ text: "no tests" }] },
      tests: [],
      output: "",
      timedOut: false,
    };
  const built = await bundle(entries);
  if (!built.ok) return { build: built, tests: [], output: "", timedOut: false };
  // Relative to the test process's working folder: under --permission, node --test cannot find
  // absolute paths unless it may read every folder above them.
  const run = await runNode([
    "--test",
    "--test-isolation=none",
    // A failing test may leave a server open; the run still ends when the tests do.
    "--test-force-exit",
    "--test-timeout=10000",
    `--test-reporter=${join(SHARED, "reporter.mjs")}`,
    "--test-reporter-destination=stdout",
    ...entries.map(bundled),
  ]);
  const tests = [];
  let output = "";
  for (const line of run.stdout.split("\n")) {
    if (line.startsWith(MARKER)) tests.push(parseTest(line.slice(MARKER.length)));
    else if (line && output.length < MAX_OUTPUT) output += `${line}\n`;
  }
  output += run.stderr;
  return { build: built, tests, output: output.slice(0, MAX_OUTPUT), timedOut: run.timedOut };
}

async function runScript(file) {
  const entry = resolve(project, file);
  if (!entry.startsWith(project + sep) || !existsSync(entry))
    return {
      build: { ok: false, errors: [{ text: `${file} does not exist` }] },
      output: "",
      exitCode: null,
      timedOut: false,
    };
  const built = await bundle([entry]);
  if (!built.ok) return { build: built, output: "", exitCode: null, timedOut: false };
  const run = await runNode([bundled(entry)]);
  const output = `${run.stdout}${run.stderr}`.slice(0, MAX_OUTPUT);
  return { build: built, output, exitCode: run.code, timedOut: run.timedOut };
}

const started = performance.now();
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
// Packages left out of the bundle (express) resolve from the bundle's folder upwards.
if ((config.external ?? []).length && existsSync(kitModules))
  symlinkSync(kitModules, join(out, "node_modules"), "dir");
const result = values.script ? await runScript(values.script) : await runTests();
result.ms = Math.round(performance.now() - started);
process.stdout.write(`${JSON.stringify(result)}\n`);
