import assert from "node:assert/strict";
import { test } from "node:test";
import { RateLimiter } from "../../src/rate-limiter";

test("R1: allows exactly the limit within one window", () => {
  const limiter = new RateLimiter(3, 1000);
  assert.deepEqual(
    [0, 100, 200, 300].map((t) => limiter.allow("a", t)),
    [true, true, true, false],
  );
});

test("R2: allows again once the oldest request leaves the window", () => {
  const limiter = new RateLimiter(2, 1000);
  assert.equal(limiter.allow("a", 0), true);
  assert.equal(limiter.allow("a", 500), true);
  assert.equal(limiter.allow("a", 999), false);
  assert.equal(limiter.allow("a", 1000), true);
  assert.equal(limiter.allow("a", 1001), false);
  assert.equal(limiter.allow("a", 1500), true);
});

test("R2: refused requests do not count against the limit", () => {
  const limiter = new RateLimiter(1, 1000);
  assert.equal(limiter.allow("a", 0), true);
  for (let t = 100; t < 1000; t += 100) assert.equal(limiter.allow("a", t), false);
  assert.equal(limiter.allow("a", 1000), true);
});

test("R3: clients have separate limits", () => {
  const limiter = new RateLimiter(1, 1000);
  assert.equal(limiter.allow("a", 0), true);
  assert.equal(limiter.allow("b", 0), true);
  assert.equal(limiter.allow("a", 1), false);
  assert.equal(limiter.allow("b", 1), false);
});

test("R4: remaining counts what is left in the window", () => {
  const limiter = new RateLimiter(3, 1000);
  assert.equal(limiter.remaining("a", 0), 3);
  limiter.allow("a", 0);
  limiter.allow("a", 10);
  assert.equal(limiter.remaining("a", 20), 1);
  assert.equal(limiter.remaining("a", 1000), 2);
  assert.equal(limiter.remaining("b", 1000), 3);
});

test("R5: the constructor rejects a limit or window that is not a positive integer", () => {
  for (const [limit, windowMs] of [
    [0, 1000],
    [-1, 1000],
    [1.5, 1000],
    [3, 0],
    [3, 2.5],
  ]) {
    assert.throws(() => new RateLimiter(limit as number, windowMs as number), RangeError);
  }
});
