const CACHE_PREFIX = "footy-stats:";
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes

// A failed request (rate limit, network blip, partial response) must not poison
// the cache with an empty payload: on refresh the page would keep showing
// "no data" for the whole TTL. Empty payloads are only stored when a caller
// explicitly allows them (e.g. a league search that genuinely found nothing).
const isEmpty = (value) => {
  if (value === null || value === undefined) return true;
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === "object") return Object.keys(value).length === 0;
  if (typeof value === "string") return value.trim() === "";
  return false;
};

export function readCache(key) {
  try {
    const raw = sessionStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;

    const entry = JSON.parse(raw);
    if (!entry || typeof entry !== "object" || !("data" in entry)) return null;

    if (
      typeof entry.timestamp !== "number" ||
      Date.now() - entry.timestamp > CACHE_TTL_MS
    ) {
      sessionStorage.removeItem(CACHE_PREFIX + key);
      return null;
    }

    // Self-heal entries written before the empty-payload guard existed, or by
    // a failed request that slipped through.
    if (isEmpty(entry.data) && entry.allowEmpty !== true) {
      sessionStorage.removeItem(CACHE_PREFIX + key);
      return null;
    }

    return entry.data;
  } catch {
    return null;
  }
}

export function writeCache(key, data, { allowEmpty = false } = {}) {
  // Never store a failed/partial payload. The next visit will simply retry.
  if (data === null || data === undefined) return;
  if (isEmpty(data) && !allowEmpty) return;

  try {
    sessionStorage.setItem(
      CACHE_PREFIX + key,
      JSON.stringify({
        timestamp: Date.now(),
        data,
        allowEmpty: allowEmpty && isEmpty(data),
      })
    );
  } catch {
    // Storage can be full or unavailable (private mode). Caching is optional.
  }
}
