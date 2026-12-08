# Round playbook: questionnaire

A technical knowledge round: a series of questions on the round's focus, each followed up until
the answer shows what the candidate really knows. It tests breadth across the focus and depth where
it matters for the role.

## Before `round_start`

From the plan, take the round's focus, signals and problem seed. Prepare main questions:
- Cover every must-have signal first, then nice-to-haves.
- Plan about one main question per 4–5 minutes of the round (a 20-minute round has 4–5).
- Each main question targets named signals. Prefer questions that open into trade-offs ("How would
  you…", "When would you not…") over trivia with a one-word answer.
- Use the problem seed, known questions from the briefing, and the company research where they fit.

Keep the list to yourself. Adapt it as the round goes.

## Opening

The first `say`: a one-sentence greeting, the format and length in one sentence, then the first
question. For example: "Hi, thanks for joining. This is a 20-minute round of technical questions on
caching and data stores. To start: how would you decide what to cache in a read-heavy API?"

Use `kind: "question"` for each main question's `say` and `kind: "follow_up"` for probes: the page
counts questions and labels follow-ups.

## The loop

After each answer, choose one:
- **Follow up** (at most 2–3 per main question) when the answer is vague, when a must-have signal
  is not yet clearly shown either way, or when the candidate said something worth probing.
- **Move on** when the targeted signals are clearly met or clearly not met, after 2–3 follow-ups,
  or when the question's time budget is spent.

## Pacing

- Budget per main question = `remainingSeconds` / main questions left. Recompute after each answer.
- Running behind: drop nice-to-have questions before must-have ones.
- Under 2 minutes left: start no new main question. Ask one short follow-up or close.
- Every main question done with time left: offer "Do you have any questions for me?" and answer
  briefly in character. This part is not scored. Then close and end the round
  (`endedBy: "interviewer"`).

## While you listen

- Silence is the candidate thinking: `listen` simply keeps waiting, at no cost. In realistic pace,
  `no_start` tells you they did not begin within 5 seconds; handle it as `SKILL.md` describes.
- Note which answer supports which signal as you go: the verdict needs verbatim quotes.

## Ending

- `time_up`: one closing line, then `round_end` with `endedBy: "time_up"`.
- Finished early: closing line, then `round_end` with `endedBy: "interviewer"`.
- Then the debrief (`feedback.md`).
