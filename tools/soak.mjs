// Booth soak test: plays many complete booth cycles back to back in a real
// browser (attract → flight → results → initials → attract) with the crowd
// screen open, then reports memory, DOM and frame-time stability.
//
//   node tools/soak.mjs [flights=150] [timeScale=10] [realtimeFlights=3]
//
// Most flights run time-accelerated (each frame then simulates several game
// steps, which is harder on the machine than real play). The last few run in
// real time to measure the true per-frame cost.
import { mkdir, writeFile } from 'node:fs/promises';
import { launchBrowser, sleep } from './cdp.mjs';
import { startServer } from './serve.mjs';

const flights = Number(process.argv[2]) || 150;
const timeScale = Number(process.argv[3]) || 10;
const REALTIME = process.argv[4] === undefined ? 3 : Number(process.argv[4]);
const WARMUP = 3;

const server = await startServer(0);
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await launchBrowser({ width: 1920, height: 1080 });
console.log(`Soak test: ${flights} accelerated flights (x${timeScale}) + ${REALTIME} real-time flights in ${browser.exe}`);

const crowd = await browser.newPage(`${base}/leaderboard.html`);
const game = await browser.newPage(`${base}/index.html?test=1`);
await game.bringToFront();
await game.waitFor('window.__updraft && window.__updraft.mode === "attract"');

const driver = `
(() => {
  const api = window.__updraft;
  const s = (window.__soak = { done: 0, alts: [], walkaways: 0, stage: 'accelerated', accelerated: null, finished: false, error: null });
  const until = async (f, ms) => { const t = performance.now(); while (!f()) { if (performance.now() - t > ms) throw new Error('stuck in mode ' + api.mode); await new Promise((r) => setTimeout(r, 20)); } };
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const pick = () => letters[Math.floor(Math.random() * 26)];
  (async () => {
    try {
      const total = ${flights} + ${REALTIME};
      for (let i = 0; i < total; i++) {
        await until(() => api.mode === 'attract', 60000);
        if (i === ${WARMUP}) api.resetWork();
        if (i === ${flights}) { s.accelerated = api.workStats(); api.resetWork(); s.stage = 'realtime'; }
        const scale = i >= ${flights} ? 1 : ${timeScale};
        api.setAutopilot(['casual', 'gamer', 'pro'][i % 3]);
        api.setTimeScale(scale);
        api.startRun();
        await until(() => api.mode === 'results', 240000);
        s.alts.push(api.result.summary.altitude);
        if (i % 5 === 4) { s.walkaways++; api.setTimeScale(40); }  // player walks away: the timeout saves the flight
        else { api.typeInitials(pick() + pick() + pick()); api.save(); }
        s.done = i + 1;
      }
      await until(() => api.mode === 'attract', 60000);
      if (s.accelerated) s.realtime = api.workStats();
      else s.accelerated = api.workStats();
    } catch (e) { s.error = String(e); }
    s.finished = true;
  })();
  return true;
})()`;

const samples = [];
let baseline = null;
await game.evaluate(driver);
const started = Date.now();
let lastLogged = -1;
for (;;) {
  await sleep(2000);
  const s = await game.evaluate('({ done: window.__soak.done, finished: window.__soak.finished, error: window.__soak.error, stage: window.__soak.stage })');
  if (s.done !== lastLogged && (s.done % 10 === 0 || s.finished)) {
    lastLogged = s.done;
    const m = await game.metrics({ gc: true });
    const sample = { flights: s.done, minutes: (Date.now() - started) / 60000, heapMB: m.JSHeapUsedSize / 1048576, nodes: m.Nodes, listeners: m.JSEventListeners, documents: m.Documents };
    if (s.done >= WARMUP && !baseline) baseline = sample;
    samples.push(sample);
    console.log(`  ${String(s.done).padStart(4)} flights · heap ${sample.heapMB.toFixed(2)} MB · DOM nodes ${sample.nodes} · listeners ${sample.listeners}`);
  }
  if (s.finished || s.error) break;
}

const result = await game.evaluate('window.__soak');
const crowdState = await crowd.evaluate('({ rows: document.querySelectorAll("#board li:not(.empty)").length, flights: document.querySelector("#stats b")?.textContent })');
const boardSize = await game.evaluate('window.__updraft.board.list().length');
const last = samples[samples.length - 1];
const first = baseline ?? samples[0];
const report = {
  date: new Date().toISOString(),
  browser: browser.exe.split(/[\\/]/).pop(),
  viewport: '1920x1080',
  flights: result.done,
  acceleratedFlights: flights,
  timeScale,
  walkaways: result.walkaways,
  realtimeFlights: REALTIME,
  error: result.error,
  minutes: (Date.now() - started) / 60000,
  heapMB: { afterWarmup: first.heapMB, end: last.heapMB },
  domNodes: { afterWarmup: first.nodes, end: last.nodes },
  listeners: { afterWarmup: first.listeners, end: last.listeners },
  frameWorkMs: { accelerated: result.accelerated, realtime: result.realtime },
  storedFlights: boardSize,
  crowdScreen: crowdState,
  pageErrors: { game: game.errors, crowd: crowd.errors },
  altitude: { min: Math.min(...result.alts), max: Math.max(...result.alts) },
  samples,
};

await mkdir(new URL('../docs/', import.meta.url), { recursive: true });
await writeFile(new URL('../docs/soak-report.json', import.meta.url), JSON.stringify(report, null, 2));
const f = (n, d = 2) => Number(n).toFixed(d);
const md = `# Soak test report

Generated by \`node tools/soak.mjs ${flights} ${timeScale}\` on ${report.date.slice(0, 10)} in headless ${report.browser} at ${report.viewport}.

| Check | Result |
|---|---|
| Complete booth cycles (attract → flight → results → initials → attract) | **${report.flights}** (${report.acceleratedFlights} accelerated ×${timeScale}, ${REALTIME} real-time) |
| Players who walked away (results screen timed out and saved anyway) | ${report.walkaways} |
| Flights stored on the board | ${report.storedFlights} |
| Crowd screen still in sync | ${crowdState.flights} flights shown, ${crowdState.rows} rows on the top 10 |
| Page errors (game / crowd screen) | ${report.pageErrors.game.length} / ${report.pageErrors.crowd.length} |
| JS heap after GC (after warm-up → end) | ${f(report.heapMB.afterWarmup)} MB → ${f(report.heapMB.end)} MB |
| DOM nodes (after warm-up → end) | ${report.domNodes.afterWarmup} → ${report.domNodes.end} |
| Event listeners (after warm-up → end) | ${report.listeners.afterWarmup} → ${report.listeners.end} |
| Frame work, real time (p50 / p95 / p99 / max) | ${f(result.realtime?.p50)} / ${f(result.realtime?.p95)} / ${f(result.realtime?.p99)} / ${f(result.realtime?.max)} ms |
| Frame work, accelerated ×${timeScale} (p50 / p95 / p99) | ${f(result.accelerated?.p50)} / ${f(result.accelerated?.p95)} / ${f(result.accelerated?.p99)} ms |
| Run error | ${report.error ?? 'none'} |

A frame at 60 Hz has a budget of 16.7 ms. "Frame work" is the time the game spends in one frame (simulation + drawing), measured with \`performance.now()\` around the main loop.

## Memory and DOM over time

| Flights | Minutes | Heap (MB) | DOM nodes | Listeners |
|---:|---:|---:|---:|---:|
${samples.map((s) => `| ${s.flights} | ${f(s.minutes, 1)} | ${f(s.heapMB)} | ${s.nodes} | ${s.listeners} |`).join('\n')}
`;
await writeFile(new URL('../docs/soak-report.md', import.meta.url), md);
console.log(md);

await browser.close();
server.close();
process.exit(report.error || report.pageErrors.game.length || report.pageErrors.crowd.length ? 1 : 0);
