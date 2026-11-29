import { Fragment, useEffect, useState } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import Loader from "../components/Loader";
import SeasonSelect from "../components/SeasonSelect";
import TrophyList from "../components/TrophyList";
import { fetchFootballApi } from "../api/football";
import { getFlagForCountry } from "../utils/flags";
import { readCache, writeCache } from "../utils/cache";
import { CURRENT_SEASON } from "../data/seasons";
import "../css/playerstats.css";

const dash = (value) =>
  value === null || value === undefined || value === "" ? "–" : value;

// API-Football uses null for "nothing recorded" in stat totals. On the stats
// table those should read as 0 rather than a dash.
const statValue = (value) =>
  value === null || value === undefined || value === "" ? 0 : value;

function formatTransferDate(dateString) {
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return dateString || "Unknown date";

  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

const isMissingValue = (value) =>
  value === null ||
  value === undefined ||
  String(value).trim() === "" ||
  String(value).trim().toUpperCase() === "N/A";

/**
 * API-Football sometimes returns placeholder transfer rows: the type is "N/A"
 * or a club has no id/logo/name. Drop those, collapse duplicate moves, and
 * return the list newest-first.
 */
function sanitizeTransfers(transfers) {
  const sorted = (Array.isArray(transfers) ? [...transfers] : [])
    .filter((transfer) => {
      if (String(transfer?.type ?? "").trim().toUpperCase() === "N/A") {
        return false;
      }

      if (isMissingValue(transfer?.date)) return false;
      if (Number.isNaN(new Date(transfer.date).getTime())) return false;

      const out = transfer?.teams?.out;
      const incoming = transfer?.teams?.in;

      return (
        out &&
        incoming &&
        !isMissingValue(out.id) &&
        !isMissingValue(incoming.id) &&
        !isMissingValue(out.logo) &&
        !isMissingValue(incoming.logo) &&
        !isMissingValue(out.name) &&
        !isMissingValue(incoming.name)
      );
    })
    .sort((a, b) => new Date(b.date) - new Date(a.date));

  // The API can list the same move twice a few days apart (different type
  // labels). Keep the newest row for a club pair within a short window.
  const maxDuplicateWindowMs = 7 * 24 * 60 * 60 * 1000;

  return sorted.filter((transfer, index) => {
    const time = new Date(transfer.date).getTime();
    const outId = String(transfer.teams?.out?.id ?? "");
    const inId = String(transfer.teams?.in?.id ?? "");

    return !sorted.slice(0, index).some((newer) => {
      if (String(newer.teams?.out?.id ?? "") !== outId) return false;
      if (String(newer.teams?.in?.id ?? "") !== inId) return false;
      return Math.abs(new Date(newer.date).getTime() - time) <= maxDuplicateWindowMs;
    });
  });
}

function PlayerStats() {
  const { playerId, newSeason } = useParams();
  const navigate = useNavigate();

  const selectedSeason = newSeason || CURRENT_SEASON;

  const [profile, setProfile] = useState(null);
  const [flag, setFlag] = useState(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [profileError, setProfileError] = useState(null);

  const [playerData, setPlayerData] = useState(null);
  const [loadingStats, setLoadingStats] = useState(true);
  const [statsError, setStatsError] = useState(null);
  const [selectedLeagueIndex, setSelectedLeagueIndex] = useState(0);

  const [transfers, setTransfers] = useState([]);
  const [currentTeam, setCurrentTeam] = useState(null);
  const [loadingTransfers, setLoadingTransfers] = useState(true);
  const [transfersError, setTransfersError] = useState(null);

  const [trophies, setTrophies] = useState([]);
  const [loadingTrophies, setLoadingTrophies] = useState(true);
  const [trophiesError, setTrophiesError] = useState(null);

  // Player profile (identity, nationality, shirt number…)
  useEffect(() => {
    const cacheKey = `player-profile-${playerId}`;
    const cached = readCache(cacheKey);

    if (cached) {
      setProfile(cached);
      setProfileError(null);
      setLoadingProfile(false);
      getFlagForCountry(cached?.player?.nationality).then(setFlag);
      return undefined;
    }

    const controller = new AbortController();
    let cancelled = false;

    setLoadingProfile(true);
    setProfileError(null);

    (async () => {
      try {
        const response = await fetchFootballApi(
          `/players/profiles?player=${playerId}`,
          { signal: controller.signal }
        );

        if (cancelled) return;

        const data = response?.[0] || null;
        setProfile(data);

        if (data) {
          writeCache(cacheKey, data);
          const countryFlag = await getFlagForCountry(data?.player?.nationality);
          if (!cancelled) setFlag(countryFlag);
        }
      } catch (err) {
        if (cancelled || err.name === "AbortError") return;
        setProfileError(err.message || "Failed to load this player's profile.");
      } finally {
        if (!cancelled) setLoadingProfile(false);
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [playerId]);

  // Season statistics
  useEffect(() => {
    const cacheKey = `player-stats-${playerId}-${selectedSeason}`;
    const cached = readCache(cacheKey);

    if (cached) {
      setPlayerData(cached);
      setStatsError(null);
      setLoadingStats(false);
      return undefined;
    }

    const controller = new AbortController();
    let cancelled = false;

    setLoadingStats(true);
    setStatsError(null);
    setPlayerData(null);

    (async () => {
      try {
        const response = await fetchFootballApi(
          `/players?id=${playerId}&season=${selectedSeason}`,
          { signal: controller.signal }
        );

        if (cancelled) return;

        const data = response?.[0] || null;
        setPlayerData(data);
        if (data) writeCache(cacheKey, data);
      } catch (err) {
        if (cancelled || err.name === "AbortError") return;
        setStatsError(err.message || "Failed to load season statistics.");
      } finally {
        if (!cancelled) setLoadingStats(false);
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [playerId, selectedSeason]);

  // A new season (or a new player) starts on its first competition entry.
  useEffect(() => {
    setSelectedLeagueIndex(0);
  }, [playerData]);

  // Transfer history (also used to derive the current club)
  useEffect(() => {
    const cacheKey = `player-transfers-${playerId}`;
    const cached = readCache(cacheKey);

    if (cached) {
      const cachedTransfers = sanitizeTransfers(cached.transfers);
      setTransfers(cachedTransfers);
      setCurrentTeam(cachedTransfers[0]?.teams?.in || null);
      setTransfersError(null);
      setLoadingTransfers(false);
      return undefined;
    }

    const controller = new AbortController();
    let cancelled = false;

    setLoadingTransfers(true);
    setTransfersError(null);

    (async () => {
      try {
        const response = await fetchFootballApi(`/transfers?player=${playerId}`, {
          signal: controller.signal,
        });

        if (cancelled) return;

        const allTransfers = Array.isArray(response?.[0]?.transfers)
          ? response[0].transfers
          : [];

        const sorted = sanitizeTransfers(allTransfers);

        const latestTeam = sorted[0]?.teams?.in || null;

        setTransfers(sorted);
        setCurrentTeam(latestTeam);
        // Only cache a non-empty transfer list: an empty response is usually a
        // partial/failed lookup and should be retried on the next visit.
        if (sorted.length > 0) {
          writeCache(cacheKey, { transfers: sorted, currentTeam: latestTeam });
        }
      } catch (err) {
        if (cancelled || err.name === "AbortError") return;
        setTransfers([]);
        setTransfersError(err.message || "Failed to load transfer history.");
      } finally {
        if (!cancelled) setLoadingTransfers(false);
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [playerId]);

  // Trophies
  useEffect(() => {
    const cacheKey = `player-trophies-${playerId}`;
    const cached = readCache(cacheKey);

    if (cached) {
      setTrophies(cached);
      setTrophiesError(null);
      setLoadingTrophies(false);
      return undefined;
    }

    const controller = new AbortController();
    let cancelled = false;

    setLoadingTrophies(true);
    setTrophiesError(null);

    (async () => {
      try {
        const response = await fetchFootballApi(`/trophies?player=${playerId}`, {
          signal: controller.signal,
        });

        const winners = (response || []).filter(
          (trophy) =>
            trophy.place === "Winner" && String(trophy.season ?? "").trim()
        );

        const withFlags = await Promise.all(
          winners.map(async (trophy) => ({
            ...trophy,
            flagUrl: trophy.country
              ? await getFlagForCountry(trophy.country)
              : null,
          }))
        );

        if (cancelled) return;

        setTrophies(withFlags);
        writeCache(cacheKey, withFlags, { allowEmpty: true });
      } catch (err) {
        if (cancelled || err.name === "AbortError") return;
        setTrophies([]);
        setTrophiesError(err.message || "Failed to load trophies.");
      } finally {
        if (!cancelled) setLoadingTrophies(false);
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [playerId]);

  const handleSeasonChange = (event) => {
    const nextSeason = event.target.value;
    navigate(`/player-stats/${playerId}/${nextSeason}`, { replace: true });
  };

  if (loadingProfile) return <Loader label="Loading player profile…" />;

  if (profileError) {
    return (
      <div>
        <div className="alert" role="alert">
          <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" />
          <span>{profileError}</span>
        </div>
        <div className="flex-center" style={{ marginTop: "1rem" }}>
          <Link to="/players" className="btn-secondary">
            <i className="fa-solid fa-arrow-left" aria-hidden="true" />
            Back to player search
          </Link>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="empty-state">
        This player could not be found.{" "}
        <Link to="/players" style={{ color: "var(--accent-green)" }}>
          Search again
        </Link>
      </div>
    );
  }

  const player = profile.player || {};
  const statistics = Array.isArray(playerData?.statistics)
    ? playerData.statistics
    : [];
  const leagueIndex =
    statistics.length > 0
      ? Math.min(selectedLeagueIndex, statistics.length - 1)
      : 0;
  const stats = statistics[leagueIndex] || null;
  const displayTeam = currentTeam || stats?.team || null;
  const displayName =
    [player.firstname, player.lastname].filter(Boolean).join(" ") || player.name;

  const statSections = stats
    ? [
        {
          title: "Appearances",
          rows: [
            ["Appearances", statValue(stats.games?.appearences)],
            ["Minutes played", statValue(stats.games?.minutes)],
            ["Position", stats.games?.position || "–"],
            ["Rating", statValue(stats.games?.rating)],
          ],
        },
        {
          title: "Attacking",
          rows: [
            ["Goals", statValue(stats.goals?.total)],
            ["Assists", statValue(stats.goals?.assists)],
            ["Shots", statValue(stats.shots?.total)],
            ["Shots on target", statValue(stats.shots?.on)],
            ["Dribble attempts", statValue(stats.dribbles?.attempts)],
            ["Successful dribbles", statValue(stats.dribbles?.success)],
          ],
        },
        {
          title: "Passing",
          rows: [
            ["Total passes", statValue(stats.passes?.total)],
            ["Key passes", statValue(stats.passes?.key)],
            ["Pass accuracy", `${statValue(stats.passes?.accuracy)}%`],
          ],
        },
        {
          title: "Defending",
          rows: [
            ["Tackles", statValue(stats.tackles?.total)],
            ["Blocks", statValue(stats.tackles?.blocks)],
            ["Interceptions", statValue(stats.tackles?.interceptions)],
            ["Duels won", statValue(stats.duels?.won)],
            ["Fouls drawn", statValue(stats.fouls?.drawn)],
            ["Fouls committed", statValue(stats.fouls?.committed)],
          ],
        },
        {
          title: "Discipline",
          rows: [
            ["Yellow cards", statValue(stats.cards?.yellow)],
            ["Red cards", statValue(stats.cards?.red)],
            ["Penalties scored", statValue(stats.penalty?.scored)],
            ["Penalties missed", statValue(stats.penalty?.missed)],
          ],
        },
      ]
    : [];

  return (
    <div className="player-page">
      <div className="page-header-row">
        <div className="player-identity">
          <img
            src={player.photo || "/logos/defaultimg.png"}
            alt=""
            className="player-avatar"
            loading="lazy"
            onError={(event) => {
              event.currentTarget.onerror = null;
              event.currentTarget.src = "/logos/defaultimg.png";
            }}
          />
          <div className="identity-names">
            <h1>{displayName}</h1>
            <p>
              {player.position || stats?.games?.position || "Player"}
            </p>
          </div>
        </div>
      </div>

      <div className="info-grid">
        <div className="info-card">
          <span className="info-title">Nationality</span>
          <span className="info-value">
            {flag && <img src={flag} alt="" loading="lazy" />}
            {dash(player.nationality)}
          </span>
        </div>
        <div className="info-card">
          <span className="info-title">Age / Birthday</span>
          <span className="info-value">
            {dash(player.age)}
            {player.birth?.date ? ` · ${formatTransferDate(player.birth.date)}` : ""}
          </span>
        </div>
        <div className="info-card">
          <span className="info-title">Height / Weight</span>
          <span className="info-value">
            {dash(player.height)} / {dash(player.weight)}
          </span>
        </div>
        <div className="info-card">
          <span className="info-title">Shirt number</span>
          <span className="info-value">{dash(player.number)}</span>
        </div>
        <div className="info-card">
          <span className="info-title">Current team</span>
          <span className="info-value">
            {displayTeam ? (
              <>
                {displayTeam.logo && (
                  <img src={displayTeam.logo} alt="" className="crest" loading="lazy" />
                )}
                {displayTeam.name}
              </>
            ) : (
              "–"
            )}
          </span>
        </div>
      </div>

      <div className="section-title section-title-flex" style={{ marginTop: "1.5rem" }}>
        <h2>Seasonal statistics</h2>
        <SeasonSelect value={selectedSeason} onChange={handleSeasonChange} />
      </div>

      {loadingStats ? (
        <div className="section-body">
          <Loader label="Loading season statistics…" />
        </div>
      ) : statsError ? (
        <div className="section-body">
          <div className="alert" role="alert">
            <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" />
            <span>{statsError}</span>
          </div>
        </div>
      ) : !stats ? (
        <div className="section-body">
          <div className="empty-state" style={{ border: "none", background: "transparent" }}>
            No statistics are available for the {selectedSeason} season.
          </div>
        </div>
      ) : (
        <>
          {statistics.length > 1 && (
            <div
              className="league-toggle"
              role="tablist"
              aria-label="Competitions this season"
            >
              {statistics.map((entry, index) => {
                const leagueName = entry.league?.name || "League";
                const isActive = index === leagueIndex;

                return (
                  <button
                    key={`${entry.league?.id ?? "league"}-${entry.team?.id ?? "team"}-${index}`}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    className={`league-toggle-item${isActive ? " is-active" : ""}`}
                    onClick={() => setSelectedLeagueIndex(index)}
                    title={`${leagueName}${entry.team?.name ? ` · ${entry.team.name}` : ""}`}
                  >
                    {leagueName}
                  </button>
                );
              })}
            </div>
          )}

          <div className="table-card">
            <div className="league-banner">
              {stats.team?.logo && <img src={stats.team.logo} alt="" loading="lazy" />}
              <div>
                <h2>{stats.team?.name || "Club"}</h2>
                <p>
                  {stats.league?.name || "League"}
                </p>
              </div>
            </div>

            <div className="table-scroll">
              <table className="stats-table">
                <thead>
                  <tr>
                    <th>Statistic</th>
                    <th className="num">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {statSections.map((section) => (
                    <Fragment key={section.title}>
                      <tr className="table-section-row">
                        <td colSpan="2">{section.title}</td>
                      </tr>
                      {section.rows.map(([label, value]) => (
                        <tr key={label}>
                          <td>{label}</td>
                          <td className="num">{dash(value)}</td>
                        </tr>
                      ))}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <h2 className="section-title" style={{ marginTop: "1.5rem", borderRadius: "var(--border-radius-lg) var(--border-radius-lg) 0 0" }}>
        Transfer history
      </h2>
      {loadingTransfers ? (
        <div className="section-body">
          <Loader label="Loading transfers…" />
        </div>
      ) : transfersError ? (
        <div className="section-body">
          <div className="alert" role="alert">
            <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" />
            <span>{transfersError}</span>
          </div>
        </div>
      ) : transfers.length === 0 ? (
        <div className="section-body">
          <div className="empty-state" style={{ border: "none", background: "transparent" }}>
            No transfer history available.
          </div>
        </div>
      ) : (
        <div className="transfer-list">
          {transfers.map((transfer, index) => (
            <article className="transfer-card" key={`${transfer.date}-${index}`}>
              <div className="transfer-card-head">
                <span>{formatTransferDate(transfer.date)}</span>
                <span className="chip">{transfer.type || "Transfer"}</span>
              </div>
              <div className="transfer-teams">
                <div className="transfer-team">
                  <img
                    src={transfer.teams?.out?.logo || "/logos/defaultimg.png"}
                    alt=""
                    loading="lazy"
                  />
                  <span>{transfer.teams?.out?.name || "Unknown club"}</span>
                </div>
                <i className="fa-solid fa-arrow-right-long transfer-arrow" aria-hidden="true" />
                <div className="transfer-team">
                  <img
                    src={transfer.teams?.in?.logo || "/logos/defaultimg.png"}
                    alt=""
                    loading="lazy"
                  />
                  <span>{transfer.teams?.in?.name || "Unknown club"}</span>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <h2 className="section-title" style={{ marginTop: "1.5rem", borderRadius: "var(--border-radius-lg) var(--border-radius-lg) 0 0" }}>
        Trophies won
      </h2>
      <TrophyList
        trophies={trophies}
        loading={loadingTrophies}
        error={trophiesError}
      />
    </div>
  );
}

export default PlayerStats;
