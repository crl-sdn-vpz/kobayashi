import type {
  ActiveRoundState,
  ClientMessage,
  CodeLanguage,
  CodingState,
  LineRange,
} from "@kobayashi/protocol";
import { CODE_LANGUAGES } from "@kobayashi/protocol";
import { useEffect, useRef, useState } from "react";
import { CodeEditor } from "../editor/CodeEditor.tsx";
import type { AssembledAnswer } from "../speech/answer.ts";
import type { Voice } from "../speech/useVoice.ts";
import { strings } from "../strings.ts";
import { EndingCard, type PresenceState } from "./Round.tsx";
import { WorkPanel } from "./WorkPanel.tsx";

const s = strings.coding;
/** The editor's content goes to the server this long after the candidate stops typing. */
const CODE_SYNC_MS = 800;

type Compose = (answer: AssembledAnswer) => ClientMessage;

interface CodingProps {
  active: ActiveRoundState;
  coding: CodingState;
  receivedAt: number;
  voice: Voice;
  presence: PresenceState;
  ending: boolean;
  send: (message: ClientMessage) => void;
  /** Routes the next spoken answer into a checkpoint while one is waiting for its explanation. */
  setCompose: (compose: Compose | undefined) => void;
}

export function CodingMain({
  active,
  coding,
  receivedAt,
  voice,
  presence,
  ending,
  send,
  setCompose,
}: CodingProps) {
  const [language, setLanguage] = useState<CodeLanguage>(coding.language);
  const [selection, setSelection] = useState<LineRange | null>(null);
  const [autocomplete, setAutocomplete] = useState(coding.autocomplete);
  // The checkpoint waiting for the candidate's explanation; null selection means the whole file.
  const [pending, setPending] = useState<{ selection: LineRange | null } | null>(null);
  const code = useRef(coding.code);
  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const sync = (lang: CodeLanguage, assist: boolean) => {
    if (syncTimer.current) clearTimeout(syncTimer.current);
    syncTimer.current = null;
    send({ type: "code_update", code: code.current, language: lang, autocomplete: assist });
  };
  useEffect(() => () => clearTimeout(syncTimer.current ?? undefined), []);

  const checkpoint = (text: string, answer?: AssembledAnswer): ClientMessage => {
    if (syncTimer.current) clearTimeout(syncTimer.current);
    syncTimer.current = null;
    const message: ClientMessage = {
      type: "checkpoint",
      text,
      alternatives: answer?.alternatives ?? [],
      speakingMs: answer?.speakingMs ?? 0,
      code: code.current,
      language,
      selection: pending?.selection ?? null,
      autocomplete,
    };
    setPending(null);
    return message;
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: `checkpoint` reads the latest state each render
  useEffect(() => {
    setCompose(pending ? (answer) => checkpoint(answer.text, answer) : undefined);
    return () => setCompose(undefined);
  }, [pending, language, autocomplete]);

  const since = ending
    ? coding.sinceCheckpointMs
    : coding.sinceCheckpointMs + (voice.now - receivedAt);
  const minutes = Math.floor(since / 60_000);
  const problem = coding.problem;

  return (
    <main className="coding">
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
        <p className="nudge-note">{s.nudgeNote(coding.nudgeAfterMs / 60_000)}</p>
      </section>

      <section className="code-pane">
        <div className="code-toolbar">
          <span className="row" style={{ gap: 8 }}>
            <label htmlFor="language">{s.fileName(language)}</label>
            <select
              id="language"
              value={language}
              disabled={ending}
              onChange={(e) => {
                const next = e.target.value as CodeLanguage;
                setLanguage(next);
                sync(next, autocomplete);
              }}
            >
              {CODE_LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  {s.languages[l]}
                </option>
              ))}
            </select>
            <label className="assist-toggle" title={s.autocompleteHelp}>
              <input
                type="checkbox"
                checked={autocomplete}
                disabled={ending}
                onChange={(e) => {
                  setAutocomplete(e.target.checked);
                  sync(language, e.target.checked);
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
          initialCode={coding.code}
          language={language}
          readOnly={ending}
          autocomplete={autocomplete}
          highlight={pending?.selection ?? null}
          onChange={(text) => {
            code.current = text;
            if (syncTimer.current) clearTimeout(syncTimer.current);
            syncTimer.current = setTimeout(() => sync(language, autocomplete), CODE_SYNC_MS);
          }}
          onSelect={setSelection}
          onPaste={(paste) => send({ type: "paste", where: "code", ...paste })}
          onBurst={(burst) => send({ type: "typing_burst", ...burst })}
        />
        <div className="code-footer">
          {ending ? (
            <EndingCard active={active} send={send} />
          ) : pending ? (
            <>
              <span className="checkpoint-note" role="status">
                {s.explainNow(pending.selection)}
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
              <span className="muted">{selection ? s.selected(selection) : s.selectHint}</span>
              <button
                type="button"
                className="btn primary"
                onClick={() => setPending({ selection })}
              >
                {selection ? s.checkpointPiece : s.checkpointAll}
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
