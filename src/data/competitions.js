export const COMPETITION_GROUPS = {
  Europe: [
    { name: "Premier League", logo: "epl.png", id: 39, country: "England" },
    { name: "EFL Championship", logo: "efl.png", id: 40, country: "England" },
    { name: "La Liga", logo: "laliga.png", id: 140, country: "Spain" },
    { name: "Bundesliga", logo: "bundesliga.png", id: 78, country: "Germany" },
    { name: "Serie A", logo: "seriea.png", id: 135, country: "Italy" },
    { name: "Ligue 1", logo: "ligue1.png", id: 61, country: "France" },
    { name: "Primeira Liga", logo: "primeira_liga.png", id: 94, country: "Portugal" },
    { name: "Eredivisie", logo: "erediv.png", id: 88, country: "Netherlands" },
    { name: "Brasileirão", logo: "brasileirao.png", id: 71, country: "Brazil" },
  ],
  "Other Leagues": [
    { name: "MLS", logo: "mls.png", id: 253, country: "USA" },
    { name: "Saudi Pro League", logo: "spl.png", id: 307, country: "Saudi Arabia" },
  ],
  International: [
    { name: "Champions League", logo: "ucl.png", id: 2, country: "Europe" },
    { name: "Europa League", logo: "uel.png", id: 3, country: "Europe" },
    { name: "Conference League", logo: "uecl.png", id: 848, country: "Europe" },
  ],
};

export const ALL_COMPETITIONS = Object.values(COMPETITION_GROUPS).flat();

export function findCompetition(id) {
  return ALL_COMPETITIONS.find(
    (competition) => String(competition.id) === String(id)
  );
}

export function getCompetitionLogo(competition) {
  return competition?.logo ? `/logos/${competition.logo}` : null;
}
