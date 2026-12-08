import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import type { Challenge, Plan } from "@kobayashi/protocol";
import { EXAMPLES_DIR, KITS_DIR } from "../config.ts";
import { SessionStore } from "../store/session-store.ts";
import { checkChallenge } from "./check.ts";
import { CHALLENGE_ATTEMPTS, Challenges } from "./challenges.ts";
import { readChallenge } from "./folder.ts";
import { kitMissing, kitRunner, type RunResult, type TestRunner } from "./runner.ts";

const home = mkdtempSync(join(tmpdir(), "kobayashi-challenges-"));
after(() => rmSync(home, { recursive: true, force: true }));

const example = readChallenge(join(EXAMPLES_DIR, "react-paginated-users"));
const reactKit = join(KITS_DIR, "react");

const plan: Plan = {
  status: "accepted",
  rounds: [
    {
      type: "coding",
      title: "Frontend",
      minutes: 45,
      focus: "React data fetching",
      stack: "react",
      signals: [{ id: "states", description: "Handles loading and errors", mustHave: true }],
    },
    {
      type: "coding",
      title: "Algorithms",
      minutes: 30,
      focus: "Arrays",
      signals: [{ id: "algo", description: "Finds a linear solution", mustHave: true }],
    },
  ],
};

function passing(files: string[]): RunResult {
  return {
    build: { ok: true, errors: [] },
    tests: files.map((file, i) => ({ name: `R${i + 1}: works`, file, passed: true, ms: 1 })),
    output: "",
    timedOut: false,
    ms: 10,
  };
}

/** Fake kit: the solution's run gets `solution`, the starter's run gets `starter`. */
function fakeRunner(solution: RunResult, starter: RunResult): () => TestRunner {
  return () => async (project) =>
    project.includes(`${join("solution", "project")}`) ? solution : starter;
}

const oneRequirement: Challenge = {
  ...example,
  requirements: ["Shows the users."],
  hiddenTests: [example.hiddenTests[0] ?? { name: "a.test.tsx", content: "" }],
};

describe("checkChallenge with the React kit", () => {
  it("accepts the built-in example: the solution passes, the starter fails", {
    timeout: 120_000,
  }, async () => {
    const work = mkdtempSync(join(tmpdir(), "kobayashi-check-"));
    try {
      const check = await checkChallenge(example, reactKit, work, kitRunner(reactKit));
      assert.deepEqual(check.failures, []);
      assert.equal(check.ok, true);
      assert.equal(check.summary.hiddenTests, 5);
      assert.equal(check.summary.visibleTests, 1);
      assert.equal(check.summary.hiddenPassingAtStart, 0);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });

  it("reports a solution that does not build, with the file and line", {
    timeout: 120_000,
  }, async () => {
    const broken: Challenge = {
      ...example,
      solution: [{ path: "src/App.tsx", content: "export default function App( {" }],
      visibleTests: [
        {
          name: "app.test.tsx",
          content: 'import { test } from "node:test";\ntest("renders", () => {});\n',
        },
      ],
    };
    const work = mkdtempSync(join(tmpdir(), "kobayashi-check-"));
    try {
      const check = await checkChallenge(broken, reactKit, work, kitRunner(reactKit));
      assert.equal(check.ok, false);
      assert.ok(
        check.failures.some((f) => /^the solution does not build: src\/App\.tsx:1:/.test(f)),
        check.failures.join("\n"),
      );
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });
});

describe("checkChallenge rules", () => {
  const files = ["tests/visible/app.test", "tests/hidden/app.test"];

  it("needs every test labelled with a requirement and every requirement covered", async () => {
    const solution = passing(files);
    solution.tests[1] = { name: "no label", file: "tests/hidden/app.test", passed: true, ms: 1 };
    const starter = {
      ...passing(files),
      tests: [{ name: "R1: works", file: "tests/hidden/app.test", passed: false, ms: 1 }],
    };
    const work = mkdtempSync(join(tmpdir(), "kobayashi-check-"));
    try {
      const check = await checkChallenge(
        oneRequirement,
        reactKit,
        work,
        fakeRunner(solution, starter)(),
      );
      assert.deepEqual(check.failures, [
        'test "no label" in tests/hidden/app.test must start with the requirement it checks, R1 to R1, as in "R1: …"',
        "requirement R1 has no hidden test",
      ]);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });

  it("refuses starting files that already pass every hidden test", async () => {
    const run: RunResult = {
      ...passing(files),
      tests: files.map((file) => ({ name: "R1: works", file, passed: true, ms: 1 })),
    };
    const work = mkdtempSync(join(tmpdir(), "kobayashi-check-"));
    try {
      const check = await checkChallenge(oneRequirement, reactKit, work, fakeRunner(run, run)());
      assert.deepEqual(check.failures, [
        "the starting files already pass every hidden test: leave the work to the candidate",
      ]);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });
});

describe("Challenges", () => {
  const store = new SessionStore(home);
  const session = () => {
    const s = store.create({ role: "Frontend Engineer", seniority: "mid", topics: ["React"] });
    store.savePlan(s.id, plan);
    return s.id;
  };
  const failing: RunResult = {
    ...passing([]),
    build: { ok: false, errors: [{ text: "Expected }" }] },
  };

  it("saves a problem that passes the checks", async () => {
    const files = ["tests/visible/app.test", "tests/hidden/app.test"];
    const ok: RunResult = {
      ...passing(files),
      tests: files.map((file) => ({ name: "R1: works", file, passed: true, ms: 1 })),
    };
    const starter: RunResult = { ...ok, tests: ok.tests.map((t) => ({ ...t, passed: false })) };
    const challenges = new Challenges({
      store,
      kitsDir: KITS_DIR,
      examplesDir: EXAMPLES_DIR,
      runner: fakeRunner(ok, starter),
    });
    const id = session();
    assert.equal(store.challengeStatus(id, 1), null);
    const result = await challenges.save(id, 1, oneRequirement);
    assert.equal(result.accepted, true);
    assert.equal(store.challengeStatus(id, 1), "ready");
    assert.equal(store.challenge(id, 1)?.title, example.title);
    assert.deepEqual(store.challenge(id, 1)?.mock, example.mock);
  });

  it("returns the failures, then falls back to a built-in example after the last attempt", async () => {
    const challenges = new Challenges({
      store,
      kitsDir: KITS_DIR,
      examplesDir: EXAMPLES_DIR,
      runner: fakeRunner(failing, failing),
    });
    const id = session();
    const mine = { ...example, title: "Mine" };
    for (let left = CHALLENGE_ATTEMPTS - 1; left > 0; left--) {
      const result = await challenges.save(id, 1, mine);
      assert.deepEqual(result, {
        accepted: false,
        failures: [
          "the solution does not build: Expected }",
          "the starting files do not build: Expected }",
        ],
        attemptsLeft: left,
      });
    }
    const last = await challenges.save(id, 1, mine);
    assert.ok("fallback" in last);
    assert.equal(last.fallback.example, "react-paginated-users");
    assert.equal(store.challengeStatus(id, 1), "example");
    assert.equal(store.challenge(id, 1)?.title, example.title);
  });

  it("refuses rounds that are not runnable, other stacks and started rounds", async () => {
    const challenges = new Challenges({
      store,
      kitsDir: KITS_DIR,
      examplesDir: EXAMPLES_DIR,
      runner: fakeRunner(failing, failing),
    });
    const id = session();
    await assert.rejects(challenges.save(id, 2, example), /not a runnable coding round/);
    await assert.rejects(challenges.save(id, 3, example), /no planned round 3/);
    store.appendEvent(id, 1, { type: "round_started", elapsedMs: 0 });
    await assert.rejects(challenges.save(id, 1, example), /already started/);
    assert.equal(existsSync(join(store.roundDir(id, 1), "challenge")), false);
  });

  it("copies the problem into a practice copy with the same questions only", () => {
    const id = session();
    store.saveChallenge(id, 1, example);
    assert.equal(store.challenge(store.practiceCopy(id, true).id, 1)?.title, example.title);
    assert.equal(store.challenge(store.practiceCopy(id, false).id, 1), null);
  });
});

describe("Challenges during a round, with the React kit", () => {
  const challenges = new Challenges({
    store: new SessionStore(home),
    kitsDir: KITS_DIR,
    examplesDir: EXAMPLES_DIR,
  });
  const starting = challenges.startingFiles(example);
  const solved = starting.map((f) => example.solution.find((s) => s.path === f.path) ?? f);

  it("starts from the base's src/ with the problem's files over it", () => {
    assert.deepEqual(
      starting.map((f) => f.path),
      ["src/App.tsx", "src/main.tsx"],
    );
    assert.equal(starting[0]?.content, example.files[0]?.content);
  });

  it("runs the visible tests on the candidate's files", { timeout: 120_000 }, async () => {
    const atStart = await challenges.runVisibleTests(example, starting);
    assert.equal(atStart.built, true);
    assert.deepEqual(
      atStart.tests.map((t) => [t.name, t.passed]),
      [["R1: shows the users of page 1", false]],
    );
    const done = await challenges.finalTests(example, solved);
    assert.equal(done.failed, 0);
    assert.equal(done.passed, 6);
    assert.equal(done.tests.filter((t) => t.hidden).length, 5);
  });

  it("builds a preview with the mock API, or reports why it cannot", {
    timeout: 120_000,
  }, async () => {
    const built = await challenges.preview(example, solved);
    assert.ok(built.ok);
    assert.match(
      built.html,
      /window\.__kobayashiRoutes = \[\{"method":"GET","path":"\/api\/users"/,
    );
    const broken = await challenges.preview(example, [
      ...solved.filter((f) => f.path !== "src/App.tsx"),
      { path: "src/App.tsx", content: "export default function App( {" },
    ]);
    assert.ok(!broken.ok);
    assert.equal(broken.errors[0]?.file, "src/App.tsx");
  });
});

describe("the TypeScript kit", () => {
  const tsExample = readChallenge(join(EXAMPLES_DIR, "typescript-rate-limiter"));
  const tsKit = join(KITS_DIR, "typescript");
  const challenges = new Challenges({
    store: new SessionStore(home),
    kitsDir: KITS_DIR,
    examplesDir: EXAMPLES_DIR,
  });

  it("accepts the built-in example", { timeout: 120_000 }, async () => {
    const work = mkdtempSync(join(tmpdir(), "kobayashi-check-"));
    try {
      const check = await checkChallenge(tsExample, tsKit, work, kitRunner(tsKit));
      assert.deepEqual(check.failures, []);
      assert.equal(check.summary.hiddenTests, 6);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });

  it("runs src/main.ts and returns what it printed, within the limits", {
    timeout: 120_000,
  }, async () => {
    const files = challenges.startingFiles(tsExample);
    assert.deepEqual(
      files.map((f) => f.path),
      ["src/main.ts", "src/rate-limiter.ts"],
    );
    const run = await challenges.runScript(tsExample, files);
    assert.deepEqual([run.built, run.output, run.exitCode], [true, "true true true\n", 0]);
    const reading = await challenges.runScript(tsExample, [
      ...files.filter((f) => f.path !== "src/main.ts"),
      {
        path: "src/main.ts",
        content: 'import { readFileSync } from "node:fs";\nreadFileSync("/etc/hostname");',
      },
    ]);
    assert.match(reading.output, /ERR_ACCESS_DENIED/);
    assert.notEqual(reading.exitCode, 0);
  });
});

describe("the Express kit", () => {
  const expressExample = readChallenge(join(EXAMPLES_DIR, "express-bookmarks"));
  const expressKit = join(KITS_DIR, "express");
  const challenges = new Challenges({
    store: new SessionStore(home),
    kitsDir: KITS_DIR,
    examplesDir: EXAMPLES_DIR,
  });

  it("accepts the built-in example: the solution passes, the starter fails", {
    timeout: 120_000,
  }, async () => {
    const work = mkdtempSync(join(tmpdir(), "kobayashi-check-"));
    try {
      const check = await checkChallenge(expressExample, expressKit, work, kitRunner(expressKit));
      assert.deepEqual(check.failures, []);
      assert.equal(check.summary.hiddenTests, 5);
      assert.equal(check.summary.hiddenPassingAtStart, 0);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });

  it("gives tests a mock upstream service", { timeout: 120_000 }, async () => {
    const proxy: Challenge = {
      title: "Price proxy",
      statement: "Proxy prices from the upstream.",
      requirements: ["GET /price/:sku answers the upstream's price, or 502 if it fails."],
      stack: "express",
      files: [
        {
          path: "src/app.ts",
          content:
            'import express from "express";\nexport function createApp(_opts: { upstreamUrl: string }) {\n  return express();\n}\n',
        },
      ],
      solution: [
        {
          path: "src/app.ts",
          content: `import express from "express";
export function createApp({ upstreamUrl }: { upstreamUrl: string }) {
  const app = express();
  app.get("/price/:sku", async (req, res) => {
    const up = await fetch(\`\${upstreamUrl}/prices/\${req.params.sku}\`);
    if (!up.ok) return void res.status(502).json({ error: "upstream failed" });
    res.json(await up.json());
  });
  return app;
}
`,
        },
      ],
      visibleTests: [
        {
          name: "price.test.ts",
          content: `import assert from "node:assert/strict";
import { test } from "node:test";
import { listen, startMock } from "kobayashi/test";
import { createApp } from "../../src/app";

test("R1: answers the upstream's price", async () => {
  const upstream = await startMock([{ path: "/prices/:sku", body: { price: 9.5 } }]);
  const server = await listen(createApp({ upstreamUrl: upstream.url }));
  const res = await fetch(\`\${server.url}/price/abc\`);
  assert.deepEqual(await res.json(), { price: 9.5 });
  assert.deepEqual(upstream.requests.map((r) => r.path), ["/prices/abc"]);
  upstream.setRoutes([{ path: "/prices/:sku", status: 500 }]);
  assert.equal((await fetch(\`\${server.url}/price/abc\`)).status, 502);
  await server.close();
  await upstream.close();
});
`,
        },
      ],
      hiddenTests: [],
    };
    proxy.hiddenTests = proxy.visibleTests.map((t) => ({ ...t, name: "hidden.test.ts" }));
    const work = mkdtempSync(join(tmpdir(), "kobayashi-check-"));
    try {
      const check = await checkChallenge(proxy, expressKit, work, kitRunner(expressKit));
      assert.deepEqual(check.failures, []);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });

  it("runs the scratch file against the candidate's app", { timeout: 120_000 }, async () => {
    const files = challenges.startingFiles(expressExample);
    const solved = files.map((f) => expressExample.solution.find((s) => s.path === f.path) ?? f);
    const run = await challenges.runScript(expressExample, solved);
    assert.equal(run.exitCode, 0, run.output);
    assert.match(run.output, /^POST \/bookmarks 201 \{"id":1/m);
    assert.match(run.output, /^GET \/bookmarks 200 \[\{"id":1/m);
  });
});

describe("the Python kit", () => {
  const pyExample = readChallenge(join(EXAMPLES_DIR, "python-link-shortener"));
  const pyKit = join(KITS_DIR, "python");
  const challenges = new Challenges({
    store: new SessionStore(home),
    kitsDir: KITS_DIR,
    examplesDir: EXAMPLES_DIR,
  });
  const withMain = (main: string) => [
    ...challenges.startingFiles(pyExample).filter((f) => f.path !== "src/main.py"),
    { path: "src/main.py", content: main },
  ];

  it("is installed (just setup)", () => {
    assert.equal(kitMissing(pyKit), null);
  });

  it("accepts the built-in example and names tests by requirement", {
    timeout: 120_000,
  }, async () => {
    const work = mkdtempSync(join(tmpdir(), "kobayashi-check-"));
    try {
      const check = await checkChallenge(pyExample, pyKit, work, kitRunner(pyKit));
      assert.deepEqual(check.failures, []);
      assert.equal(check.summary.hiddenTests, 8);
      assert.equal(check.summary.hiddenPassingAtStart, 0);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });

  it("runs src/main.py, in an empty environment", { timeout: 120_000 }, async () => {
    const files = challenges.startingFiles(pyExample);
    const solved = files.map((f) => pyExample.solution.find((s) => s.path === f.path) ?? f);
    const run = await challenges.runScript(pyExample, solved);
    assert.equal(run.exitCode, 0, run.output);
    assert.match(run.output, /^POST \/links 201 \{"code":"ex"/m);
    assert.match(run.output, /^GET \/links\/ex 307 https:\/\/example\.com$/m);
    const env = await challenges.runScript(
      pyExample,
      withMain("import os\nprint(sorted(k for k in os.environ if not k.startswith('LC_')))"),
    );
    assert.equal(env.output.trim(), "['NO_COLOR', 'PYTHONDONTWRITEBYTECODE', 'PYTHONUNBUFFERED']");
  });

  it("reports syntax errors with their line, and stops endless code", {
    timeout: 120_000,
  }, async () => {
    const broken = await challenges.runScript(
      pyExample,
      withMain("print('a')\nif True print('b')\n"),
    );
    assert.equal(broken.built, false);
    assert.deepEqual(
      broken.buildErrors.map((e) => [e.file, e.line]),
      [["src/main.py", 2]],
    );
    const endless = await challenges.runScript(pyExample, withMain("while True:\n    pass\n"));
    assert.equal(endless.timedOut, true);
  });

  it("is reported missing where its packages were never installed", () => {
    const kits = mkdtempSync(join(tmpdir(), "kobayashi-kits-"));
    try {
      cpSync(join(pyKit, "kit.json"), join(kits, "kit.json"));
      assert.match(kitMissing(kits) ?? "", /not installed .*just setup/);
      writeFileSync(join(kits, "kit.json"), "{}");
      assert.equal(kitMissing(kits), null);
    } finally {
      rmSync(kits, { recursive: true, force: true });
    }
  });
});
