// Booth controller: attract mode → flight → results → attract, plus the
// operator panel, the live link to the crowd screen and kiosk hardening.
import { APP_VERSION, DIFFICULTIES, ROUND_OPTIONS } from './config.js';
import { createRng } from './rng.js';
import { createRun } from './game.js';
import { createBot, PROFILES } from './bot.js';
import { createRenderer } from './render.js';
import { createAudio } from './audio.js';
import { createLeaderboard, dayKey, modeKey, ANONYMOUS, RUNS_KEY } from './leaderboard.js';
import { createChannel } from './channel.js';
import { loadSettings, saveSettings, SETTINGS_KEY } from './settings.js';
import { sanitizeInitials, isBlocked, INITIALS_LENGTH } from './initials.js';
import { cloudName, SKILLS, TIPS } from './scoring.js';
import { renderBoardList } from './board-view.js';
import { LANGUAGES, setLanguage, t } from './i18n.js';

const $ = (s) => document.querySelector(s);
const show = (s) => $(s).classList.remove('hidden');
const hide = (s) => $(s).classList.add('hidden');
const fmt = (n) => Math.round(n).toLocaleString('en-US');
function applyTranslations(root = document) {
  for (const element of root.querySelectorAll('[data-i18n]')) element.textContent = t(element.dataset.i18n);
  for (const element of root.querySelectorAll('[data-i18n-aria-label]')) element.setAttribute('aria-label', t(element.dataset.i18nAriaLabel));
  document.documentElement.lang = settings.language === 'zh' ? 'zh-Hans' : settings.language;
}
const params = new URLSearchParams(location.search);
const testMode = params.has('test');

let settings = loadSettings();
setLanguage(settings.language);
const board = createLeaderboard();
const channel = createChannel('updraft');
const audio = createAudio();
const canvas = $('#sky');
const prefersReduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const renderer = createRenderer(canvas, { reducedMotion: settings.reducedMotion || prefersReduced });
audio.setEnabled(settings.sound);

const state = {
  mode: 'attract', // 'attract' | 'play' | 'results'
  run: null,
  demo: null,
  demoBot: null,
  autopilot: null, // a bot flying the real run (tests and soak runs only)
  autopilotProfile: null,
  result: null,
  pointer: { x: 0, y: 0, seen: false, kind: 'mouse' },
  initials: '',
  resultsLeft: 0,
  resultsAge: 0,
  highlightId: null,
  paused: false,
  timeScale: 1,
  tickIn: 0,
  hadGesture: false,
  work: new Float32Array(4096),
  workCount: 0,
  errors: [],
  lastError: null,
};

const currentMode = () => modeKey(settings.roundSeconds, settings.difficulty);
const today = () => dayKey(Date.now(), settings.dayRolloverHour);
const modeLabel = () => `${settings.roundSeconds} s · ${DIFFICULTIES[settings.difficulty].label}`;
const translatedModeLabel = () => `${settings.roundSeconds} s · ${t(`difficulty.${settings.difficulty}`)}`;
const seed = () => (Math.random() * 2 ** 31) >>> 0;

// ---------------------------------------------------------------------------
// Attract mode
// ---------------------------------------------------------------------------
function startDemo() {
  const { w, h } = renderer.size();
  const s = seed();
  state.demo = createRun({ rng: createRng(s), width: w, height: h, roundSeconds: settings.roundSeconds, difficulty: settings.difficulty });
  state.demoBot = createBot(createRng(s + 1), 'pro');
}

function renderAttract() {
  $('#eventName').textContent = settings.eventName;
  const isDefault = settings.roundSeconds === 60 && settings.difficulty === 'standard';
  $('#attractBoardTitle').textContent = isDefault ? t('board.todayFlights') : t('board.todayFlightsMode', { mode: translatedModeLabel() });
  renderBoardList($('#attractBoard'), board.top({ day: today(), mode: currentMode(), limit: 5 }), { highlight: state.highlightId, emptyText: t('board.empty') });
}

function showAttract() {
  state.mode = 'attract';
  state.run = null;
  state.autopilot = null;
  audio.setHum(false);
  hide('#results');
  show('#attract');
  document.body.classList.remove('playing');
  renderAttract();
  startDemo();
  channel.post({ type: 'idle', mode: currentMode() });
}

// ---------------------------------------------------------------------------
// Flight
// ---------------------------------------------------------------------------
function startRun() {
  if (state.mode !== 'attract' || state.paused) return;
  const { w, h } = renderer.size();
  const s = seed();
  state.run = createRun({ rng: createRng(s), width: w, height: h, roundSeconds: settings.roundSeconds, difficulty: settings.difficulty });
  state.autopilot = state.autopilotProfile ? createBot(createRng(s + 7), state.autopilotProfile) : null;
  state.mode = 'play';
  state.demo = null;
  state.tickIn = 0;
  state.highlightId = null;
  renderer.reset();
  hide('#attract');
  document.body.classList.add('playing');
  channel.post({ type: 'run-start', mode: currentMode(), event: settings.eventName });
}

function processEvents(run, quiet) {
  const events = run.drainEvents();
  if (!events.length) return;
  if (quiet) {
    // The attract demo shows hits and particles, but no banners behind the start card.
    renderer.handleEvents(events.filter((e) => e.type !== 'cloud'));
    return;
  }
  renderer.handleEvents(events);
  for (const e of events) {
    if (e.type === 'hit') audio.play('hit', e);
    else if (e.type === 'miss') audio.play('miss');
    else if (e.type === 'friendly') audio.play('friendly');
    else if (e.type === 'spared') audio.play('spared');
    else if (e.type === 'count') audio.play('count', e);
    else if (e.type === 'cloud') {
      audio.play('cloud', e);
      channel.post({ type: 'cloud', level: e.level });
    } else if (e.type === 'segment') {
      if (e.kind === 'phase') audio.play('go');
      else if (e.kind === 'transition') audio.play('phase');
      else if (e.kind === 'landing') audio.play('done');
    }
  }
}

function step(dt) {
  if (state.mode === 'attract' && state.demo) {
    state.demoBot.update(state.demo, dt);
    state.demo.update(dt);
    processEvents(state.demo, true);
    if (state.demo.finished) startDemo();
  } else if (state.mode === 'play' && state.run) {
    if (state.autopilot) state.autopilot.update(state.run, dt);
    state.run.update(dt);
    processEvents(state.run, false);
    if (state.run.finished) finishRun();
  }
}

/** Live altitude for the crowd screen (10 updates per second) and the lock-on hum. */
function liveUpdates(dt) {
  const v = state.run.view;
  const locked = v.segment === 'phase' && v.phaseId === 'track' && v.core?.on;
  audio.setHum(Boolean(locked), v.core?.lock ?? 0);
  state.tickIn -= dt;
  if (state.tickIn > 0) return;
  state.tickIn = 0.1;
  channel.post({ type: 'tick', altitude: Math.round(v.altitude), cloud: v.cloud, phase: v.phaseId, segment: v.segment, timeLeft: v.timeLeft });
}

function finishRun() {
  const summary = state.run.summary();
  audio.setHum(false);
  const record = board.add({
    altitude: summary.altitude,
    cloud: summary.cloud,
    metrics: summary.metrics,
    mode: currentMode(),
    event: settings.eventName,
    rolloverHour: settings.dayRolloverHour,
  });
  const rank = board.rank(record.id);
  state.result = { record, summary, rank };
  channel.post({ type: 'run-end', record, rank });
  state.mode = 'results';
  document.body.classList.remove('playing');
  showResults();
}

// ---------------------------------------------------------------------------
// Results and initials
// ---------------------------------------------------------------------------
function rankText(rank) {
  if (!rank) return '';
  if (rank.total === 1) return t('results.rankFirst');
  const pct = Math.round(rank.beat * 100);
  return t('results.rank', { rank: rank.rank, total: rank.total, pct });
}

function renderResultsContent() {
  const { summary, rank } = state.result;
  const m = summary.metrics;
  const cloudEl = $('#resCloud');
  cloudEl.textContent = summary.cloud >= 9 ? t('results.cloud9') : cloudName(summary.cloud);
  cloudEl.classList.toggle('nine', summary.cloud >= 9);
  $('#resRank').textContent = rankText(rank);

  const lines = {
    flick: m.flickHits ? t('results.metric.flick', { ms: fmt(m.flickMs), accuracy: Math.round(m.flickAcc * 100), streak: m.bestStreak }) : t('results.noOrbs'),
    track: t('results.metric.track', { pct: Math.round(m.trackPct * 100) }),
    reflex: m.stormHits ? t('results.metric.reflex', { ms: fmt(m.reflexMs), friendlyFire: m.friendlyFire }) : t('results.noStorms', { friendlyFire: m.friendlyFire }),
  };
  const skillsEl = $('#resSkills');
  skillsEl.replaceChildren();
  for (const key of Object.keys(SKILLS)) {
    const row = document.createElement('div');
    row.className = 'skill';
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = t(SKILLS[key].label);
    if (key === summary.skills.strongest) {
      const badge = document.createElement('em');
      badge.textContent = t('results.bestSkill');
      name.append(badge);
    }
    const bar = document.createElement('div');
    bar.className = 'bar';
    const fill = document.createElement('i');
    bar.append(fill);
    const metric = document.createElement('span');
    metric.className = 'metric';
    metric.textContent = `${summary.skills.scores[key]}/100 · ${lines[key]}`;
    row.append(name, bar, metric);
    skillsEl.append(row);
    requestAnimationFrame(() => requestAnimationFrame(() => (fill.style.width = `${Math.max(3, summary.skills.scores[key])}%`)));
  }
  $('#resTip').textContent = t('results.tip', { skill: t(SKILLS[summary.skills.weakest].label), tip: t(TIPS[summary.skills.weakest]) });
  $('#autoReturn').textContent = t('results.nextFlyer', { seconds: Math.max(0, Math.ceil(state.resultsLeft)) });
}

function showResults() {
  $('#resAltitude').textContent = '0';
  state.initials = '';
  state.resultsLeft = settings.idleSeconds;
  state.resultsAge = 0;
  $('#initialsWarn').textContent = '';
  renderResultsContent();
  renderSlots();
  show('#results');
}

function renderSlots() {
  const slots = $('#slots').children;
  for (let i = 0; i < INITIALS_LENGTH; i++) {
    slots[i].textContent = state.initials[i] ?? '';
    slots[i].classList.toggle('active', i === Math.min(state.initials.length, INITIALS_LENGTH - 1));
  }
}

function touchResults() {
  state.resultsLeft = Math.max(state.resultsLeft, Math.min(settings.idleSeconds, 15));
}

function addChar(c) {
  if (state.mode !== 'results') return;
  touchResults();
  $('#initialsWarn').textContent = '';
  if (state.initials.length >= INITIALS_LENGTH) state.initials = state.initials.slice(0, INITIALS_LENGTH - 1);
  state.initials = sanitizeInitials(state.initials + c);
  audio.play('click');
  renderSlots();
}

function backspace() {
  touchResults();
  state.initials = state.initials.slice(0, -1);
  renderSlots();
}

function saveAndContinue({ anonymous = false } = {}) {
  if (state.mode !== 'results' || !state.result) return;
  let initials = anonymous ? '' : sanitizeInitials(state.initials);
  if (initials && isBlocked(initials)) {
    $('#initialsWarn').textContent = t('results.initialsWarning');
    state.initials = '';
    renderSlots();
    return;
  }
  initials = initials || ANONYMOUS;
  const { record } = state.result;
  board.setInitials(record.id, initials);
  channel.post({ type: 'initials', id: record.id, initials });
  state.highlightId = record.id;
  setTimeout(() => {
    if (state.highlightId === record.id) {
      state.highlightId = null;
      if (state.mode === 'attract') renderAttract();
    }
  }, 12000);
  showAttract();
}

function resultsTimer(dt) {
  state.resultsAge += dt;
  const target = state.result.summary.altitude;
  const k = Math.min(1, state.resultsAge / 1.2);
  $('#resAltitude').textContent = fmt(target * (1 - Math.pow(1 - k, 3)));
  state.resultsLeft -= dt;
  $('#autoReturn').textContent = t('results.nextFlyer', { seconds: Math.max(0, Math.ceil(state.resultsLeft)) });
  if (state.resultsLeft <= 0) {
    // Nobody is touching the screen: keep what was typed (if it is allowed) and move on.
    const typed = sanitizeInitials(state.initials);
    if (typed && isBlocked(typed)) state.initials = '';
    saveAndContinue();
  }
}

function buildKeys() {
  const keys = $('#keys');
  for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = c;
    b.addEventListener('click', () => addChar(c));
    keys.append(b);
  }
  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'wide';
  del.textContent = '⌫';
  del.dataset.i18nAriaLabel = 'results.deleteLetter';
  del.setAttribute('aria-label', t(del.dataset.i18nAriaLabel));
  del.addEventListener('click', backspace);
  keys.append(del);
  $('#saveBtn').addEventListener('click', () => saveAndContinue());
  $('#skipBtn').addEventListener('click', () => saveAndContinue({ anonymous: true }));
  $('#results').addEventListener('pointerdown', touchResults);
}

// ---------------------------------------------------------------------------
// Operator panel
// ---------------------------------------------------------------------------
const operatorOpen = () => !$('#operator').classList.contains('hidden');

function openOperator() {
  if (operatorOpen()) return;
  state.paused = true;
  audio.setHum(false);
  show('#operator');
  const locked = Boolean(settings.operatorPin);
  $('#opPinGate').classList.toggle('hidden', !locked);
  $('#opBody').classList.toggle('hidden', locked);
  $('#opPinWarn').textContent = '';
  if (locked) {
    $('#opPinEntry').value = '';
    $('#opPinEntry').focus();
  } else {
    fillOperator();
  }
}

function closeOperator() {
  hide('#operator');
  state.paused = false;
}

function fillOperator() {
  $('#opVersion').textContent = `Updraft v${APP_VERSION}`;
  $('#opEvent').value = settings.eventName;
  $('#opRound').replaceChildren(...ROUND_OPTIONS.map((s) => new Option(`${s} seconds`, String(s), false, s === settings.roundSeconds)));
  $('#opDifficulty').replaceChildren(...Object.entries(DIFFICULTIES).map(([k, d]) => new Option(d.label, k, false, k === settings.difficulty)));
  $('#opLanguage').replaceChildren(...Object.entries(LANGUAGES).map(([code, name]) => new Option(name, code, false, code === settings.language)));
  $('#opRollover').replaceChildren(...Array.from({ length: 13 }, (_, hr) => new Option(`${String(hr).padStart(2, '0')}:00`, String(hr), false, hr === settings.dayRolloverHour)));
  $('#opIdle').value = settings.idleSeconds;
  $('#opPin').value = settings.operatorPin;
  $('#opSound').checked = settings.sound;
  $('#opReduced').checked = settings.reducedMotion;
  renderOperatorStats();
}

function renderOperatorStats() {
  const st = board.stats({ day: today(), mode: currentMode() });
  const cells = [
    [st.flights, `flights today (${modeLabel()})`],
    [st.lastHour, 'in the last hour'],
    [`${fmt(st.average)} m`, 'average altitude'],
    [`${fmt(st.best)} m`, 'best today'],
    [st.cloud9, 'reached Cloud 9'],
  ];
  $('#opStats').replaceChildren(
    ...cells.map(([v, label]) => {
      const d = document.createElement('div');
      const b = document.createElement('b');
      b.textContent = v;
      const s = document.createElement('span');
      s.textContent = label;
      d.append(b, s);
      return d;
    }),
  );
  $('#opErrors').textContent = state.errors.length ? `Recovered from ${state.errors.length} error(s). Last: ${state.errors[state.errors.length - 1]}` : '';
}

function applyOperatorChanges() {
  const before = currentMode();
  const beforeLanguage = settings.language;
  settings = saveSettings({
    ...settings,
    eventName: $('#opEvent').value.trim(),
    roundSeconds: Number($('#opRound').value),
    difficulty: $('#opDifficulty').value,
    language: $('#opLanguage').value,
    dayRolloverHour: Number($('#opRollover').value),
    idleSeconds: Number($('#opIdle').value),
    operatorPin: $('#opPin').value,
    sound: $('#opSound').checked,
    reducedMotion: $('#opReduced').checked,
  });
  setLanguage(settings.language);
  const languageChanged = beforeLanguage !== settings.language;
  if (languageChanged) {
    applyTranslations();
    if ($('#initialsWarn').textContent) $('#initialsWarn').textContent = t('results.initialsWarning');
  }
  audio.setEnabled(settings.sound);
  renderer.setReducedMotion(settings.reducedMotion || prefersReduced);
  renderOperatorStats();
  if (state.mode === 'attract') {
    renderAttract();
    if (before !== currentMode()) startDemo();
  } else if (state.mode === 'results' && languageChanged) renderResultsContent();
  channel.post({ type: 'settings', mode: currentMode(), event: settings.eventName });
}

function download(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

async function openCrowdScreen() {
  const url = new URL('leaderboard.html', location.href).href;
  // On Chromium with two monitors, put the crowd screen straight onto the other one.
  if ('getScreenDetails' in window) {
    try {
      const details = await window.getScreenDetails();
      const other = details.screens.find((s) => s !== details.currentScreen);
      if (other) {
        window.open(url, 'updraft-crowd', `left=${other.availLeft},top=${other.availTop},width=${other.availWidth},height=${other.availHeight}`);
        return;
      }
    } catch {
      /* permission refused: fall back to a normal window */
    }
  }
  window.open(url, 'updraft-crowd', 'width=1280,height=720');
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen?.();
  else document.documentElement.requestFullscreen?.().catch(() => {});
}

function buildOperator() {
  $('#opForm').addEventListener('submit', (e) => {
    e.preventDefault();
    closeOperator();
  });
  $('#opForm').addEventListener('change', (e) => {
    if (e.target.id !== 'opPinEntry') applyOperatorChanges();
  });
  $('#opEvent').addEventListener('input', applyOperatorChanges);
  $('#opPinOk').addEventListener('click', () => {
    if ($('#opPinEntry').value === settings.operatorPin) {
      hide('#opPinGate');
      show('#opBody');
      fillOperator();
    } else {
      $('#opPinWarn').textContent = 'Wrong PIN';
    }
  });
  $('#opPinEntry').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      $('#opPinOk').click();
    }
  });
  $('#opCrowd').addEventListener('click', openCrowdScreen);
  $('#opFullscreen').addEventListener('click', toggleFullscreen);
  $('#opExportToday').addEventListener('click', () => download(`updraft-${today()}.csv`, board.exportCsv({ day: today() })));
  $('#opExportAll').addEventListener('click', () => download(`updraft-all-${today()}.csv`, board.exportCsv()));
  $('#opReset').addEventListener('click', () => {
    const n = board.stats({ day: today(), mode: currentMode() }).flights;
    if (!n) return;
    if (!confirm(`Delete all ${n} flights on today's board (${modeLabel()})? Export a CSV first if you need them. This cannot be undone.`)) return;
    board.resetDay({ day: today(), mode: currentMode() });
    renderOperatorStats();
    renderAttract();
    channel.post({ type: 'board-changed' });
  });

  // Touch kiosks have no keyboard: five quick taps in the top-left corner open the panel.
  let taps = [];
  $('#hotspot').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const now = performance.now();
    taps = taps.filter((t) => now - t < 3000).concat(now);
    if (taps.length >= 5) {
      taps = [];
      openOperator();
    }
  });
}

// ---------------------------------------------------------------------------
// Input, kiosk hardening and recovery
// ---------------------------------------------------------------------------
let wakeLock = null;
async function keepScreenAwake() {
  try {
    if ('wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => (wakeLock = null));
    }
  } catch {
    /* not supported or not allowed: the OS power settings will have to do */
  }
}

function userGesture() {
  state.hadGesture = true;
  audio.unlock();
  keepScreenAwake();
}

function pointerKind(e) {
  return e.pointerType === 'touch' || e.pointerType === 'pen' ? 'touch' : 'mouse';
}

function bindInput() {
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    userGesture();
    const kind = pointerKind(e);
    Object.assign(state.pointer, { x: e.clientX, y: e.clientY, seen: true, kind });
    if (state.mode === 'play' && !state.autopilot && !state.paused) state.run.pointerDown(e.clientX, e.clientY, kind);
  });
  canvas.addEventListener('pointermove', (e) => {
    const kind = pointerKind(e);
    Object.assign(state.pointer, { x: e.clientX, y: e.clientY, seen: true, kind });
    if (state.mode === 'play' && !state.autopilot) state.run.pointerMove(e.clientX, e.clientY, kind);
  });
  canvas.addEventListener('pointerup', (e) => {
    if (pointerKind(e) === 'touch') state.run?.pointerRelease();
  });
  canvas.addEventListener('pointerleave', () => {
    state.pointer.seen = false;
    if (!state.autopilot) state.run?.pointerRelease();
  });
  $('#attract').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    userGesture();
    startRun();
  });

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'o') {
      e.preventDefault();
      openOperator();
      return;
    }
    if (operatorOpen()) {
      if (e.key === 'Escape') closeOperator();
      return;
    }
    if (state.mode === 'results') {
      if (/^[a-z0-9]$/i.test(e.key) && !e.ctrlKey && !e.altKey && !e.metaKey) addChar(e.key);
      else if (e.key === 'Backspace') backspace();
      else if (e.key === 'Enter') saveAndContinue();
      return;
    }
    if (e.key === 'f' || e.key === 'F') toggleFullscreen();
    if (e.key === 'm' || e.key === 'M') {
      settings = saveSettings({ ...settings, sound: !settings.sound });
      audio.setEnabled(settings.sound);
    }
    if (state.mode === 'attract' && (e.key === ' ' || e.key === 'Enter')) {
      e.preventDefault();
      userGesture();
      startRun();
    }
  });

  // Kiosk hardening: no context menu, no accidental drag, no pinch zoom.
  window.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('dragstart', (e) => e.preventDefault());
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state.hadGesture) keepScreenAwake();
  });
  window.addEventListener('resize', onResize);

  // Another window (e.g. a second game station or the crowd screen) changed the board or settings.
  window.addEventListener('storage', (e) => {
    if (e.key === RUNS_KEY) {
      board.invalidate();
      if (state.mode === 'attract') renderAttract();
    } else if (e.key === SETTINGS_KEY) {
      settings = loadSettings();
      setLanguage(settings.language);
      applyTranslations();
      audio.setEnabled(settings.sound);
      if (state.mode === 'attract') renderAttract();
      else if (state.mode === 'results') {
        renderResultsContent();
        if ($('#initialsWarn').textContent) $('#initialsWarn').textContent = t('results.initialsWarning');
      }
    }
  });
}

function onResize() {
  const { w, h } = renderer.resize();
  state.run?.resize(w, h);
  state.demo?.resize(w, h);
}

/** Keep a short, de-duplicated error log for the operator panel. */
function noteError(err) {
  const message = err?.message || String(err);
  if (state.lastError === message) return false;
  state.lastError = message;
  state.errors.push(`${new Date().toLocaleTimeString()} ${message}`);
  if (state.errors.length > 20) state.errors.shift();
  console.error(err);
  return true;
}

/** Never leave a fan staring at a frozen screen: log it and go back to attract mode. */
function recover(err) {
  noteError(err);
  try {
    closeOperator();
    showAttract();
  } catch {
    /* last resort below */
  }
}

window.addEventListener('error', (e) => recover(e.error || e.message));
window.addEventListener('unhandledrejection', (e) => recover(e.reason));

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------
let last = performance.now();
function frame(now) {
  const started = performance.now();
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  try {
    if (!state.paused) {
      const scaled = dt * state.timeScale;
      const steps = Math.max(1, Math.ceil(scaled / (1 / 60)));
      for (let i = 0; i < steps; i++) step(scaled / steps);
      if (state.mode === 'play' && state.run) liveUpdates(dt);
      if (state.mode === 'results') resultsTimer(dt * state.timeScale);
    }
  } catch (err) {
    recover(err); // game logic failed: reset to a clean attract screen
  }
  try {
    const cursor = state.mode === 'attract' ? state.demoBot?.cursor : state.mode === 'play' ? (state.autopilot ? state.autopilot.cursor : state.pointer.seen && state.pointer.kind === 'mouse' ? state.pointer : null) : null;
    renderer.draw({
      run: state.mode === 'attract' ? state.demo : state.mode === 'play' ? state.run : null,
      dt,
      hud: state.mode === 'play',
      cursor,
      cursorAlpha: state.mode === 'attract' ? 0.5 : 1,
    });
  } catch (err) {
    noteError(err); // a drawing glitch costs one frame, never a fan's flight
  }
  state.work[state.workCount++ % state.work.length] = performance.now() - started;
  requestAnimationFrame(frame);
}

function workStats() {
  const n = Math.min(state.workCount, state.work.length);
  const xs = Array.from(state.work.slice(0, n)).sort((a, b) => a - b);
  const q = (p) => (xs.length ? xs[Math.min(xs.length - 1, Math.floor(p * xs.length))] : 0);
  return { frames: state.workCount, p50: q(0.5), p95: q(0.95), p99: q(0.99), max: xs[xs.length - 1] ?? 0 };
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
buildKeys();
buildOperator();
bindInput();
applyTranslations();
onResize();
showAttract();
requestAnimationFrame(frame);

// Offline support: cache the app once, then it runs with no network at all.
const isLocalDev = ['localhost', '127.0.0.1'].includes(location.hostname) && !params.has('sw');
if ('serviceWorker' in navigator && location.protocol.startsWith('http') && !testMode && !isLocalDev) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

// Hooks for the automated soak test and screenshots (only with ?test in the URL).
if (testMode) {
  // Demo recordings: ?test&autopilot=pro lets the built-in bot fly every run you start.
  const pilot = params.get('autopilot');
  if (pilot && Object.hasOwn(PROFILES, pilot)) state.autopilotProfile = pilot;
  window.__updraft = {
    get mode() {
      return state.mode;
    },
    get view() {
      return state.run ? state.run.view : null;
    },
    get result() {
      return state.result;
    },
    get errors() {
      return state.errors.slice();
    },
    startRun,
    setAutopilot: (profile) => (state.autopilotProfile = profile),
    setTimeScale: (x) => (state.timeScale = x),
    typeInitials: (s) => [...s].forEach(addChar),
    save: () => saveAndContinue(),
    openOperator,
    closeOperator,
    workStats,
    resetWork: () => (state.workCount = 0),
    board,
  };
}
