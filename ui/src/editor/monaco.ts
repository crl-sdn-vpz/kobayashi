/**
 * Monaco with syntax highlighting, and completions only when the candidate turns autocomplete on
 * (the editor decides when to show them). Never errors or execution: an interview pad shows neither. Loaded
 * on demand by the coding round, so other views never download it. Everything is bundled: the
 * worker and the codicon font are served by the local server, nothing comes from a CDN.
 */
import * as monaco from "monaco-editor/editor";
import EditorWorker from "monaco-editor/editor/editor.worker?worker";
import TsWorker from "monaco-editor/languages/features/typescript/ts.worker?worker";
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
import {
  javascriptDefaults,
  typescriptDefaults,
} from "monaco-editor/languages/features/typescript/register";
import {
  PYTHON_BUILTINS,
  PYTHON_KEYWORDS,
  PYTHON_MEMBERS,
  PYTHON_MODULES,
} from "./python-completions.ts";

self.MonacoEnvironment = {
  getWorker: (_id: string, label: string) =>
    label === "typescript" || label === "javascript" ? new TsWorker() : new EditorWorker(),
};

export const THEME = "kobayashi-light";

monaco.editor.defineTheme(THEME, {
  base: "vs",
  inherit: true,
  rules: [
    { token: "keyword", foreground: "B0136E", fontStyle: "bold" },
    { token: "comment", foreground: "4A5591", fontStyle: "italic" },
    { token: "string", foreground: "2F4FB5" },
    { token: "number", foreground: "2F4FB5" },
    { token: "type", foreground: "1D2A6B", fontStyle: "bold" },
  ],
  colors: {
    "editor.background": "#FFFAF2",
    "editor.foreground": "#1D2A6B",
    "editorLineNumber.foreground": "#4A5591",
    "editorLineNumber.activeForeground": "#2F4FB5",
    "editor.lineHighlightBackground": "#F4EFE6",
    "editor.selectionBackground": "#FF9CC680",
    "editorCursor.foreground": "#FF48B0",
    "editorIndentGuide.background1": "#E3DED2",
  },
});

export { monaco };

// TypeScript and JavaScript: completions and hovers from the TypeScript service, but no
// diagnostics, so a red underline never points out a bug the candidate should find.
for (const defaults of [typescriptDefaults, javascriptDefaults]) {
  defaults.setDiagnosticsOptions({
    noSemanticValidation: true,
    noSyntaxValidation: true,
    noSuggestionDiagnostics: true,
  });
}

// Python: a fixed list (see python-completions.ts); after a dot, every known member.
monaco.languages.registerCompletionItemProvider("python", {
  triggerCharacters: ["."],
  provideCompletionItems(model, position) {
    const word = model.getWordUntilPosition(position);
    const range = new monaco.Range(
      position.lineNumber,
      word.startColumn,
      position.lineNumber,
      word.endColumn,
    );
    const before = model.getLineContent(position.lineNumber).slice(0, word.startColumn - 1);
    const kinds = monaco.languages.CompletionItemKind;
    if (before.endsWith(".")) {
      return {
        suggestions: Object.entries(PYTHON_MEMBERS).flatMap(([owner, members]) =>
          members.map((name) => ({
            label: name,
            kind: kinds.Method,
            detail: owner,
            insertText: name,
            range,
          })),
        ),
      };
    }
    return {
      suggestions: [
        ...PYTHON_KEYWORDS.map((k) => ({ label: k, kind: kinds.Keyword, insertText: k, range })),
        ...PYTHON_BUILTINS.map((b) => ({ label: b, kind: kinds.Function, insertText: b, range })),
        ...PYTHON_MODULES.map((m) => ({ label: m, kind: kinds.Module, insertText: m, range })),
      ],
    };
  },
});
