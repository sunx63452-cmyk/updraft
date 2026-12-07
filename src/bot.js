// Simulated players. They calibrate the scoring (tools/calibrate.mjs), drive the
// unit and soak tests, and fly the ghost demo you see in attract mode.
//
// The model is deliberately simple and human-like:
//   click time = reaction time + Fitts' law movement time
//   aim error  = Gaussian scatter around the target centre
//   tracking   = first-order lag behind the target plus slow hand drift
import { TUNING } from './config.js';

export const PROFILES = {
  casual: { label: 'Casual fan', react: 340, reactSd: 80, moveA: 170, moveB: 160, aim: 0.5, tau: 0.2, drift: 0.35, mistake: 0.15, skip: 0.08 },
  gamer: { label: 'Regular gamer', react: 270, reactSd: 55, moveA: 130, moveB: 120, aim: 0.4, tau: 0.12, drift: 0.22, mistake: 0.07, skip: 0.03 },
  pro: { label: 'Pro player', react: 210, reactSd: 35, moveA: 100, moveB: 90, aim: 0.3, tau: 0.07, drift: 0.12, mistake: 0.025, skip: 0.01 },
  spammer: { label: 'Button masher', spam: true },
};

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function createBot(rng, profileName = 'gamer') {
  const p = PROFILES[profileName] ?? PROFILES.gamer;
  const cursor = { x: 0, y: 0, ready: false };
  const decided = new Set(); // Reflex targets the bot chose not to click
  let plan = null;
  let missedId = null; // the target the last click missed, to aim a quick correction
  let driftX = 0;
  let driftY = 0;
  let spamIn = 0;
  let lastPhase = null;

  function makePlan(t, now, aimUnit) {
    const correction = t.id === missedId;
    const startAt = Math.max(now, t.born);
    const react = Math.max(90, correction ? rng.gauss(120, 25) : rng.gauss(p.react, p.reactSd)) / 1000;
    const dist = Math.hypot(t.x - cursor.x, t.y - cursor.y);
    const move = (p.moveA + p.moveB * Math.log2(dist / (2 * t.r) + 1)) / 1000;
    const sigma = p.aim * aimUnit;
    return {
      id: t.id,
      startAt,
      moveAt: startAt + react,
      clickAt: startAt + react + move,
      fromX: cursor.x,
      fromY: cursor.y,
      x: t.x + rng.gauss(0, sigma),
      y: t.y + rng.gauss(0, sigma),
      hit: null,
      target: t,
    };
  }

  function choose(v, now, aimUnit) {
    if (v.phaseId === 'flick') return v.targets[0] ? makePlan(v.targets[0], now, aimUnit) : null;
    const candidates = v.targets.filter((t) => !decided.has(t.id)).sort((a, b) => a.born - b.born);
    for (const t of candidates) {
      if (t.id === missedId) return makePlan(t, now, aimUnit);
      const click = t.kind === 'storm' ? !rng.chance(p.skip) : rng.chance(p.mistake);
      if (click) return makePlan(t, now, aimUnit);
      decided.add(t.id);
    }
    return null;
  }

  function track(run, v, dt) {
    const core = v.core;
    if (!core) return;
    // Ornstein–Uhlenbeck drift: a slowly wandering hand error with sd = drift × radius.
    const theta = 0.3;
    const sd = p.drift * core.r;
    driftX += (-driftX * dt) / theta + sd * Math.sqrt((2 * dt) / theta) * rng.gauss();
    driftY += (-driftY * dt) / theta + sd * Math.sqrt((2 * dt) / theta) * rng.gauss();
    const k = 1 - Math.exp(-dt / p.tau);
    cursor.x += (core.x + driftX - cursor.x) * k;
    cursor.y += (core.y + driftY - cursor.y) * k;
    run.pointerMove(cursor.x, cursor.y);
  }

  function spam(run, v, dt) {
    const w = v.width;
    const h = v.height;
    if (v.phaseId === 'track') {
      cursor.x = clamp(cursor.x + rng.gauss(0, w * 0.02), 0, w);
      cursor.y = clamp(cursor.y + rng.gauss(0, h * 0.02), 0, h);
      run.pointerMove(cursor.x, cursor.y);
      return;
    }
    spamIn -= dt;
    if (spamIn > 0) return;
    spamIn = rng.range(0.08, 0.14);
    cursor.x = rng.range(w * 0.1, w * 0.92);
    cursor.y = rng.range(h * 0.22, h * 0.9);
    run.pointerDown(cursor.x, cursor.y);
  }

  return {
    profile: p,
    cursor,
    /** Look at the run, then move and click like a person would. */
    update(run, dt) {
      const v = run.view;
      const now = run.clock;
      if (!cursor.ready) {
        cursor.x = v.width / 2;
        cursor.y = v.height * 0.6;
        cursor.ready = true;
      }
      if (v.segment !== 'phase') {
        plan = null;
        return;
      }
      if (lastPhase !== v.phaseId) {
        lastPhase = v.phaseId;
        decided.clear();
        missedId = null;
        plan = null;
      }
      if (p.spam) return spam(run, v, dt);
      if (v.phaseId === 'track') return track(run, v, dt);

      if (plan && !v.targets.includes(plan.target)) plan = null; // it expired or moved on
      if (!plan) plan = choose(v, now, Math.min(v.width, v.height) * TUNING.flick.radius);
      if (!plan) return;

      if (now >= plan.clickAt) {
        cursor.x = plan.x;
        cursor.y = plan.y;
        const t = plan.target;
        missedId = Math.hypot(plan.x - t.x, plan.y - t.y) > t.r ? t.id : null;
        run.pointerDown(plan.x, plan.y);
        plan = null;
      } else if (now >= plan.moveAt) {
        const u = clamp((now - plan.moveAt) / (plan.clickAt - plan.moveAt), 0, 1);
        const e = u * u * (3 - 2 * u);
        cursor.x = plan.fromX + (plan.x - plan.fromX) * e;
        cursor.y = plan.fromY + (plan.y - plan.fromY) * e;
        run.pointerMove(cursor.x, cursor.y);
      }
    },
  };
}
