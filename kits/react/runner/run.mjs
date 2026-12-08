#!/usr/bin/env node
// Builds and tests a React challenge project: `node run.mjs <project> --out <dir> [--mock <file>]
// [--timeout <ms>]`. <project> holds src/ and tests/; every tests/**/*.test.{ts,tsx,js,jsx} runs.
// Prints one JSON result on stdout. The tests run in a separate Node process under the permission
// model: it reads only the build output and this kit, writes nothing, and starts nothing.
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { parseArgs } from "node:util";
import { build } from "esbuild";
import { MARKER } from "./reporter.mjs";

const RUNNER = import.meta.dirname;
const KIT = dirname(RUNNER);
const NODE_MODULES = join(KIT, "node_modules");
const MAX_OUTPUT = 20_000;
const TEST_FILE = /\.test\.(ts|tsx|js|jsx)$/;

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: "string" },
    mock: { type: "string" },
    timeout: { type: "string", default: "30000" },
  },
});
const project = resolve(positionals[0] ?? "");
if (!positionals[0] || !values.out) {
  process.stderr.write("usage: run.mjs <project> --out <dir> [--mock <file>] [--timeout <ms>]\n");
  process.exit(2);
}
const out = resolve(values.out);
const timeoutMs = Number(values.timeout);

function testFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((f) => TEST_FILE.test(f))
    .map((f) => join(dir, f))
    .sort();
}

/** The folder holding every installed package (pnpm keeps them outside the kit's node_modules). */
function packageStore() {
  const real = realpathSync(join(NODE_MODULES, "jsdom"));
  const marker = `${sep}node_modules${sep}.pnpm${sep}`;
  const at = real.indexOf(marker);
  return at === -1 ? realpathSync(NODE_MODULES) : real.slice(0, at + marker.length - 1);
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
      nodePaths: [NODE_MODULES],
      alias: { "kobayashi/test": join(RUNNER, "kit.mjs") },
      define: { "process.env.NODE_ENV": '"development"' },
      loader: { ".css": "empty", ".svg": "dataurl", ".png": "dataurl" },
      // Node built-ins are not on the candidate's page; jsdom only comes from the setup file.
      external: ["jsdom"],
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

function runTests(files) {
  const args = [
    "--permission",
    `--allow-fs-read=${out}`,
    `--allow-fs-read=${RUNNER}`,
    `--allow-fs-read=${NODE_MODULES}`,
    `--allow-fs-read=${packageStore()}`,
    "--import",
    join(RUNNER, "setup-dom.mjs"),
    "--test",
    "--test-isolation=none",
    "--test-timeout=10000",
    `--test-reporter=${join(RUNNER, "reporter.mjs")}`,
    "--test-reporter-destination=stdout",
    ...files,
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
    const child = spawn(process.execPath, args, { cwd: out, env, detached: true });
    let output = "";
    let stdout = "";
    const collect = (chunk) => {
      if (output.length < MAX_OUTPUT) output += chunk.toString("utf8");
    };
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", collect);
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
      const tests = [];
      for (const line of stdout.split("\n")) {
        if (line.startsWith(MARKER)) tests.push(parseTest(line.slice(MARKER.length)));
        else if (line && output.length < MAX_OUTPUT) output += `${line}\n`;
      }
      done({ code, timedOut, tests, output: output.slice(0, MAX_OUTPUT) });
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

const started = performance.now();
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const entries = testFiles(join(project, "tests"));
const built = entries.length
  ? await bundle(entries)
  : { ok: false, errors: [{ text: "no tests" }] };
let result = { build: built, tests: [], output: "", timedOut: false };
if (built.ok) {
  // Relative to the test process's working folder: under --permission, node --test cannot find
  // absolute paths unless it may read every folder above them.
  const bundles = entries.map((e) =>
    join("bundle", relative(project, e)).replace(/\.(ts|tsx|jsx)$/, ".js"),
  );
  const run = await runTests(bundles);
  result = { build: built, tests: run.tests, output: run.output, timedOut: run.timedOut };
}
result.ms = Math.round(performance.now() - started);
process.stdout.write(`${JSON.stringify(result)}\n`);
