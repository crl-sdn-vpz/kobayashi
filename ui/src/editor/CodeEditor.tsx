import type { CodeLanguage, LineRange } from "@kobayashi/protocol";
import { useEffect, useRef, useState } from "react";
import { BurstDetector } from "../integrity.ts";
import { strings } from "../strings.ts";

type Monaco = typeof import("./monaco.ts");
type Editor = ReturnType<Monaco["monaco"]["editor"]["create"]>;

interface CodeEditorProps {
  /**
   * Only read when the editor (or, with `path`, that file) first opens: afterwards the editor
   * owns its text.
   */
  initialCode: string;
  /**
   * Runnable rounds: the open file of a project. Each path keeps its own text, undo history and
   * scroll position while the candidate switches files.
   */
  path?: string;
  language: CodeLanguage;
  readOnly: boolean;
  /** Suggestions while typing, parameter hints and hovers; off as in most interview pads. */
  autocomplete: boolean;
  /** Lines to highlight (the checkpoint being explained). */
  highlight: LineRange | null;
  onChange: (code: string) => void;
  /** The selected lines, or null when nothing is selected. */
  onSelect: (range: LineRange | null) => void;
  /** Integrity: text pasted into the editor, from `startLine`. */
  onPaste: (paste: { chars: number; lines: number; startLine: number }) => void;
  /** Integrity: single-key typing far above hand speed. */
  onBurst: (burst: { chars: number; ms: number }) => void;
}

export function CodeEditor({
  initialCode,
  path,
  language,
  readOnly,
  autocomplete,
  highlight,
  onChange,
  onSelect,
  onPaste,
  onBurst,
}: CodeEditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState<{ api: Monaco; editor: Editor } | null>(null);
  const [failed, setFailed] = useState(false);
  const callbacks = useRef({ onChange, onSelect, onPaste, onBurst });
  callbacks.current = { onChange, onSelect, onPaste, onBurst };
  const initial = useRef({ initialCode, language, readOnly, path });
  const latestCode = useRef(initialCode);
  latestCode.current = initialCode;

  useEffect(() => {
    let editor: Editor | null = null;
    let cancelled = false;
    import("./monaco.ts").then(
      (api) => {
        if (cancelled || !host.current) return;
        const { monaco, THEME } = api;
        editor = monaco.editor.create(host.current, {
          // With a path, the file's own model is set below.
          ...(initial.current.path === undefined
            ? { value: initial.current.initialCode }
            : { model: null }),
          language: initial.current.language,
          readOnly: initial.current.readOnly,
          theme: THEME,
          automaticLayout: true,
          fontFamily: "Source Code Pro, ui-monospace, monospace",
          fontSize: 14,
          lineHeight: 24,
          minimap: { enabled: false },
          scrollBeyondLastLine: false,
          tabSize: 4,
          ...assistOptions(false),
          inlineSuggest: { enabled: false },
          codeLens: false,
          occurrencesHighlight: "off",
          selectionHighlight: false,
          contextmenu: false,
          padding: { top: 16, bottom: 16 },
        });
        const bursts = new BurstDetector();
        editor.onDidChangeModelContent(({ changes }) => {
          callbacks.current.onChange(editor?.getValue() ?? "");
          for (const change of changes) {
            // A keystroke inserts one character over nothing; pastes and completions insert more.
            if (change.text.length !== 1 || change.rangeLength !== 0) continue;
            const burst = bursts.typed(change.text, performance.now());
            if (burst) callbacks.current.onBurst(burst);
          }
        });
        editor.onDidPaste(({ range }) => {
          const pasted = editor?.getModel()?.getValueInRange(range) ?? "";
          if (pasted.length === 0) return;
          callbacks.current.onPaste({
            chars: pasted.length,
            // Text ending in a newline stops at column 1 of the next line: that line is not pasted.
            lines:
              range.endLineNumber -
              range.startLineNumber +
              (range.endColumn === 1 && range.endLineNumber > range.startLineNumber ? 0 : 1),
            startLine: range.startLineNumber,
          });
        });
        editor.onDidChangeCursorSelection(({ selection }) =>
          callbacks.current.onSelect(
            selection.isEmpty()
              ? null
              : {
                  startLine: selection.startLineNumber,
                  // A selection ending at column 1 does not include that line.
                  endLine:
                    selection.endColumn === 1 && selection.endLineNumber > selection.startLineNumber
                      ? selection.endLineNumber - 1
                      : selection.endLineNumber,
                },
          ),
        );
        editor.focus();
        setLoaded({ api, editor });
      },
      (error: unknown) => {
        console.error("Kobayashi: the code editor failed to load", error);
        setFailed(true);
      },
    );
    return () => {
      cancelled = true;
      const models = editor ? openModels.get(editor) : undefined;
      editor?.dispose();
      for (const model of models?.values() ?? []) model.model.dispose();
    };
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new file opens in the language of the moment; the effect below follows later changes
  useEffect(() => {
    if (!loaded || path === undefined) return;
    const { api, editor } = loaded;
    let models = openModels.get(editor);
    if (!models) {
      models = new Map();
      openModels.set(editor, models);
    }
    let entry = models.get(path);
    if (!entry) {
      const uri = api.monaco.Uri.parse(`file:///${path}`);
      const model =
        api.monaco.editor.getModel(uri) ??
        api.monaco.editor.createModel(latestCode.current, language, uri);
      entry = { model, view: null };
      models.set(path, entry);
    }
    editor.setModel(entry.model);
    if (entry.view) editor.restoreViewState(entry.view);
    editor.focus();
    const current = entry;
    return () => {
      current.view = editor.saveViewState();
    };
  }, [loaded, path]);

  useEffect(() => {
    const model = loaded?.editor.getModel();
    if (model) loaded?.api.monaco.editor.setModelLanguage(model, language);
  }, [loaded, language]);

  useEffect(() => {
    loaded?.editor.updateOptions({ readOnly });
  }, [loaded, readOnly]);

  useEffect(() => {
    loaded?.editor.updateOptions(assistOptions(autocomplete));
  }, [loaded, autocomplete]);

  useEffect(() => {
    if (!loaded || !highlight) return;
    const decorations = loaded.editor.createDecorationsCollection([
      {
        range: new loaded.api.monaco.Range(highlight.startLine, 1, highlight.endLine, 1),
        options: { isWholeLine: true, className: "checkpoint-lines" },
      },
    ]);
    return () => decorations.clear();
  }, [loaded, highlight]);

  return (
    <div className="code-editor" ref={host}>
      {!loaded && (
        <p className="muted editor-loading">
          {failed ? strings.coding.editorFailed : strings.coding.editorLoading}
        </p>
      )}
    </div>
  );
}

type Model = ReturnType<Monaco["monaco"]["editor"]["createModel"]>;
type ViewState = ReturnType<Editor["saveViewState"]>;

/** Each project editor's open files: their models and where the candidate left off. */
const openModels = new WeakMap<Editor, Map<string, { model: Model; view: ViewState }>>();

/** Editor options for autocomplete on or off. Other languages fall back to words in the file. */
function assistOptions(on: boolean) {
  return {
    quickSuggestions: on,
    suggestOnTriggerCharacters: on,
    wordBasedSuggestions: on ? ("currentDocument" as const) : ("off" as const),
    parameterHints: { enabled: on },
    hover: { enabled: on ? ("on" as const) : ("off" as const) },
  };
}
