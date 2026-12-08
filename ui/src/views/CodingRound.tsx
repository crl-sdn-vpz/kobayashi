import type {
  ActiveRoundState,
  ClientMessage,
  CodeLanguage,
  CodingState,
  LineRange,
} from "@kobayashi/protocol";
import { CODE_LANGUAGES, QUIET_WARNING_MS } from "@kobayashi/protocol";
import { useEffect, useRef, useState } from "react";
import { CodeEditor } from "../editor/CodeEditor.tsx";
import type { AssembledAnswer } from "../speech/answer.ts";
import type { Voice } from "../speech/useVoice.ts";
import { strings } from "../strings.ts";
import { EndingCard, MicButton, Presence, Transcript } from "./Round.tsx";

const s = strings.coding;
/** The editor's content goes to the server this long after the candidate stops typing. */
const CODE_SYNC_MS = 800;

type Compose = (answer: AssembledAnswer) => ClientMessage;

interface CodingProps {
  active: ActiveRoundState;
  coding: CodingState;
  receivedAt: number;
  voice: Voice;
  presence: string;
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
  // Talking, or an answer about to be sent, is not quiet; otherwise count on from the server's figure.
  const speakingNow = voice.talking || voice.sendAt !== null || voice.speaking;
  const quiet = ending || speakingNow ? 0 : coding.quietMs + (voice.now - receivedAt);
  const quietLeft = coding.quietAfterMs - quiet;
  const lastLine = [...active.transcript].reverse().find((t) => t.speaker === "interviewer");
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
        />
        <div className="code-footer">
          {ending ? (
            <EndingCard />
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

      <Transcript active={active} mode={voice.mode}>
        <div className="presence-row">
          <Presence speaking={voice.speaking} small />
          <div className="stack" style={{ gap: 0 }}>
            <span style={{ fontWeight: 600 }}>{strings.round.interviewer}</span>
            <span className="label red">{presence.replace(/^INTERVIEWER · /, "")}</span>
          </div>
        </div>
        {lastLine && (
          <div className="now-card" aria-live="polite">
            <span className="label primary">{s.now}</span>
            <p>{lastLine.text}</p>
          </div>
        )}
        {!ending && quietLeft <= QUIET_WARNING_MS && (
          <p className="quiet-warning" role="status">
            {quietLeft > 0
              ? s.quietSoon(Math.floor(quiet / 60_000), Math.ceil(quietLeft / 1000))
              : s.quietNow}
          </p>
        )}
        {!ending && (
          <div className="talk-row">
            <MicButton voice={voice} small />
            <div className="stack" style={{ gap: 2 }}>
              <span style={{ fontWeight: 600 }}>{voice.talking ? s.talking : s.hold}</span>
              {voice.sendAt !== null && !voice.talking && (
                <span className="muted" role="status">
                  {strings.round.sendingIn(
                    Math.max(0, Math.ceil((voice.sendAt - voice.now) / 1000)),
                  )}
                </span>
              )}
              {voice.interim && <span className="interim">{voice.interim}</span>}
              {voice.mode === "none" && <span className="errors">{strings.round.noSpeech}</span>}
              {voice.micError && <span className="errors">{voice.micError}</span>}
            </div>
          </div>
        )}
      </Transcript>
    </main>
  );
}
