// One flight: countdown → Flick → Track → Reflex → landing.
// Pure game logic with no DOM, driven by update(dt) and pointer calls, so the
// same code runs in the browser, in the attract-mode demo and in Node tests.
import { TUNING, DIFFICULTIES } from './config.js';
import { clamp, flickLift, trackRate, reflexLift, cloudLevel, skillProfile } from './scoring.js';

export const PHASES = [
  { id: 'flick', label: 'Flick', title: 'Layer 1 · Flick', hint: 'Click each orb as fast as you can' },
  { id: 'track', label: 'Track', title: 'Layer 2 · Track', hint: 'Keep your sight on the moving core' },
  { id: 'reflex', label: 'Reflex', title: 'Layer 3 · Reflex', hint: 'Hit the spiky storms, spare the round allies' },
];

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const lerp = (a, b, t) => a + (b - a) * t;

/**
 * @param {object} o
 * @param {{range:Function, chance:Function}} o.rng seeded random source
 * @param {number} o.width  playfield width in CSS pixels
 * @param {number} o.height playfield height in CSS pixels
 */
export function createRun({ rng, width, height, roundSeconds = 60, difficulty = 'standard', tuning = TUNING }) {
  const diff = DIFFICULTIES[difficulty] ?? DIFFICULTIES.standard;
  const phaseLen = roundSeconds / PHASES.length;
  const norm = 60 / roundSeconds; // keeps cloud levels comparable across round lengths

  const segments = [{ kind: 'countdown', dur: tuning.countdown, phase: 0 }];
  PHASES.forEach((_, i) => {
    if (i > 0) segments.push({ kind: 'transition', dur: tuning.transition, phase: i });
    segments.push({ kind: 'phase', dur: phaseLen, phase: i });
  });
  segments.push({ kind: 'landing', dur: tuning.landing, phase: PHASES.length - 1 });

  let w = width;
  let h = height;
  let segIndex = 0;
  let segTime = 0;
  let clock = 0;
  let altitude = 0;
  let maxCloud = 0;
  let streak = 0;
  let bestStreak = 0;
  let finished = false;
  let nextId = 1;

  const pointer = { x: w / 2, y: h / 2, active: false, kind: 'mouse' };
  const targets = [];
  let events = [];
  const phaseAlt = [0, 0, 0];
  const stats = {
    flick: { hits: 0, misses: 0, timeouts: 0, times: [] },
    track: { on: 0, total: 0, longestLock: 0 },
    reflex: { storms: 0, stormHits: 0, allies: 0, allyHits: 0, spared: 0, empty: 0, times: [] },
  };

  let lastOrb = null; // Flick: where the previous orb was
  let core = null; // Track: the moving target
  let path = null;
  let pathS = 0;
  let lock = 0;
  let trackGain = 0;
  let spawnIn = 0; // Reflex: seconds until the next spawn

  const minDim = () => Math.min(w, h);
  const bounds = () => ({ x0: w * 0.1, x1: w * 0.92, y0: h * 0.22, y1: h * 0.9 });
  const emit = (type, data = {}) => events.push({ type, t: clock, ...data });

  function addAltitude(delta, phase) {
    const before = altitude;
    altitude = Math.max(0, altitude + delta);
    const change = altitude - before;
    phaseAlt[phase] += change;
    const level = cloudLevel(altitude, tuning.cloudStep);
    if (level > maxCloud) {
      maxCloud = level;
      emit('cloud', { level });
    }
    return change;
  }

  // ---------- Layer 1: Flick ----------
  function spawnOrb() {
    const t = tuning.flick;
    const b = bounds();
    const scale = Math.max(t.minScale, 1 - t.shrinkPerHit * streak);
    const r = t.radius * minDim() * diff.size * scale;
    let x = w / 2;
    let y = h / 2;
    for (let i = 0; i < 24; i++) {
      x = rng.range(b.x0 + r, b.x1 - r);
      y = rng.range(b.y0 + r, b.y1 - r);
      if (!lastOrb || Math.hypot(x - lastOrb.x, y - lastOrb.y) >= t.minDist * minDim()) break;
    }
    targets.push({ id: nextId++, kind: 'orb', x, y, r, born: clock, ttl: (t.timeoutMs / 1000) * diff.window });
    lastOrb = { x, y };
  }

  function flickDown(x, y) {
    const orb = targets[0];
    const dist = orb ? Math.hypot(x - orb.x, y - orb.y) : Infinity;
    if (orb && dist <= orb.r * tuning.hitSlop[pointer.kind]) {
      const ms = (clock - orb.born) * 1000;
      const precision = 1 - Math.min(1, dist / orb.r);
      const gained = addAltitude(flickLift(ms, precision, streak, tuning.flick) * norm, 0);
      streak += 1;
      bestStreak = Math.max(bestStreak, streak);
      stats.flick.hits += 1;
      stats.flick.times.push(ms);
      targets.length = 0;
      emit('hit', { kind: 'orb', x: orb.x, y: orb.y, r: orb.r, amount: gained, streak, ms });
      spawnOrb();
    } else {
      const lost = addAltitude(-tuning.flick.missPenalty * norm, 0);
      stats.flick.misses += 1;
      emit('miss', { x, y, amount: lost, streak });
      streak = 0;
    }
  }

  function updateFlick() {
    const orb = targets[0];
    if (orb && clock - orb.born >= orb.ttl) {
      targets.length = 0;
      stats.flick.timeouts += 1;
      streak = 0;
      emit('timeout', { x: orb.x, y: orb.y, r: orb.r });
      spawnOrb();
    }
  }

  // ---------- Layer 2: Track ----------
  function placeCore(progress) {
    const t = tuning.track;
    const [p1, p2, p3, p4] = path;
    const s = pathS;
    core.x = w * 0.51 + w * 0.34 * (0.62 * Math.sin(s + p1) + 0.38 * Math.sin(2.1 * s + p2));
    core.y = h * 0.56 + h * 0.27 * (0.62 * Math.sin(1.27 * s + p3) + 0.38 * Math.sin(2.6 * s + p4));
    core.r = lerp(t.radiusStart, t.radiusEnd, progress) * minDim() * diff.size;
  }

  function startTrack() {
    path = [0, 0, 0, 0].map(() => rng.range(0, Math.PI * 2));
    pathS = 0;
    lock = 0;
    trackGain = 0;
    core = { id: nextId++, kind: 'core', x: w / 2, y: h / 2, r: 0, born: clock, lock: 0, on: false };
    placeCore(0);
    targets.push(core);
  }

  function updateTrack(dt, progress) {
    const t = tuning.track;
    pathS += dt * lerp(t.speedStart, t.speedEnd, progress) * diff.speed;
    placeCore(progress);
    const on = pointer.active && Math.hypot(pointer.x - core.x, pointer.y - core.y) <= core.r * tuning.trackSlop[pointer.kind];
    stats.track.total += dt;
    if (on) {
      lock += dt;
      stats.track.on += dt;
      stats.track.longestLock = Math.max(stats.track.longestLock, lock);
      trackGain += addAltitude(trackRate(lock, t) * dt * norm, 1);
      if (trackGain >= 100) {
        emit('gain', { x: core.x, y: core.y - core.r, amount: trackGain });
        trackGain = 0;
      }
    } else {
      lock = Math.max(0, lock - dt * t.decay);
    }
    if (on !== core.on) emit(on ? 'lock-on' : 'lock-off', { x: core.x, y: core.y });
    core.on = on;
    core.lock = clamp(lock / t.lockFull, 0, 1);
  }

  // ---------- Layer 3: Reflex ----------
  function spawnReflex(progress) {
    const t = tuning.reflex;
    if (targets.length >= t.maxLive) return;
    const r = t.radius * minDim() * diff.size;
    const b = bounds();
    for (let i = 0; i < 30; i++) {
      const x = rng.range(b.x0 + r, b.x1 - r);
      const y = rng.range(b.y0 + r, b.y1 - r);
      if (targets.every((o) => Math.hypot(o.x - x, o.y - y) > (o.r + r) * 1.6)) {
        const kind = rng.chance(t.stormShare) ? 'storm' : 'ally';
        const ttl = lerp(t.lifeStart, t.lifeEnd, progress) * diff.window;
        targets.push({ id: nextId++, kind, x, y, r, born: clock, ttl, spin: rng.range(0, Math.PI * 2) });
        if (kind === 'storm') stats.reflex.storms += 1;
        else stats.reflex.allies += 1;
        emit('spawn', { kind, x, y });
        return;
      }
    }
  }

  function updateReflex(dt, progress) {
    const t = tuning.reflex;
    for (let i = targets.length - 1; i >= 0; i--) {
      const tg = targets[i];
      if (clock - tg.born < tg.ttl) continue;
      targets.splice(i, 1);
      if (tg.kind === 'storm') {
        emit('expire', { kind: 'storm', x: tg.x, y: tg.y, r: tg.r });
      } else {
        stats.reflex.spared += 1;
        const gained = addAltitude(t.spareBonus * norm, 2);
        emit('spared', { x: tg.x, y: tg.y, r: tg.r, amount: gained });
      }
    }
    spawnIn -= dt;
    if (spawnIn <= 0) {
      spawnReflex(progress);
      spawnIn += lerp(t.intervalStart, t.intervalEnd, progress) / diff.speed;
    }
  }

  function reflexDown(x, y) {
    const t = tuning.reflex;
    for (let i = targets.length - 1; i >= 0; i--) {
      const tg = targets[i];
      if (Math.hypot(x - tg.x, y - tg.y) > tg.r * tuning.hitSlop[pointer.kind]) continue;
      targets.splice(i, 1);
      if (tg.kind === 'storm') {
        const ms = (clock - tg.born) * 1000;
        stats.reflex.stormHits += 1;
        stats.reflex.times.push(ms);
        const gained = addAltitude(reflexLift(ms, t) * norm, 2);
        emit('hit', { kind: 'storm', x: tg.x, y: tg.y, r: tg.r, amount: gained, ms });
      } else {
        stats.reflex.allyHits += 1;
        const lost = addAltitude(-t.friendlyPenalty * norm, 2);
        emit('friendly', { x: tg.x, y: tg.y, r: tg.r, amount: lost });
      }
      return;
    }
    stats.reflex.empty += 1;
    const lost = addAltitude(-t.emptyPenalty * norm, 2);
    emit('miss', { x, y, amount: lost });
  }

  // ---------- Timeline ----------
  function enterSegment() {
    const seg = segments[segIndex];
    if (targets.length) {
      emit('clear', { targets: targets.map(({ kind, x, y, r }) => ({ kind, x, y, r })) });
      targets.length = 0;
    }
    core = null;
    emit('segment', { kind: seg.kind, phase: seg.phase });
    if (seg.kind !== 'phase') return;
    if (seg.phase === 0) spawnOrb();
    if (seg.phase === 1) startTrack();
    if (seg.phase === 2) spawnIn = 0.3;
  }

  function tick(seg, dt) {
    if (seg.kind === 'countdown') {
      const before = Math.ceil(seg.dur - segTime);
      const after = Math.ceil(seg.dur - segTime - dt);
      if (after < before && after >= 1) emit('count', { n: after });
      return;
    }
    if (seg.kind !== 'phase') return;
    const progress = clamp(segTime / seg.dur, 0, 1);
    if (seg.phase === 0) updateFlick();
    else if (seg.phase === 1) updateTrack(dt, progress);
    else updateReflex(dt, progress);
  }

  function update(dt) {
    let remaining = Math.max(0, dt);
    while (remaining > 1e-9 && !finished) {
      const seg = segments[segIndex];
      const step = Math.min(remaining, seg.dur - segTime);
      tick(seg, step);
      segTime += step;
      clock += step;
      remaining -= step;
      if (segTime >= seg.dur - 1e-9) {
        segIndex += 1;
        segTime = 0;
        if (segIndex >= segments.length) {
          finished = true;
          targets.length = 0;
          emit('done', { altitude });
        } else {
          enterSegment();
        }
      }
    }
  }

  // ---------- Input ----------
  function pointerMove(x, y, kind = 'mouse') {
    pointer.x = x;
    pointer.y = y;
    pointer.kind = kind === 'touch' ? 'touch' : 'mouse';
    pointer.active = true;
  }

  function pointerDown(x, y, kind = 'mouse') {
    pointerMove(x, y, kind);
    const seg = segments[segIndex];
    if (finished || seg.kind !== 'phase') return;
    if (seg.phase === 0) flickDown(x, y);
    else if (seg.phase === 2) reflexDown(x, y);
    // In the Track layer clicks do nothing: hovering (or holding a finger) is the skill.
  }

  /** A lifted finger or a cursor leaving the window no longer tracks the core. */
  function pointerRelease() {
    pointer.active = false;
  }

  function resize(nw, nh) {
    if (!nw || !nh || (nw === w && nh === h)) return;
    const sx = nw / w;
    const sy = nh / h;
    const sr = Math.min(nw, nh) / Math.min(w, h);
    for (const t of targets) {
      t.x *= sx;
      t.y *= sy;
      t.r *= sr;
    }
    if (lastOrb) lastOrb = { x: lastOrb.x * sx, y: lastOrb.y * sy };
    w = nw;
    h = nh;
  }

  // ---------- Read-only views ----------
  const view = { targets, pointer, roundSeconds, difficulty };
  function getView() {
    const seg = segments[Math.min(segIndex, segments.length - 1)];
    view.segment = finished ? 'done' : seg.kind;
    view.phase = seg.phase;
    view.phaseId = PHASES[seg.phase].id;
    view.segTime = segTime;
    view.segDur = seg.dur;
    view.timeLeft = Math.max(0, seg.dur - segTime);
    view.altitude = altitude;
    view.cloud = cloudLevel(altitude, tuning.cloudStep);
    view.streak = streak;
    view.core = core;
    view.width = w;
    view.height = h;
    return view;
  }

  function summary() {
    const f = stats.flick;
    const rf = stats.reflex;
    const shots = f.hits + f.misses;
    const decisions = rf.storms + rf.allies;
    const metrics = {
      flickHits: f.hits,
      flickMs: Math.round(mean(f.times)),
      flickAcc: shots ? f.hits / shots : 0,
      bestStreak,
      trackPct: stats.track.total ? stats.track.on / stats.track.total : 0,
      longestLock: stats.track.longestLock,
      stormHits: rf.stormHits,
      storms: rf.storms,
      reflexMs: Math.round(mean(rf.times)),
      friendlyFire: rf.allyHits,
      allies: rf.allies,
      reflexDecision: decisions ? (rf.stormHits + rf.allies - rf.allyHits) / decisions : 0,
    };
    return {
      altitude: Math.round(altitude),
      cloud: cloudLevel(altitude, tuning.cloudStep),
      phaseAltitude: phaseAlt.map((v) => Math.round(v)),
      metrics,
      skills: skillProfile(metrics),
      roundSeconds,
      difficulty,
      seconds: clock,
    };
  }

  emit('count', { n: Math.ceil(tuning.countdown) });

  return {
    update,
    pointerMove,
    pointerDown,
    pointerRelease,
    resize,
    summary,
    /** Returns and clears the events produced since the last call. */
    drainEvents() {
      const out = events;
      events = [];
      return out;
    },
    get view() {
      return getView();
    },
    get clock() {
      return clock;
    },
    get finished() {
      return finished;
    },
    get altitude() {
      return altitude;
    },
  };
}
