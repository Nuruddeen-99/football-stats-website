import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import {
  ALL_COMPETITIONS,
  COMPETITION_GROUPS,
  getCompetitionLogo,
} from "../data/competitions";
import { fetchFootballApi } from "../api/football";
import { readCache, writeCache } from "../utils/cache";
import { normalizeLeagueResults, rememberLeagueResults } from "../utils/leagues";
import "../css/header.css";

const navLinkClass = ({ isActive }) => (isActive ? "nav-link active" : "nav-link");

function Header() {
  const [standingsOpen, setStandingsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const headerRef = useRef(null);
  const location = useLocation();

  // League search inside the Leagues dropdown
  const [leagueQuery, setLeagueQuery] = useState("");
  const [leagueResults, setLeagueResults] = useState(null);
  const [searchedLeagueQuery, setSearchedLeagueQuery] = useState("");
  const [leagueSearchLoading, setLeagueSearchLoading] = useState(false);
  const [leagueSearchError, setLeagueSearchError] = useState(null);
  const leagueSearchRequest = useRef(0);

  // Close every panel whenever the route changes.
  useEffect(() => {
    setStandingsOpen(false);
    setMenuOpen(false);
  }, [location.pathname]);

  // Reopening the dropdown should always start from the predefined leagues.
  useEffect(() => {
    if (standingsOpen) return;

    leagueSearchRequest.current += 1;
    setLeagueQuery("");
    setLeagueResults(null);
    setSearchedLeagueQuery("");
    setLeagueSearchLoading(false);
    setLeagueSearchError(null);
  }, [standingsOpen]);

  // Close on outside click / Escape.
  useEffect(() => {
    if (!standingsOpen && !menuOpen) return undefined;

    const handlePointerDown = (event) => {
      if (headerRef.current && !headerRef.current.contains(event.target)) {
        setStandingsOpen(false);
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setStandingsOpen(false);
        setMenuOpen(false);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [standingsOpen, menuOpen]);

  // Warm the browser cache for league logos so the dropdown opens instantly.
  useEffect(() => {
    ALL_COMPETITIONS.forEach(({ logo }) => {
      const image = new Image();
      image.src = `/logos/${logo}`;
    });
  }, []);

  const standingsActive = location.pathname.startsWith("/standings");

  const closeMenus = () => {
    setStandingsOpen(false);
    setMenuOpen(false);
  };

  const clearLeagueSearch = () => {
    leagueSearchRequest.current += 1;
    setLeagueQuery("");
    setLeagueResults(null);
    setSearchedLeagueQuery("");
    setLeagueSearchLoading(false);
    setLeagueSearchError(null);
  };

  const handleLeagueSearch = async (event) => {
    event.preventDefault();
    const query = leagueQuery.trim();

    if (!query) {
      clearLeagueSearch();
      return;
    }

    const requestId = leagueSearchRequest.current + 1;
    leagueSearchRequest.current = requestId;

    setSearchedLeagueQuery(query);
    setLeagueSearchError(null);

    const cacheKey = `league-search-${query.toLowerCase()}`;
    const cached = readCache(cacheKey);

    if (cached) {
      const results = normalizeLeagueResults(cached);
      rememberLeagueResults(results);
      setLeagueResults(results);
      setLeagueSearchLoading(false);
      return;
    }

    // Empty array means "search active, results pending" (null = predefined).
    setLeagueResults([]);
    setLeagueSearchLoading(true);

    try {
      const response = await fetchFootballApi(
        `/leagues?search=${encodeURIComponent(query)}`
      );

      if (leagueSearchRequest.current !== requestId) return;

      const results = normalizeLeagueResults(response);
      rememberLeagueResults(results);
      setLeagueResults(results);
      writeCache(cacheKey, results, { allowEmpty: true });
    } catch (err) {
      if (leagueSearchRequest.current !== requestId) return;
      setLeagueResults([]);
      setLeagueSearchError(err.message || "Unable to search leagues right now.");
    } finally {
      if (leagueSearchRequest.current === requestId) setLeagueSearchLoading(false);
    }
  };

  return (
    <header className="site-header" ref={headerRef}>
      <div className="site-header-inner">
        <Link to="/" className="brand" aria-label="Footy Stats home">
          <img src="/ballimg.png" alt="" width="38" height="38" />
          <span>Footy Stats</span>
        </Link>

        <button
          type="button"
          className="nav-toggle"
          aria-label={menuOpen ? "Close navigation" : "Open navigation"}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
        >
          <i className={menuOpen ? "fa-solid fa-xmark" : "fa-solid fa-bars"} aria-hidden="true" />
        </button>

        <nav className={`site-nav ${menuOpen ? "open" : ""}`} aria-label="Main navigation">
          <ul className="nav-list">
            <li>
              <NavLink to="/" end className={navLinkClass} onClick={closeMenus}>
                News
              </NavLink>
            </li>
            <li>
              <NavLink to="/fixtures" className={navLinkClass} onClick={closeMenus}>
                Fixtures
              </NavLink>
            </li>
            <li className="dropdown">
              <button
                type="button"
                className={`nav-link nav-button ${standingsActive ? "active" : ""}`}
                aria-expanded={standingsOpen}
                aria-haspopup="true"
                onClick={() => setStandingsOpen((open) => !open)}
              >
                Leagues
                <i
                  className={`fa-solid fa-chevron-${standingsOpen ? "up" : "down"}`}
                  aria-hidden="true"
                />
              </button>

              {standingsOpen && (
                <div className="dropdown-panel">
                  {leagueResults !== null ? (
                    leagueSearchLoading ? (
                      <div
                        className="dropdown-status"
                        aria-live="polite"
                        aria-busy="true"
                      >
                        <i className="fa-solid fa-spinner fa-spin" aria-hidden="true" />
                        <span>Searching leagues…</span>
                      </div>
                    ) : leagueSearchError ? (
                      <div className="dropdown-status is-error" role="alert">
                        <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" />
                        <span>{leagueSearchError}</span>
                      </div>
                    ) : leagueResults.length === 0 ? (
                      <div className="dropdown-status" aria-live="polite">
                        <span>No leagues found for “{searchedLeagueQuery}”.</span>
                      </div>
                    ) : (
                      <div className="dropdown-results" aria-label="League search results">
                        {leagueResults.map((entry) => (
                          <Link
                            key={entry.league.id}
                            to={`/standings/${entry.league.id}`}
                            className="dropdown-item"
                            onClick={closeMenus}
                            title={`View ${entry.league.name} standings${
                              entry.country?.name ? ` · ${entry.country.name}` : ""
                            }`}
                          >
                            {entry.league.logo ? (
                              <img
                                src={entry.league.logo}
                                alt=""
                                className="dropdown-logo"
                                loading="lazy"
                              />
                            ) : (
                              <span
                                className="dropdown-logo dropdown-logo-fallback"
                                aria-hidden="true"
                              >
                                <i className="fa-solid fa-trophy" />
                              </span>
                            )}
                            <span>{entry.league.name}</span>
                          </Link>
                        ))}
                      </div>
                    )
                  ) : (
                    Object.entries(COMPETITION_GROUPS).map(([category, leagues]) => (
                      <div className="dropdown-column" key={category}>
                        <span className="dropdown-heading">{category}</span>
                        {leagues.map((league) => (
                          <Link
                            key={league.id}
                            to={`/standings/${league.id}`}
                            className="dropdown-item"
                            onClick={closeMenus}
                          >
                            <img
                              src={getCompetitionLogo(league)}
                              alt=""
                              className="dropdown-logo"
                              loading="lazy"
                            />
                            <span>{league.name}</span>
                          </Link>
                        ))}
                      </div>
                    ))
                  )}

                  <form
                    className="league-search dropdown-search"
                    onSubmit={handleLeagueSearch}
                    role="search"
                  >
                    <label htmlFor="header-league-search" className="sr-only">
                      Search leagues
                    </label>
                    <input
                      id="header-league-search"
                      type="search"
                      className="league-search-input"
                      placeholder="Search leagues…"
                      value={leagueQuery}
                      onChange={(event) => setLeagueQuery(event.target.value)}
                      autoComplete="off"
                    />
                    <button
                      type="submit"
                      className="league-search-submit"
                      aria-label="Search leagues"
                      title="Search leagues"
                    >
                      <i className="fa-solid fa-magnifying-glass" aria-hidden="true" />
                    </button>
                    {leagueResults !== null && (
                      <button
                        type="button"
                        className="league-search-clear"
                        onClick={clearLeagueSearch}
                        aria-label="Clear league search"
                        title="Clear search"
                      >
                        <i className="fa-solid fa-xmark" aria-hidden="true" />
                      </button>
                    )}
                  </form>
                </div>
              )}
            </li>
            <li>
              <NavLink to="/teams" className={navLinkClass} onClick={closeMenus}>
                Teams
              </NavLink>
            </li>
            <li>
              <NavLink to="/players" className={navLinkClass} onClick={closeMenus}>
                Players
              </NavLink>
            </li>
          </ul>
        </nav>
      </div>
    </header>
  );
}

export default Header;
