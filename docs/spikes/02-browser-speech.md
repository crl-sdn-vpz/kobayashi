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

## Measurements (2026-12-08, Windows Chrome 158, one speaker, default mode)

Environment:
- `SpeechRecognition` is unprefixed; `processLocally`, `available()` and `SpeechRecognitionPhrase` all
  exist.
- `available(en-US)`: `available` for server recognition, `downloadable` for on-device.
- `install(en-US)` returned `false`, so **on-device recognition could not be tested**.
- Voices: 6 English, 3 of them local.

Raw WER counts differences that keep the meaning (useEffect / use effect, re-renders / rerenders,
dp of i / DP of I, 429 / four twenty nine). Normalized WER (`spikes/browser-speech/score.js`, now
used by the page) ignores case, punctuation, hyphens, split or joined compounds, digits against spoken
numbers, and spoken symbols. Both columns come from that scorer, run on the pasted results.

| # | Heard (meaning-changing errors in bold) | Raw WER | Normalized WER |
| --- | --- | --- | --- |
| 1 | I would put a **reddish cash** in front of the postgres database and invalidate on **right** | 0.19 | 0.19 |
| 2 | the hash map lookup is O of one on average and **of an** in the worst case | 0.11 | 0.11 |
| 3 | we can use Kafka with **Eden parking customers** and an exactly once outbox pattern | 0.23 | 0.23 |
| 4 | Let Me Trace the binary search with **a red** 1357 and Target 5 | 0.44 | 0.15 |
| 5 | the react component rerenders because use effect has a missing dependency | 0.36 | 0.00 |
| 6 | I would **start** by user ID and use consistent hashing **through balance** the **notes** | 0.29 | 0.29 |
| 7 | kubernetes runs the pods behind an Ingress **without** horizontal **post how to scalar** | 0.50 | 0.50 |
| 8 | this is a dynamic programming problem the recurrence is DP of I = DP of i - 1 + DP of i - 2 | 0.25 | 0.00 |
| 9 | use a **main** heap of size K so the time complexity is **in lock** k | 0.20 | 0.20 |
| 10 | the API returns a 429 with a retry after **Heather** when the token bucket is empty | 0.22 | 0.06 |
| | **Median** | **0.24** | **0.17** |

- **Latency is not a problem.** The final transcript arrives 103–150 ms after Space is released
  (median 127 ms). "First interim" (1.3–2.0 s) runs from key press, so it includes the time before
  the speaker starts talking. It is not recognizer latency.
- **Accuracy is the problem, and it sits in technical terms**: Redis, idempotent, shard,
  autoscaler, min heap, n log k, header. Those are the words the interviewer judges on. Most can be
  recovered from context ("reddish cash in front of the postgres database"). Some can't: "with a"
  became "without", which flips the meaning, and "shard" became "start".
- Not yet measured: phrase biasing (`phrases`) and on-device recognition.

## Decision

The normalized median (17%) is above the 15% revisit line set above. I am **not** falling back to
typed answers yet, because the strongest fix, phrase biasing, is available in this Chrome but was
not tested. Recommended for M2:

1. Keep the KICKOFF choice: Web Speech API in, `speechSynthesis` out, push-to-talk on Space.
2. **Phrase biasing from the plan.** Fill `phrases` from the round's focus, signals, company stack and
   problem terms.
3. **The candidate confirms the transcript.** It is shown live while speaking and stays editable
   after Space is released. The answer is sent only on confirm (Enter), or automatically after a
   short pause with a visible countdown. Editing is the main guard against errors like "without".
4. **Skill rule.** Answers may be speech transcripts. Read them phonetically. Never count a
   transcription error against the candidate. When a signal hinges on one ambiguous term, ask the
   candidate to confirm it.
5. Use on-device recognition when `available()` reports `available`; it does not today (`install()`
   returned `false`). Show which mode is active, and say plainly when audio goes to Google.
6. Prefer a local voice for output (3 available); label remote voices.

**Re-measure at the start of M2 with phrases on.** If the normalized median is still above 15%, I
will bring back the typed-answer fallback as a scope proposal. Code identifiers are typed in the
editor in any case (M3).

## Second run and final decision (2026-12-08)

The user re-ran the page. All ten rows are `default` mode again, so phrase biasing still has not
been measured. Normalized WER per sentence: 0.19, 0.06, 0.15, 0.00, 0.20, 0.29, 0.42, 0.00, 0.27,
0.00, giving a **median of 0.17, the same as run 1**. The errors moved to different words between
runs ("Heather" became "header", but "pods" became "parts"), so the failures are
phonetic near-misses on technical terms, not stable gaps. Final-after-release was again
99–155 ms.

**Decision (user, 2026-12-08): voice stays the only way to answer, and the interviewer infers
mis-transcribed terms from context.** Speaking is the practice. There is no typed-answer fallback
and no transcript editing step. In place of item 3 above:

- Answers carry their transcript source (`speech`) and the recognizer's alternatives with
  confidence (`maxAlternatives`), so the model has more than one reading to infer from.
- `phrases` stays on, filled from the plan (it costs nothing and may help; measured in real use).
- The interviewer reads speech answers phonetically against the question's context ("reddish cash
  in front of the postgres database" is "Redis cache"). It asks the candidate to repeat a term only
  when a must-have signal turns on it and context cannot settle it.
- Evidence stays verbatim to the transcript, so it can be checked. When the transcript is garbled,
  the evidence note gives the inferred reading ("heard as 'reddish cash': Redis cache").
