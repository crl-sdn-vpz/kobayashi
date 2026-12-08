import { type ActiveRoundState, QUIET_WARNING_MS } from "@kobayashi/protocol";
import type { ReactNode } from "react";
import { Kobi } from "../components/Kobi.tsx";
import type { Voice } from "../speech/useVoice.ts";
import { strings } from "../strings.ts";
import { MicButton, type PresenceState, Transcript } from "./Round.tsx";

const s = strings.coding;

interface WorkPanelProps {
  active: ActiveRoundState;
  voice: Voice;
  presence: PresenceState;
  ending: boolean;
  receivedAt: number;
  /** The server's quiet figures for this round (coding or whiteboard). */
  quietMs: number;
  quietAfterMs: number;
  /** How to talk in this round, e.g. Ctrl+Space inside the editor. */
  holdHint: string;
  children?: ReactNode;
}

/**
 * The interviewer's side of a coding or whiteboard round: presence, the current line, the
 * think-aloud warning, push-to-talk and the transcript.
 */
export function WorkPanel({
  active,
  voice,
  presence,
  ending,
  receivedAt,
  quietMs,
  quietAfterMs,
  holdHint,
  children,
}: WorkPanelProps) {
  // Talking, or an answer about to be sent, is not quiet; otherwise count on from the server's figure.
  const speakingNow = voice.talking || voice.sendAt !== null || voice.speaking;
  const quiet = ending || speakingNow ? 0 : quietMs + (voice.now - receivedAt);
  const quietLeft = quietAfterMs - quiet;
  const lastLine = [...active.transcript].reverse().find((t) => t.speaker === "interviewer");
  return (
    <Transcript active={active} mode={voice.mode}>
      <div className="presence-row">
        <Kobi mood={presence.mood} size={64} />
        <div className="stack" style={{ gap: 0 }}>
          <span style={{ fontWeight: 600 }}>{strings.round.interviewer}</span>
          <span className="label red">{presence.text.replace(/^INTERVIEWER · /, "")}</span>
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
            <span style={{ fontWeight: 600 }}>{voice.talking ? s.talking : holdHint}</span>
            {voice.sendAt !== null && !voice.talking && (
              <span className="muted" role="status">
                {strings.round.sendingIn(Math.max(0, Math.ceil((voice.sendAt - voice.now) / 1000)))}
              </span>
            )}
            {voice.interim && <span className="interim">{voice.interim}</span>}
            {voice.mode === "none" && <span className="errors">{strings.round.noSpeech}</span>}
            {voice.micError && <span className="errors">{voice.micError}</span>}
          </div>
        </div>
      )}
      {children}
    </Transcript>
  );
}
