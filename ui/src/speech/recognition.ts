import type { Alternative } from "@kobayashi/protocol";
import { LOCALE } from "../strings.ts";
import type { Segment } from "./answer.ts";

// The Web Speech API's recognition side is not in TypeScript's DOM types; this is the part we use.
interface RecognitionAlternative {
  transcript: string;
  confidence: number;
}
interface RecognitionResult extends ArrayLike<RecognitionAlternative> {
  isFinal: boolean;
}
interface RecognitionEvent extends Event {
  results: ArrayLike<RecognitionResult>;
}
interface RecognitionErrorEvent extends Event {
  error: string;
}
interface Recognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  processLocally?: boolean;
  phrases?: unknown[];
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: RecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
interface RecognitionConstructor {
  new (): Recognition;
  available?: (options: { langs: string[]; processLocally: boolean }) => Promise<string>;
}
type PhraseConstructor = new (phrase: string, boost: number) => unknown;

const globals = globalThis as unknown as {
  SpeechRecognition?: RecognitionConstructor;
  webkitSpeechRecognition?: RecognitionConstructor;
  SpeechRecognitionPhrase?: PhraseConstructor;
};
const Recognizer = globals.SpeechRecognition ?? globals.webkitSpeechRecognition;

/** local: on this device; remote: the browser's speech service (Chrome: Google); none: unsupported. */
export type RecognitionMode = "local" | "remote" | "none";

export async function recognitionMode(): Promise<RecognitionMode> {
  if (!Recognizer) return "none";
  if (!Recognizer.available) return "remote";
  const local = await Recognizer.available({ langs: [LOCALE], processLocally: true }).catch(
    () => "unavailable",
  );
  return local === "available" ? "local" : "remote";
}

export interface PushToTalkOptions {
  mode: RecognitionMode;
  vocabulary: readonly string[];
  onInterim: (text: string) => void;
  onError: (code: string) => void;
}

const PHRASE_BOOST = 3;

/** Push-to-talk: `start` on key down, `stop` on key up resolves with what was recognized. */
export class PushToTalk {
  readonly #opts: PushToTalkOptions;
  #phrasesSupported = true;
  #current: { recognition: Recognition; startedAt: number; results: Alternative[][] } | null = null;
  #ended: Promise<Segment> | null = null;

  constructor(opts: PushToTalkOptions) {
    this.#opts = opts;
  }

  get active(): boolean {
    return this.#current !== null;
  }

  start(): void {
    if (!Recognizer || this.#current) return;
    const recognition = new Recognizer();
    recognition.lang = LOCALE;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 3;
    if (this.#opts.mode === "local") recognition.processLocally = true;
    if (
      this.#phrasesSupported &&
      globals.SpeechRecognitionPhrase &&
      this.#opts.vocabulary.length > 0
    ) {
      const Phrase = globals.SpeechRecognitionPhrase;
      recognition.phrases = this.#opts.vocabulary.map((term) => new Phrase(term, PHRASE_BOOST));
    }
    const current = { recognition, startedAt: performance.now(), results: [] as Alternative[][] };
    this.#current = current;
    recognition.onresult = (event) => {
      current.results = Array.from(event.results, (result) =>
        Array.from(result, (a) => ({ text: a.transcript, confidence: a.confidence })),
      );
      this.#opts.onInterim(current.results.map((r) => r[0]?.text ?? "").join(" "));
    };
    recognition.onerror = (event) => {
      if (event.error === "phrases-not-supported") this.#phrasesSupported = false;
      if (event.error !== "no-speech" && event.error !== "aborted") this.#opts.onError(event.error);
    };
    this.#ended = new Promise((resolve) => {
      recognition.onend = () => {
        this.#current = null;
        resolve({ phrases: current.results, speakingMs: performance.now() - current.startedAt });
      };
    });
    recognition.start();
  }

  /** Stops listening and resolves once the recognizer has delivered its final results. */
  stop(): Promise<Segment> | null {
    this.#current?.recognition.stop();
    return this.#ended;
  }
}
