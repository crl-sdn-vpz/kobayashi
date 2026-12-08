import type { CodeLanguage, LineRange } from "@kobayashi/protocol";
import { useEffect, useRef, useState } from "react";
import { strings } from "../strings.ts";

type Monaco = typeof import("./monaco.ts");
type Editor = ReturnType<Monaco["monaco"]["editor"]["create"]>;

interface CodeEditorProps {
  /** Only read on mount: afterwards the editor owns its text. */
  initialCode: string;
  language: CodeLanguage;
  readOnly: boolean;
  /** Suggestions while typing, parameter hints and hovers; off as in most interview pads. */
  autocomplete: boolean;
  /** Lines to highlight (the checkpoint being explained). */
  highlight: LineRange | null;
  onChange: (code: string) => void;
  /** The selected lines, or null when nothing is selected. */
  onSelect: (range: LineRange | null) => void;
}

export function CodeEditor({
  initialCode,
  language,
  readOnly,
  autocomplete,
  highlight,
  onChange,
  onSelect,
}: CodeEditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState<{ api: Monaco; editor: Editor } | null>(null);
  const [failed, setFailed] = useState(false);
  const callbacks = useRef({ onChange, onSelect });
  callbacks.current = { onChange, onSelect };
  const initial = useRef({ initialCode, language, readOnly });

  useEffect(() => {
    let editor: Editor | null = null;
    let cancelled = false;
    import("./monaco.ts").then(
      (api) => {
        if (cancelled || !host.current) return;
        const { monaco, THEME } = api;
        editor = monaco.editor.create(host.current, {
          value: initial.current.initialCode,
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
        editor.onDidChangeModelContent(() => callbacks.current.onChange(editor?.getValue() ?? ""));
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
      editor?.dispose();
    };
  }, []);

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
