import type {
  ActiveRoundState,
  ClientMessage,
  CodingState,
  LineRange,
  ProjectFile,
  ProjectState,
  ScriptRunView,
  TestRunView,
} from "@kobayashi/protocol";
import { languageOfPath, sourcePathSchema } from "@kobayashi/protocol";
import { useEffect, useRef, useState } from "react";
import { CodeEditor } from "../editor/CodeEditor.tsx";
import type { AssembledAnswer } from "../speech/answer.ts";
import type { Voice } from "../speech/useVoice.ts";
import { strings } from "../strings.ts";
import { EndingCard, type PresenceState } from "./Round.tsx";
import { WorkPanel } from "./WorkPanel.tsx";

const s = strings.coding;
const p = strings.project;
/** The project goes to the server this long after the candidate stops typing. */
const PROJECT_SYNC_MS = 800;
const TESTS_PREFIX = "tests/visible/";

type Compose = (answer: AssembledAnswer) => ClientMessage;

interface ProjectProps {
  active: ActiveRoundState;
  coding: CodingState;
  project: ProjectState;
  receivedAt: number;
  voice: Voice;
  presence: PresenceState;
  ending: boolean;
  send: (message: ClientMessage) => void;
  setCompose: (compose: Compose | undefined) => void;
}

/**
 * A runnable coding round: the problem and the project's files, the editor, the live preview and
 * the visible tests, and the interviewer's panel.
 */
export function ProjectMain({
  active,
  coding,
  project,
  receivedAt,
  voice,
  presence,
  ending,
  send,
  setCompose,
}: ProjectProps) {
  const contents = useRef(new Map(project.files.map((f) => [f.path, f.content])));
  const [paths, setPaths] = useState(() => project.files.map((f) => f.path));
  // The project's starting files stay: the base and the tests need them. Added files can go.
  const [kept] = useState(() => new Set(project.files.map((f) => f.path)));
  const [open, setOpen] = useState(project.active);
  const [selection, setSelection] = useState<LineRange | null>(null);
  const [autocomplete, setAutocomplete] = useState(coding.autocomplete);
  // The checkpoint waiting for the candidate's explanation; null selection means the whole file.
  const [pending, setPending] = useState<{ file: string; selection: LineRange | null } | null>(
    null,
  );
  const [panel, setPanel] = useState<"preview" | "tests">("preview");
  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const testOpen = open.startsWith(TESTS_PREFIX);
  const editing = testOpen ? project.active : open;

  const files = (): ProjectFile[] =>
    [...contents.current].map(([path, content]) => ({ path, content }));

  const sync = (assist = autocomplete, activePath = editing) => {
    if (syncTimer.current) clearTimeout(syncTimer.current);
    syncTimer.current = null;
    send({ type: "project_update", files: files(), active: activePath, autocomplete: assist });
  };
  useEffect(() => () => clearTimeout(syncTimer.current ?? undefined), []);

  const checkpoint = (text: string, answer?: AssembledAnswer): ClientMessage => {
    if (syncTimer.current) clearTimeout(syncTimer.current);
    syncTimer.current = null;
    const file = pending?.file ?? editing;
    const message: ClientMessage = {
      type: "checkpoint",
      text,
      alternatives: answer?.alternatives ?? [],
      speakingMs: answer?.speakingMs ?? 0,
      code: contents.current.get(file) ?? "",
      language: languageOfPath(file),
      selection: pending?.selection ?? null,
      autocomplete,
      file,
      files: files(),
    };
    setPending(null);
    return message;
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: `checkpoint` reads the latest state each render
  useEffect(() => {
    setCompose(pending ? (answer) => checkpoint(answer.text, answer) : undefined);
    return () => setCompose(undefined);
  }, [pending, autocomplete, open]);

  const openFile = (path: string) => {
    setSelection(null);
    setOpen(path);
    if (!path.startsWith(TESTS_PREFIX)) sync(autocomplete, path);
  };

  const addFile = (path: string) => {
    contents.current.set(path, "");
    setPaths([...contents.current.keys()]);
    setOpen(path);
    sync(autocomplete, path);
  };

  const removeFile = (path: string) => {
    if (!window.confirm(p.deleteConfirm(path))) return;
    contents.current.delete(path);
    setPaths([...contents.current.keys()]);
    const fallback = contents.current.has(project.active)
      ? project.active
      : ([...contents.current.keys()][0] ?? project.active);
    const next = open === path ? fallback : open;
    setOpen(next);
    sync(autocomplete, next.startsWith(TESTS_PREFIX) ? fallback : next);
  };

  const since = ending
    ? coding.sinceCheckpointMs
    : coding.sinceCheckpointMs + (voice.now - receivedAt);
  const minutes = Math.floor(since / 60_000);
  const problem = coding.problem;
  const testFile = project.visibleTests.find((t) => `${TESTS_PREFIX}${t.name}` === open);

  return (
    <main className="coding project">
      <section className="problem">
        <span className="label primary">{s.problem}</span>
        {problem ? (
          <>
            <h1>{problem.title}</h1>
            <p className="muted statement">{problem.statement}</p>
            {problem.requirements.length > 0 && (
              <ul className="muted">
                {problem.requirements.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <p className="muted">{s.noProblem}</p>
        )}
        <FileTree
          paths={paths}
          kept={kept}
          tests={project.visibleTests.map((t) => `${TESTS_PREFIX}${t.name}`)}
          open={open}
          disabled={ending}
          onOpen={openFile}
          onAdd={addFile}
          onRemove={removeFile}
        />
      </section>

      <section className="code-pane">
        <div className="code-toolbar">
          <span className="row" style={{ gap: 8 }}>
            <span className="file-name">{open}</span>
            {testFile && <span className="label">{p.readOnly}</span>}
            <label className="assist-toggle" title={s.autocompleteHelp}>
              <input
                type="checkbox"
                checked={autocomplete}
                disabled={ending}
                onChange={(e) => {
                  setAutocomplete(e.target.checked);
                  sync(e.target.checked);
                }}
              />
              {s.autocomplete}
            </label>
          </span>
          <span>
            {strings.integrity.pastesLive(active.integrity?.pastes ?? 0)} ·{" "}
            {coding.checkpoints === 0 ? s.noCheckpointYet(minutes) : s.sinceCheckpoint(minutes)}
          </span>
        </div>
        <CodeEditor
          path={open}
          initialCode={testFile ? testFile.content : (contents.current.get(open) ?? "")}
          language={languageOfPath(open)}
          readOnly={ending || testOpen}
          autocomplete={autocomplete}
          highlight={pending?.file === open ? pending.selection : null}
          onChange={(text) => {
            if (testOpen) return;
            contents.current.set(open, text);
            if (syncTimer.current) clearTimeout(syncTimer.current);
            syncTimer.current = setTimeout(() => sync(), PROJECT_SYNC_MS);
          }}
          onSelect={setSelection}
          onPaste={(paste) => send({ type: "paste", where: "code", ...paste })}
          onBurst={(burst) => send({ type: "typing_burst", ...burst })}
        />
        <RunPanel
          project={project}
          panel={panel}
          ending={ending}
          onPanel={setPanel}
          onRun={() => {
            sync();
            setPanel("preview");
            send({ type: project.runs === "script" ? "run_script" : "preview_request" });
          }}
          onTest={() => {
            sync();
            setPanel("tests");
            send({ type: "run_tests" });
          }}
        />
        <div className="code-footer">
          {ending ? (
            <EndingCard active={active} send={send} />
          ) : pending ? (
            <>
              <span className="checkpoint-note" role="status">
                {p.explainNow(pending.file, pending.selection)}
              </span>
              <div className="row" style={{ gap: 12 }}>
                <button type="button" className="btn" onClick={() => setPending(null)}>
                  {s.cancel}
                </button>
                <button type="button" className="btn" onClick={() => send(checkpoint(""))}>
                  {s.sendSilently}
                </button>
              </div>
            </>
          ) : (
            <>
              <span className="muted">{selection ? s.selected(selection) : p.selectHint}</span>
              <button
                type="button"
                className="btn primary"
                disabled={testOpen}
                onClick={() => setPending({ file: editing, selection })}
              >
                {selection ? s.checkpointPiece : p.checkpointFile}
              </button>
            </>
          )}
        </div>
      </section>

      <WorkPanel
        active={active}
        voice={voice}
        presence={presence}
        ending={ending}
        receivedAt={receivedAt}
        quietMs={coding.quietMs}
        quietAfterMs={coding.quietAfterMs}
        holdHint={s.hold}
      />
    </main>
  );
}

function FileTree({
  paths,
  kept,
  tests,
  open,
  disabled,
  onOpen,
  onAdd,
  onRemove,
}: {
  paths: string[];
  kept: Set<string>;
  tests: string[];
  open: string;
  disabled: boolean;
  onOpen: (path: string) => void;
  onAdd: (path: string) => void;
  onRemove: (path: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("src/");
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    const parsed = sourcePathSchema.safeParse(name.trim());
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? p.badName);
      return;
    }
    if (paths.includes(parsed.data)) {
      setError(p.exists);
      return;
    }
    onAdd(parsed.data);
    setAdding(false);
    setName("src/");
    setError(null);
  };

  return (
    <div className="file-tree">
      <span className="label">{p.files}</span>
      <ul>
        {[...paths].sort().map((path) => (
          <li key={path} className={path === open ? "open" : undefined}>
            <button type="button" className="file" onClick={() => onOpen(path)}>
              {path}
            </button>
            {!kept.has(path) && !disabled && (
              <button
                type="button"
                className="remove"
                aria-label={p.delete(path)}
                onClick={() => onRemove(path)}
              >
                ×
              </button>
            )}
          </li>
        ))}
      </ul>
      {!disabled &&
        (adding ? (
          <form
            className="new-file"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <input
              aria-label={p.newFileName}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setAdding(false);
              }}
            />
            {error && <span className="field-error">{error}</span>}
          </form>
        ) : (
          <button type="button" className="link-button" onClick={() => setAdding(true)}>
            {p.newFile}
          </button>
        ))}
      <span className="label">{p.tests}</span>
      <ul>
        {tests.map((path) => (
          <li key={path} className={path === open ? "open" : undefined}>
            <button type="button" className="file" onClick={() => onOpen(path)}>
              {path}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function RunPanel({
  project,
  panel,
  ending,
  onPanel,
  onRun,
  onTest,
}: {
  project: ProjectState;
  panel: "preview" | "tests";
  ending: boolean;
  onPanel: (panel: "preview" | "tests") => void;
  onRun: () => void;
  onTest: () => void;
}) {
  const { preview, lastTests, testing, script } = project;
  const scriptStack = project.runs === "script";
  const runBusy = scriptStack ? script.running : preview.building;
  return (
    <div className="run-panel">
      <div className="run-bar">
        <div className="row" role="tablist" style={{ gap: 4 }}>
          <button
            type="button"
            role="tab"
            aria-selected={panel === "preview"}
            className={panel === "preview" ? "tab on" : "tab"}
            onClick={() => onPanel("preview")}
          >
            {scriptStack ? p.outputTab : p.preview}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={panel === "tests"}
            className={panel === "tests" ? "tab on" : "tab"}
            onClick={() => onPanel("tests")}
          >
            {p.testsTab(lastTests)}
          </button>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="btn" disabled={ending || runBusy} onClick={onRun}>
            {runBusy ? (scriptStack ? p.running : p.building) : p.run}
          </button>
          <button type="button" className="btn" disabled={ending || testing} onClick={onTest}>
            {testing ? p.testing : p.test}
          </button>
        </div>
      </div>
      {panel === "preview" && scriptStack ? (
        <div className="run-body">
          {script.result ? (
            <ScriptOutput run={script.result} />
          ) : (
            <p className="muted">{p.scriptHint(project.entry)}</p>
          )}
        </div>
      ) : panel === "preview" ? (
        <div className="run-body preview-body">
          {preview.errors.length > 0 ? (
            <BuildErrors errors={preview.errors} />
          ) : preview.url ? (
            <iframe
              key={preview.seq}
              title={p.preview}
              src={preview.url}
              sandbox="allow-scripts allow-forms allow-modals"
            />
          ) : (
            <p className="muted">{p.previewHint}</p>
          )}
        </div>
      ) : (
        <div className="run-body">
          {lastTests ? <TestResults run={lastTests} /> : <p className="muted">{p.testsHint}</p>}
        </div>
      )}
    </div>
  );
}

function ScriptOutput({ run }: { run: ScriptRunView }) {
  if (!run.built) return <BuildErrors errors={run.buildErrors} />;
  return (
    <div className="test-results">
      {run.timedOut && <p className="timer-color">{p.scriptTimedOut}</p>}
      <pre className="script-output">{run.output || p.noOutput}</pre>
      {run.exitCode !== null && run.exitCode !== 0 && (
        <p className="timer-color">{p.exitCode(run.exitCode)}</p>
      )}
    </div>
  );
}

function BuildErrors({ errors }: { errors: TestRunView["buildErrors"] }) {
  return (
    <div className="build-errors">
      <span className="label timer-color">{p.buildFailed}</span>
      <ul>
        {errors.map((e) => (
          <li key={`${e.file}:${e.line}:${e.text}`}>
            {e.file && (
              <code>
                {e.file}
                {e.line ? `:${e.line}` : ""}
              </code>
            )}{" "}
            {e.text}
          </li>
        ))}
      </ul>
    </div>
  );
}

function TestResults({ run }: { run: TestRunView }) {
  if (!run.built) return <BuildErrors errors={run.buildErrors} />;
  return (
    <div className="test-results">
      {run.timedOut && <p className="timer-color">{p.timedOut}</p>}
      <ul>
        {run.tests.map((t) => (
          <li key={t.name} className={t.passed ? "pass" : "fail"}>
            <span>
              {t.passed ? "✓" : "✗"} {t.name}
            </span>
            {t.error && <pre>{t.error}</pre>}
          </li>
        ))}
      </ul>
      {run.output && (
        <>
          <span className="label">{p.output}</span>
          <pre>{run.output}</pre>
        </>
      )}
    </div>
  );
}
