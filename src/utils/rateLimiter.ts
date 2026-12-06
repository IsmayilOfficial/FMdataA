export interface RateLimitCheckResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
  resetAtMs: number;
}

export interface RateLimiterOptions {
  maxRequests: number;
  windowMs: number;
  maxTrackedKeys?: number;
}

/**
 * In-memory sliding-window rate limiter keyed by client identifier (e.g. IP).
 * Safe against unbounded key growth and does not mutate global state.
 */
export class SlidingWindowRateLimiter {
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private readonly maxTrackedKeys: number;
  private readonly hits = new Map<string, number[]>();

  constructor(options: RateLimiterOptions) {
    this.maxRequests = Math.max(1, Math.floor(options.maxRequests));
    this.windowMs = Math.max(1_000, Math.floor(options.windowMs));
    this.maxTrackedKeys = Math.max(64, options.maxTrackedKeys ?? 2_000);
  }

  check(clientKey: string, nowMs = Date.now()): RateLimitCheckResult {
    const safeKey = clientKey.trim() || 'unknown';
    const cutoff = nowMs - this.windowMs;
    const prev = this.hits.get(safeKey) ?? [];
    const active = prev.filter((ts) => ts > cutoff);

    if (active.length >= this.maxRequests) {
      const oldestActive = active[0];
      const resetAtMs = oldestActive + this.windowMs;
      const retryAfterSeconds = Math.max(1, Math.ceil((resetAtMs - nowMs) / 1000));
      this.hits.set(safeKey, active);
      return {
        allowed: false,
        limit: this.maxRequests,
        remaining: 0,
        retryAfterSeconds,
        resetAtMs,
      };
    }

    active.push(nowMs);
    if (!this.hits.has(safeKey) && this.hits.size >= this.maxTrackedKeys) {
      this.pruneOldest(cutoff);
    }
    this.hits.set(safeKey, active);

    const oldest = active[0];
    return {
      allowed: true,
      limit: this.maxRequests,
      remaining: Math.max(0, this.maxRequests - active.length),
      retryAfterSeconds: 0,
      resetAtMs: oldest + this.windowMs,
    };
  }

  private pruneOldest(cutoff: number): void {
    for (const [key, timestamps] of this.hits.entries()) {
      if (timestamps.length === 0 || timestamps[timestamps.length - 1] <= cutoff) {
        this.hits.delete(key);
      }
    }
    while (this.hits.size >= this.maxTrackedKeys) {
      const oldestKey = this.hits.keys().next().value;
      if (oldestKey === undefined) break;
      this.hits.delete(oldestKey);
    }
  }
}
