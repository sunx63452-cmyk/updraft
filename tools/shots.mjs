// Captures the gallery screenshots at 1920×1080. The leaderboard is filled by
// real (simulated) flights, not typed-in numbers, and the showcased flight is
// flown live by the "pro" autopilot.
//   node tools/shots.mjs
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { launchBrowser, sleep } from './cdp.mjs';
import { startServer } from './serve.mjs';

const outDir = new URL('../docs/screenshots/', import.meta.url);
await mkdir(outDir, { recursive: true });
const file = (name) => fileURLToPath(new URL(name, outDir));

const server = await startServer(0);
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await launchBrowser({ width: 1920, height: 1080 });
const game = await browser.newPage(`${base}/index.html?test=1`);
await game.waitFor('window.__updraft && __updraft.mode === "attract"');
const v = (cond) => `(() => { const v = __updraft.view; return Boolean(v && (${cond})); })()`;

console.log('Filling the board with simulated flights…');
await game.evaluate(`(async () => {
  const api = window.__updraft;
  const names = ['ACE', 'KAI', 'MIA', 'LEO', 'ZOE', 'SAM', 'JIN', 'AVA', 'RYU', 'EVE', 'NOA', 'TOM'];
  const until = async (f) => { const t = performance.now(); while (!f()) { if (performance.now() - t > 60000) throw new Error('stuck'); await new Promise((r) => setTimeout(r, 20)); } };
  for (let i = 0; i < names.length; i++) {
    api.setAutopilot(['casual', 'gamer', 'pro', 'gamer'][i % 4]);
    api.setTimeScale(25);
    api.startRun();
    await until(() => api.mode === 'results');
    api.typeInitials(names[i]);
    api.save();
    await until(() => api.mode === 'attract');
  }
  api.setTimeScale(1);
  return true;
})()`);
await sleep(4000);
await game.screenshot(file('01-attract.png'));

console.log('Flying a live pro flight…');
await game.evaluate(`__updraft.setAutopilot('pro'); __updraft.startRun(); true`);
await game.waitFor(v(`v.segment === 'countdown' && v.segTime > 1.3`));
await game.screenshot(file('02-countdown.png'));
await game.waitFor(v(`v.phaseId === 'flick' && v.segment === 'phase' && v.segTime > 8 && v.streak >= 5 && v.targets.length && (performance.now() % 1000) < 400`), 30000, 30);
await game.screenshot(file('03-flick.png'));
await game.waitFor(v(`v.phaseId === 'track' && v.segment === 'phase' && v.segTime > 7 && v.core && v.core.on && v.core.lock > 0.8`), 40000, 30);
await game.screenshot(file('04-track.png'));
await game.waitFor(v(`v.segment === 'transition' && v.phase === 2 && v.segTime > 0.8`), 40000, 30);
await game.screenshot(file('05-reflex-legend.png'));
await game.waitFor(v(`v.phaseId === 'reflex' && v.segment === 'phase' && v.segTime > 8 && v.targets.length >= 3 && v.targets.some((t) => t.kind === 'ally')`), 40000, 30);
await game.screenshot(file('06-reflex.png'));
await game.waitFor(`__updraft.mode === 'results'`, 60000);
await sleep(2200);
await game.evaluate(`__updraft.typeInitials('YOU'); true`);
await sleep(400);
await game.screenshot(file('07-results.png'));
await game.evaluate(`__updraft.save(); true`);

console.log('Crowd screen…');
const crowd = await browser.newPage(`${base}/leaderboard.html`);
await sleep(1500);
await game.bringToFront();
await game.evaluate(`__updraft.setAutopilot('gamer'); __updraft.startRun(); true`);
await game.waitFor(v(`v.phaseId === 'track' && v.segment === 'phase' && v.segTime > 10`), 60000);
await crowd.screenshot(file('08-crowd-live.png'));
await game.waitFor(`__updraft.mode === 'results'`, 60000);
await game.evaluate(`__updraft.typeInitials('GG'); __updraft.save(); true`);
await sleep(1200);
await crowd.screenshot(file('09-crowd-landed.png'));

console.log('Operator panel…');
await game.evaluate(`__updraft.openOperator(); true`);
await sleep(500);
await game.screenshot(file('10-operator.png'));
await game.evaluate(`__updraft.closeOperator(); true`);

const errors = [...game.errors, ...crowd.errors];
console.log(errors.length ? `Page errors:\n${errors.join('\n')}` : 'No page errors.');
await browser.close();
server.close();
