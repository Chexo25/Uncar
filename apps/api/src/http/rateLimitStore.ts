export interface RateLimitHit {
	/** Estimated number of hits in the sliding window, including this one. */
	count: number;
	/** Epoch ms at which the current fixed window ends. */
	resetAt: number;
}

/** Extension point: a Redis-backed store can replace the in-memory one. */
export interface RateLimitStore {
	hit(key: string, windowMs: number, now?: number): RateLimitHit;
}

interface Entry {
	windowMs: number;
	start: number;
	count: number;
	previous: number;
}

const SWEEP_EVERY = 1000;

/**
 * Sliding window counter: the hits of the previous fixed window are weighted by the part of
 * the window that has not elapsed yet. State is per process and lost on restart.
 */
export function createMemoryRateLimitStore(): RateLimitStore & { clear(): void } {
	const entries = new Map<string, Entry>();
	let hits = 0;

	function sweep(now: number) {
		for (const [key, entry] of entries) {
			if (entry.start < now - 2 * entry.windowMs) entries.delete(key);
		}
	}

	return {
		hit(key, windowMs, now = Date.now()) {
			if (++hits % SWEEP_EVERY === 0) sweep(now);

			const start = Math.floor(now / windowMs) * windowMs;
			const existing = entries.get(key);
			let entry: Entry;
			if (existing && existing.start === start) {
				entry = existing;
			} else if (existing && existing.start === start - windowMs) {
				entry = { windowMs, start, count: 0, previous: existing.count };
			} else {
				entry = { windowMs, start, count: 0, previous: 0 };
			}
			entry.count++;
			entries.set(key, entry);

			const elapsed = (now - start) / windowMs;
			return { count: Math.floor(entry.previous * (1 - elapsed)) + entry.count, resetAt: start + windowMs };
		},

		clear() {
			entries.clear();
			hits = 0;
		}
	};
}
