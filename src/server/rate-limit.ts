/**
 * Rolling-window, per-key rate limiter. In-memory only — fine for the
 * single-process dev server; a horizontally-scaled deploy would each keep
 * their own window.
 * TODO(prod): move rate limits to Redis so they hold across instances.
 */
export function slidingWindowLimiter(windowMs: number, max: number) {
  const hits = new Map<string, number[]>();

  /** Returns true if `key` is within budget (and records the hit). */
  return function take(key: string): boolean {
    const now = Date.now();
    const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= max) {
      hits.set(key, recent);
      return false;
    }
    recent.push(now);
    hits.set(key, recent);
    return true;
  };
}
