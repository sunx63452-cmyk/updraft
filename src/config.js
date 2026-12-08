// Everything an event operator or a designer may want to tune lives here.

export const APP_VERSION = '1.1.0';

/** Difficulty presets scale target size, movement speed and reaction windows. */
export const DIFFICULTIES = {
  chill: { label: 'Chill', size: 1.25, speed: 0.8, window: 1.3 },
  standard: { label: 'Standard', size: 1.0, speed: 1.0, window: 1.0 },
  pro: { label: 'Pro', size: 0.8, speed: 1.2, window: 0.85 },
};

export const ROUND_OPTIONS = [45, 60, 90];

export const DEFAULT_SETTINGS = {
  eventName: 'Cloud9 Booth',
  language: 'en',
  roundSeconds: 60,
  difficulty: 'standard',
  sound: true,
  reducedMotion: false,
  // Flights before this hour still count for the previous event day,
  // so a late evening session does not split the daily board at midnight.
  dayRolloverHour: 4,
  // The results screen saves and returns to attract mode after this many idle seconds.
  idleSeconds: 25,
  operatorPin: '',
};

/**
 * Game tuning. Calibrated with simulated player profiles (see tools/calibrate.mjs
 * and METHODOLOGY.md) so that an average fan reaches Cloud 3–5, a regular gamer
 * Cloud 6–7 and only a pro-level run reaches Cloud 9.
 */
export const TUNING = {
  countdown: 3,
  transition: 1.6,
  landing: 1.4,
  cloudStep: 1000, // metres per cloud level

  // How far from the centre a click still counts, as a multiple of the radius.
  hitSlop: { mouse: 1.0, touch: 1.25 },
  trackSlop: { mouse: 1.1, touch: 1.35 },

  flick: {
    radius: 0.048, // share of the shorter screen side
    shrinkPerHit: 0.035, // targets get smaller while you keep a streak…
    minScale: 0.72, // …down to this share of the base size
    minDist: 0.3, // each new orb appears at least this far away: a real flick
    timeoutMs: 2600,
    lift: 77,
    minShare: 0.62, // a slow hit still earns this share of the lift
    fastMs: 450,
    slowMs: 1400,
    precisionBonus: 8,
    streakStep: 0.03,
    streakCap: 10,
    missPenalty: 35,
  },

  track: {
    radiusStart: 0.066,
    radiusEnd: 0.046,
    speedStart: 0.45,
    speedEnd: 1.15,
    rate: 148, // metres per second while the sight is on the core
    lockBonus: 0.35, // up to +35 % after holding the lock…
    lockFull: 1.5, // …for this many seconds
    decay: 3, // lock time drains this many times faster than it builds
  },

  reflex: {
    radius: 0.046,
    stormShare: 0.7,
    intervalStart: 0.78,
    intervalEnd: 0.5,
    lifeStart: 1.6,
    lifeEnd: 1.1,
    maxLive: 4,
    lift: 116,
    minShare: 0.55,
    fastMs: 450,
    slowMs: 1300,
    friendlyPenalty: 120,
    emptyPenalty: 20,
    spareBonus: 15,
  },
};
