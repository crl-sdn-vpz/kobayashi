import { LOCALE } from "../strings.ts";

/** The interviewer's voice: speechSynthesis, preferring a voice that runs on this device. */
export class Speaker {
  #voice: SpeechSynthesisVoice | null = null;
  #speaking = false;
  #listeners = new Set<(speaking: boolean) => void>();

  constructor() {
    this.#pickVoice();
    speechSynthesis.addEventListener("voiceschanged", () => this.#pickVoice());
  }

  get speaking(): boolean {
    return this.#speaking;
  }

  get voiceIsLocal(): boolean {
    return this.#voice?.localService ?? true;
  }

  onChange(listener: (speaking: boolean) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /**
   * Speaks `text` sentence by sentence: some voices stop long utterances part way through, and
   * short ones also let the candidate cut in sooner.
   */
  say(text: string): void {
    this.cancel();
    const sentences = text.match(/[^.!?]+[.!?]*\s*/g) ?? [text];
    sentences.forEach((sentence, i) => {
      const utterance = new SpeechSynthesisUtterance(sentence.trim());
      utterance.lang = LOCALE;
      if (this.#voice) utterance.voice = this.#voice;
      if (i === 0) utterance.onstart = () => this.#set(true);
      if (i === sentences.length - 1) {
        utterance.onend = () => this.#set(false);
        utterance.onerror = () => this.#set(false);
      }
      speechSynthesis.speak(utterance);
    });
  }

  cancel(): void {
    speechSynthesis.cancel();
    this.#set(false);
  }

  #set(speaking: boolean): void {
    if (this.#speaking === speaking) return;
    this.#speaking = speaking;
    for (const listener of this.#listeners) listener(speaking);
  }

  #pickVoice(): void {
    const voices = speechSynthesis.getVoices();
    const language = LOCALE.slice(0, 2);
    this.#voice =
      voices.find((v) => v.localService && v.lang === LOCALE) ??
      voices.find((v) => v.localService && v.lang.startsWith(language)) ??
      voices.find((v) => v.lang === LOCALE) ??
      voices.find((v) => v.lang.startsWith(language)) ??
      null;
  }
}
