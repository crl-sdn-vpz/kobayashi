import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assembleAnswer } from "./answer.ts";

describe("assembleAnswer", () => {
  it("joins segments using each phrase's best reading", () => {
    const answer = assembleAnswer([
      { phrases: [[{ text: "I would put a reddish cash", confidence: 0.6 }]], speakingMs: 2000 },
      { phrases: [[{ text: " in front of postgres ", confidence: 0.8 }]], speakingMs: 1500 },
    ]);
    assert.deepEqual(answer, {
      text: "I would put a reddish cash in front of postgres",
      alternatives: [],
      speakingMs: 3500,
    });
  });

  it("builds whole-answer alternatives from per-phrase readings", () => {
    const answer = assembleAnswer([
      {
        phrases: [
          [
            { text: "a reddish cash", confidence: 0.5 },
            { text: "a Redis cache", confidence: 0.3 },
          ],
          [{ text: "in front of postgres", confidence: 0.9 }],
        ],
        speakingMs: 3000,
      },
    ]);
    assert.equal(answer?.text, "a reddish cash in front of postgres");
    assert.deepEqual(
      answer?.alternatives.map((a) => a.text),
      ["a Redis cache in front of postgres"],
    );
    assert.equal(answer?.alternatives[0]?.confidence, 0.6);
  });

  it("returns null when nothing was recognized", () => {
    assert.equal(
      assembleAnswer([
        { phrases: [], speakingMs: 900 },
        { phrases: [[{ text: " ", confidence: 0 }]], speakingMs: 1 },
      ]),
      null,
    );
  });
});
