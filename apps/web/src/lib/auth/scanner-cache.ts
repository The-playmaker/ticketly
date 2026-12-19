/**
 * Tiny per-instance TTL caches for the door-scanner hot path.
 *
 * Each scan used to re-read the staff user (+ memberships + event assignments,
 * i.e. 3 queries) and the event's organization before touching the ticket. On a
 * serverless function far from the DB each query costs a full round trip, so a
 * scan paid for ~4 lookups whose answers almost never change mid-shift.
 *
 * - Staff access: cached SCANNER_USER_TTL_MS (same window as the JWT RBAC cache),
 *   so a revoked/deactivated staff member loses access within 15 s.
 * - Event → organization: immutable, cached for 5 minutes.
 * In-flight reads are shared; failed reads are not cached.
 */

export const SCANNER_USER_TTL_MS = 15_000;
export const SCANNER_EVENT_TTL_MS = 5 * 60_000;
const MAX_ENTRIES = 2000;

type Entry<T> = { at: number; value: Promise<T> };

export function createTtlCache<T>(ttlMs: number) {
  const map = new Map<string, Entry<T>>();
  return {
    get(key: string, load: () => Promise<T>, now = Date.now()): Promise<T> {
      const hit = map.get(key);
      if (hit && now - hit.at < ttlMs) return hit.value;
      const value = load().catch((e) => {
        if (map.get(key)?.value === value) map.delete(key);
        throw e;
      });
      map.set(key, { at: now, value });
      if (map.size > MAX_ENTRIES) {
        for (const [k, v] of map) if (now - v.at >= ttlMs) map.delete(k);
      }
      return value;
    },
    clear() {
      map.clear();
    },
  };
}
