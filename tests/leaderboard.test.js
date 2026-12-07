import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLeaderboard, memoryStorage, dayKey, modeKey, RUNS_KEY } from '../src/leaderboard.js';

function makeBoard(start = new Date(2026, 11, 7, 14, 0, 0).getTime()) {
  let now = start;
  const storage = memoryStorage();
  const board = createLeaderboard({ storage, now: () => now });
  return { board, storage, tick: (ms) => (now += ms), setNow: (t) => (now = t) };
}

const flight = (altitude, extra = {}) => ({ altitude, cloud: Math.min(9, Math.floor(altitude / 1000)), mode: modeKey(60, 'standard'), ...extra });

test('event day rolls over at the configured hour, not at midnight', () => {
  assert.equal(dayKey(new Date(2026, 11, 7, 23, 30).getTime(), 4), '2026-12-07');
  assert.equal(dayKey(new Date(2026, 11, 8, 3, 59).getTime(), 4), '2026-12-07');
  assert.equal(dayKey(new Date(2026, 11, 8, 4, 0).getTime(), 4), '2026-12-08');
  assert.equal(dayKey(new Date(2026, 11, 8, 0, 30).getTime(), 0), '2026-12-08');
});

test('ranking: highest first, earlier flight wins a tie', () => {
  const { board, tick } = makeBoard();
  const a = board.add(flight(5000));
  tick(1000);
  const b = board.add(flight(7000));
  tick(1000);
  const c = board.add(flight(5000));
  const top = board.top({ day: a.day, mode: a.mode });
  assert.deepEqual(top.map((r) => r.id), [b.id, a.id, c.id]);
  assert.deepEqual(board.rank(b.id), { rank: 1, total: 3, beat: 1 });
  assert.equal(board.rank(c.id).rank, 3);
  assert.equal(board.rank(a.id).beat, 0);
});

test('boards are split per mode and per day', () => {
  const { board, tick } = makeBoard();
  const std = board.add(flight(3000));
  board.add(flight(9000, { mode: modeKey(45, 'pro') }));
  tick(24 * 3600_000);
  board.add(flight(8000));
  const today = board.top({ day: std.day, mode: std.mode });
  assert.equal(today.length, 1);
  assert.equal(board.days().length, 2);
});

test('initials can be added after the flight is stored', () => {
  const { board, storage } = makeBoard();
  const r = board.add(flight(4200));
  assert.equal(r.initials, '???');
  board.setInitials(r.id, 'ACE');
  const reloaded = createLeaderboard({ storage });
  assert.equal(reloaded.top()[0].initials, 'ACE');
});

test('stats: flights, average, best, Cloud 9 club, last hour', () => {
  const { board, tick } = makeBoard();
  board.add(flight(2000));
  tick(2 * 3600_000);
  board.add(flight(9100));
  board.add(flight(6000));
  const s = board.stats({ mode: modeKey(60, 'standard') });
  assert.deepEqual(s, { flights: 3, average: 5700, best: 9100, cloud9: 1, lastHour: 2 });
});

test('reset removes only the chosen day and mode', () => {
  const { board } = makeBoard();
  const r = board.add(flight(5000));
  board.add(flight(6000, { mode: modeKey(90, 'chill') }));
  assert.equal(board.resetDay({ day: r.day, mode: r.mode }), 1);
  assert.equal(board.list().length, 1);
});

test('CSV export opens cleanly in Excel: BOM, header, escaped event names', () => {
  const { board } = makeBoard();
  board.add(flight(6543, { event: 'Paris "Games", Hall 1', metrics: { flickMs: 640, flickAcc: 0.9, trackPct: 0.75, reflexMs: 700, reflexDecision: 0.8 } }));
  const csv = board.exportCsv();
  assert.ok(csv.startsWith('﻿Event day,Time,Mode,Initials,Altitude (m)'));
  const row = csv.trim().split('\r\n')[1];
  assert.match(row, /,60s-standard,\?\?\?,6543,6,640,90,75,700,80,"Paris ""Games"", Hall 1"$/);
});

test('old flights are pruned and corrupted storage never crashes the booth', () => {
  const { board, storage, tick } = makeBoard();
  board.add(flight(1000));
  tick(61 * 86_400_000);
  board.add(flight(2000));
  assert.equal(board.list().length, 1);
  storage.setItem(RUNS_KEY, '{not json');
  const fresh = createLeaderboard({ storage });
  assert.deepEqual(fresh.list(), []);
  assert.ok(fresh.add(flight(3000)).id);
});

test('a full storage drops the oldest flights instead of failing', () => {
  const store = memoryStorage();
  let calls = 0;
  const flaky = {
    getItem: store.getItem,
    setItem: (k, v) => {
      calls += 1;
      if (calls === 3) throw new Error('QuotaExceededError');
      store.setItem(k, v);
    },
  };
  const board = createLeaderboard({ storage: flaky });
  for (let i = 0; i < 5; i++) board.add(flight(1000 + i));
  assert.ok(board.list().length >= 4);
});
