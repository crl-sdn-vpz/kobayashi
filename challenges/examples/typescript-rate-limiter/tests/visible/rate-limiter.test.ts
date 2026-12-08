import assert from "node:assert/strict";
import { test } from "node:test";
import { RateLimiter } from "../../src/rate-limiter";

test("R1: allows the first requests up to the limit", () => {
  const limiter = new RateLimiter(3, 1000);
  assert.deepEqual(
    [0, 1, 2].map((t) => limiter.allow("a", t)),
    [true, true, true],
  );
});
