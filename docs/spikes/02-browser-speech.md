# Spike 2: Browser speech

**Question.** Is browser push-to-talk transcription plus `speechSynthesis` good enough for a voice
interview in Chrome? How accurate is it on technical vocabulary, and how fast?

**Setup.** `spikes/browser-speech/` is a bare page with no dependencies, served by
`just spike-speech` on http://localhost:5179. Features:

- Hold Space to talk; continuous recognition with interim results.
- Ten scripted technical sentences, scored by word error rate (WER).
- Latency: time to first interim result after press, and time to final result after release.
- Toggles for on-device recognition (`processLocally`) and phrase biasing (`phrases`).
- English voice list marked local or remote, with time-to-start for spoken output.
- Copy results as markdown.

Checked: Windows reaches the WSL server on `localhost` (HTTP 200 from PowerShell), so Windows Chrome
can open it. localhost is a secure context, so the microphone works without HTTPS.

## Docs (MDN, Web Speech API spec, fetched 2026-12-07)

- **Privacy.** With `processLocally = false` (the default), "user speech data might be sent to a
  remote server". Chrome's default recognition is server-based, so audio goes to Google. KICKOFF
  already accepts this; the UI must say so before the first round.
- **On-device.** `recognition.processLocally = true`. Check `SpeechRecognition.available({ langs,
  processLocally: true })`, which returns `available` / `downloadable` / `downloading` /
  `unavailable`. Install a language pack with `SpeechRecognition.install({ langs })` on a user
  gesture. If the pack is missing, `start()` fails with `service-not-allowed`.
- **Biasing.** `recognition.phrases = [new SpeechRecognitionPhrase(text, boost)]`, boost 0–10,
  default 1. Can fail with `phrases-not-supported`. MDN examples pair it with on-device mode.
- **Voices.** Load them on `voiceschanged`. `localService: false` means a remote synthesizer.
  Chrome's "Google …" voices are remote, so a local voice keeps the interviewer's text on the machine.

## Measurements

**Pending: needs a person, a microphone and Chrome.** This session cannot capture audio, so none of
the accuracy or latency numbers are measured yet. To fill this in, run `just spike-speech`, open the
page in Windows Chrome, read the ten sentences once in each mode (default; on-device if available;
each with phrases), then paste "Copy results" here.

| Mode                | Median WER | Worst terms | First interim (ms) | Final after release (ms) |
| ------------------- | ---------- | ----------- | ------------------ | ------------------------ |
| default             |            |             |                    |                          |
| default + phrases   |            |             |                    |                          |
| on-device           |            |             |                    |                          |
| on-device + phrases |            |             |                    |                          |

## Decision (provisional until the table is filled)

- Keep the KICKOFF choice: Web Speech API in, `speechSynthesis` out, push-to-talk on Space. Nothing
  found so far contradicts it.
- M2 recognition setup:
  - Use on-device recognition when `available()` says so, and default (server) recognition otherwise.
  - Show which mode is active, and say plainly when audio goes to Google.
  - Fill `phrases` from the round's plan (topics, company stack, problem terms) where supported.
- Prefer a local voice; fall back to remote voices and label them.
- The transcript stays editable before an answer is sent. Code identifiers are typed in the editor,
  not dictated.
- Revisit only if the measured median WER on the technical set is above about 15%, or
  final-after-release latency is above about 1.5 s. Then the fallback is typed answers with voice
  output only. That is a scope change I would bring back, not apply silently.
