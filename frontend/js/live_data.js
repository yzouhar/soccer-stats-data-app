import {
  element, emptyMessage, feedMessage, fillLeagueOptions, formatCount, hasScore,
  initFootballPage, leagueCaption, loadMatchFeed, teamLabel
} from './match-centre.js';

const competitionSelect = document.getElementById('match-competition');
const leagueSelect = document.getElementById('table-league');
const leagueLabel = document.getElementById('table-league-label');
const filterButtons = [...document.querySelectorAll('[data-match-filter]')];
const sourceStatus = document.getElementById('match-source-status');
const results = document.getElementById('live-data-results');
const fixtures = document.getElementById('fixtures');
const fixtureCount = document.getElementById('fixtures-count');
const standings = document.getElementById('standings');
const standingsSeason = document.getElementById('standings-season');
const refreshButton = document.getElementById('refresh-matches');
const refreshLabel = document.getElementById('refresh-label');
const csvButton = document.getElementById('export-csv');
const printButton = document.getElementById('export-pdf');
const saveButton = document.getElementById('save-to-db');
const saveStatus = document.getElementById('match-save-status');
const dateFormat = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  month: 'short',
  day: 'numeric'
});
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

const matchStates = {
  FINISHED: 'Full time',
  SCHEDULED: 'Upcoming',
  PENDING: 'Awaiting result'
};
const isAdmin = localStorage.getItem('userRole') === 'admin';
const requestedStatus = new URLSearchParams(window.location.search).get('status');
let selectedStatus = filterButtons.some(button => button.dataset.matchFilter === requestedStatus)
  ? requestedStatus : 'all';
let feed;
let filteredMatches = [];
let loading = false;
let saving = false;

if (initFootballPage()) {
  saveButton.hidden = !isAdmin;
  syncFilterButtons();

  for (const button of filterButtons) {
    button.addEventListener('click', () => {
      selectedStatus = button.dataset.matchFilter;
      syncFilterButtons();
      renderMatches();
    });
  }
  competitionSelect.addEventListener('change', () => {
    renderMatches();
    renderStandings();
  });
  leagueSelect.addEventListener('change', renderStandings);
  refreshButton.addEventListener('click', refreshMatches);
  csvButton.addEventListener('click', exportCsv);
  printButton.addEventListener('click', () => window.print());
  saveButton.addEventListener('click', saveMatches);
  refreshMatches();
}

function syncFilterButtons() {
  for (const button of filterButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.matchFilter === selectedStatus));
  }
}

function displayMatchCount(newCount) {
  fixtureCount.textContent = `${formatCount(newCount)} ${newCount === 1 ? 'match' : 'matches'} · Local time`;
}

function updateActions() {
  csvButton.disabled = filteredMatches.length === 0;
  printButton.disabled = filteredMatches.length === 0;
  saveButton.disabled = !isAdmin || filteredMatches.length === 0 || loading || saving;
}

async function refreshMatches() {
  if (loading) return;
  loading = true;
  refreshButton.disabled = true;
  refreshLabel.textContent = 'Refreshing…';
  fixtures.setAttribute('aria-busy', 'true');
  updateActions();

  try {
    const nextFeed = await loadMatchFeed();
    const activeCompetition = competitionSelect.value;
    const activeTable = leagueSelect.value;
    feed = nextFeed;
    fillLeagueOptions(competitionSelect, feed.competitions, 'All competitions');
    if (feed.competitions.some(competition => competition.code === activeCompetition)) {
      competitionSelect.value = activeCompetition;
    }
    competitionSelect.disabled = !feed.competitions.length;

    const tables = feed.standings.filter(standing => standing.table.length);
    fillLeagueOptions(leagueSelect, tables.map(table => table.competition));
    if (tables.some(table => table.competition.code === activeTable)) {
      leagueSelect.value = activeTable;
    }

    feedMessage(sourceStatus, feed);
    renderMatches();
    renderStandings();
  } catch {
    feedMessage(sourceStatus, feed, true);
    if (!feed) {
      fixtureCount.textContent = 'Feed unavailable';
      emptyMessage(results, 'Match data couldn’t load. Use Refresh to try again.');
      emptyMessage(standings, 'League tables are temporarily unavailable.');
    }
  } finally {
    loading = false;
    refreshButton.disabled = false;
    refreshLabel.textContent = 'Refresh';
    fixtures.setAttribute('aria-busy', 'false');
    updateActions();
  }
}

function renderMatches() {
  if (!feed) return;
  const competition = competitionSelect.value;
  const status = selectedStatus.toUpperCase();
  filteredMatches = feed.matches.filter(match => (
    (!competition || competition === match.competition.code) &&
    (selectedStatus === 'all' || status === match.status)
  ));
  displayMatchCount(filteredMatches.length);
  updateActions();

  if (!filteredMatches.length) {
    emptyMessage(results, 'No matches in this window for the selected filters.');
    return;
  }

  const ordered = [...filteredMatches].sort((first, second) => {
    const firstUpcoming = first.status === 'SCHEDULED';
    const secondUpcoming = second.status === 'SCHEDULED';
    if (firstUpcoming !== secondUpcoming) return firstUpcoming ? -1 : 1;
    const timeDifference = Date.parse(first.utcDate) - Date.parse(second.utcDate);
    return firstUpcoming ? timeDifference : -timeDifference;
  });
  const groups = new Map();
  for (const match of ordered) {
    const date = dateFormat.format(new Date(match.utcDate));
    if (!groups.has(date)) groups.set(date, []);
    groups.get(date).push(match);
  }

  const content = document.createDocumentFragment();
  for (const [date, matches] of groups) {
    content.append(element('h3', 'football-match-date', date));
    const list = element('ul', 'football-fixture-list');
    list.setAttribute('role', 'list');
    for (const match of matches) list.append(renderMatch(match));
    content.append(list);
  }
  results.replaceChildren(content);
}

function renderMatch(match) {
  const entry = element('li', 'football-fixture');
  const competitionText = match.matchday
    ? `${match.competition.name} · Matchday ${match.matchday}` : match.competition.name;
  const metadata = element('div', 'football-fixture-meta');
  const status = element('span', 'football-match-status', matchStates[match.status] || 'Status pending');
  status.dataset.status = match.status;
  metadata.append(element('span', '', competitionText), status);

  const scoreboard = element('div', 'football-scoreboard');
  const home = teamLabel(match.homeTeam);
  const away = teamLabel(match.awayTeam);
  const score = match.score?.fullTime;

  const central = element('span', 'football-scoreboard-result');
  if (hasScore(match)) {
    central.append(element('strong', 'football-score', `${score.home} – ${score.away}`));
  } else if (match.status === 'SCHEDULED') {
    const kickoff = element('time', 'football-kickoff', timeFormat.format(new Date(match.utcDate)));
    kickoff.dateTime = match.utcDate;
    central.append(kickoff);
  } else {
    const pending = element('span', 'football-kickoff', '—');
    pending.setAttribute('aria-hidden', 'true');
    central.append(pending);
  }

  scoreboard.append(home, central, away);
  entry.append(metadata, scoreboard);
  return entry;
}

function renderStandings() {
  const competition = competitionSelect.value;
  const tables = feed.standings.filter(standing => standing.table.length);
  const selected = competition || leagueSelect.value;
  const table = tables.find(standing => standing.competition.code === selected);
  leagueLabel.hidden = Boolean(competition) || tables.length < 2;
  standingsSeason.textContent = table ? leagueCaption(table) : '';

  if (!table) {
    emptyMessage(standings, competition ? 'No current table for this competition.' : 'No league table is available.');
    return;
  }

  const scroll = element('div', 'football-table-scroll');
  scroll.tabIndex = 0;
  scroll.setAttribute('role', 'region');
  scroll.setAttribute('aria-label', leagueCaption(table) + ' standings');
  const tableNode = element('table', 'football-standings');
  const caption = tableNode.createCaption();
  caption.className = 'football-visually-hidden';
  caption.textContent = leagueCaption(table) + ' standings';
  const headings = tableNode.createTHead().insertRow();
  const columns = [
    ['#', 'Position'], ['Club'], ['P', 'Played'], ['W', 'Won'], ['D', 'Drawn'],
    ['L', 'Lost'], ['GD', 'Goal difference'], ['Pts', 'Points']
  ];
  for (const [label, description] of columns) {
    const heading = element('th');
    heading.scope = 'col';
    if (description) {
      const abbr = element('abbr', '', label);
      abbr.title = description;
      abbr.setAttribute('aria-label', description);
      heading.append(abbr);
    } else {
      heading.textContent = label;
    }
    headings.append(heading);
  }

  const body = tableNode.createTBody();
  for (const team of table.table) {
    const row = body.insertRow();
    row.insertCell().textContent = team.position;
    const club = element('th');
    club.scope = 'row';
    club.append(teamLabel(team.team));
    row.append(club);

    for (const value of [team.played, team.won, team.draw, team.lost, team.goalDifference, team.points]) {
      row.insertCell().textContent = Number.isFinite(value) ? value : '—';
    }
  }
  scroll.append(tableNode);
  standings.replaceChildren(scroll);
}

function csvCell(value) {
  const plain = String(value ?? '');
  const safe = /^[\s]*[=+\-@]|^[\t\r\n]/.test(plain) ? "'" + plain : plain;
  return '"' + safe.replace(/"/g, '""') + '"';
}

function exportCsv() {
  const heading = ['Home team', 'Away team', 'Home score', 'Away score', 'Status', 'Competition', 'Kickoff (UTC)', 'Data source', 'Data license'];
  const rows = filteredMatches.map(match => [
    match.homeTeam?.name, match.awayTeam?.name, match.score?.fullTime?.home,
    match.score?.fullTime?.away, matchStates[match.status] || match.status, match.competition.name, match.utcDate,
    feed.source?.name, feed.source?.licenseUrl ? 'ODbL 1.0' : ''
  ]);
  const csv = [heading, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = element('a');
  link.href = url;
  link.download = 'soccerats-matches.csv';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

async function saveMatches() {
  if (!isAdmin || !filteredMatches.length || saving) return;
  saving = true;
  updateActions();
  saveStatus.textContent = 'Saving selected matches…';

  try {
    const response = await fetch('/api/external/save-matches', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ matches: { source: feed.source, matches: filteredMatches } })
    });
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error('Unable to save selected matches');
    saveStatus.textContent = `Saved ${formatCount(result.saved)} of ${formatCount(result.total)} matches.`;
  } catch {
    saveStatus.textContent = 'Couldn’t save selected matches. Try again.';
  } finally {
    saving = false;
    updateActions();
  }
}
