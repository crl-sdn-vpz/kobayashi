/**
 * Monaco with syntax highlighting only: no language services, completions or execution. Loaded
 * on demand by the coding round, so other views never download it. Everything is bundled: the
 * worker and the codicon font are served by the local server, nothing comes from a CDN.
 */
import * as monaco from "monaco-editor/editor";
import EditorWorker from "monaco-editor/editor/editor.worker?worker";
import "monaco-editor/features/register.all";
import "monaco-editor/languages/definitions/cpp/register";
import "monaco-editor/languages/definitions/csharp/register";
import "monaco-editor/languages/definitions/go/register";
import "monaco-editor/languages/definitions/java/register";
import "monaco-editor/languages/definitions/javascript/register";
import "monaco-editor/languages/definitions/kotlin/register";
import "monaco-editor/languages/definitions/php/register";
import "monaco-editor/languages/definitions/python/register";
import "monaco-editor/languages/definitions/ruby/register";
import "monaco-editor/languages/definitions/rust/register";
import "monaco-editor/languages/definitions/swift/register";
import "monaco-editor/languages/definitions/typescript/register";

self.MonacoEnvironment = { getWorker: () => new EditorWorker() };

export const THEME = "kobayashi-light";

monaco.editor.defineTheme(THEME, {
  base: "vs",
  inherit: true,
  rules: [
    { token: "keyword", foreground: "A83E28" },
    { token: "comment", foreground: "456570", fontStyle: "italic" },
    { token: "string", foreground: "235A6E" },
    { token: "number", foreground: "235A6E" },
    { token: "type", foreground: "173F4E", fontStyle: "bold" },
  ],
  colors: {
    "editor.background": "#EDEADC",
    "editor.foreground": "#173F4E",
    "editorLineNumber.foreground": "#456570",
    "editorLineNumber.activeForeground": "#235A6E",
    "editor.lineHighlightBackground": "#E4E0CF",
    "editor.selectionBackground": "#A9CAD380",
    "editorCursor.foreground": "#235A6E",
    "editorIndentGuide.background1": "#D6D2C0",
  },
});

export { monaco };
