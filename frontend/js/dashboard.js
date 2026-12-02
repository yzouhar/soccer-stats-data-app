import {
  element, emptyMessage, feedMessage, fetchJson, fillLeagueOptions, formatCount,
  hasScore, initFootballPage, leagueCaption, loadMatchFeed, scoreText, shortDate, teamLabel
} from './match-centre.js';

const sourceStatus = document.getElementById('match-source-status');
const leaderSelect = document.getElementById('leader-league');
const leaderBoard = document.getElementById('leader-board');
const recentResults = document.getElementById('recent-results');

if (initFootballPage()) {
  const today = new Date();
  const dateTag = document.getElementById('overview-date');
  dateTag.dateTime = today.toISOString();
  dateTag.textContent = new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric'
  }).format(today);

  loadCurrentOverview();
  loadArchiveCounts();
}

async function loadCurrentOverview() {
  try {
    const feed = await loadMatchFeed();
    feedMessage(sourceStatus, feed);
    showSnapshot(feed);
    showRecentResults(feed.matches);
    showLeaders(feed.standings);
  } catch {
    feedMessage(sourceStatus);
    emptyMessage(leaderBoard, 'League tables are temporarily unavailable.');
    emptyMessage(recentResults, 'Results are temporarily unavailable.');
  }
}

function showSnapshot(feed) {
  const results = feed.matches.filter(match => match.status === 'FINISHED');
  const upcoming = feed.matches.filter(match => match.status === 'SCHEDULED');
  const scored = results.filter(hasScore);
  const goals = scored.reduce((total, match) => (
    total + match.score.fullTime.home + match.score.fullTime.away
  ), 0);
  const average = new Intl.NumberFormat(undefined, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1
  });

  const from = shortDate(feed.window?.from);
  const to = shortDate(feed.window?.to);
  const count = feed.competitions.length;
  const coverage = `${count} ${count === 1 ? 'competition' : 'competitions'}`;
  document.getElementById('snapshot-range').textContent = from && to ? `${from} – ${to} · ${coverage}` : coverage;
  document.getElementById('finished-metric').textContent = formatCount(results.length);
  document.getElementById('upcoming-metric').textContent = formatCount(upcoming.length);
  document.getElementById('goals-metric').textContent = scored.length ? formatCount(goals) : '—';
  document.getElementById('average-metric').textContent = scored.length ? average.format(goals / scored.length) : '—';
}

function showRecentResults(matches) {
  const results = matches
    .filter(match => match.status === 'FINISHED' && hasScore(match))
    .sort((first, second) => Date.parse(second.utcDate) - Date.parse(first.utcDate))
    .slice(0, 4);

  if (!results.length) {
    emptyMessage(recentResults, 'No completed scores in this match window.');
    return;
  }

  const list = element('ul', 'football-recent-list');
  list.setAttribute('role', 'list');
  for (const match of results) {
    const row = element('li', 'football-recent-row');
    const meta = element('span', 'football-recent-meta', `${match.competition.name} · `);
    const date = element('time', '', shortDate(match.utcDate));
    date.dateTime = match.utcDate;
    meta.append(date);
    row.append(
      meta,
      teamLabel(match.homeTeam),
      element('strong', 'football-score', scoreText(match)),
      teamLabel(match.awayTeam)
    );
    list.append(row);
  }
  recentResults.replaceChildren(list);
}

function showLeaders(standings) {
  const leagues = standings.filter(standing => standing.table.length);
  const subtitle = document.getElementById('leader-season');
  if (!leagues.length) {
    emptyMessage(leaderBoard, 'No current standings in this feed.');
    return;
  }

  const render = () => {
    const standing = leagues.find(league => league.competition.code === leaderSelect.value) || leagues[0];
    const rows = standing.table.slice(0, 5);
    const maxPoints = Math.max(1, ...rows.map(row => row.points));
    const list = element('ol', 'football-leader-list');
    list.setAttribute('role', 'list');
    subtitle.textContent = leagueCaption(standing);

    for (const row of rows) {
      const item = element('li', 'football-leader-row');
      const spot = element('span', 'football-rank', row.position);
      const club = teamLabel(row.team);
      const points = element('strong', 'football-points', `${formatCount(row.points)} pts`);
      const bar = element('span', 'football-points-bar');
      bar.style.setProperty('--points-share', `${Math.max(0, row.points / maxPoints) * 100}%`);
      bar.setAttribute('aria-hidden', 'true');
      item.append(spot, club, points, bar);
      list.append(item);
    }
    leaderBoard.replaceChildren(list);
  };

  fillLeagueOptions(leaderSelect, leagues.map(league => league.competition));
  document.getElementById('leader-league-label').hidden = leagues.length < 2;
  leaderSelect.addEventListener('change', render);
  render();
}

async function loadArchiveCounts() {
  try {
    const stats = await fetchJson('/api/stats/dashboard');
    const records = ['players', 'teams', 'leagues'];
    if (!records.some(key => stats[key] > 0)) throw new Error('No archive records');

    for (const key of records) {
      if (Number.isFinite(stats[key])) {
        document.getElementById('archive-' + key).textContent = formatCount(stats[key]);
      }
    }
  } catch {
    document.getElementById('archive-status').textContent = 'European Soccer Database · 2008–2016 · Counts unavailable';
  }
}
