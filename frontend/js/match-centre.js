const dateFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const updatedFormat = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit'
});
const numberFormat = new Intl.NumberFormat();

export function initFootballPage() {
  if (localStorage.getItem('isAuthenticated') !== 'true') {
    window.location.replace('login.html');
    return false;
  }

  const name = localStorage.getItem('userName');
  const role = localStorage.getItem('userRole');
  const display = document.getElementById('user-name-display');

  if (name) {
    display.textContent = name;
    if (role) display.append(document.createTextNode(' · '), element('span', '', role));
  }

  document.getElementById('logout-button').addEventListener('click', () => {
    for (const key of ['isAuthenticated', 'userName', 'userRole', 'userEmail']) localStorage.removeItem(key);
    window.location.replace('login.html');
  });

  return true;
}

export async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Request failed (' + response.status + ')');
  return response.json();
}

export async function loadMatchFeed() {
  const feed = await fetchJson('/api/external/matches');
  if (![feed?.competitions, feed?.matches, feed?.standings].every(Array.isArray)) {
    throw new Error('Match feed is incomplete');
  }
  return feed;
}

export function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function emptyMessage(container, message) {
  container.replaceChildren(element('p', 'football-empty', message));
}

export function shortDate(date) {
  const instant = new Date(date);
  return date && Number.isFinite(instant.getTime()) ? dateFormat.format(instant) : '';
}

export function formatCount(count) {
  return numberFormat.format(count);
}

function trustedWebUrl(value) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

export function feedMessage(container, feed, error = false) {
  container.replaceChildren();
  container.dataset.state = 'warning';
  container.removeAttribute('title');

  if (!feed) {
    container.textContent = 'Match data is temporarily unavailable.';
    return;
  }

  const fetchedAt = new Date(feed.fetchedAt);
  const updated = feed.fetchedAt && Number.isFinite(fetchedAt.getTime()) ? updatedFormat.format(fetchedAt) : '';
  const unavailable = feed.unavailableFeeds?.length || feed.unavailableCompetitions?.length;
  const source = feed.source?.name;
  const url = trustedWebUrl(feed.source?.url);
  const status = error || feed.stale ? 'Cached' : 'Checked';
  if (updated) {
    const time = element('time', '', `${status} ${updated}`);
    time.dateTime = feed.fetchedAt;
    container.append(time);
  } else if (error || feed.stale) {
    container.textContent = 'Showing cached match data';
  }

  if (source) {
    if (container.hasChildNodes()) container.append(' · ');
    if (url) {
      const link = element('a', '', source);
      link.href = url;
      container.append(link);
    } else {
      container.append(source);
    }
  }

  const licenseUrl = trustedWebUrl(feed.source?.licenseUrl);
  if (licenseUrl) {
    const license = element('a', '', 'ODbL 1.0');
    license.href = licenseUrl;
    container.append(' · ', license);
  }

  if (unavailable) {
    container.append(' · Partial coverage');
    if (feed.unavailableFeeds?.length) {
      container.title = feed.unavailableFeeds
        .map(feed => `${feed.competition.name} ${feed.data}`)
        .join(', ') + ' unavailable';
    }
  }

  if (!error && !feed.stale && !unavailable) container.dataset.state = 'current';
}

export function fillLeagueOptions(select, competitions, firstOption) {
  select.replaceChildren();
  if (firstOption) select.add(new Option(firstOption, ''));
  for (const competition of competitions) {
    select.add(new Option(competition.name, competition.code));
  }
}

export function teamLabel(team) {
  const label = element('span', 'football-team');
  const name = team?.name || 'Unknown club';
  const shortName = team?.shortName || name;
  const words = shortName.trim().split(/\s+/);
  const initials = words.length === 1 ? words[0].slice(0, 3) : words.slice(0, 3).map(word => word[0]).join('');
  const crest = element('span', 'football-crest', initials);
  crest.setAttribute('aria-hidden', 'true');
  label.append(crest, element('span', 'football-team-name', name));
  return label;
}

export function hasScore(match) {
  const score = match.score?.fullTime;
  return Number.isFinite(score?.home) && Number.isFinite(score?.away);
}

export function scoreText(match) {
  return hasScore(match) ? `${match.score.fullTime.home} – ${match.score.fullTime.away}` : '';
}

export function leagueCaption(standing) {
  return [standing.competition.name, standing.season, standing.stage].filter(Boolean).join(' · ');
}
