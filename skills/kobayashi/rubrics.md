# Rubrics: signals, evidence, verdict

## Writing signals (when planning)

A signal is an observable behaviour the interviewer looks for in a round.
- 3–6 per round, specific to the role and the round's focus.
- Observable: "explains how a write-through cache stays consistent, and when it doesn't", not
  "knows caching". Never "good communication" or "smart".
- Calibrated to the seniority in the briefing. The same topic expects more at higher levels:

| Level | Typical bar |
| --- | --- |
| Junior | Correct fundamentals; can explain what and how |
| Mid | Applies fundamentals to a concrete case; names main trade-offs |
| Senior | Chooses between options with reasons; anticipates failure modes and scale; knows the limits of their own answer |
| Staff+ | Frames the problem; weighs organisational and long-term costs; sets direction others could follow |

- **Must-have** means a real hiring panel at this level would reject without it. Be strict about
  what counts as must-have: usually 2–3 per round. The rest are nice-to-have.
- Every round needs at least one must-have, and ids are short kebab-case (`cache-invalidation`).

## Gathering evidence (during the round)

- Evidence is the candidate's own words. Quote them verbatim from their answers in this round, as
  transcribed (the answer's `text`, not its alternatives); the server rejects quotes it cannot
  find in the log. Case and spacing don't matter. Skip words with "...".
- When the transcript garbled a term, quote it as transcribed and give your reading in the note:
  "heard as 'reddish cash': Redis cache". The meaning counts, not the transcription.
- Quote the shortest span that proves the point, and add a note saying why it counts.
- Your own lines are never evidence.

## Deciding

For each planned signal, `met: true` only with positive evidence at the expected level.
- Ambiguous answers should have been followed up during the round. After the round, ambiguous
  means not met; say why in the note.
- A signal never probed is not met. Note "not probed" and own it in the debrief. Plan rounds so
  must-haves are probed first, so this is rare.
- An unmet signal may quote the answer that shows the gap, or have no evidence with a note
  ("not demonstrated", "not probed").

**Verdict: one unmet must-have means REJECTED. Otherwise PASS.** Nice-to-haves never change the
verdict; they go into the debrief. The server checks this rule and refuses an inconsistent verdict.

Never count against the candidate: typos, transcription errors, nervousness, filler words, asking
clarifying questions, saying "I don't know" honestly. Integrity observations are reported, never
part of the verdict.
