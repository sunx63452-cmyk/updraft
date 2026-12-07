// Sound effects synthesised with the Web Audio API: no audio files, no
// licensing questions, and nothing to download at the booth.

export function createAudio() {
  let ctx = null;
  let master = null;
  let enabled = true;
  let hum = null;

  function unlock() {
    if (!ctx) {
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.45;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
  }

  function tone({ freq, type = 'sine', dur = 0.12, vol = 0.3, slide = 0, delay = 0, attack = 0.005 }) {
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function whoosh({ dur = 0.45, vol = 0.18, from = 400, to = 2400 } = {}) {
    const len = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(from, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(to, ctx.currentTime + dur);
    const gain = ctx.createGain();
    gain.gain.value = vol;
    src.connect(filter).connect(gain).connect(master);
    src.start();
  }

  const semitone = (n) => Math.pow(2, n / 12);

  const sounds = {
    hit: ({ streak = 0, kind }) => {
      const base = kind === 'storm' ? 440 : 523.25;
      tone({ freq: base * semitone(Math.min(streak, 12)), type: 'triangle', dur: 0.11, vol: 0.28 });
      tone({ freq: base * 2 * semitone(Math.min(streak, 12)), type: 'sine', dur: 0.08, vol: 0.1, delay: 0.02 });
    },
    miss: () => tone({ freq: 190, type: 'sine', dur: 0.14, vol: 0.22, slide: -80 }),
    friendly: () => {
      tone({ freq: 120, type: 'sawtooth', dur: 0.28, vol: 0.18, slide: -40 });
      tone({ freq: 90, type: 'square', dur: 0.24, vol: 0.08, delay: 0.03 });
    },
    spared: () => tone({ freq: 880, type: 'sine', dur: 0.09, vol: 0.08 }),
    count: ({ n }) => tone({ freq: n > 0 ? 660 : 990, type: 'square', dur: 0.09, vol: 0.12 }),
    go: () => {
      tone({ freq: 784, type: 'square', dur: 0.12, vol: 0.12 });
      tone({ freq: 1175, type: 'triangle', dur: 0.2, vol: 0.14, delay: 0.06 });
    },
    phase: () => whoosh(),
    cloud: ({ level }) => {
      const notes = level >= 9 ? [0, 4, 7, 12, 16, 19, 24] : [0, 4, 7, 12];
      notes.forEach((n, i) => tone({ freq: 523.25 * semitone(n + Math.min(level, 9)), type: 'triangle', dur: 0.16, vol: 0.13, delay: i * 0.06 }));
    },
    done: () => {
      whoosh({ dur: 0.7, from: 2400, to: 300, vol: 0.14 });
      [0, 7, 12].forEach((n, i) => tone({ freq: 392 * semitone(n), type: 'triangle', dur: 0.3, vol: 0.14, delay: 0.15 + i * 0.1 }));
    },
    click: () => tone({ freq: 700, type: 'sine', dur: 0.05, vol: 0.08 }),
  };

  return {
    unlock,
    get enabled() {
      return enabled;
    },
    setEnabled(v) {
      enabled = Boolean(v);
      if (!enabled) this.setHum(false);
    },
    play(name, opts = {}) {
      if (!enabled || !ctx || ctx.state !== 'running') return;
      try {
        sounds[name]?.(opts);
      } catch {
        /* audio must never break the game */
      }
    },
    /** Soft continuous tone while the sight is locked on the Track core. */
    setHum(on, intensity = 0) {
      if (!ctx) return;
      if (on && enabled && !hum) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = 330;
        gain.gain.value = 0.0001;
        gain.gain.exponentialRampToValueAtTime(0.06, ctx.currentTime + 0.05);
        osc.connect(gain).connect(master);
        osc.start();
        hum = { osc, gain };
      }
      if (hum && on) hum.osc.frequency.setTargetAtTime(330 + 220 * intensity, ctx.currentTime, 0.05);
      if (hum && !on) {
        const { osc, gain } = hum;
        gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.03);
        osc.stop(ctx.currentTime + 0.2);
        hum = null;
      }
    },
  };
}
