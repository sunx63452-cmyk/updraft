// Pure scoring rules: how far each action lifts you, and how a flight turns
// into a skill profile. No DOM here, so all of it is unit-tested in Node.
import { TUNING } from './config.js';

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** 0 when v ≤ from, 1 when v ≥ to, linear in between. */
export const ramp = (v, from, to) => clamp((v - from) / (to - from), 0, 1);

/** Share of the full lift earned for a hit that took `ms` (fast → 1, slow → minShare). */
function speedShare(ms, t) {
  return t.minShare + (1 - t.minShare) * (1 - ramp(ms, t.fastMs, t.slowMs));
}

/**
 * Lift for a Flick hit.
 * @param {number} ms time from the orb appearing to the hit
 * @param {number} precision 0..1, 1 = dead centre
 * @param {number} streak hits in a row before this one
 */
export function flickLift(ms, precision, streak, t = TUNING.flick) {
  const base = t.lift * speedShare(ms, t) + t.precisionBonus * clamp(precision, 0, 1);
  return base * (1 + t.streakStep * Math.min(streak, t.streakCap));
}

/** Metres per second while the sight stays on the Track core. */
export function trackRate(lockSeconds, t = TUNING.track) {
  return t.rate * (1 + t.lockBonus * ramp(lockSeconds, 0, t.lockFull));
}

/** Lift for hitting a storm in the Reflex layer. */
export function reflexLift(ms, t = TUNING.reflex) {
  return t.lift * speedShare(ms, t);
}

/** 0 = still on the runway, 1–9 = cloud level reached. */
export function cloudLevel(altitude, step = TUNING.cloudStep) {
  return clamp(Math.floor(altitude / step), 0, 9);
}

export function cloudName(level) {
  if (level <= 0) return 'Runway';
  return level >= 9 ? 'Cloud 9' : `Cloud ${level}`;
}

export const SKILLS = {
  flick: { label: 'Flick', what: 'speed and accuracy snapping to a new target' },
  track: { label: 'Track', what: 'keeping your sight on a moving target' },
  reflex: { label: 'Reflex', what: 'reacting fast and reading friend from foe' },
};

export const TIPS = {
  flick: 'move your whole arm for the long snaps and let the wrist do the last few pixels.',
  track: 'watch where the core is heading, not where it is. Smooth beats fast.',
  reflex: 'read the shape before you click: spiky = storm, round = ally.',
};

/**
 * Turn raw flight metrics into three 0–100 skill scores plus a coaching tip.
 * The ranges are set so the simulated profiles land near casual ≈ 30–45,
 * regular gamer ≈ 60–80 and pro ≈ 85–100 on every skill.
 */
export function skillProfile(m) {
  const flickMs = m.flickHits ? m.flickMs : 2000;
  const reflexMs = m.stormHits ? m.reflexMs : 2000;
  const scores = {
    flick: 100 * (0.7 * (1 - ramp(flickMs, 450, 1400)) + 0.3 * ramp(m.flickAcc, 0.55, 1)),
    track: 100 * ramp(m.trackPct, 0.1, 0.9),
    reflex: 100 * (0.6 * (1 - ramp(reflexMs, 450, 1250)) + 0.4 * ramp(m.reflexDecision, 0.4, 1)),
  };
  for (const k of Object.keys(scores)) scores[k] = Math.round(scores[k]);
  const order = Object.keys(scores).sort((a, b) => scores[b] - scores[a]);
  return { scores, strongest: order[0], weakest: order[order.length - 1], tip: TIPS[order[order.length - 1]] };
}
