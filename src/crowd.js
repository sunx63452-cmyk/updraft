// Crowd screen for a second monitor: today's top 10, the current flight live,
// and booth stats. Works offline: updates arrive over BroadcastChannel from the
// game window and the board is read from the same local storage.
import { createLeaderboard, dayKey, modeKey, RUNS_KEY } from './leaderboard.js';
import { createChannel } from './channel.js';
import { loadSettings, SETTINGS_KEY } from './settings.js';
import { createRenderer } from './render.js';
import { cloudName } from './scoring.js';
import { renderBoardList } from './board-view.js';
import { setLanguage, t } from './i18n.js';

const $ = (s) => document.querySelector(s);
const fmt = (n) => Math.round(n).toLocaleString('en-US');

const board = createLeaderboard();
const channel = createChannel('updraft');
let settings = loadSettings();
setLanguage(settings.language);
const renderer = createRenderer($('#sky'), { reducedMotion: settings.reducedMotion });

// The sky behind the board climbs with whoever is flying right now.
const sky = { view: { targets: [], core: null, altitude: 1800 }, clock: 0 };
const live = { status: 'idle', altitude: 0, cloud: 0, phase: null, lastTick: 0, landed: null, landedAt: 0, highlight: null };

const currentMode = () => modeKey(settings.roundSeconds, settings.difficulty);
const today = () => dayKey(Date.now(), settings.dayRolloverHour);

function applyTranslations() {
  for (const element of document.querySelectorAll('[data-i18n]')) element.textContent = t(element.dataset.i18n);
  for (const element of document.querySelectorAll('[data-i18n-aria-label]')) element.setAttribute('aria-label', t(element.dataset.i18nAriaLabel));
  document.documentElement.lang = settings.language === 'zh' ? 'zh-Hans' : settings.language;
}

function renderBoard() {
  $('#eventName').textContent = settings.eventName;
  $('#modeLabel').textContent = `${settings.roundSeconds} s · ${t(`difficulty.${settings.difficulty}`)}`;
  renderBoardList($('#board'), board.top({ day: today(), mode: currentMode(), limit: 10 }), {
    highlight: live.highlight,
    emptyText: t('board.empty'),
  });
  const st = board.stats({ day: today(), mode: currentMode() });
  const recent = board.recent({ day: today(), mode: currentMode(), limit: 6 });
  const cells = [
    [fmt(st.flights), t('crowd.stat.flights')],
    [`${fmt(st.average)} m`, t('crowd.stat.averageAltitude')],
    [fmt(st.cloud9), t('crowd.stat.reachedCloud9')],
    [recent.length ? recent.map((r) => `${r.initials} ${fmt(r.altitude)} m`).join('  ·  ') : '–', t('crowd.stat.latestFlights')],
  ];
  $('#stats').replaceChildren(
    ...cells.map(([v, label], i) => {
      const d = document.createElement('div');
      if (i === 3) d.className = 'ticker';
      const b = document.createElement('b');
      b.textContent = v;
      const s = document.createElement('span');
      s.textContent = label;
      d.append(b, s);
      return d;
    }),
  );
}

function renderLive() {
  const label = $('#liveLabel');
  const phases = $('#livePhases');
  if (live.status === 'flying') {
    label.textContent = t('crowd.nowFlying');
    $('#liveAlt').textContent = fmt(live.altitude);
    $('#liveUnit').textContent = ' m';
    $('#liveCloud').textContent = cloudName(live.cloud);
    $('#liveSub').textContent = t('crowd.cheer');
  } else if (live.status === 'landed' && live.landed) {
    const { record, rank } = live.landed;
    label.textContent = t('crowd.landed', { initials: record.initials });
    $('#liveAlt').textContent = fmt(record.altitude);
    $('#liveUnit').textContent = ' m';
    $('#liveCloud').textContent = cloudName(record.cloud);
    $('#liveSub').textContent = rank ? t('crowd.rank', { rank: rank.rank, total: rank.total }) : '';
  } else {
    label.textContent = t('crowd.nextFlyer');
    $('#liveAlt').textContent = 'C9';
    $('#liveUnit').textContent = '';
    $('#liveCloud').textContent = t('crowd.reachCloud9');
    $('#liveSub').textContent = t('crowd.idlePrompt', {
      seconds: settings.roundSeconds,
      flick: t('skill.flick'),
      track: t('skill.track'),
      reflex: t('skill.reflex'),
    });
  }
  phases.classList.toggle('hidden', live.status !== 'flying');
  for (const s of phases.children) s.classList.toggle('on', s.dataset.phase === live.phase);
  $('#live').dataset.status = live.status;
}

channel.on((msg) => {
  if (!msg || typeof msg !== 'object') return;
  switch (msg.type) {
    case 'run-start':
      Object.assign(live, { status: 'flying', altitude: 0, cloud: 0, phase: 'flick', lastTick: performance.now(), landed: null });
      break;
    case 'tick':
      if (live.status !== 'flying') live.status = 'flying';
      Object.assign(live, { altitude: msg.altitude, cloud: msg.cloud, phase: msg.phase, lastTick: performance.now() });
      break;
    case 'cloud': {
      // Celebrate on the live panel itself: a banner drawn on the sky would sit
      // hidden behind the glass panels.
      if (live.status !== 'flying') break;
      live.cloud = Math.max(live.cloud, msg.level);
      const panel = $('#live');
      panel.classList.remove('cloud-up');
      void panel.offsetWidth; // restart the animation
      if (!settings.reducedMotion) panel.classList.add('cloud-up');
      break;
    }
    case 'run-end':
      board.invalidate();
      Object.assign(live, { status: 'landed', landed: { record: msg.record, rank: msg.rank }, landedAt: performance.now(), highlight: msg.record.id });
      renderBoard();
      break;
    case 'initials':
      board.invalidate();
      if (live.landed?.record.id === msg.id) {
        live.landed.record.initials = msg.initials;
        // Give the crowd time to read the name, not just the anonymous landing.
        if (live.status === 'landed') live.landedAt = performance.now();
      }
      renderBoard();
      break;
    case 'idle':
      if (live.status === 'flying') live.status = 'idle';
      break;
    case 'settings':
      settings = loadSettings();
      setLanguage(settings.language);
      applyTranslations();
      renderBoard();
      break;
    case 'board-changed':
      board.invalidate();
      renderBoard();
      break;
    default:
      break;
  }
  renderLive();
});

window.addEventListener('storage', (e) => {
  if (e.key === RUNS_KEY) {
    board.invalidate();
    renderBoard();
  } else if (e.key === SETTINGS_KEY) {
    settings = loadSettings();
    setLanguage(settings.language);
    applyTranslations();
    renderBoard();
    renderLive();
  }
});

document.addEventListener('pointerdown', () => {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
});
document.addEventListener('fullscreenchange', () => $('#fsHint').classList.toggle('hidden', Boolean(document.fullscreenElement)));
setTimeout(() => $('#fsHint').classList.add('hidden'), 15000);
window.addEventListener('resize', () => renderer.resize());

let last = performance.now();
let slow = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (live.status === 'flying' && now - live.lastTick > 5000) live.status = 'idle'; // game window closed mid-flight
  if (live.status === 'landed' && now - live.landedAt > 12000) {
    live.status = 'idle';
    live.highlight = null;
    renderBoard();
  }
  sky.view.altitude = live.status === 'flying' ? live.altitude : live.status === 'landed' && live.landed ? live.landed.record.altitude : 1800;
  sky.clock += dt;
  renderer.draw({ run: sky, dt, hud: false });
  slow -= dt;
  if (slow <= 0) {
    slow = 1;
    $('#clock').textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    renderLive();
  }
  requestAnimationFrame(frame);
}

renderer.resize();
applyTranslations();
renderBoard();
renderLive();
setInterval(renderBoard, 30000); // picks up the daily rollover
requestAnimationFrame(frame);
