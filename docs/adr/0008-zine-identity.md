# ADR 0008: Visual identity: a risograph zine, and Kobi

Date: 2026-12-08 · Status: accepted (user picked direction E after two design runs)

## Context

The launch needs a brand and a reworked UI. The first identity (KICKOFF design tokens: Barlow,
teal and coral) looked like a generic SaaS form. Two runs of directions were explored on the
design canvas; run 1 (three palettes on a card layout) was rejected as "AI and enterprise".

## Decision

Direction E, "Riso Zine", with its prototype on the design canvas
(https://claude.ai/artifact/H6ndA8GexuK58TwBfUeefW, page "Riso Zine (E)"):

- Two inks on paper: riso blue `#2F4FB5`, fluorescent pink `#FF48B0` (tint `#FF9CC6`), paper
  `#F4EFE6`, panels `#FFFAF2`, text navy `#1D2A6B`. Overprints multiply. Pink never carries small
  text.
- Type: Bagel Fat One (headlines), Courier Prime (text and code), Caveat (margin notes), all
  OFL, bundled with the app through Fontsource. No remote fonts.
- Logo: the "K?" verdict stamp.
- Kobi, the interviewer: a small bot drawn in the same two inks, with six moods (idle, talk,
  listen, think, happy, sad). One on screen at most; slow motion; it stands where the
  interviewer is.
- Structure: one metaphor per screen instead of card grids: sessions are ticket stubs, verdicts
  are stamps, the plan is a folded spread. Retries of one plan fold into one stub.
- Motion is CSS only (dealing paper, stamps, ink drift, voice bars) and stops under
  `prefers-reduced-motion`.
- Verdicts read PASS and NOT YET on screen; files keep `PASS` and `REJECTED`.
- Light only, as before.

## Consequences

- KICKOFF "Design tokens" is replaced, and its mockups link points to the canvas.
- Fontsource packages change: Barlow, Open Sans and Source Code Pro out; Bagel Fat One,
  Courier Prime and Caveat in.
