const assert = require('node:assert/strict');
const test = require('node:test');
const { createCurrentSoccer } = require('../current-soccer');

const first = { teamName: 'North City', shortName: 'North', teamIconUrl: 'https://example.com/north.png' };
const second = { teamName: 'South Town', teamIconUrl: 'data:image/svg+xml,logo' };
const now = Date.parse('2026-12-02T12:00:00Z');
const standings = [
  { ...first, points: 10, goals: 8, opponentGoals: 3, matches: 4, won: 3, lost: 0, draw: 1, goalDiff: 5 },
  { ...second, points: 1, goals: 3, opponentGoals: 8, matches: 4, won: 0, lost: 3, draw: 1, goalDiff: -5 }
];

function fixture(id, date, extra = {}) {
  return {
    matchID: id,
    matchDateTimeUTC: date,
    team1: first,
    team2: second,
    group: { groupOrderID: 6 },
    matchIsFinished: true,
    matchResults: [
      { resultTypeKind: 'HalfTime', pointsTeam1: 0, pointsTeam2: 0 },
      { resultTypeKind: 'After90Minutes', pointsTeam1: 2, pointsTeam2: 0 }
    ],
    ...extra
  };
}

function respond(data) {
  return { ok: true, json: async () => data };
}

test('returns current fixtures and ranked standings with valid scores, dates, and source metadata', async () => {
  const fetchedPaths = [];
  const feed = createCurrentSoccer({
    now: () => now,
    fetcher: async url => {
      const { pathname } = new URL(url);
      fetchedPaths.push(pathname);
      if (pathname.startsWith('/getbltable')) return respond(standings);
      return respond([
        fixture(1, '2026-12-02T09:00:00Z', { matchIsFinished: false }),
        fixture(2, '2026-11-28T18:00:00Z'),
        fixture(3, '2026-12-09T12:00:00Z', { matchIsFinished: false }),
        fixture(4, '2026-11-18T11:59:59Z'),
        fixture(5, '2026-12-01T18:00:00Z', { group: { groupOrderID: 9 } }),
        fixture(6, '2026-11-30T18:00:00Z', { matchResults: [] })
      ]);
    }
  });

  assert.deepEqual(await feed({ invalid: 'CL' }), {
    status: 400,
    body: { error: 'Choose PL, BL1, or CL.' }
  });
  const { status, body } = await feed('CL');
  assert.equal(status, 200);
  assert.deepEqual(fetchedPaths, ['/getmatchdata/ucl/2026', '/getbltable/ucl/2026']);
  assert.equal(body.source.name, 'OpenLigaDB');
  assert.equal(body.fetchedAt, new Date(now).toISOString());
  assert.deepEqual(body.matches.map(match => [match.id, match.status, match.score.fullTime]), [
    [2, 'FINISHED', { home: 2, away: 0 }],
    [6, 'PENDING', { home: null, away: null }],
    [1, 'PENDING', { home: null, away: null }],
    [3, 'SCHEDULED', { home: null, away: null }]
  ]);
  assert.equal(body.matches[0].awayTeam.crest, null);
  assert.equal(body.matches[0].awayTeam.shortName, 'South Town');
  assert.equal(body.standings[0].season, '2026/27');
  assert.equal(body.standings[0].stage, 'League phase');
  assert.deepEqual(body.standings[0].table.map(row => [row.position, row.team.name, row.points]), [
    [1, 'North City', 10], [2, 'South Town', 1]
  ]);
});

test('deduplicates concurrent refreshes and keeps the last checks visible during a provider outage', async () => {
  let time = now;
  let failed = false;
  let requestCount = 0;
  const feed = createCurrentSoccer({
    now: () => time,
    random: () => 0,
    fetcher: async url => {
      requestCount++;
      const { pathname } = new URL(url);
      if (failed) return { ok: false, status: 503 };
      return respond(pathname.startsWith('/getbltable') ? standings : [fixture(1, '2026-11-28T18:00:00Z')]);
    }
  });

  await Promise.all([feed('BL1'), feed('BL1')]);
  await feed('BL1');
  assert.equal(requestCount, 2);

  time += 5 * 60 * 1000;
  failed = true;
  const { status, body } = await feed('BL1');
  assert.equal(status, 200);
  assert.equal(body.stale, true);
  assert.equal(body.matches.length, 1);
  assert.equal(body.fetchedAt, new Date(now).toISOString());
  await feed('BL1');
  assert.equal(requestCount, 3);

  time += 24 * 60 * 60 * 1000;
  assert.equal((await feed('BL1')).status, 503);
});

test('labels missing standings and continues serving available competitions and confirmed scores', async () => {
  const feed = createCurrentSoccer({
    now: () => now,
    fetcher: async url => {
      const { pathname } = new URL(url);
      if (pathname === '/getmatchdata/pl/2026') return respond([fixture(1, '2026-11-29T16:00:00Z')]);
      if (pathname.endsWith('/ucl/2026')) return respond({ upstreamError: true });
      if (pathname === '/getbltable/bl1/2026') return respond(standings);
      return { ok: false, status: 502 };
    }
  });

  const { status, body } = await feed();
  assert.equal(status, 200);
  assert.equal(body.stale, false);
  assert.equal(body.matches[0].competition.code, 'PL');
  assert.equal(body.standings[0].competition.code, 'BL1');
  assert.deepEqual(body.unavailableCompetitions.map(row => row.code), ['CL']);
  assert.deepEqual(body.unavailableFeeds.map(row => [row.competition.code, row.data]), [
    ['PL', 'standings'], ['BL1', 'matches'], ['CL', 'matches'], ['CL', 'standings']
  ]);
});

test('only downloads fixtures and standings again when matchday updates change', async () => {
  let time = now;
  let update = '2026-12-02T12:00:00';
  const calls = [];
  const feed = createCurrentSoccer({
    now: () => time,
    random: () => 0,
    fetcher: async url => {
      const { pathname } = new URL(url);
      calls.push(pathname.split('/')[1]);
      if (pathname.startsWith('/getlastchangedate')) return respond(update);
      if (pathname.startsWith('/getbltable')) return respond(standings);
      return respond([fixture(1, '2026-12-02T11:30:00Z', { matchIsFinished: false })]);
    }
  });

  for (let run = 0; run < 3; run++) {
    assert.equal((await feed('PL')).status, 200);
    time += 5 * 60 * 1000;
  }
  assert.equal(calls.filter(path => path === 'getlastchangedate').length, 2);
  assert.equal(calls.filter(path => path === 'getmatchdata').length, 2);
  assert.equal(calls.filter(path => path === 'getbltable').length, 2);

  update = '2026-12-02T12:15:00';
  assert.equal((await feed('PL')).body.fetchedAt, new Date(time).toISOString());
  assert.equal(calls.filter(path => path === 'getmatchdata').length, 3);
  assert.equal(calls.filter(path => path === 'getbltable').length, 3);
});
