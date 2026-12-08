import assert from "node:assert/strict";
import { test } from "node:test";
import { findTopics } from "./topics.ts";

test("finds the terms a job post mentions, whole words only", () => {
  const post =
    "We write Python with FastAPI and Postgres (PostgreSQL), care about idempotency, and you'll use C# or .NET. Gopher? no. Reactive? no.";
  assert.deepEqual(findTopics(post), [
    "Python",
    "FastAPI",
    "C#",
    ".NET",
    "PostgreSQL",
    "idempotency",
  ]);
});

test("matches any case and multi-word terms", () => {
  assert.deepEqual(findTopics("SYSTEM DESIGN and node.js"), ["Node.js", "system design"]);
});

test("everyday words are not topics unless written as names", () => {
  assert.deepEqual(findTopics("ready to go, express interest, the rest of us"), []);
  assert.deepEqual(findTopics("Go services behind Express and a REST API"), [
    "Express",
    "REST",
    "Go",
  ]);
});
