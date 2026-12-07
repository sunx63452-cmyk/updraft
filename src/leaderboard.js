// Local, offline leaderboard. Flights are stored on the booth machine only
// (localStorage), grouped by event day and game mode, so it keeps working
// without Wi-Fi and never needs personal data: just three initials.

export const RUNS_KEY = 'updraft.v1.runs';
export const ANONYMOUS = '???';

const pad = (n) => String(n).padStart(2, '0');

/** Event day for a timestamp: flights before `rolloverHour` count for the previous day. */
export function dayKey(ts, rolloverHour = 4) {
  const d = new Date(ts - rolloverHour * 3600_000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Boards are split by mode so a 45 s or Pro-difficulty board is never mixed with the default one. */
export function modeKey(roundSeconds, difficulty) {
  return `${roundSeconds}s-${difficulty}`;
}

/** Highest altitude first; on a tie, whoever got there first keeps the spot. */
export function compareRuns(a, b) {
  return b.altitude - a.altitude || a.ts - b.ts;
}

function csvCell(value) {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Plain in-memory storage with the localStorage interface (tests, private mode). */
export function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

export function createLeaderboard({ storage = globalThis.localStorage ?? memoryStorage(), now = () => Date.now(), keepDays = 60 } = {}) {
  let cache = null;

  function load() {
    if (cache) return cache;
    try {
      const parsed = JSON.parse(storage.getItem(RUNS_KEY) || '[]');
      cache = Array.isArray(parsed) ? parsed : [];
    } catch {
      cache = []; // a corrupted entry must never take the booth down
    }
    return cache;
  }

  function persist() {
    try {
      storage.setItem(RUNS_KEY, JSON.stringify(cache));
    } catch {
      // Storage full: drop the oldest tenth of the flights and try once more.
      cache.sort((a, b) => a.ts - b.ts).splice(0, Math.ceil(cache.length / 10));
      try {
        storage.setItem(RUNS_KEY, JSON.stringify(cache));
      } catch {
        /* keep playing; the board lives in memory until storage frees up */
      }
    }
  }

  const select = ({ day, mode } = {}) => load().filter((r) => (!day || r.day === day) && (!mode || r.mode === mode));

  function prune() {
    const cutoff = now() - keepDays * 86_400_000;
    const runs = load();
    if (runs.some((r) => r.ts < cutoff)) cache = runs.filter((r) => r.ts >= cutoff);
  }

  return {
    /** Forget the in-memory copy (another window changed the board). */
    invalidate() {
      cache = null;
    },

    /** Store a finished flight right away (initials can follow), return the stored record. */
    add({ altitude, cloud, metrics = {}, mode, event = '', rolloverHour = 4, initials = ANONYMOUS }) {
      const ts = now();
      const record = {
        id: `${ts.toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        ts,
        day: dayKey(ts, rolloverHour),
        mode,
        initials,
        altitude: Math.round(altitude),
        cloud,
        flickMs: metrics.flickMs ?? null,
        flickAcc: metrics.flickAcc ?? null,
        trackPct: metrics.trackPct ?? null,
        reflexMs: metrics.reflexMs ?? null,
        reflexDecision: metrics.reflexDecision ?? null,
        event,
      };
      load().push(record);
      prune();
      persist();
      return record;
    },

    setInitials(id, initials) {
      const record = load().find((r) => r.id === id);
      if (!record) return null;
      record.initials = initials;
      persist();
      return record;
    },

    list: select,

    top({ day, mode, limit = 10 } = {}) {
      return select({ day, mode }).sort(compareRuns).slice(0, limit);
    },

    /** Rank of a flight on its own board, and the share of flyers it beat. */
    rank(id) {
      const record = load().find((r) => r.id === id);
      if (!record) return null;
      const board = select({ day: record.day, mode: record.mode }).sort(compareRuns);
      const rank = board.findIndex((r) => r.id === id) + 1;
      const below = board.filter((r) => r.altitude < record.altitude).length;
      const others = board.length - 1;
      return { rank, total: board.length, beat: others > 0 ? below / others : 1 };
    },

    stats({ day, mode } = {}) {
      const runs = select({ day, mode });
      const hourAgo = now() - 3600_000;
      const total = runs.reduce((s, r) => s + r.altitude, 0);
      return {
        flights: runs.length,
        average: runs.length ? Math.round(total / runs.length) : 0,
        best: runs.reduce((m, r) => Math.max(m, r.altitude), 0),
        cloud9: runs.filter((r) => r.cloud >= 9).length,
        lastHour: runs.filter((r) => r.ts >= hourAgo).length,
      };
    },

    recent({ day, mode, limit = 8 } = {}) {
      return select({ day, mode })
        .sort((a, b) => b.ts - a.ts)
        .slice(0, limit);
    },

    days() {
      return [...new Set(load().map((r) => r.day))].sort();
    },

    /** Remove one day's flights for one mode (operator reset). Returns how many were removed. */
    resetDay({ day, mode }) {
      const before = load().length;
      cache = load().filter((r) => !(r.day === day && (!mode || r.mode === mode)));
      persist();
      return before - cache.length;
    },

    /** CSV for Excel or Google Sheets, e.g. to contact the daily winner at the booth. */
    exportCsv({ day } = {}) {
      const header = ['Event day', 'Time', 'Mode', 'Initials', 'Altitude (m)', 'Cloud', 'Flick avg (ms)', 'Flick accuracy (%)', 'Tracking (%)', 'Reflex avg (ms)', 'Reflex decisions (%)', 'Event'];
      const pct = (v) => (v === null || v === undefined ? '' : Math.round(v * 100));
      const rows = select({ day })
        .sort((a, b) => a.ts - b.ts)
        .map((r) => {
          const d = new Date(r.ts);
          const time = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
          return [r.day, time, r.mode, r.initials, r.altitude, r.cloud, r.flickMs, pct(r.flickAcc), pct(r.trackPct), r.reflexMs, pct(r.reflexDecision), r.event];
        });
      return '﻿' + [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
    },
  };
}
