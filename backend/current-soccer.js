const BASE_URL = 'https://api.openligadb.de';
const SOURCE = {
  name: 'OpenLigaDB',
  url: 'https://www.openligadb.de/',
  licenseUrl: 'https://www.openligadb.de/lizenz'
};

const COMPETITIONS = [
  { code: 'PL', name: 'Premier League', slug: 'pl' },
  { code: 'BL1', name: 'Bundesliga', slug: 'bl1' },
  { code: 'CL', name: 'Champions League', slug: 'ucl', stage: 'League phase' }
];

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = DAY_MS / 24;
const MATCHDAY_CHECK_MS = 5 * 60 * 1000;
const QUIET_CHECK_MS = 4 * HOUR_MS;
const FULL_REFRESH_MS = 12 * HOUR_MS;
const RETRY_DELAY_MS = 30 * 1000;
const REQUEST_TIMEOUT_MS = 10 * 1000;

function seasonStart(date) {
  const year = date.getUTCFullYear();
  return date.getUTCMonth() >= 6 ? year : year - 1;
}

function team(data) {
  const name = typeof data?.teamName === 'string' ? data.teamName.trim() : '';
  if (!name) return null;

  return {
    name,
    shortName: (typeof data.shortName === 'string' && data.shortName.trim()) || name,
    crest: /^https:\/\//i.test(data.teamIconUrl) ? data.teamIconUrl : null
  };
}

function normalizeMatches(rows, competition) {
  const matches = [];
  for (const row of rows) {
    const homeTeam = team(row?.team1);
    const awayTeam = team(row?.team2);
    const kickoff = Date.parse(row?.matchDateTimeUTC);
    if (!homeTeam || !awayTeam || !Number.isSafeInteger(row.matchID) || row.matchID <= 0 || !Number.isFinite(kickoff)) continue;
    if (competition.code === 'CL' && row.group?.groupOrderID > 8) continue;

    const finalScore = row.matchIsFinished === true && Array.isArray(row.matchResults)
      ? row.matchResults.find(result => result?.resultTypeKind === 'After90Minutes' || result?.resultTypeID === 2)
      : null;
    const hasScore = Number.isInteger(finalScore?.pointsTeam1) &&
      Number.isInteger(finalScore?.pointsTeam2) &&
      finalScore.pointsTeam1 >= 0 && finalScore.pointsTeam2 >= 0;

    matches.push({
      id: row.matchID,
      competition: { code: competition.code, name: competition.name },
      utcDate: new Date(kickoff).toISOString(),
      status: hasScore ? 'FINISHED' : 'SCHEDULED',
      homeTeam,
      awayTeam,
      score: {
        fullTime: {
          home: hasScore ? finalScore.pointsTeam1 : null,
          away: hasScore ? finalScore.pointsTeam2 : null
        }
      },
      matchday: row.group?.groupOrderID
    });
  }
  if (rows.length && !matches.length) throw new Error('Invalid match feed');
  return matches;
}

function normalizeStandings(rows) {
  const table = [];
  for (const row of rows) {
    const standingTeam = team(row);
    if (!standingTeam) continue;
    const stats = {
      played: row.matches,
      won: row.won,
      draw: row.draw,
      lost: row.lost,
      goalsFor: row.goals,
      goalsAgainst: row.opponentGoals,
      goalDifference: row.goalDiff,
      points: row.points
    };
    if (!Object.values(stats).every(Number.isInteger)) continue;
    table.push({ position: table.length + 1, team: standingTeam, ...stats });
  }
  if (rows.length && rows.length !== table.length) throw new Error('Invalid standings feed');
  return table;
}

function createCurrentSoccer({ fetcher = globalThis.fetch, now = Date.now, random = Math.random } = {}) {
  const cache = new Map();

  async function fetchData(path, allowMissing = false) {
    const response = await fetcher(`${BASE_URL}/${path}`, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Soccerats/1.0 (+https://github.com/yzouhar/soccer-stats-data-app/issues)'
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
    if (allowMissing && response.status === 404) return null;
    if (!response.ok) throw new Error(`OpenLigaDB returned HTTP ${response.status}`);
    return response.json();
  }

  function loadFeed(path, normalize, checkChanges, refreshAfter) {
    const cached = cache.get(path);
    if (cached?.pending) return cached.pending;

    const time = now();
    if (cached && time < cached.retryAt) return Promise.resolve(cached);

    const entry = cached ?? { data: null, fetchedAt: null, stale: false, failures: 0 };
    entry.pending = (async () => {
      try {
        const signature = entry.data === null ? null : await checkChanges();
        const canReuse = signature && signature === entry.signature && time - entry.fullRefreshAt < FULL_REFRESH_MS;
        if (!canReuse) {
          const data = await fetchData(path);
          if (!Array.isArray(data)) throw new Error('Unexpected OpenLigaDB response');
          entry.data = normalize(data);
          entry.fullRefreshAt = now();
          entry.signature = signature;
        }
        entry.fetchedAt = now();
        entry.stale = false;
        entry.failures = 0;
        entry.retryAt = entry.fetchedAt + refreshAfter + Math.floor(random() * 15 * 1000);
      } catch {
        entry.failures += 1;
        entry.retryAt = now() + RETRY_DELAY_MS * 2 ** Math.min(entry.failures - 1, 4);
        if (entry.fetchedAt !== null && now() - entry.fetchedAt <= DAY_MS) {
          entry.stale = true;
          entry.retryAt = Math.min(entry.retryAt, entry.fetchedAt + DAY_MS);
        } else {
          entry.data = null;
          entry.fetchedAt = null;
          entry.stale = false;
        }
      }
      return entry;
    })().finally(() => { delete entry.pending; });
    cache.set(path, entry);
    return entry.pending;
  }

  async function loadCompetition(competition, season, time, from, to) {
    const suffix = `${competition.slug}/${season}`;
    const matchesPath = `getmatchdata/${suffix}`;
    const knownMatches = cache.get(matchesPath)?.data;
    let hasActiveKickoff = false;
    let nextKickoff = Infinity;
    let upcomingMatchday;
    let latestKickoff = -Infinity;
    let currentMatchday;
    for (const match of knownMatches ?? []) {
      if (match.utcDate < from || match.utcDate > to) continue;
      const kickoff = Date.parse(match.utcDate);
      if (match.status !== 'FINISHED' && kickoff - MATCHDAY_CHECK_MS <= time && time <= kickoff + 3 * HOUR_MS) {
        hasActiveKickoff = true;
      }
      if (kickoff > time && kickoff < nextKickoff) {
        nextKickoff = kickoff;
        upcomingMatchday = match.matchday;
      }
      if (kickoff <= time + MATCHDAY_CHECK_MS && kickoff > latestKickoff) {
        latestKickoff = kickoff;
        currentMatchday = match.matchday;
      }
    }

    const matchday = currentMatchday ?? upcomingMatchday;
    let changeCheck;
    function checkChanges() {
      if (!Number.isInteger(matchday)) return Promise.resolve(null);
      changeCheck ??= fetchData(`getlastchangedate/${suffix}/${matchday}`, true)
        .then(date => typeof date === 'string' ? `${matchday}:${date}` : null);
      return changeCheck;
    }

    const cadence = !knownMatches || hasActiveKickoff ? MATCHDAY_CHECK_MS : QUIET_CHECK_MS;
    const interval = Math.min(cadence, nextKickoff - time + MATCHDAY_CHECK_MS);
    const [matches, standings] = await Promise.all([
      loadFeed(matchesPath, rows => normalizeMatches(rows, competition), checkChanges, interval),
      loadFeed(`getbltable/${suffix}`, normalizeStandings, checkChanges, interval)
    ]);
    return { competition, matches, standings };
  }

  return async function currentSoccer(league) {
    const selected = COMPETITIONS.filter(competition =>
      league === undefined || competition.code === league
    );
    if (!selected.length) {
      return { status: 400, body: { error: 'Choose PL, BL1, or CL.' } };
    }

    const time = now();
    const date = new Date(time);
    const asOf = date.toISOString();
    const season = seasonStart(date);
    const seasonLabel = `${season}/${String(season + 1).slice(-2)}`;
    const from = new Date(time - 14 * DAY_MS).toISOString();
    const to = new Date(time + 7 * DAY_MS).toISOString();

    const groups = await Promise.all(selected.map(competition =>
      loadCompetition(competition, season, time, from, to)
    ));

    const result = {
      source: SOURCE,
      window: { from, to },
      fetchedAt: null,
      stale: false,
      competitions: [],
      unavailableCompetitions: [],
      unavailableFeeds: [],
      matches: [],
      standings: []
    };
    const checks = [];

    for (const group of groups) {
      const { code, name, stage } = group.competition;
      const competition = { code, name };
      result.competitions.push(competition);
      for (const data of ['matches', 'standings']) {
        if (group[data].data === null) {
          result.unavailableFeeds.push({ competition, data });
        } else {
          checks.push(group[data].fetchedAt);
          result.stale ||= group[data].stale;
        }
      }
      if (group.matches.data === null && group.standings.data === null) {
        result.unavailableCompetitions.push(competition);
      }
      for (const match of group.matches.data ?? []) {
        if (match.utcDate < from || match.utcDate > to) continue;
        const status = match.status === 'SCHEDULED' && match.utcDate <= asOf
          ? 'PENDING'
          : match.status;
        result.matches.push({ ...match, status });
      }
      if (group.standings.data?.length) {
        result.standings.push({
          competition,
          season: seasonLabel,
          stage,
          table: group.standings.data
        });
      }
    }

    if (!checks.length) {
      return { status: 503, body: { error: 'Current soccer data is temporarily unavailable.' } };
    }
    result.fetchedAt = new Date(Math.min(...checks)).toISOString();
    result.matches.sort((a, b) => a.utcDate.localeCompare(b.utcDate));
    return { status: 200, body: result };
  };
}

module.exports = { createCurrentSoccer };
