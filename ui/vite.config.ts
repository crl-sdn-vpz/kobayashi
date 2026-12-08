import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  // Never inline assets as data: URLs: the page's CSP allows fonts and scripts from itself only.
  build: { outDir: "dist", emptyOutDir: true, assetsInlineLimit: 0 },
});
