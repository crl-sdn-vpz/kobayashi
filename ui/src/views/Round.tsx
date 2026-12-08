import {
  type ActiveRoundState,
  ANSWER_WINDOW_MS,
  type AppState,
  type ClientMessage,
  type TranscriptEntry,
} from "@kobayashi/protocol";
import { useEffect, useRef, useState } from "react";
import { Kobi, type KobiMood } from "../components/Kobi.tsx";
import { clock, duration, seconds } from "../format.ts";
import type { Speaker } from "../speech/speaker.ts";
import { useVoice, type Voice } from "../speech/useVoice.ts";
import { strings } from "../strings.ts";
import { BoardMain } from "./BoardRound.tsx";
import { CodingMain } from "./CodingRound.tsx";
import { ProjectMain } from "./ProjectRound.tsx";

const s = strings.round;

interface RoundProps {
  active: ActiveRoundState;
  modelState: AppState["modelState"];
  receivedAt: number;
  speaker: Speaker;
  send: (message: ClientMessage) => void;
}

export function RoundView({ active, modelState, receivedAt, speaker, send }: RoundProps) {
  // Set the moment the candidate confirms End round, before the server's state arrives.
  const [endSentAt, setEndSentAt] = useState<number | null>(null);
  const ending = active.ending || endSentAt !== null;
  const coding = active.type === "coding" ? active.coding : null;
  const board = active.type === "whiteboard" ? active.board : null;
  const work = coding ?? board;
  // A coding checkpoint waiting for the candidate's explanation: the next answer becomes it.
  const compose = useRef<Parameters<typeof useVoice>[0]["compose"]>(undefined);
  const voice = useVoice({
    active,
    speaker,
    send,
    ending,
    compose: (answer, delay) =>
      compose.current
        ? compose.current(answer, delay)
        : { type: "answer", ...answer, ...(delay !== null ? { startDelayMs: delay } : {}) },
  });

  // Integrity: leaving the page (another tab or window) is reported, never blocked.
  useEffect(() => {
    if (ending) return;
    let away = false;
    const check = () => {
      const now = document.hidden || !document.hasFocus();
      if (now === away) return;
      away = now;
      send({ type: "focus", away });
    };
    window.addEventListener("blur", check);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.removeEventListener("blur", check);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [ending, send]);

  // The clock stops when the round is ending: the server froze it, or the candidate just pressed End.
  const remaining = active.ending
    ? active.remainingMs
    : active.remainingMs - ((endSentAt ?? voice.now) - receivedAt);
  const elapsed = active.minutes * 60_000 - remaining;
  const presence: PresenceState = ending
    ? { text: s.writingVerdict, mood: "think" }
    : voice.speaking
      ? { text: s.speaking, mood: "talk" }
      : modelState === "listening"
        ? { text: s.listening, mood: voice.talking ? "listen" : "idle" }
        : { text: s.thinking, mood: "think" };

  return (
    <>
      <div className="topbar round-bar">
        <span className="label">
          {coding
            ? strings.coding.header(active.round, active.title)
            : board
              ? strings.board.header(active.round, active.title)
              : s.header(active.round, active.title)}
        </span>
        <div className="row" style={{ gap: 24 }}>
          <span className="label">
            {work
              ? strings.coding.checkpoints(work.checkpoints)
              : s.question(Math.max(1, active.questions))}
          </span>
          <span className="timer" role="timer" aria-label="Time left">
            {clock(remaining)}
          </span>
          <button
            type="button"
            className="btn"
            disabled={ending}
            onClick={() => {
              const confirmText = coding
                ? strings.coding.endConfirm
                : board
                  ? strings.board.endConfirm
                  : s.endConfirm;
              if (!window.confirm(confirmText)) return;
              setEndSentAt(performance.now());
              send({ type: "end_round" });
            }}
          >
            {ending ? (
              <span className="working-line">
                <span className="spinner" aria-hidden="true" />
                {s.endingButton}
              </span>
            ) : work ? (
              strings.coding.end
            ) : (
              s.end
            )}
          </button>
        </div>
      </div>
      <div className="progress" aria-hidden="true">
        <div
          style={{
            width: `${Math.min(100, Math.max(0, (elapsed / (active.minutes * 60_000)) * 100))}%`,
          }}
        />
      </div>
      {coding?.project ? (
        <ProjectMain
          active={active}
          coding={coding}
          project={coding.project}
          receivedAt={receivedAt}
          voice={voice}
          presence={presence}
          ending={ending}
          send={send}
          setCompose={(fn) => {
            compose.current = fn;
          }}
        />
      ) : coding ? (
        <CodingMain
          active={active}
          coding={coding}
          receivedAt={receivedAt}
          voice={voice}
          presence={presence}
          ending={ending}
          send={send}
          setCompose={(fn) => {
            compose.current = fn;
          }}
        />
      ) : board ? (
        <BoardMain
          active={active}
          board={board}
          receivedAt={receivedAt}
          voice={voice}
          presence={presence}
          ending={ending}
          send={send}
          setCompose={(fn) => {
            compose.current = fn;
          }}
        />
      ) : (
        <VoiceMain
          active={active}
          voice={voice}
          presence={presence}
          ending={ending}
          speaker={speaker}
          send={send}
        />
      )}
    </>
  );
}

function VoiceMain({
  active,
  voice,
  presence,
  ending,
  speaker,
  send,
}: {
  active: ActiveRoundState;
  voice: Voice;
  presence: PresenceState;
  ending: boolean;
  speaker: Speaker;
  send: (message: ClientMessage) => void;
}) {
  const { mode, talking, interim, sendAt, micError, windowLeft, now } = voice;
  const lastQuestion = [...active.transcript].reverse().find((t) => t.speaker === "interviewer");
  return (
    <main className="round">
      <section>
        <div className="stack" style={{ alignItems: "center", gap: 16 }}>
          <Kobi mood={presence.mood} size={150} />
          <span className="label red">{presence.text}</span>
        </div>
        <h1 className="question" aria-live="polite">
          {lastQuestion?.text ?? s.waitingFirst}
        </h1>
        {!ending && <p className="muted">{s.nextHint}</p>}
        {ending ? (
          <EndingCard active={active} send={send} />
        ) : (
          <div className="stack" style={{ alignItems: "center", gap: 14 }}>
            <MicButton voice={voice} />
            <span style={{ fontWeight: 600 }}>{talking ? s.talking : s.hold}</span>
            {windowLeft !== null && (
              <p className="window" role="timer" data-urgent={windowLeft <= 2_000}>
                {s.window(Math.ceil(windowLeft / 1000))}
                <span className="window-bar" aria-hidden="true">
                  <span style={{ width: `${(windowLeft / ANSWER_WINDOW_MS) * 100}%` }} />
                </span>
              </p>
            )}
            <p className="interim">{interim}</p>
            {sendAt !== null && !talking && (
              <p className="pending" role="status">
                {s.sendingIn(Math.max(0, Math.ceil((sendAt - now) / 1000)))}
              </p>
            )}
            {mode === "none" && <p className="errors">{s.noSpeech}</p>}
            {micError && <p className="errors">{micError}</p>}
            {lastQuestion && (
              <button
                type="button"
                className="btn"
                style={{ color: "var(--muted)" }}
                onClick={() => speaker.say(lastQuestion.text)}
              >
                {s.repeat}
              </button>
            )}
          </div>
        )}
      </section>
      <Transcript active={active} mode={mode} />
    </main>
  );
}

/** What the interviewer is doing, in words and as Kobi's face. */
export interface PresenceState {
  text: string;
  mood: KobiMood;
}

/** While Claude writes the verdict: the one integrity question, asked before the verdict. */
export function EndingCard({
  active,
  send,
}: {
  active: ActiveRoundState;
  send: (message: ClientMessage) => void;
}) {
  return (
    <div className="ending-card">
      <p role="status">
        <span className="spinner" aria-hidden="true" />
        {s.endingCard}
      </p>
      <SelfDeclaration
        sessionId={active.sessionId}
        round={active.round}
        declared={active.integrity?.selfDeclared ?? null}
        send={send}
      />
    </div>
  );
}

/** "No outside help": the candidate's own statement. Reported, never checked. */
export function SelfDeclaration({
  sessionId,
  round,
  declared,
  send,
}: {
  sessionId: string;
  round: number;
  declared: boolean | null;
  send: (message: ClientMessage) => void;
}) {
  // Shown at once; the server's copy catches up with the next state.
  const [checked, setChecked] = useState(declared === true);
  return (
    <label className="self-declare">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => {
          setChecked(e.target.checked);
          send({ type: "self_declare", sessionId, round, noHelp: e.target.checked });
        }}
      />
      {strings.integrity.declare}
    </label>
  );
}

export function MicButton({ voice, small }: { voice: Voice; small?: boolean }) {
  return (
    <button
      type="button"
      className={small ? "mic small" : "mic"}
      aria-label={s.holdButton}
      data-active={voice.talking}
      disabled={!voice.ptt}
      onPointerDown={voice.startTalking}
      onPointerUp={voice.stopTalking}
      onPointerLeave={voice.stopTalking}
    >
      <svg
        width={small ? 24 : 34}
        height={small ? 24 : 34}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <rect x="9" y="3" width="6" height="11" rx="3" />
        <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
      </svg>
    </button>
  );
}

/** The transcript panel; keeps the newest line in view. */
export function Transcript({
  active,
  mode,
  children,
}: {
  active: ActiveRoundState;
  mode: Voice["mode"];
  children?: React.ReactNode;
}) {
  const asideRef = useRef<HTMLElement>(null);
  const lines = active.transcript.length;
  useEffect(() => {
    const aside = asideRef.current;
    if (lines > 0 && aside) aside.scrollTo({ top: aside.scrollHeight, behavior: "smooth" });
  }, [lines]);
  return (
    <aside aria-label={s.transcript} ref={asideRef}>
      {children}
      <span className="label">{s.transcript}</span>
      {active.transcript.map((entry) => (
        <Entry key={`${entry.speaker}-${entry.elapsedMs}`} entry={entry} />
      ))}
      {mode && mode !== "none" && (
        <div className="privacy">{mode === "local" ? s.privacyLocal : s.privacyRemote}</div>
      )}
    </aside>
  );
}

function Entry({ entry }: { entry: TranscriptEntry }) {
  if (entry.speaker === "note") {
    return (
      <div className="entry note">
        <span className="label red">
          {clock(entry.elapsedMs)} · {entry.text}
        </span>
      </div>
    );
  }
  const who = entry.speaker === "interviewer" ? s.interviewer : s.you;
  const parts = [who, clock(entry.elapsedMs)];
  if (entry.kind === "follow_up") parts.push(s.followUp);
  if (entry.checkpoint !== undefined) parts.push(strings.coding.checkpointLabel(entry.checkpoint));
  if (entry.region !== undefined) parts.push(strings.board.regionLabel(entry.region));
  if (entry.startDelayMs !== undefined) parts.push(s.startedAfter(seconds(entry.startDelayMs)));
  if (entry.speakingMs) parts.push(duration(entry.speakingMs));
  return (
    <div className={`entry ${entry.speaker}`}>
      <span className={entry.speaker === "interviewer" ? "label red" : "label primary"}>
        {parts.join(" · ")}
      </span>
      <p>{entry.text}</p>
    </div>
  );
}
