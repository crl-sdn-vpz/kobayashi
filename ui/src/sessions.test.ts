import assert from "node:assert/strict";
import { test } from "node:test";
import type { SessionSummary } from "@kobayashi/protocol";
import { dayLabel, matches, toStubs } from "./sessions.ts";

const session = (id: string, copiedFrom: string | null, extra: Partial<SessionSummary> = {}) =>
  ({
    id,
    role: "Full Stack Engineer",
    seniority: "senior",
    company: "Contoso",
    created: "2026-12-08T10:00:00.000Z",
    status: "in_progress",
    copiedFrom,
    repeatQuestions: false,
    archived: false,
    rounds: { planned: 4, done: 1 },
    lastVerdict: null,
    briefing: null,
    ...extra,
  }) as SessionSummary;

test("folds every try at one job into one stub, newest first", () => {
  const stubs = toStubs([
    session("c3", "c2"),
    session("other", null, { company: "Ledgerly", status: "complete" }),
    session("fresh", null, { role: " full stack engineer " }),
    session("c1", null),
  ]);
  assert.deepEqual(
    stubs.map((s) => [s.latest.id, s.members.map((m) => m.id), s.open]),
    [
      ["c3", ["c3", "fresh", "c1"], true],
      ["other", ["other"], false],
    ],
  );
});

test("another level at the same company is another job", () => {
  assert.equal(toStubs([session("a", null), session("b", null, { seniority: "mid" })]).length, 2);
});

test("searches company, role and seniority", () => {
  const [stub] = toStubs([session("a", null)]);
  assert.ok(stub && matches(stub, "contoso") && matches(stub, "STACK") && !matches(stub, "python"));
});

test("labels days the way a ticket would", () => {
  const now = new Date(2026, 11, 8, 18, 0);
  assert.equal(dayLabel(new Date(2026, 11, 8, 9, 0).toISOString(), now), "TODAY");
  assert.equal(dayLabel(new Date(2026, 11, 7, 23, 0).toISOString(), now), "YESTERDAY");
  assert.equal(dayLabel(new Date(2026, 11, 3, 12, 0).toISOString(), now), "THU");
  assert.equal(dayLabel(new Date(2026, 10, 28, 12, 0).toISOString(), now), "NOV 28");
});
