import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flickLift, trackRate, reflexLift, cloudLevel, cloudName, skillProfile } from '../src/scoring.js';

test('faster flicks lift you higher', () => {
  assert.ok(flickLift(400, 0.5, 0) > flickLift(800, 0.5, 0));
  assert.ok(flickLift(800, 0.5, 0) > flickLift(1300, 0.5, 0));
  // Below fastMs and above slowMs the curve is flat: no reward for impossible times.
  assert.equal(flickLift(200, 0.5, 0), flickLift(450, 0.5, 0));
  assert.equal(flickLift(1400, 0.5, 0), flickLift(5000, 0.5, 0));
});

test('a slow hit still earns something, so beginners always climb', () => {
  assert.ok(flickLift(5000, 0, 0) > 0);
  assert.ok(reflexLift(5000) > 0);
});

test('precision and streaks add lift, and the streak bonus is capped', () => {
  assert.ok(flickLift(600, 1, 0) > flickLift(600, 0, 0));
  assert.ok(flickLift(600, 0.5, 5) > flickLift(600, 0.5, 0));
  assert.equal(flickLift(600, 0.5, 10), flickLift(600, 0.5, 50));
});

test('holding the track lock pays more, up to a cap', () => {
  assert.ok(trackRate(1) > trackRate(0));
  assert.equal(trackRate(1.5), trackRate(10));
});

test('cloud levels', () => {
  assert.equal(cloudLevel(0), 0);
  assert.equal(cloudLevel(999), 0);
  assert.equal(cloudLevel(1000), 1);
  assert.equal(cloudLevel(8999), 8);
  assert.equal(cloudLevel(9000), 9);
  assert.equal(cloudLevel(25000), 9);
  assert.equal(cloudName(0), 'Runway');
  assert.equal(cloudName(4), 'Cloud 4');
  assert.equal(cloudName(9), 'Cloud 9');
});

test('skill profile stays within 0–100 and names the weakest skill', () => {
  const strong = skillProfile({ flickHits: 30, flickMs: 500, flickAcc: 0.97, trackPct: 0.95, stormHits: 20, reflexMs: 500, reflexDecision: 0.97 });
  const weak = skillProfile({ flickHits: 0, flickMs: 0, flickAcc: 0, trackPct: 0, stormHits: 0, reflexMs: 0, reflexDecision: 0 });
  for (const p of [strong, weak]) {
    for (const v of Object.values(p.scores)) assert.ok(v >= 0 && v <= 100, `score ${v} out of range`);
  }
  assert.ok(strong.scores.flick > 80 && strong.scores.track > 80 && strong.scores.reflex > 80);
  assert.deepEqual(Object.values(weak.scores), [0, 0, 0]);
  const mixed = skillProfile({ flickHits: 30, flickMs: 500, flickAcc: 0.97, trackPct: 0.2, stormHits: 20, reflexMs: 500, reflexDecision: 0.97 });
  assert.equal(mixed.weakest, 'track');
  assert.match(mixed.tip, /heading/);
});
