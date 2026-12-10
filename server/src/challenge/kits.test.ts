import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { type KitInstaller, Kits, stackMissing } from "./kits.ts";

const temp = mkdtempSync(join(tmpdir(), "kobayashi-kits-"));
after(() => rmSync(temp, { recursive: true, force: true }));

let fixtures = 0;
/** Shipped kits as an installed plugin has them: manifests and lockfiles, no packages. */
function shippedKits(): string {
  fixtures += 1;
  const dir = join(temp, `shipped-${fixtures}`);
  const kit = (name: string, files: Record<string, string>) => {
    mkdirSync(join(dir, name, "runner"), { recursive: true });
    for (const [file, content] of Object.entries(files))
      writeFileSync(join(dir, name, file), content);
  };
  kit("shared", {
    "kit.json": JSON.stringify({ requires: "node_modules/esbuild/package.json" }),
    "package-lock.json": "{}",
  });
  kit("react", {
    "kit.json": JSON.stringify({ requires: "node_modules/jsdom/package.json", approxMb: 61 }),
    "package-lock.json": "{}",
  });
  kit("typescript", { "kit.json": JSON.stringify({ approxMb: 12 }) });
  kit("express", { "kit.json": JSON.stringify({ requires: "node_modules/express/package.json" }) });
  kit("python", {
    "kit.json": JSON.stringify({ requires: ".venv/bin/python", approxMb: 26 }),
    "pyproject.toml": "",
  });
  return dir;
}

/** An installer that creates what each kit's manifest requires, and records the commands. */
function fakeInstaller(calls: string[], fail?: string): KitInstaller {
  return async (command, args, cwd) => {
    calls.push(`${command} ${args[0]} ${cwd.split("/").pop()}`);
    if (cwd.endsWith(fail ?? "\0")) throw new Error("network down");
    const created: Record<string, string> = {
      shared: "node_modules/esbuild",
      react: "node_modules/jsdom",
      python: ".venv/bin",
    };
    const name = cwd.split("/").pop() ?? "";
    const path = join(cwd, created[name] ?? "nothing");
    mkdirSync(path, { recursive: true });
    writeFileSync(join(path, name === "python" ? "python" : "package.json"), "{}");
  };
}

describe("Kits", () => {
  it("installs a Node stack with the shared runner, into the home, with npm ci", async () => {
    const calls: string[] = [];
    const home = join(temp, "home-1");
    const kits = new Kits({ bundledDir: shippedKits(), home, installer: fakeInstaller(calls) });
    assert.ok(kits.root.startsWith(join(home, "kits")));
    assert.equal(kits.missing("react"), "the react kit is not installed");
    assert.equal(kits.view().find((k) => k.stack === "react")?.state, "missing");

    await kits.install("react");
    assert.deepEqual(calls, ["npm ci shared", "npm ci react"]);
    assert.equal(kits.missing("react"), null);
    assert.equal(stackMissing(kits.root, "react"), null);
    assert.deepEqual(
      kits.view().find((k) => k.stack === "react"),
      {
        stack: "react",
        state: "ready",
        approxMb: 61,
      },
    );
    // TypeScript has no packages of its own: installing it only copies the kit.
    await kits.install("typescript");
    assert.deepEqual(calls, ["npm ci shared", "npm ci react"]);
    assert.equal(kits.missing("typescript"), null);
  });

  it("installs Python with uv, and never Node packages for it", async () => {
    const calls: string[] = [];
    const kits = new Kits({
      bundledDir: shippedKits(),
      home: join(temp, "home-2"),
      installer: fakeInstaller(calls),
    });
    await kits.install("python");
    assert.deepEqual(calls, ["uv sync python"]);
    assert.equal(kits.missing("python"), null);
  });

  it("keeps a failure for the page, and a half-installed kit counts as missing", async () => {
    const calls: string[] = [];
    const bundledDir = shippedKits();
    const home = join(temp, "home-3");
    const kits = new Kits({ bundledDir, home, installer: fakeInstaller(calls, "react") });
    await assert.rejects(kits.install("react"), /network down/);
    assert.deepEqual(
      kits.view().find((k) => k.stack === "react"),
      {
        stack: "react",
        approxMb: 61,
        state: "failed",
        error: "network down",
      },
    );
    assert.ok(existsSync(join(kits.root, "react", ".kobayashi-installing")));
    assert.equal(kits.missing("react"), "the react kit is not installed");

    // A later server finds the shared kit ready and retries only React.
    calls.length = 0;
    const again = new Kits({ bundledDir, home, installer: fakeInstaller(calls) });
    assert.equal(again.view().find((k) => k.stack === "react")?.state, "missing");
    await again.install("react");
    assert.deepEqual(calls, ["npm ci react"]);
  });

  it("fails an install that leaves the kit incomplete", async () => {
    const bundledDir = shippedKits();
    const kits = new Kits({
      bundledDir,
      home: join(temp, "home-6"),
      installer: async () => {},
    });
    await assert.rejects(kits.install("react"), /shared kit is incomplete after installing it/);
    assert.equal(kits.view().find((k) => k.stack === "react")?.state, "failed");
  });

  it("installs into a new folder when the shipped kits change", () => {
    const bundledDir = shippedKits();
    const home = join(temp, "home-4");
    const before = new Kits({ bundledDir, home }).root;
    writeFileSync(join(bundledDir, "react", "runner", "kit.mjs"), "// changed");
    assert.notEqual(new Kits({ bundledDir, home }).root, before);
  });

  it("runs a set-up clone's kits in place", () => {
    const bundledDir = shippedKits();
    for (const [kit, path] of [
      ["shared", "node_modules/esbuild"],
      ["react", "node_modules/jsdom"],
    ] as const) {
      mkdirSync(join(bundledDir, kit, path), { recursive: true });
      writeFileSync(join(bundledDir, kit, path, "package.json"), "{}");
    }
    const kits = new Kits({ bundledDir, home: join(temp, "home-5") });
    assert.equal(kits.root, bundledDir);
    assert.equal(kits.missing("react"), null);
    assert.equal(kits.missing("express"), "the express kit is not installed");
  });
});
