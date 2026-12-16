// Small in-memory cache with an expiry time. Saves paid API calls (RapidAPI, Apify)
// when the same request comes in again.
export class TtlCache {
  constructor({ ttlMs, maxEntries = 200, now = () => Date.now() }) {
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
    this.now = now;
    this.map = new Map();
  }

  get(key) {
    const hit = this.map.get(key);
    if (!hit) return undefined;
    if (hit.expiresAt <= this.now()) {
      this.map.delete(key);
      return undefined;
    }
    return hit.value;
  }

  set(key, value) {
    if (this.map.size >= this.maxEntries) {
      // Drop the oldest entry to keep memory bounded.
      this.map.delete(this.map.keys().next().value);
    }
    this.map.set(key, { value, expiresAt: this.now() + this.ttlMs });
  }

  get size() {
    return this.map.size;
  }
}
