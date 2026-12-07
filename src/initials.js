// Arcade-style initials: three characters, A–Z and 0–9, with a small filter so
// an unattended public screen does not show offensive words.

const ROT13 = (s) => s.replace(/[A-Z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 65 + 13) % 26) + 65));

// Stored ROT13-encoded so the source stays readable for everyone.
const BLOCKED = new Set(
  ['NFF', 'SHX', 'SHP', 'SPX', 'FRK', 'XXX', 'AVT', 'SNT', 'PHZ', 'QVX', 'QPX', 'GVG', 'PAG', 'FUG', 'WVM', 'ANM', 'INT', 'JGS', 'CBB', 'FHX'].map(ROT13),
);

export const INITIALS_LENGTH = 3;

/** Uppercase, keep A–Z / 0–9 only, at most three characters. */
export function sanitizeInitials(input) {
  return String(input ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, INITIALS_LENGTH);
}

export function isBlocked(initials) {
  const s = sanitizeInitials(initials);
  if (BLOCKED.has(s)) return true;
  // Also catch digits used as look-alike letters, e.g. "A55".
  const unleet = s.replace(/0/g, 'O').replace(/1/g, 'I').replace(/3/g, 'E').replace(/4/g, 'A').replace(/5/g, 'S').replace(/7/g, 'T');
  return BLOCKED.has(unleet);
}
