// Calibrates the scoring curve: plays many simulated flights per player profile
// and prints the altitude distribution. Run with `npm run calibrate`.
//   node tools/calibrate.mjs [runsPerProfile] [--all]   (--all also checks every round length and difficulty)
import { simulate, percentile } from '../src/sim.js';
import { cloudLevel } from '../src/scoring.js';

const runs = Number(process.argv[2]) || 200;
const all = process.argv.includes('--all');
const profiles = ['spammer', 'casual', 'gamer', 'pro'];
const configs = all
  ? [45, 60, 90].flatMap((roundSeconds) => ['chill', 'standard', 'pro'].map((difficulty) => ({ roundSeconds, difficulty })))
  : [{ roundSeconds: 60, difficulty: 'standard' }];

const fmt = (n) => Math.round(n).toLocaleString('en-US');

for (const cfg of configs) {
  console.log(`\n=== ${cfg.roundSeconds}s · ${cfg.difficulty} · ${runs} flights per profile ===`);
  console.log('profile   p10     median  p90     | flick  track  reflex | cloud(median) | flick ms acc% | track% | reflex ms dec% | skill scores F/T/R | Cloud 9 share');
  for (const profile of profiles) {
    const results = [];
    for (let i = 0; i < runs; i++) results.push(simulate(profile, 1000 + i, cfg));
    const alts = results.map((r) => r.altitude).sort((a, b) => a - b);
    const avg = (f) => results.reduce((s, r) => s + f(r), 0) / results.length;
    const line = [
      profile.padEnd(9),
      fmt(percentile(alts, 0.1)).padStart(6),
      fmt(percentile(alts, 0.5)).padStart(7),
      fmt(percentile(alts, 0.9)).padStart(7),
      '|',
      fmt(avg((r) => r.phaseAltitude[0])).padStart(6),
      fmt(avg((r) => r.phaseAltitude[1])).padStart(6),
      fmt(avg((r) => r.phaseAltitude[2])).padStart(6),
      '|',
      String(cloudLevel(percentile(alts, 0.5))).padStart(7),
      '      |',
      fmt(avg((r) => r.metrics.flickMs)).padStart(6),
      fmt(avg((r) => r.metrics.flickAcc * 100)).padStart(4),
      '  |',
      fmt(avg((r) => r.metrics.trackPct * 100)).padStart(4),
      '  |',
      fmt(avg((r) => r.metrics.reflexMs)).padStart(6),
      fmt(avg((r) => r.metrics.reflexDecision * 100)).padStart(4),
      '  |',
      ['flick', 'track', 'reflex'].map((k) => fmt(avg((r) => r.skills.scores[k]))).join('/').padStart(10),
      '        |',
      `${fmt((100 * results.filter((r) => r.cloud >= 9).length) / results.length)}%`.padStart(5),
    ];
    console.log(line.join(' '));
  }
}
