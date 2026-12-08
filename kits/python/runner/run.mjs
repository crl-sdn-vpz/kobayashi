#!/usr/bin/env node
// Runs a Python (FastAPI) challenge project with the kit's virtual environment:
//   node run.mjs <project> --kit <kit> --out <dir> [--timeout <ms>]
//     runs every tests/**/test_*.py with pytest;
//   node run.mjs <project> --kit <kit> --out <dir> --script <src/main.py> [--timeout <ms>]
//     runs one module and reports what it printed.
// Prints one JSON result on stdout, in the shape of kits/shared/run.mjs. Python has no
// permission model like Node's: the code runs on a copy of the project in the out folder, with
// an empty environment (no keys or tokens) and a time limit, and the whole process group is
// killed when that runs out. It can read files the user can (docs/adr/0004).
import { spawn } from "node:child_process";
import { cpSync, existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { parseArgs } from "node:util";

const RUNNER = import.meta.dirname;
const MAX_OUTPUT = 20_000;
// Starlette 1.10 tells TestClient users to move from httpx to httpx2; the kit pins httpx, and the
// notice would only clutter what the candidate sees.
const HTTPX_NOTICE = "ignore:Using `httpx` with `starlette.testclient` is deprecated";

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
    "usage: run.mjs <project> --kit <dir> --out <dir> [--script <file>] [--timeout <ms>]\n",
  );
  process.exit(2);
}
const kit = resolve(values.kit);
const out = resolve(values.out);
const work = join(out, "project");
const timeoutMs = Number(values.timeout);
const python = join(kit, ".venv", "bin", "python");
const report = join(out, "report.jsonl");

function pythonFiles(dir) {
  if (!existsSync(join(work, dir))) return [];
  return readdirSync(join(work, dir), { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".py"))
    .map((f) => join(dir, f).split(sep).join("/"))
    .sort();
}

/** Runs the kit's Python in the project copy; resolves with what it printed. */
function runPython(args, env = {}) {
  return new Promise((done) => {
    const child = spawn(python, ["-s", "-B", "-W", HTTPX_NOTICE, ...args], {
      cwd: work,
      env: { NO_COLOR: "1", PYTHONUNBUFFERED: "1", PYTHONDONTWRITEBYTECODE: "1", ...env },
      detached: true,
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      if (stdout.length < MAX_OUTPUT) stdout += chunk.toString("utf8");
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
    child.on("error", (error) => {
      clearTimeout(timer);
      done({ code: null, timedOut, stdout, stderr: String(error) });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      done({ code, timedOut, stdout, stderr });
    });
  });
}

/** The project's syntax errors, file and line, before anything runs. */
async function syntax(files) {
  const run = await runPython([join(RUNNER, "syntax.py"), ...files]);
  if (run.code !== 0) return { ok: false, errors: [{ text: run.stderr || "syntax check failed" }] };
  const errors = JSON.parse(run.stdout);
  return { ok: errors.length === 0, errors, warnings: 0 };
}

async function runTests() {
  const tests = pythonFiles("tests").filter((f) => /(^|\/)test_[^/]*\.py$/.test(f));
  if (!tests.length)
    return {
      build: { ok: false, errors: [{ text: "no tests" }] },
      tests: [],
      output: "",
      timedOut: false,
    };
  const built = await syntax([...pythonFiles("src"), ...tests]);
  if (!built.ok) return { build: built, tests: [], output: "", timedOut: false };
  const run = await runPython(
    [
      "-m",
      "pytest",
      "-p",
      "kobayashi_report",
      "-p",
      "no:cacheprovider",
      "-q",
      "--no-header",
      "--tb=short",
      "-W",
      HTTPX_NOTICE,
      "--import-mode=importlib",
      "--rootdir=.",
      "-o",
      "pythonpath=.",
      "-o",
      "python_files=test_*.py",
      ...tests,
    ],
    { PYTHONPATH: RUNNER, KOBAYASHI_REPORT: report },
  );
  const results = [];
  const errors = [];
  if (existsSync(report))
    for (const line of readFileSync(report, "utf8").split("\n")) {
      if (!line) continue;
      const { kind, ...entry } = JSON.parse(line);
      if (kind === "error") errors.push(entry);
      else results.push(entry);
    }
  const output = `${run.stdout}${run.stderr}`.slice(0, MAX_OUTPUT);
  const build = errors.length ? { ok: false, errors, warnings: 0 } : built;
  return { build, tests: errors.length ? [] : results, output, timedOut: run.timedOut };
}

async function runScript(file) {
  if (!/^src\/[A-Za-z0-9_/]+\.py$/.test(file) || !existsSync(join(work, file)))
    return {
      build: { ok: false, errors: [{ text: `${file} does not exist` }] },
      output: "",
      exitCode: null,
      timedOut: false,
    };
  const built = await syntax(pythonFiles("src"));
  if (!built.ok) return { build: built, output: "", exitCode: null, timedOut: false };
  const run = await runPython(["-m", file.slice(0, -3).replaceAll("/", ".")]);
  const output = `${run.stdout}${run.stderr}`.slice(0, MAX_OUTPUT);
  return { build: built, output, exitCode: run.code, timedOut: run.timedOut };
}

const started = performance.now();
let result;
if (!existsSync(python)) {
  const missing = {
    ok: false,
    errors: [{ text: "the Python kit is not installed: run `just setup`" }],
  };
  result = values.script
    ? { build: missing, output: "", exitCode: null, timedOut: false }
    : { build: missing, tests: [], output: "", timedOut: false };
} else {
  rmSync(out, { recursive: true, force: true });
  cpSync(resolve(positionals[0]), work, { recursive: true });
  result = values.script ? await runScript(values.script) : await runTests();
  result.build.errors = result.build.errors.map((e) =>
    e.file ? { ...e, file: relative(work, resolve(work, e.file)) } : e,
  );
}
result.ms = Math.round(performance.now() - started);
process.stdout.write(`${JSON.stringify(result)}\n`);
