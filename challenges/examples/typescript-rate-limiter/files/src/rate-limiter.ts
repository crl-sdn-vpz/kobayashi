export class RateLimiter {
  constructor(limit: number, windowMs: number) {}

  allow(clientId: string, now: number): boolean {
    return true;
  }

  remaining(clientId: string, now: number): number {
    return 0;
  }
}
