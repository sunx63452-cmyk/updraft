import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRun, PHASES } from '../src/game.js';
import { createRng } from '../src/rng.js';
import { simulate, percentile } from '../src/sim.js';
import { TUNING } from '../src/config.js';

const median = (xs) => percentile([...xs].sort((a, b) => a - b), 0.5);
const flights = (profile, n, opts) => Array.from({ length: n }, (_, i) => simulate(profile, 500 + i, opts));

test('a flight runs countdown → flick → track → reflex → landing and ends on time', () => {
  const segments = [];
  const summary = simulate('gamer', 1, {
    onEvent: (e) => {
      if (e.type === 'segment') segments.push(e.kind === 'phase' ? PHASES[e.phase].id : e.kind);
    },
  });
  assert.deepEqual(segments, ['flick', 'transition', 'track', 'transition', 'reflex', 'landing']);
  const expected = TUNING.countdown + 60 + 2 * TUNING.transition + TUNING.landing;
  assert.ok(Math.abs(summary.seconds - expected) < 0.02, `took ${summary.seconds}s, expected ${expected}s`);
  const layers = summary.phaseAltitude.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(layers - summary.altitude) <= 2, 'the three layers add up to the final altitude');
});

test('a flight stays well under three minutes for every round length', () => {
  for (const roundSeconds of [45, 60, 90]) {
    const s = simulate('casual', 3, { roundSeconds });
    assert.ok(s.seconds < 100, `${roundSeconds}s round took ${s.seconds}s`);
  }
});

test('same seed, same flight: runs are reproducible', () => {
  assert.deepEqual(simulate('pro', 42), simulate('pro', 42));
});

test('altitude never goes below zero, even for a button masher', () => {
  let lowest = Infinity;
  simulate('spammer', 7, { onEvent: (e, run) => (lowest = Math.min(lowest, run.altitude)) });
  assert.ok(lowest >= 0);
});

test('button mashing does not pay: random clicking scores far below a casual fan', () => {
  const spam = median(flights('spammer', 20).map((s) => s.altitude));
  const casual = median(flights('casual', 20).map((s) => s.altitude));
  assert.ok(spam < casual * 0.2, `spammer ${spam} vs casual ${casual}`);
});

test('more skill means a higher flight (calibration targets)', () => {
  const alt = (p) => median(flights(p, 40).map((s) => s.altitude));
  const casual = alt('casual');
  const gamer = alt('gamer');
  const pro = alt('pro');
  assert.ok(casual < gamer && gamer < pro, `${casual} < ${gamer} < ${pro}`);
  // Everyone sees several cloud levels; Cloud 9 is reserved for near-pro play.
  assert.ok(casual >= 2500 && casual <= 4500, `casual median ${casual}`);
  assert.ok(gamer >= 5000 && gamer <= 7500, `gamer median ${gamer}`);
  assert.ok(pro >= 8000 && pro <= 10500, `pro median ${pro}`);
});

test('round length does not change what a cloud level means', () => {
  const m = (roundSeconds) => median(flights('gamer', 30, { roundSeconds }).map((s) => s.altitude));
  const base = m(60);
  for (const len of [45, 90]) assert.ok(Math.abs(m(len) - base) / base < 0.1, `${len}s differs by more than 10%`);
});

test('difficulty presets order the results: chill > standard > pro', () => {
  const m = (difficulty) => median(flights('gamer', 30, { difficulty }).map((s) => s.altitude));
  assert.ok(m('chill') > m('standard') && m('standard') > m('pro'));
});

test('flick: hitting the orb scores, missing costs altitude and resets the streak', () => {
  const run = createRun({ rng: createRng(3), width: 1920, height: 1080 });
  run.update(TUNING.countdown + 0.01);
  run.drainEvents();
  let orb = run.view.targets[0];
  assert.equal(orb.kind, 'orb');
  run.update(0.4);
  run.pointerDown(orb.x, orb.y);
  const hit = run.drainEvents().find((e) => e.type === 'hit');
  assert.ok(hit && hit.amount > 0);
  assert.equal(run.view.streak, 1);
  const before = run.altitude;
  orb = run.view.targets[0];
  run.pointerDown(orb.x + orb.r * 3, orb.y);
  const miss = run.drainEvents().find((e) => e.type === 'miss');
  assert.ok(miss && miss.amount < 0);
  assert.ok(run.altitude < before);
  assert.equal(run.view.streak, 0);
});

test('track: clicks are ignored, only keeping the sight on the core climbs', () => {
  const run = createRun({ rng: createRng(4), width: 1920, height: 1080 });
  run.update(TUNING.countdown + 20 + TUNING.transition + 0.01);
  assert.equal(run.view.phaseId, 'track');
  const start = run.altitude;
  run.pointerDown(5, 5); // far away, should do nothing
  run.update(0.5);
  assert.equal(run.altitude, start);
  for (let i = 0; i < 120; i++) {
    const core = run.view.core;
    run.pointerMove(core.x, core.y);
    run.update(1 / 120);
  }
  assert.ok(run.altitude > start + 100, 'one second on target should climb');
});

test('reflex: storms lift you, allies cost you', () => {
  const run = createRun({ rng: createRng(5), width: 1920, height: 1080 });
  run.update(TUNING.countdown + 40 + 2 * TUNING.transition + 0.01);
  assert.equal(run.view.phaseId, 'reflex');
  const seen = new Set();
  let stormGain = null;
  let allyLoss = null;
  for (let i = 0; i < 2400 && (stormGain === null || allyLoss === null); i++) {
    run.update(1 / 120);
    for (const t of run.view.targets) {
      if (seen.has(t.id)) continue;
      seen.add(t.id);
      // Earn some altitude on a storm first: at 0 m there is nothing to lose.
      if ((t.kind === 'storm' && stormGain === null) || (t.kind === 'ally' && stormGain !== null && allyLoss === null)) {
        run.pointerDown(t.x, t.y);
        const e = run.drainEvents().find((ev) => ev.type === 'hit' || ev.type === 'friendly');
        if (e.type === 'hit') stormGain = e.amount;
        else allyLoss = e.amount;
        break;
      }
    }
  }
  assert.ok(stormGain > 0, 'storm hit should lift');
  assert.ok(allyLoss < 0, 'friendly fire should cost');
});

test('input outside the play layers is ignored', () => {
  const run = createRun({ rng: createRng(6), width: 1280, height: 720 });
  run.pointerDown(640, 360); // during the countdown
  run.update(0.5);
  assert.equal(run.altitude, 0);
  assert.equal(run.drainEvents().filter((e) => e.type === 'miss').length, 0);
});

test('resizing mid-flight keeps targets on screen', () => {
  const run = createRun({ rng: createRng(8), width: 1920, height: 1080 });
  run.update(TUNING.countdown + 0.5);
  run.resize(960, 540);
  for (const t of run.view.targets) {
    assert.ok(t.x > 0 && t.x < 960 && t.y > 0 && t.y < 540);
  }
});

test('a finished run reports sane metrics and ignores further input', () => {
  const s = simulate('gamer', 11);
  const m = s.metrics;
  assert.ok(m.flickAcc >= 0 && m.flickAcc <= 1);
  assert.ok(m.trackPct >= 0 && m.trackPct <= 1);
  assert.ok(m.reflexDecision >= 0 && m.reflexDecision <= 1);
  assert.ok(s.cloud >= 0 && s.cloud <= 9);
  const run = createRun({ rng: createRng(1), width: 800, height: 600, roundSeconds: 45 });
  run.update(200);
  assert.ok(run.finished);
  run.pointerDown(400, 300);
  run.update(1);
  assert.equal(run.view.segment, 'done');
});
