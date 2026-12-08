import { type ActiveRoundState, ANSWER_WINDOW_MS, type ClientMessage } from "@kobayashi/protocol";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { strings } from "../strings.ts";
import { AnswerWindow } from "./answer-window.ts";
import { type AssembledAnswer, assembleAnswer, type Segment } from "./answer.ts";
import { PushToTalk, type RecognitionMode, recognitionMode } from "./recognition.ts";
import type { Speaker } from "./speaker.ts";

/** After the talk key is released, the answer is sent unless the candidate keeps talking within this time. */
const SEND_AFTER_MS = 3000;

export function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const id = setInterval(() => setNow(performance.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

/** True when a key event belongs to a text field or the code editor, where Space types. */
export function inTextField(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    (target instanceof Element && target.closest(".monaco-editor") !== null)
  );
}

interface VoiceOptions {
  active: ActiveRoundState;
  speaker: Speaker;
  send: (message: ClientMessage) => void;
  ending: boolean;
  /** Turns the spoken answer into the message to send; by default an `answer`. */
  compose?: (answer: AssembledAnswer, startDelayMs: number | null) => ClientMessage;
}

/**
 * Push-to-talk for a round: hold Space (or Ctrl+Space, which also works inside the code editor)
 * to talk. The answer is sent a few seconds after release, and the realistic-pace window opens
 * when the interviewer finishes a question.
 */
export function useVoice({ active, speaker, send, ending, compose }: VoiceOptions) {
  const now = useNow(250);
  const [mode, setMode] = useState<RecognitionMode | null>(null);
  const [speaking, setSpeaking] = useState(speaker.speaking);
  const [talking, setTalking] = useState(false);
  const [interim, setInterim] = useState("");
  const [sendAt, setSendAt] = useState<number | null>(null);
  const [micError, setMicError] = useState<string | null>(null);
  const segments = useRef<Segment[]>([]);
  // Whether the talk key is held, even if recognition failed to start: releasing always ends it.
  const holding = useRef(false);
  const vocabulary = active.vocabulary.join("\n");
  const endingRef = useRef(ending);
  endingRef.current = ending;
  const composeRef = useRef(compose);
  composeRef.current = compose;
  const answerWindow = useRef(new AnswerWindow(ANSWER_WINDOW_MS));
  const startDelay = useRef<number | null>(null);
  const transcriptRef = useRef(active.transcript);
  transcriptRef.current = active.transcript;
  // Coding rounds: the candidate may be typing, so a silent start is not a missed answer.
  const timed = active.pace === "realistic" && active.type !== "coding";

  useEffect(() => {
    recognitionMode().then(setMode);
  }, []);

  // When the interviewer finishes speaking a question, the time to start answering begins.
  useEffect(
    () =>
      speaker.onChange((isSpeaking) => {
        setSpeaking(isSpeaking);
        const last = transcriptRef.current.at(-1);
        const asked =
          last?.speaker === "interviewer" &&
          (last.kind === "question" || last.kind === "follow_up");
        if (!isSpeaking && asked && segments.current.length === 0) {
          answerWindow.current.open(performance.now());
        }
      }),
    [speaker],
  );

  const ptt = useMemo(
    () =>
      mode && mode !== "none"
        ? new PushToTalk({
            mode,
            vocabulary: vocabulary ? vocabulary.split("\n") : [],
            onInterim: setInterim,
            onError: (code) =>
              setMicError(
                code === "not-allowed"
                  ? strings.round.micDenied
                  : `Speech recognition error: ${code}`,
              ),
          })
        : null,
    [mode, vocabulary],
  );

  const sendNow = useCallback(() => {
    const answer = assembleAnswer(segments.current);
    segments.current = [];
    setSendAt(null);
    setInterim("");
    const delay = startDelay.current;
    startDelay.current = null;
    if (answer)
      send(
        composeRef.current
          ? composeRef.current(answer, delay)
          : { type: "answer", ...answer, ...(delay !== null ? { startDelayMs: delay } : {}) },
      );
    send({ type: "talk", talking: false });
  }, [send]);

  const discard = useCallback(() => {
    segments.current = [];
    startDelay.current = null;
    setSendAt(null);
    setInterim("");
    send({ type: "talk", talking: false });
  }, [send]);

  const startTalking = useCallback(() => {
    if (endingRef.current || !ptt || ptt.active) return;
    speaker.cancel();
    const delay = answerWindow.current.start(performance.now());
    if (segments.current.length === 0 && delay !== null) startDelay.current = delay;
    setMicError(null);
    setSendAt(null);
    holding.current = true;
    setTalking(true);
    ptt.start();
    // The candidate's turn: never quiet, and the interviewer's next line waits until it ends.
    send({ type: "talk", talking: true });
  }, [ptt, speaker, send]);

  const stopTalking = useCallback(async () => {
    if (!holding.current) return;
    holding.current = false;
    setTalking(false);
    const segment = ptt?.active ? await ptt.stop() : null;
    if (segment) segments.current.push(segment);
    // The turn lasts until the answer is sent or discarded; with nothing heard, it ends now.
    if (segments.current.length > 0) setSendAt(performance.now() + SEND_AFTER_MS);
    else send({ type: "talk", talking: false });
  }, [ptt, send]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const field = inTextField(e.target);
      if (e.code === "Space" && (e.ctrlKey || !field || holding.current)) {
        // Captured before the editor sees it: Ctrl+Space would open its suggestions.
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) startTalking();
      } else if (field) {
        return;
      } else if (e.key === "Enter" && segments.current.length > 0) {
        e.preventDefault();
        sendNow();
      } else if (e.key === "Escape" && segments.current.length > 0) {
        discard();
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space" && holding.current) {
        e.preventDefault();
        stopTalking();
      }
    };
    window.addEventListener("keydown", down, { capture: true });
    window.addEventListener("keyup", up, { capture: true });
    return () => {
      window.removeEventListener("keydown", down, { capture: true });
      window.removeEventListener("keyup", up, { capture: true });
    };
  }, [startTalking, stopTalking, sendNow, discard]);

  useEffect(() => {
    if (sendAt !== null && !talking && now >= sendAt) sendNow();
  }, [now, sendAt, talking, sendNow]);

  useEffect(() => {
    if (!ending && timed && !talking && answerWindow.current.expired(now)) {
      send({ type: "no_start", afterMs: ANSWER_WINDOW_MS });
    }
  }, [now, talking, ending, timed, send]);
  const windowLeft = !ending && timed && !talking ? answerWindow.current.left(now) : null;

  return {
    now,
    mode,
    ptt,
    speaking,
    talking,
    interim,
    sendAt,
    micError,
    windowLeft,
    startTalking,
    stopTalking,
    sendNow,
    discard,
  };
}

export type Voice = ReturnType<typeof useVoice>;
