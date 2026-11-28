/** Tiny in-memory TTL cache that also de-duplicates concurrent requests. */
export class TtlCache {
  constructor(maxEntries = 500) {
    this.map = new Map();
    this.maxEntries = maxEntries;
  }

  async getOrSet(key, ttlMs, producer) {
    const now = Date.now();
    const hit = this.map.get(key);
    if (hit && hit.expires > now) return hit.value;
    const value = producer();
    this.map.set(key, { value, expires: now + ttlMs });
    if (this.map.size > this.maxEntries) this.map.delete(this.map.keys().next().value);
    try {
      return await value;
    } catch (err) {
      this.map.delete(key); // never cache failures
      throw err;
    }
  }
}
