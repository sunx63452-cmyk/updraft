import { DEFAULT_SETTINGS, DIFFICULTIES, ROUND_OPTIONS } from './config.js';
import { LANGUAGES } from './i18n.js';

export const SETTINGS_KEY = 'updraft.v1.settings';

/** Merge stored settings over the defaults, ignoring anything invalid. */
export function normalizeSettings(raw) {
  const s = { ...DEFAULT_SETTINGS, ...(raw && typeof raw === 'object' ? raw : {}) };
  if (!ROUND_OPTIONS.includes(Number(s.roundSeconds))) s.roundSeconds = DEFAULT_SETTINGS.roundSeconds;
  s.roundSeconds = Number(s.roundSeconds);
  if (!DIFFICULTIES[s.difficulty]) s.difficulty = DEFAULT_SETTINGS.difficulty;
  if (!Object.hasOwn(LANGUAGES, s.language)) s.language = DEFAULT_SETTINGS.language;
  s.dayRolloverHour = Math.min(12, Math.max(0, Math.round(Number(s.dayRolloverHour) || 0)));
  s.idleSeconds = Math.min(120, Math.max(8, Math.round(Number(s.idleSeconds) || DEFAULT_SETTINGS.idleSeconds)));
  s.eventName = String(s.eventName ?? '').slice(0, 40);
  s.operatorPin = String(s.operatorPin ?? '').replace(/\D/g, '').slice(0, 6);
  s.sound = Boolean(s.sound);
  s.reducedMotion = Boolean(s.reducedMotion);
  return s;
}

export function loadSettings(storage = globalThis.localStorage) {
  try {
    return normalizeSettings(JSON.parse(storage?.getItem(SETTINGS_KEY) || 'null'));
  } catch {
    return normalizeSettings(null);
  }
}

export function saveSettings(settings, storage = globalThis.localStorage) {
  const s = normalizeSettings(settings);
  try {
    storage?.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* private mode or full storage: settings stay in memory */
  }
  return s;
}
