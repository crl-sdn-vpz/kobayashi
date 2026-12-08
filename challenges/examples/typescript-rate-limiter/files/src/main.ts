// Scratch file: Run executes it and shows what it prints.
import { RateLimiter } from "./rate-limiter";

const limiter = new RateLimiter(2, 1000);
console.log(limiter.allow("a", 0), limiter.allow("a", 10), limiter.allow("a", 20));
