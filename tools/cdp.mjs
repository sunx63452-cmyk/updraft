// Minimal Chrome DevTools Protocol client with zero dependencies (Node 22+ has
// a global WebSocket). Drives a local Edge or Chrome for the soak test and the
// screenshots, so the repo needs no npm install at all.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CANDIDATES = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
];

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((ok, fail) => {
    ws.onopen = ok;
    ws.onerror = fail;
  });
  let id = 0;
  const pending = new Map();
  const listeners = new Map();
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id && pending.has(msg.id)) {
      const { ok, fail } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) fail(new Error(`${msg.error.message} (${msg.error.code})`));
      else ok(msg.result);
    } else if (msg.method) {
      for (const fn of listeners.get(msg.method) ?? []) fn(msg.params);
    }
  };
  return {
    send(method, params = {}) {
      return new Promise((ok, fail) => {
        const n = ++id;
        pending.set(n, { ok, fail });
        ws.send(JSON.stringify({ id: n, method, params }));
      });
    },
    on(method, fn) {
      if (!listeners.has(method)) listeners.set(method, []);
      listeners.get(method).push(fn);
    },
    close: () => ws.close(),
  };
}

export async function launchBrowser({ width = 1920, height = 1080, headless = true } = {}) {
  const exe = process.env.BROWSER || CANDIDATES.find((p) => existsSync(p));
  if (!exe) throw new Error('No Edge or Chrome found. Set BROWSER=/path/to/chrome');
  const userDir = await mkdtemp(join(tmpdir(), 'updraft-cdp-'));
  const port = 9300 + Math.floor(Math.random() * 600);
  const args = [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    '--mute-audio',
    '--hide-scrollbars',
    `--window-size=${width},${height}`,
  ];
  if (headless) args.push('--headless=new');
  args.push('about:blank');
  const proc = spawn(exe, args, { stdio: 'ignore' });

  for (let i = 0; i < 150; i++) {
    try {
      await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
      break;
    } catch {
      await sleep(100);
    }
  }

  const pages = [];
  return {
    exe,
    async newPage(url) {
      const target = await (await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' })).json();
      const cdp = await connect(target.webSocketDebuggerUrl);
      const errors = [];
      cdp.on('Runtime.exceptionThrown', (p) => errors.push(p.exceptionDetails?.exception?.description || p.exceptionDetails?.text));
      cdp.on('Runtime.consoleAPICalled', (p) => {
        if (p.type === 'error') errors.push(p.args.map((a) => a.value ?? a.description).join(' '));
      });
      await cdp.send('Runtime.enable');
      await cdp.send('Performance.enable');
      await cdp.send('Page.enable');
      await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      const page = {
        cdp,
        errors,
        async evaluate(expression) {
          const r = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
          if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
          return r.result.value;
        },
        async waitFor(expression, timeoutMs = 60000, every = 100) {
          const start = Date.now();
          while (Date.now() - start < timeoutMs) {
            try {
              if (await page.evaluate(expression)) return true;
            } catch {
              /* page still loading */
            }
            await sleep(every);
          }
          throw new Error(`Timed out waiting for: ${expression}`);
        },
        async screenshot(path) {
          const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
          await writeFile(path, Buffer.from(data, 'base64'));
        },
        async metrics({ gc = false } = {}) {
          if (gc) await cdp.send('HeapProfiler.collectGarbage');
          const { metrics } = await cdp.send('Performance.getMetrics');
          return Object.fromEntries(metrics.map((m) => [m.name, m.value]));
        },
        async bringToFront() {
          await cdp.send('Page.bringToFront');
        },
      };
      pages.push(page);
      return page;
    },
    async close() {
      for (const p of pages) p.cdp.close();
      proc.kill();
      await sleep(300);
      await rm(userDir, { recursive: true, force: true }).catch(() => {});
    },
  };
}
