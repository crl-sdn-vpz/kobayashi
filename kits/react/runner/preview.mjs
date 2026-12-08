#!/usr/bin/env node
// Builds a React challenge project for the live preview: `node preview.mjs <project> [--mock <file>]`.
// Prints one JSON result on stdout: { ok: true, html } or { ok: false, errors }. The HTML is one
// self-contained page (script and styles inline); the simulator serves it to a sandboxed frame
// that has no network, so the app's fetch reaches only the mock API. Building runs no project code.
import { readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { build } from "esbuild";

const RUNNER = import.meta.dirname;
const NODE_MODULES = join(RUNNER, "..", "node_modules");

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { mock: { type: "string" } },
});
if (!positionals[0]) {
  process.stderr.write("usage: preview.mjs <project> [--mock <file>]\n");
  process.exit(2);
}
const project = resolve(positionals[0]);
const routes = values.mock ? JSON.parse(readFileSync(resolve(values.mock), "utf8")).routes : [];

/** Inline <script> and <style> content must not close its own tag early. */
const inline = (text) => text.replace(/<\/(script|style)/gi, "<\\/$1");

let result;
try {
  const built = await build({
    stdin: {
      contents: `import ${JSON.stringify(join(RUNNER, "preview-entry.mjs"))};\nimport "./src/main.tsx";\n`,
      resolveDir: project,
      sourcefile: "preview.tsx",
      loader: "tsx",
    },
    outdir: "preview",
    write: false,
    bundle: true,
    platform: "browser",
    format: "iife",
    target: "es2022",
    jsx: "automatic",
    minify: true,
    logLevel: "silent",
    nodePaths: [NODE_MODULES],
    define: { "process.env.NODE_ENV": '"production"' },
    loader: { ".svg": "dataurl", ".png": "dataurl" },
  });
  const js = built.outputFiles.find((f) => f.path.endsWith(".js"))?.text ?? "";
  const css = built.outputFiles.find((f) => f.path.endsWith(".css"))?.text ?? "";
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<style>${inline(css)}</style>
</head>
<body>
<div id="root"></div>
<script>window.__kobayashiRoutes = ${inline(JSON.stringify(routes))};</script>
<script>${inline(js)}</script>
</body>
</html>
`;
  result = { ok: true, html };
} catch (error) {
  const errors = (error.errors ?? [{ text: String(error) }]).map((e) => ({
    file: e.location ? relative(project, resolve(project, e.location.file)) : undefined,
    line: e.location?.line,
    text: e.text,
  }));
  result = { ok: false, errors };
}
process.stdout.write(`${JSON.stringify(result)}\n`);
