# Contributing

Thanks for wanting to help. Issues, bug reports and ideas for presets are welcome from anyone.

## The contributor licence agreement

Kobayashi is open source under the GNU Affero General Public License, version 3 (AGPL-3.0-only).
The maintainer may also offer it under other terms later, for example as a product. That is only
possible with the rights to every part of it, so code, preset and documentation contributions need
a contributor licence agreement first: [CLA.md](CLA.md), adapted from the Apache Software
Foundation's individual CLA. It grants a licence to your contribution; you keep your copyright.

[CLA Assistant](https://cla-assistant.io) asks you to accept it, with your GitHub account, when you
open your first pull request. It takes one click, once.

## Before you open a pull request

- Read `KICKOFF.md` for scope, and `docs/adr/` for the decisions behind it.
- The interviewer's behaviour lives in `skills/kobayashi/` markdown, never in the server.
- Nothing may leave the user's machine beyond what Claude and the browser's speech service already
  send: no telemetry, analytics, remote fonts or CDNs.
- Keep changes small, with Conventional Commits, and leave the repository passing `just check`.

## Presets

A preset is a folder in `presets/<id>/` with a `preset.json`; the server checks it at startup
against the schema in `protocol/src/domain.ts` and refuses a broken one. Look at the three that
ship for the shape. Main questions go in each round's `script`, with `notes` on what a good answer
covers: the notes reach the interviewer only.
