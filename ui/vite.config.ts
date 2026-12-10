import { cpSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

/**
 * Excalidraw loads its fonts at runtime from EXCALIDRAW_ASSET_PATH, then from a CDN. Copy them
 * into the build so the local server serves them, and keep the CDN out (see `transform`).
 * Xiaolai (13 MB, CJK) is left out: the simulator is English only.
 */
function excalidrawFonts(): Plugin {
  let fallbacksRewritten = 0;
  return {
    name: "kobayashi-excalidraw-fonts",
    apply: "build",
    // Excalidraw lists a CDN (esm.sh) after the local URL for every font. Point it at this page's
    // own origin instead, so the browser never even tries a remote host.
    transform(code, id) {
      if (!id.includes("@excalidraw/excalidraw") || !code.includes("https://esm.sh/")) return null;
      fallbacksRewritten += 1;
      return code.replaceAll(
        "https://esm.sh/",
        "${window.location.origin}/excalidraw-cdn-disabled/",
      );
    },
    buildEnd() {
      if (fallbacksRewritten === 0)
        throw new Error("Excalidraw's esm.sh font fallback was not found: check the upgrade");
    },
    closeBundle() {
      // The package resolves to dist/prod/index.js; its fonts sit beside it.
      const entry = createRequire(import.meta.url).resolve("@excalidraw/excalidraw");
      const fonts = join(dirname(entry), "fonts");
      for (const family of readdirSync(fonts)) {
        if (family === "Xiaolai") continue;
        cpSync(join(fonts, family), join("dist", "excalidraw", "fonts", family), {
          recursive: true,
        });
      }
    },
  };
}

/**
 * Excalidraw ships 50-odd translations, each loaded on demand. The page is English only and never
 * sets a language, so every translation but English resolves to one empty module: 52 fewer files
 * in the plugin (the plugin directory's checks time out on large folders).
 */
function englishOnlyExcalidraw(): Plugin {
  const EMPTY = "\0kobayashi-no-translation";
  let emptied = 0;
  return {
    name: "kobayashi-english-only-excalidraw",
    apply: "build",
    enforce: "pre",
    resolveId(id, importer) {
      if (!importer?.includes("@excalidraw/excalidraw")) return null;
      if (!/^\.\/locales\/[a-z]{2,3}(-[A-Za-z]+)?-[A-Z0-9]{8}\.js$/.test(id)) return null;
      if (/^\.\/locales\/en-/.test(id)) return null;
      emptied += 1;
      return EMPTY;
    },
    buildEnd() {
      if (emptied === 0)
        throw new Error("Excalidraw's translation imports were not found: check the upgrade");
    },
    load(id) {
      return id === EMPTY ? "export default {};" : null;
    },
  };
}

export default defineConfig({
  plugins: [react(), excalidrawFonts(), englishOnlyExcalidraw()],
  resolve: {
    alias: {
      "@excalidraw/mermaid-to-excalidraw": fileURLToPath(
        new URL("./src/board/no-mermaid.ts", import.meta.url),
      ),
    },
  },
  // Never inline assets as data: URLs: the page's CSP allows fonts and scripts from itself only.
  // Monaco (coding rounds only, loaded on demand) is one ~4 MB chunk served locally.
  build: { outDir: "dist", emptyOutDir: true, assetsInlineLimit: 0, chunkSizeWarningLimit: 5000 },
});
