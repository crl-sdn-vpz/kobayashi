# ADR 0006: Other hosts and local models: say it, build it later

Date: 2026-12-08 · Status: accepted (user, M6.5 planning: messaging only for now)

## Context

Kobayashi runs on Claude only: the skill and the launcher target Claude Code, and the plugin
packaging is Claude's. The launch should say that other models, local ones included, are planned,
without promising what has not been tried.

## Options

1. **Messaging only.** Say "runs on Claude today; other hosts and local models are planned" in the
   page, README and launch video. No code changes.
2. **Messaging plus a spike** with another MCP host and a local model, to measure whether a small
   model can run a round.

## Decision

Option 1. The architecture already allows it: the interviewer is markdown and the server is a
plain MCP server with no model calls. What is unknown is whether other hosts handle long blocking
`listen` calls and whether local models follow the skill well enough; that is a spike for later.

## Consequences

- Copy: "Runs on Claude today. Built on MCP, so other hosts and local models are next." Never
  name a host or model as supported before it has run a full session.
- KICKOFF "Later": a spike with another MCP host and a local model.
