# ADR 0005: Preset loops with fixed questions

Date: 2026-12-08 · Status: accepted (user, M6.5 planning: fixed questions, follow-ups allowed)

## Context

Every session today starts from a job description: Claude researches, designs the whole loop and
writes every question. Users asked to start from loops someone already designed, by a human
interviewer or by AI, and to practise against the same questions more than once. The model should
then judge the answers, not redesign the interview.

## Options

1. **Fixed questions, follow-ups allowed.** A preset round lists its main questions in order; the
   interviewer asks them as written and may ask follow-ups, but adds no main questions.
2. **A question bank.** The interviewer picks some questions from a larger list. More variety, but
   two runs of one preset are no longer comparable, and the preset author loses control.
3. **Plan only, no questions.** A preset fixes rounds, minutes and signals; Claude writes the
   questions. Cheapest, but it is what the job-post flow already does.

## Decision

Option 1.

- A preset is a folder in the repository, `presets/<id>/`, read by the server at startup and never
  fetched at runtime:
  - `preset.json`: title, summary, author (`human` or `ai`, a display name, the date it was
    checked), role, seniority, and the rounds, in the same shape as a plan round (kind, minutes,
    focus, signals with must-have or nice-to-have, `stack` and `allowRun` for coding);
  - each round may carry a `script`: its main questions in order, each with optional notes on
    what a good answer covers. The notes reach Claude only, never the page;
  - a coding round may bundle its problem in `challenges/<n>/`, in the same shape as a saved
    challenge, checked by the same rules; otherwise Claude writes one as today.
- The page lists presets. Choosing one opens the brief pre-filled; the user may change the role
  details, seniority and pace, and remove rounds. The brief result tells Claude which preset was
  used.
- The skill (not the server) says how to run a scripted round: ask the script's questions in
  order, follow up on the candidate's answer, add no new main question, judge with the round's
  signals and the question's notes. Research runs only to give the company's flavour, never to
  redesign the loop.
- "By AI" presets ship only after a person reads them; the page says "by AI, checked".
- Counts such as "412 runs" in the design mockups are dropped: they would need telemetry.

Built in M6.5 (2026-12-08) without bundled problems: every preset's coding round gets a problem
Claude writes, as in any plan. Bundling stays possible later. Choosing a preset starts the session
from a preview (company and pace), not from the full brief.

## Consequences

- New: `presets/` with three or four first presets, a preset schema in `protocol`, a
  presets view, and one skill section (`rounds/scripted.md` or a section in `interviewer.md`).
- The plan file records `preset` (id and version) so retries and the debrief know where the
  questions came from.
- Contributions of presets go through pull requests, so authorship is reviewed like code.
- Later (v2, KICKOFF "Later"): a template and skill to write presets, importing your own in the
  page, and a market to share them. A market is the first thing here that would fetch content at
  runtime, so it needs its own decision.
