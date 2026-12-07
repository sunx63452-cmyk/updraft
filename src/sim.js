// Headless flight simulation: a bot plays a complete run at a fixed time step.
import { createRun } from './game.js';
import { createBot } from './bot.js';
import { createRng } from './rng.js';

export function simulate(profile, seed, { roundSeconds = 60, difficulty = 'standard', width = 1920, height = 1080, step = 1 / 120, onEvent } = {}) {
  const run = createRun({ rng: createRng(seed), width, height, roundSeconds, difficulty });
  const bot = createBot(createRng(seed * 7919 + 17), profile);
  let guard = 0;
  while (!run.finished && guard++ < 1e6) {
    bot.update(run, step);
    run.update(step);
    const events = run.drainEvents();
    if (onEvent) for (const e of events) onEvent(e, run);
  }
  return run.summary();
}

export function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const i = (sorted.length - 1) * p;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}
