/**
 * API-Football's /leagues search can repeat a league (one row per country or
 * season) and occasionally returns malformed rows. Keep the first valid entry
 * per league id.
 */
export function normalizeLeagueResults(rows) {
  const seen = new Set();

  return (Array.isArray(rows) ? rows : []).filter((entry) => {
    const id = entry?.league?.id;
    const name = entry?.league?.name;

    if (!id || !name || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

// Only the competitions in data/competitions.js have local logo files. A
// searched league is not in that list, so the standings header would fall back
// to "League standings" with no crest. Remember the name/logo returned by the
// search API instead. This is static reference data, so it lives in
// localStorage (no expiry) and is shared across tabs.
const LEAGUE_INFO_PREFIX = "footy-stats:league-info-";

export function rememberLeagueResults(rows) {
  try {
    (Array.isArray(rows) ? rows : []).forEach((entry) => {
      const id = entry?.league?.id;
      const name = entry?.league?.name;
      if (!id || !name) return;

      localStorage.setItem(
        `${LEAGUE_INFO_PREFIX}${id}`,
        JSON.stringify({
          id,
          name,
          logo: entry.league.logo || null,
          country: entry.country?.name || null,
        })
      );
    });
  } catch {
    // Storage can be unavailable (private mode). The header just falls back to
    // its generic "League standings" label in that case.
  }
}

export function getLeagueInfo(id) {
  if (id === null || id === undefined || id === "") return null;

  try {
    const raw = localStorage.getItem(`${LEAGUE_INFO_PREFIX}${id}`);
    if (!raw) return null;

    const info = JSON.parse(raw);
    return info && info.name ? info : null;
  } catch {
    return null;
  }
}
