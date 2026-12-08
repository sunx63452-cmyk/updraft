// Canvas renderer: sky, parallax clouds, targets, effects and HUD.
// It only reads the run's view and never changes game state. All art is drawn
// in code, so the game ships with no third-party assets.
import { PHASES } from './game.js';
import { cloudName } from './scoring.js';
import { TUNING } from './config.js';
import { createRng } from './rng.js';
import { t } from './i18n.js';

export const FONT = '"Bahnschrift", "Segoe UI", "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", system-ui, -apple-system, sans-serif';

const SKY = [
  { alt: 0, top: [104, 176, 255], bottom: [255, 214, 179] },
  { alt: 2500, top: [52, 120, 232], bottom: [150, 200, 255] },
  { alt: 5500, top: [28, 54, 150], bottom: [86, 132, 228] },
  { alt: 8500, top: [12, 16, 62], bottom: [66, 46, 150] },
  { alt: 11000, top: [5, 6, 28], bottom: [38, 20, 84] },
];

const COLORS = {
  orb: '#22d3ff',
  storm: '#ff5a36',
  ally: '#4aa8ff',
  good: '#7dffb0',
  bad: '#ff6b6b',
  gold: '#ffd36b',
  white: '#ffffff',
};

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const ramp = (v, a, b) => clamp((v - a) / (b - a), 0, 1);
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
// Clamped: at t = 0 the formula is 0 in theory but -2e-16 in floating point,
// and a negative radius makes canvas gradients throw.
const easeOutBack = (t) => Math.max(0, 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2));
const fmt = (n) => Math.round(n).toLocaleString('en-US');

function skyAt(alt) {
  for (let i = 0; i < SKY.length - 1; i++) {
    const a = SKY[i];
    const b = SKY[i + 1];
    if (alt <= b.alt) {
      const t = ramp(alt, a.alt, b.alt);
      return { top: mix(a.top, b.top, t), bottom: mix(a.bottom, b.bottom, t) };
    }
  }
  const last = SKY[SKY.length - 1];
  return { top: last.top, bottom: last.bottom };
}

function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** Soft, puffy cloud sprites drawn once at start-up. */
function makeCloudSprites(rng, count = 5) {
  const sprites = [];
  for (let s = 0; s < count; s++) {
    const W = 360;
    const H = 170;
    const c = makeCanvas(W, H);
    const g = c.getContext('2d');
    const puffs = 7 + Math.floor(rng.next() * 5);
    for (let i = 0; i < puffs; i++) {
      const x = W * (0.18 + 0.64 * (i / (puffs - 1))) + rng.range(-18, 18);
      const y = H * 0.62 - Math.sin((i / (puffs - 1)) * Math.PI) * H * rng.range(0.18, 0.3);
      const r = H * rng.range(0.22, 0.34);
      const grad = g.createRadialGradient(x, y - r * 0.2, r * 0.1, x, y, r);
      grad.addColorStop(0, 'rgba(255,255,255,0.95)');
      grad.addColorStop(0.6, 'rgba(255,255,255,0.75)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    sprites.push({ canvas: c, w: W, h: H });
  }
  return sprites;
}

function createPool(size, make) {
  const items = Array.from({ length: size }, make);
  let cursor = 0;
  return {
    items,
    /** Reuse the next slot (overwrites the oldest when full): no allocations while playing. */
    take() {
      const item = items[cursor];
      cursor = (cursor + 1) % size;
      item.life = 0;
      return item;
    },
    clear() {
      for (const it of items) it.life = 0;
    },
  };
}

export function createRenderer(canvas, { reducedMotion = false } = {}) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const rng = createRng(9);
  const sprites = makeCloudSprites(rng);
  const layers = [
    { factor: 0.05, alpha: 0.28, scale: 0.45, count: 9, drift: 4 },
    { factor: 0.16, alpha: 0.45, scale: 0.75, count: 7, drift: 9 },
    { factor: 0.42, alpha: 0.7, scale: 1.25, count: 5, drift: 16 },
  ].map((l) => ({
    ...l,
    clouds: Array.from({ length: l.count }, () => ({
      x: rng.next(),
      y: rng.next(),
      s: rng.range(0.7, 1.3),
      sprite: Math.floor(rng.next() * sprites.length),
    })),
  }));
  const stars = Array.from({ length: 160 }, () => ({ x: rng.next(), y: rng.next(), s: rng.range(0.6, 1.8), p: rng.range(0, 6.28) }));
  const particles = createPool(420, () => ({ life: 0 }));
  const floaters = createPool(48, () => ({ life: 0 }));
  const trail = [];

  let w = 1;
  let h = 1;
  let dpr = 1;
  let time = 0;
  let camAlt = 0;
  let shownAlt = 0;
  let shake = 0;
  let flash = { a: 0, color: [255, 255, 255] };
  let banner = null; // { text, sub, color, age, life }
  let go = 0;
  let motion = !reducedMotion;

  function resize() {
    dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    w = Math.max(1, canvas.clientWidth);
    h = Math.max(1, canvas.clientHeight);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    return { w, h };
  }

  // ---------- Effects ----------
  function burst(x, y, color, count, speed, size = 3) {
    for (let i = 0; i < count; i++) {
      const p = particles.take();
      const a = rng.range(0, Math.PI * 2);
      const v = rng.range(0.35, 1) * speed;
      Object.assign(p, { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rng.range(0.35, 0.7), max: 0.7, size: rng.range(size * 0.6, size * 1.4), color });
    }
  }

  function floatText(x, y, text, color, size = 22) {
    const f = floaters.take();
    Object.assign(f, { x, y, text, color, size, life: 0.95, max: 0.95 });
  }

  function handleEvents(events) {
    for (const e of events) {
      switch (e.type) {
        case 'hit': {
          const color = e.kind === 'storm' ? COLORS.storm : COLORS.orb;
          burst(e.x, e.y, color, 20, e.r * 6);
          burst(e.x, e.y, COLORS.white, 8, e.r * 3, 2);
          floatText(e.x, e.y - e.r, `+${fmt(e.amount)} m`, COLORS.white, 24);
          break;
        }
        case 'miss':
          burst(e.x, e.y, 'rgba(255,255,255,0.7)', 6, 90, 2);
          if (e.amount < 0) floatText(e.x, e.y - 10, `${fmt(e.amount)} m`, COLORS.bad, 20);
          break;
        case 'friendly':
          burst(e.x, e.y, COLORS.ally, 16, e.r * 5);
          floatText(e.x, e.y - e.r, t('canvas.friendlyFire', { amount: fmt(e.amount) }), COLORS.bad, 24);
          flash = { a: 0.28, color: [255, 60, 60] };
          shake = 12;
          break;
        case 'spared':
          floatText(e.x, e.y, t('canvas.spared', { amount: fmt(e.amount) }), '#bfe6ff', 18);
          burst(e.x, e.y, '#bfe6ff', 6, 60, 2);
          break;
        case 'expire':
        case 'timeout':
          burst(e.x, e.y, 'rgba(255,255,255,0.45)', 8, 70, 2);
          break;
        case 'gain':
          floatText(e.x, e.y, `+${fmt(e.amount)} m`, COLORS.good, 22);
          break;
        case 'clear':
          for (const t of e.targets) burst(t.x, t.y, 'rgba(255,255,255,0.5)', 8, 80, 2);
          break;
        case 'cloud':
          banner = {
            text: cloudName(e.level).toUpperCase(),
            sub: e.level >= 9 ? t('canvas.cloud9Banner') : t('canvas.climbing'),
            color: e.level >= 9 ? COLORS.gold : COLORS.white,
            age: 0,
            life: e.level >= 9 ? 2.2 : 1.3,
          };
          flash = { a: e.level >= 9 ? 0.35 : 0.16, color: e.level >= 9 ? [255, 220, 120] : [255, 255, 255] };
          for (let i = 0; i < (e.level >= 9 ? 5 : 2); i++) burst(rng.range(w * 0.2, w * 0.8), h * 0.25, e.level >= 9 ? COLORS.gold : COLORS.white, 14, 260);
          break;
        case 'segment':
          if (e.kind === 'phase') go = 0.8;
          break;
        default:
          break;
      }
    }
  }

  // ---------- Background ----------
  function drawSky() {
    const sky = skyAt(camAlt);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, rgb(sky.top));
    g.addColorStop(1, rgb(sky.bottom));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    const starAlpha = ramp(camAlt, 5200, 9000);
    if (starAlpha > 0) {
      ctx.fillStyle = '#fff';
      for (const s of stars) {
        ctx.globalAlpha = starAlpha * (0.55 + 0.45 * Math.sin(time * 1.7 + s.p));
        const y = (s.y * h + camAlt * 0.01) % h;
        ctx.fillRect(s.x * w, y, s.s, s.s);
      }
      ctx.globalAlpha = 1;
    }

    // Rolling hills at take-off, sliding away as you climb.
    const groundY = h * 0.88 + camAlt * 0.6;
    if (groundY < h + 40) {
      for (let k = 0; k < 2; k++) {
        ctx.fillStyle = k === 0 ? 'rgba(46,92,140,0.55)' : 'rgba(28,62,104,0.75)';
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let x = 0; x <= w; x += 24) {
          const y = groundY + k * 26 + Math.sin(x * 0.004 + k * 2) * 22 + Math.sin(x * 0.011 + k) * 9;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fill();
      }
    }

    const thin = 1 - 0.55 * ramp(camAlt, 6000, 10500);
    const unit = Math.min(w, h) / 900;
    for (const layer of layers) {
      ctx.globalAlpha = layer.alpha * thin;
      for (const c of layer.clouds) {
        const sp = sprites[c.sprite];
        const sw = sp.w * layer.scale * c.s * unit;
        const sh = sp.h * layer.scale * c.s * unit;
        const spanX = w + sw;
        const spanY = h + sh * 2; // wraps fully off-screen, so clouds never pop
        const x = ((((c.x * spanX + time * layer.drift) % spanX) + spanX) % spanX) - sw;
        const y = ((c.y * spanY + camAlt * layer.factor) % spanY) - sh;
        ctx.drawImage(sp.canvas, x, y, sw, sh);
      }
    }
    ctx.globalAlpha = 1;
  }

  // ---------- Targets ----------
  function timerRing(x, y, r, left, color = 'rgba(255,255,255,0.85)') {
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(2, r * 0.08);
    ctx.beginPath();
    ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(left, 0, 1));
    ctx.stroke();
  }

  function glow(x, y, r, color, alpha) {
    if (!(r > 0)) return;
    const g = ctx.createRadialGradient(x, y, r * 0.3, x, y, r * 1.9);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = alpha;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  function drawOrb(t, clock) {
    const age = clock - t.born;
    const r = t.r * easeOutBack(clamp(age / 0.14, 0, 1));
    glow(t.x, t.y, r, COLORS.orb, 0.45);
    ctx.fillStyle = '#0b4f7a';
    ctx.beginPath();
    ctx.arc(t.x, t.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = COLORS.white;
    ctx.lineWidth = r * 0.16;
    ctx.beginPath();
    ctx.arc(t.x, t.y, r * 0.88, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = COLORS.orb;
    ctx.beginPath();
    ctx.arc(t.x, t.y, r * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = COLORS.white;
    ctx.beginPath();
    ctx.arc(t.x, t.y, r * 0.18, 0, Math.PI * 2);
    ctx.fill();
    const left = 1 - age / t.ttl;
    if (left < 0.5) timerRing(t.x, t.y, r * 1.22, left * 2, 'rgba(255,255,255,0.6)');
  }

  function drawCore(core, clock) {
    trail.push({ x: core.x, y: core.y });
    if (trail.length > 16) trail.shift();
    for (let i = 0; i < trail.length; i++) {
      ctx.globalAlpha = (i / trail.length) * 0.25;
      ctx.fillStyle = core.on ? COLORS.good : COLORS.orb;
      ctx.beginPath();
      ctx.arc(trail[i].x, trail[i].y, core.r * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    const color = core.on ? COLORS.good : COLORS.orb;
    glow(core.x, core.y, core.r, color, core.on ? 0.6 : 0.4);
    ctx.fillStyle = core.on ? 'rgba(20,90,60,0.55)' : 'rgba(10,60,100,0.55)';
    ctx.beginPath();
    ctx.arc(core.x, core.y, core.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(core.x, core.y);
    ctx.rotate(clock * 1.6);
    ctx.setLineDash([core.r * 0.42, core.r * 0.3]);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = core.r * 0.1;
    ctx.beginPath();
    ctx.arc(0, 0, core.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    ctx.setLineDash([]);
    ctx.strokeStyle = color;
    ctx.lineWidth = core.r * 0.2;
    ctx.beginPath();
    ctx.arc(core.x, core.y, core.r * 0.68, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.04, core.lock));
    ctx.stroke();
    ctx.fillStyle = COLORS.white;
    ctx.beginPath();
    ctx.arc(core.x, core.y, core.r * 0.14, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawStorm(t, clock) {
    const age = clock - t.born;
    const r = t.r * easeOutBack(clamp(age / 0.12, 0, 1));
    glow(t.x, t.y, r, COLORS.storm, 0.5);
    ctx.save();
    ctx.translate(t.x, t.y);
    ctx.rotate(t.spin + age * 1.4);
    const points = 9;
    ctx.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const rr = i % 2 === 0 ? r : r * 0.56;
      const a = (i / (points * 2)) * Math.PI * 2;
      ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
    const g = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
    g.addColorStop(0, '#ffd166');
    g.addColorStop(1, COLORS.storm);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = '#5a1300';
    ctx.lineWidth = Math.max(2, r * 0.06);
    ctx.stroke();
    ctx.restore();
    // Lightning bolt glyph
    ctx.fillStyle = '#3a0d00';
    ctx.beginPath();
    const s = r * 0.42;
    ctx.moveTo(t.x + s * 0.15, t.y - s);
    ctx.lineTo(t.x - s * 0.55, t.y + s * 0.15);
    ctx.lineTo(t.x - s * 0.02, t.y + s * 0.15);
    ctx.lineTo(t.x - s * 0.2, t.y + s);
    ctx.lineTo(t.x + s * 0.55, t.y - s * 0.2);
    ctx.lineTo(t.x + s * 0.02, t.y - s * 0.2);
    ctx.closePath();
    ctx.fill();
    timerRing(t.x, t.y, r * 1.28, 1 - age / t.ttl);
  }

  function drawAlly(t, clock) {
    const age = clock - t.born;
    const r = t.r * easeOutBack(clamp(age / 0.12, 0, 1));
    glow(t.x, t.y, r, COLORS.ally, 0.35);
    ctx.fillStyle = '#eef8ff';
    ctx.beginPath();
    ctx.arc(t.x, t.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = COLORS.ally;
    ctx.lineWidth = r * 0.14;
    ctx.stroke();
    // Friendly face: two eyes and a smile.
    ctx.fillStyle = '#1f6fc4';
    ctx.beginPath();
    ctx.arc(t.x - r * 0.3, t.y - r * 0.18, r * 0.1, 0, Math.PI * 2);
    ctx.arc(t.x + r * 0.3, t.y - r * 0.18, r * 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1f6fc4';
    ctx.lineWidth = r * 0.1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(t.x, t.y + r * 0.02, r * 0.38, Math.PI * 0.18, Math.PI * 0.82);
    ctx.stroke();
    ctx.lineCap = 'butt';
    timerRing(t.x, t.y, r * 1.28, 1 - age / t.ttl, 'rgba(180,220,255,0.8)');
  }

  function drawTargets(view, clock) {
    for (const t of view.targets) {
      if (t.kind === 'orb') drawOrb(t, clock);
      else if (t.kind === 'core') drawCore(t, clock);
      else if (t.kind === 'storm') drawStorm(t, clock);
      else drawAlly(t, clock);
    }
    if (!view.core) trail.length = 0;
  }

  // ---------- Effects layer ----------
  function drawEffects(dt) {
    for (const p of particles.items) {
      if (p.life <= 0) continue;
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.92;
      p.vy = p.vy * 0.92 + 30 * dt;
      ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const f of floaters.items) {
      if (f.life <= 0) continue;
      f.life -= dt;
      const k = 1 - f.life / f.max;
      ctx.globalAlpha = clamp(f.life / (f.max * 0.5), 0, 1);
      ctx.font = `700 ${f.size}px ${FONT}`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(0,10,40,0.45)';
      ctx.strokeText(f.text, f.x, f.y - k * 60);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y - k * 60);
    }
    ctx.globalAlpha = 1;
  }

  // ---------- HUD ----------
  function text(str, x, y, size, { color = COLORS.white, weight = 700, align = 'center', alpha = 1, spacing = 0 } = {}) {
    ctx.globalAlpha = alpha;
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`;
    ctx.lineWidth = Math.max(3, size * 0.12);
    ctx.strokeStyle = 'rgba(0,12,48,0.35)';
    ctx.strokeText(str, x, y);
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    ctx.globalAlpha = 1;
  }

  function pill(x, y, label, size) {
    ctx.font = `700 ${size}px ${FONT}`;
    const tw = ctx.measureText(label).width;
    const pw = tw + size * 1.6;
    const ph = size * 2;
    ctx.fillStyle = 'rgba(4,14,48,0.35)';
    ctx.beginPath();
    ctx.roundRect(x, y - ph / 2, pw, ph, ph / 2);
    ctx.fill();
    text(label, x + pw / 2, y + 1, size, { spacing: 1.5 });
  }

  function drawAltimeter(alt) {
    const x = Math.max(28, w * 0.035);
    const label = clamp(Math.min(w, h) * 0.018, 12, 22);
    const top = h * 0.2;
    const bottom = h * 0.86;
    const maxAlt = 10000;
    const yOf = (a) => bottom - (bottom - top) * clamp(a / maxAlt, 0, 1);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x, bottom);
    ctx.stroke();
    ctx.strokeStyle = COLORS.white;
    ctx.beginPath();
    ctx.moveTo(x, bottom);
    ctx.lineTo(x, yOf(alt));
    ctx.stroke();
    ctx.lineCap = 'butt';
    for (let lvl = 1; lvl <= 9; lvl++) {
      const y = yOf(lvl * TUNING.cloudStep);
      const reached = alt >= lvl * TUNING.cloudStep;
      const nine = lvl === 9;
      ctx.fillStyle = nine ? COLORS.gold : reached ? COLORS.white : 'rgba(255,255,255,0.45)';
      ctx.beginPath();
      ctx.arc(x, y, nine ? 7 : 4, 0, Math.PI * 2);
      ctx.fill();
      text(nine ? 'C9' : String(lvl), x + label * 1.3, y, nine ? label * 1.25 : label, { align: 'left', alpha: reached || nine ? 1 : 0.6, color: nine ? COLORS.gold : COLORS.white });
    }
    const my = yOf(alt);
    ctx.fillStyle = COLORS.white;
    ctx.beginPath();
    ctx.moveTo(x - 9, my);
    ctx.lineTo(x - 20, my - 8);
    ctx.lineTo(x - 20, my + 8);
    ctx.closePath();
    ctx.fill();
  }

  function drawHud(view) {
    const m = Math.min(w, h);
    const big = clamp(m * 0.07, 30, 84);
    text(`${fmt(shownAlt)} m`, w / 2, h * 0.075, big, { spacing: 1 });
    text(cloudName(view.cloud).toUpperCase(), w / 2, h * 0.075 + big * 0.72, big * 0.3, { color: view.cloud >= 9 ? COLORS.gold : 'rgba(255,255,255,0.85)', spacing: 4 });
    if (view.phaseId === 'flick' && view.segment === 'phase' && view.streak >= 3) {
      text(t('canvas.streak', { count: view.streak }), w / 2, h * 0.075 + big * 1.15, big * 0.28, { color: COLORS.gold, spacing: 2 });
    }
    const phase = PHASES[view.phase];
    pill(Math.max(16, w * 0.02), h * 0.06, `${view.phase + 1}/3  ${t(phase.label).toUpperCase()}`, clamp(m * 0.022, 13, 22));

    // Layer timer
    const rx = w - Math.max(48, w * 0.045);
    const ry = h * 0.075;
    const rr = clamp(m * 0.04, 24, 44);
    const seg = view.segment;
    const left = seg === 'phase' ? view.timeLeft / view.segDur : seg === 'countdown' || seg === 'transition' ? 1 : 0;
    ctx.fillStyle = 'rgba(4,14,48,0.35)';
    ctx.beginPath();
    ctx.arc(rx, ry, rr, 0, Math.PI * 2);
    ctx.fill();
    timerRing(rx, ry, rr - 4, left, view.timeLeft < 5 && seg === 'phase' ? COLORS.gold : COLORS.white);
    const secs = seg === 'phase' ? Math.ceil(view.timeLeft) : seg === 'countdown' || seg === 'transition' ? Math.round(view.roundSeconds / 3) : 0;
    text(String(secs), rx, ry + 1, rr * 0.8);

    drawAltimeter(shownAlt);
  }

  function drawCenterMessages(view) {
    const m = Math.min(w, h);
    const phase = PHASES[view.phase];
    if (view.segment === 'countdown' || view.segment === 'transition') {
      const t = view.segTime;
      const appear = clamp(t / 0.25, 0, 1);
      text(t(phase.title).toUpperCase(), w / 2, h * 0.38, clamp(m * 0.06, 28, 70), { alpha: appear, spacing: 3 });
      text(t(phase.hint), w / 2, h * 0.38 + clamp(m * 0.06, 28, 70) * 0.95, clamp(m * 0.028, 16, 30), { alpha: appear, weight: 600 });
      if (view.segment === 'countdown') {
        const n = Math.ceil(view.timeLeft);
        const frac = view.timeLeft - Math.floor(view.timeLeft);
        const s = 1 + 0.25 * frac;
        text(String(n), w / 2, h * 0.62, clamp(m * 0.16, 70, 190) * s, { alpha: 0.4 + 0.6 * frac });
      } else {
        drawPhaseLegend(view.phase, h * 0.62);
      }
    }
    if (go > 0 && view.segment === 'phase') {
      text(t('canvas.go'), w / 2, h * 0.5, clamp(m * 0.12, 50, 140) * (1 + (0.8 - go) * 0.4), { alpha: clamp(go / 0.5, 0, 1), color: COLORS.gold });
    }
    if (view.segment === 'phase' && view.segTime < 2.4) {
      text(t(phase.hint), w / 2, h * 0.95, clamp(m * 0.026, 15, 28), { alpha: clamp((2.4 - view.segTime) / 0.6, 0, 1), weight: 600 });
    }
    if (view.segment === 'landing' || view.segment === 'done') {
      text(t('canvas.time'), w / 2, h * 0.42, clamp(m * 0.1, 44, 120), { color: COLORS.gold, spacing: 4 });
      text(`${fmt(view.altitude)} m · ${cloudName(view.cloud)}`, w / 2, h * 0.54, clamp(m * 0.045, 22, 52));
    }
  }

  /** Little legend that teaches the Reflex layer without a tutorial. */
  function drawPhaseLegend(phaseIndex, y) {
    if (phaseIndex !== 2) return;
    const r = Math.min(w, h) * 0.04;
    const fake = (kind, x) => ({ kind, x, y, r, born: -10, ttl: 1e9, spin: 0 });
    drawStorm(fake('storm', w / 2 - r * 3.2), 0);
    drawAlly(fake('ally', w / 2 + r * 3.2), 0);
    text(t('canvas.hit'), w / 2 - r * 3.2, y + r * 1.9, r * 0.6, { color: '#ffd166' });
    text(t('canvas.spare'), w / 2 + r * 3.2, y + r * 1.9, r * 0.6, { color: '#bfe6ff' });
  }

  function drawBanner(dt) {
    if (!banner) return;
    banner.age += dt;
    const k = banner.age / banner.life;
    if (k >= 1) {
      banner = null;
      return;
    }
    const m = Math.min(w, h);
    const alpha = k < 0.15 ? k / 0.15 : k > 0.75 ? (1 - k) / 0.25 : 1;
    const y = h * 0.24 - (motion ? k * 20 : 0);
    text(banner.text, w / 2, y, clamp(m * 0.07, 30, 80), { color: banner.color, alpha, spacing: 6 });
    text(banner.sub, w / 2, y + clamp(m * 0.05, 22, 56), clamp(m * 0.024, 14, 26), { alpha: alpha * 0.9, weight: 600 });
  }

  function drawCrosshair(x, y, alpha = 1) {
    const s = 14;
    const gap = 5;
    ctx.globalAlpha = alpha;
    for (const [color, width] of [
      ['rgba(0,0,0,0.55)', 5],
      [COLORS.white, 2.2],
    ]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x - s, y);
      ctx.lineTo(x - gap, y);
      ctx.moveTo(x + gap, y);
      ctx.lineTo(x + s, y);
      ctx.moveTo(x, y - s);
      ctx.lineTo(x, y - gap);
      ctx.moveTo(x, y + gap);
      ctx.lineTo(x, y + s);
      ctx.stroke();
    }
    ctx.fillStyle = COLORS.white;
    ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
    ctx.globalAlpha = 1;
  }

  /**
   * @param {object} f
   * @param {object|null} f.run   the run to draw (real or demo), or null for sky only
   * @param {number} f.dt         real seconds since the last frame
   * @param {boolean} f.hud       draw the HUD (off in attract mode)
   * @param {{x:number,y:number}|null} f.cursor crosshair position, or null
   * @param {number} f.cursorAlpha
   */
  function draw({ run, dt, hud = true, cursor = null, cursorAlpha = 1 }) {
    time += dt;
    const view = run ? run.view : null;
    const targetAlt = view ? view.altitude : camAlt;
    camAlt += (targetAlt - camAlt) * (1 - Math.exp(-dt * 2.5));
    shownAlt += ((view ? view.altitude : 0) - shownAlt) * (1 - Math.exp(-dt * 10));
    go = Math.max(0, go - dt);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (motion && shake > 0.2) {
      ctx.translate(rng.range(-shake, shake), rng.range(-shake, shake));
      shake *= Math.exp(-dt * 14);
    } else {
      shake = 0;
    }
    drawSky();
    if (view) drawTargets(view, run.clock);
    drawEffects(dt);
    if (view && hud) {
      drawHud(view);
      drawCenterMessages(view);
    }
    drawBanner(dt);
    if (cursor) drawCrosshair(cursor.x, cursor.y, cursorAlpha);
    if (flash.a > 0.01) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = rgb(flash.color, flash.a);
      ctx.fillRect(0, 0, w, h);
      flash.a *= Math.exp(-dt * 6);
    }
  }

  return {
    resize,
    size: () => ({ w, h }),
    draw,
    handleEvents,
    /** Fresh effects for a new flight (keeps the sky where it is). */
    reset() {
      particles.clear();
      floaters.clear();
      trail.length = 0;
      banner = null;
      flash.a = 0;
      shake = 0;
      shownAlt = 0;
    },
    setReducedMotion(v) {
      motion = !v;
    },
  };
}
