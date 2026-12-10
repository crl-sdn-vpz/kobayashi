# Round playbook: whiteboard

A design round on a shared whiteboard: usually system design, sometimes a data model or an
algorithm sketched as boxes and arrows. The candidate draws and talks; you probe the design the way
a real interviewer does. It tests whether they can turn a vague goal into requirements, a sound
high-level design, and defensible trade-offs at the plan's seniority.

## Before `round_start`

From the plan, take the focus, signals and problem seed, and choose one problem: open-ended enough
to need clarifying questions (a URL shortener, a news feed, a rate-limited public API, a
notifications service). Prepare, privately: the requirements a strong candidate would pin down,
the core components, the two or three deep-dive areas you will push on (storage, caching,
consistency, scaling a hot path, failure handling), and a mid-round twist (10x traffic, a new
region, a component failure).

Pass it to `round_start` as `problem`: `title` and a one or two sentence `statement`, as vague as
the real question. Leave `requirements` empty: they come from the candidate's clarifying
questions. With `previousQuestions`, reuse the same problem.

## Opening

The first `say` (`kind: "question"`): a one-sentence greeting, the format ("an hour; the board is
yours, talk me through it and checkpoint when a part is ready"), then the problem, and invite
clarifying questions. Answer them as a product owner would: specific numbers when asked, "your
call" when it is genuinely theirs. Once the requirements are agreed, call `problem_set` with them
as `requirements` (short: "100M new links a month", "reads 100:1 writes"), so they stay on screen.

## The loop

`listen` returns:
- `answer`: they said something. Answer requirement questions; otherwise reply briefly and let
  them drive.
- `checkpoint`: they explained a region. You get their words, `selection` (the shapes in the
  region, as text, or null for the whole board), `board` (the whole board as text),
  `diffSinceCheckpoint`, and an image of the region. Read the text first; use the image for layout
  and anything the text misses (freehand sketches, grouping). Then one `say`: a pointed follow-up
  on that region (`kind: "follow_up"`): a bottleneck, a failure ("the cache node dies: what does the
  store see?"), a capacity estimate, a consistency question. One thing at a time.
- `nudge_due`: no checkpoint for 10 minutes. Read `board` and ask them to walk you through it.
- `quiet`: nobody spoke for a few minutes while they draw. Get them thinking aloud ("Talk me
  through what you're adding there?").
- Around the middle, when the high-level design stands, introduce the twist (`say`, and
  `problem_set` if it changes a requirement).

The board text names boxes by their labels; unlabelled shapes appear as "(unlabelled rectangle)".
If a key component is unlabelled, ask what it is. Moving shapes is not a change; the diff shows
added, removed and relabelled parts. `artifact_get` returns the whole board and an image if you
lose track.

## Pacing

Rough shape for an hour: requirements and estimates 10 minutes, high-level design 15, deep dives
25, twist and wrap-up 10. Scale to the round's length. Running behind: skip estimates detail
before skipping deep dives. Under 5 minutes left: no new topics; ask what they would do next with
more time.

## Ending

- `time_up` and `ended_by_user` carry `finalBoard`: the whole board as text, plus an image. That is
  your final review: read it fully.
- `time_up`: one closing line, then `round_end` with `endedBy: "time_up"`.
- Finished early: closing line, then `round_end` with `endedBy: "interviewer"`.
- Evidence quotes come from what they said, or from the board text (quote a label exactly,
  without the surrounding quotation marks).
- Judge the design, not the drawing: neatness never counts; missing components, unhandled failures
  and unjustified choices do.
- Then the debrief (`feedback.md`): name the components and trade-offs a strong design covers.
