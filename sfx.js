// Sound effects: a built-in library (made inside the app, no downloads) and "My sounds"
// (files you upload once; they are saved on the phone in IndexedDB).

const SR = 44100;

/* ---------------------------------------------------------------- tiny synth toolkit */
function noiseBuffer(ctx, dur) {
  const b = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
  const d = b.getChannelData(0);
  let s = 123456789;
  for (let i = 0; i < d.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; d[i] = (s / 4294967296) * 2 - 1; }
  return b;
}
const EPS = 0.0001;
function gainEnv(ctx, pts) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(Math.max(EPS, pts[0][1]), pts[0][0]);
  for (let i = 1; i < pts.length; i++) g.gain.exponentialRampToValueAtTime(Math.max(EPS, pts[i][1]), pts[i][0]);
  return g;
}
function freqRamp(param, pts) {
  param.setValueAtTime(pts[0][1], pts[0][0]);
  for (let i = 1; i < pts.length; i++) param.exponentialRampToValueAtTime(pts[i][1], pts[i][0]);
}
// a tone: type, [[time,freq]...], [[time,gain]...]
function tone(ctx, type, fpts, gpts, filter) {
  const o = ctx.createOscillator(); o.type = type; freqRamp(o.frequency, fpts);
  const g = gainEnv(ctx, gpts);
  let node = o;
  if (filter) { const f = ctx.createBiquadFilter(); f.type = filter.type; f.frequency.value = filter.f; f.Q.value = filter.q || 1; o.connect(f); node = f; }
  node.connect(g); g.connect(ctx.destination);
  o.start(fpts[0][0]); o.stop(gpts[gpts.length - 1][0] + 0.05);
}
// noise burst through a filter whose frequency can sweep
function noise(ctx, t0, dur, ftype, fpts, q, gpts) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuffer(ctx, dur + 0.1);
  const f = ctx.createBiquadFilter(); f.type = ftype; f.Q.value = q; freqRamp(f.frequency, fpts.map(([t, v]) => [t0 + t, v]));
  const g = gainEnv(ctx, gpts.map(([t, v]) => [t0 + t, v]));
  s.connect(f); f.connect(g); g.connect(ctx.destination);
  s.start(t0); s.stop(t0 + dur + 0.05);
}
const click = (ctx, t, f, gain, len = 0.012, q = 1.5) => noise(ctx, t, len, 'bandpass', [[0, f], [len, f]], q, [[0, EPS], [0.0015, gain], [len, EPS]]);

/* ---------------------------------------------------------------- built-in library */
export const CATEGORIES = ['Pops & clicks', 'Whooshes', 'Suspense & hits', 'Everyday', 'Fun'];

export const BUILTIN = [
  { id: 'pop', cat: 'Pops & clicks', name: 'Pop', len: 0.3, build(c) {
    tone(c, 'sine', [[0, 950], [0.07, 170]], [[0, EPS], [0.002, 0.9], [0.14, EPS]]);
    click(c, 0, 3500, 0.5, 0.01, 0.8);
  } },
  { id: 'bubble', cat: 'Pops & clicks', name: 'Bubble pop', len: 0.35, build(c) {
    tone(c, 'sine', [[0, 400], [0.05, 1400], [0.12, 900]], [[0, EPS], [0.01, 0.7], [0.18, EPS]]);
  } },
  { id: 'mouse', cat: 'Everyday', name: 'Mouse click', len: 0.25, build(c) {
    click(c, 0, 2400, 0.9, 0.012, 2); click(c, 0.075, 1700, 0.7, 0.012, 2);
  } },
  { id: 'typing', cat: 'Everyday', name: 'Keyboard typing', len: 1.5, build(c) {
    [0, 0.11, 0.19, 0.33, 0.41, 0.52, 0.66, 0.74, 0.9, 1.0, 1.12, 1.25].forEach((t, i) => {
      click(c, t, 2200 + (i % 4) * 500, 0.7 + (i % 3) * 0.1, 0.018, 1.2);
      tone(c, 'sine', [[t, 180 + (i % 3) * 30], [t + 0.03, 90]], [[t, EPS], [t + 0.002, 0.35], [t + 0.04, EPS]]);
    });
  } },
  { id: 'shutter', cat: 'Everyday', name: 'Camera shutter', len: 0.5, build(c) {
    click(c, 0, 3200, 0.9, 0.02, 1.5);
    noise(c, 0.02, 0.05, 'bandpass', [[0, 1200], [0.05, 900]], 1, [[0, EPS], [0.004, 0.35], [0.05, EPS]]);
    click(c, 0.11, 1500, 1, 0.03, 1);
    tone(c, 'sine', [[0.11, 420], [0.17, 190]], [[0.11, EPS], [0.114, 0.4], [0.2, EPS]]);
  } },
  { id: 'page', cat: 'Everyday', name: 'Page flip', len: 0.6, build(c) {
    noise(c, 0, 0.35, 'bandpass', [[0, 1500], [0.3, 5500]], 0.9, [[0, EPS], [0.04, 0.7], [0.14, 0.3], [0.2, 0.55], [0.34, EPS]]);
    [0.01, 0.06, 0.11, 0.17, 0.23].forEach((t, i) => click(c, t, 3500 + i * 300, 0.4, 0.02, 0.7));
  } },
  { id: 'swoosh', cat: 'Whooshes', name: 'Swoosh', len: 0.8, build(c) {
    noise(c, 0, 0.7, 'bandpass', [[0, 350], [0.5, 4200]], 1.1, [[0, EPS], [0.22, 0.9], [0.45, 0.7], [0.7, EPS]]);
  } },
  { id: 'swoosh_back', cat: 'Whooshes', name: 'Swoosh (back)', len: 0.8, build(c) {
    noise(c, 0, 0.7, 'bandpass', [[0, 4200], [0.55, 350]], 1.1, [[0, EPS], [0.3, 0.9], [0.5, 0.7], [0.7, EPS]]);
  } },
  { id: 'whoosh_hit', cat: 'Whooshes', name: 'Whoosh + hit', len: 1.4, build(c) {
    noise(c, 0, 0.6, 'bandpass', [[0, 300], [0.55, 5000]], 1.2, [[0, EPS], [0.45, 0.9], [0.6, EPS]]);
    tone(c, 'sine', [[0.58, 130], [1.1, 38]], [[0.58, EPS], [0.6, 1], [1.3, EPS]]);
    noise(c, 0.58, 0.3, 'lowpass', [[0, 600], [0.3, 100]], 0.7, [[0, EPS], [0.003, 0.7], [0.3, EPS]]);
  } },
  { id: 'riser', cat: 'Suspense & hits', name: 'Suspense riser', len: 3, build(c) {
    tone(c, 'sawtooth', [[0, 70], [2.8, 700]], [[0, EPS], [0.4, 0.12], [2.8, 0.45], [2.95, EPS]], { type: 'lowpass', f: 1800, q: 1 });
    noise(c, 0, 2.9, 'bandpass', [[0, 250], [2.8, 7000]], 1.4, [[0, EPS], [1.2, 0.12], [2.8, 0.6], [2.95, EPS]]);
  } },
  { id: 'heartbeat', cat: 'Suspense & hits', name: 'Heartbeat', len: 1.9, build(c) {
    [0, 0.2, 0.85, 1.05].forEach((t, i) => tone(c, 'sine', [[t, i % 2 ? 55 : 70], [t + 0.15, 38]], [[t, EPS], [t + 0.01, 1], [t + 0.22, EPS]]));
  } },
  { id: 'boom', cat: 'Suspense & hits', name: 'Boom', len: 1.5, build(c) {
    tone(c, 'sine', [[0, 125], [0.7, 34]], [[0, EPS], [0.004, 1], [1.4, EPS]]);
    noise(c, 0, 0.5, 'lowpass', [[0, 800], [0.4, 90]], 0.8, [[0, EPS], [0.004, 0.8], [0.45, EPS]]);
  } },
  { id: 'scratch', cat: 'Suspense & hits', name: 'Record scratch', len: 0.8, build(c) {
    tone(c, 'sawtooth', [[0, 500], [0.12, 1500], [0.2, 400], [0.45, 90]], [[0, EPS], [0.01, 0.55], [0.3, 0.45], [0.5, EPS]], { type: 'bandpass', f: 1400, q: 1.6 });
    noise(c, 0, 0.5, 'bandpass', [[0, 2500], [0.45, 600]], 1.2, [[0, EPS], [0.02, 0.25], [0.5, EPS]]);
  } },
  { id: 'ding', cat: 'Pops & clicks', name: 'Ding', len: 1.4, build(c) {
    tone(c, 'sine', [[0, 1318.5], [1.3, 1318.5]], [[0, EPS], [0.003, 0.7], [1.3, EPS]]);
    tone(c, 'sine', [[0, 2637], [1.3, 2637]], [[0, EPS], [0.003, 0.25], [0.6, EPS]]);
  } },
  { id: 'notify', cat: 'Pops & clicks', name: 'Notification', len: 0.7, build(c) {
    tone(c, 'sine', [[0, 880], [0.3, 880]], [[0, EPS], [0.005, 0.6], [0.3, EPS]]);
    tone(c, 'sine', [[0.12, 1320], [0.6, 1320]], [[0.12, EPS], [0.125, 0.6], [0.6, EPS]]);
  } },
  { id: 'glitch', cat: 'Whooshes', name: 'Glitch', len: 0.5, build(c) {
    const f = [300, 1800, 700, 2600, 420, 1500, 900, 3200, 250, 2000];
    f.forEach((hz, i) => tone(c, 'square', [[i * 0.035, hz], [i * 0.035 + 0.03, hz * 0.6]], [[i * 0.035, EPS], [i * 0.035 + 0.002, 0.25], [i * 0.035 + 0.03, EPS]], { type: 'bandpass', f: hz, q: 3 }));
  } },
  { id: 'sparkle', cat: 'Fun', name: 'Sparkle', len: 1.3, build(c) {
    [2093, 2637, 3136, 3951, 5274, 4186].forEach((hz, i) => tone(c, 'sine', [[i * 0.08, hz], [i * 0.08 + 0.4, hz]], [[i * 0.08, EPS], [i * 0.08 + 0.004, 0.3], [i * 0.08 + 0.45, EPS]]));
  } },
  { id: 'success', cat: 'Fun', name: 'Success', len: 0.9, build(c) {
    [523.25, 659.25, 783.99, 1046.5].forEach((hz, i) => tone(c, 'triangle', [[i * 0.1, hz], [i * 0.1 + 0.3, hz]], [[i * 0.1, EPS], [i * 0.1 + 0.01, 0.5], [i * 0.1 + (i === 3 ? 0.6 : 0.2), EPS]]));
  } },
  { id: 'clap', cat: 'Fun', name: 'Clap', len: 0.5, build(c) {
    [0, 0.011, 0.024].forEach((t) => noise(c, t, 0.05, 'bandpass', [[0, 1500], [0.05, 1300]], 0.9, [[0, EPS], [0.002, 0.8], [0.05, EPS]]));
    noise(c, 0.03, 0.25, 'bandpass', [[0, 1400], [0.25, 900]], 0.8, [[0, EPS], [0.004, 0.45], [0.25, EPS]]);
  } },
  { id: 'trombone', cat: 'Fun', name: 'Sad trombone', len: 2.2, build(c) {
    const notes = [[233.1, 0, 0.4], [220, 0.42, 0.4], [207.7, 0.84, 0.4], [196, 1.26, 0.85]];
    notes.forEach(([hz, t, d], i) => {
      const o = c.createOscillator(); o.type = 'sawtooth';
      freqRamp(o.frequency, [[t, hz * 1.02], [t + 0.05, hz], [t + d, i === 3 ? hz * 0.93 : hz]]);
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1000; f.Q.value = 2;
      const g = gainEnv(c, [[t, EPS], [t + 0.04, 0.5], [t + d - 0.04, 0.4], [t + d, EPS]]);
      o.connect(f); f.connect(g); g.connect(c.destination); o.start(t); o.stop(t + d + 0.05);
    });
  } },
  { id: 'buzzer', cat: 'Fun', name: 'Wrong buzzer', len: 0.8, build(c) {
    tone(c, 'square', [[0, 150], [0.6, 150]], [[0, EPS], [0.01, 0.35], [0.55, 0.3], [0.6, EPS]], { type: 'lowpass', f: 1200, q: 0.7 });
  } },
];

const cache = new Map(); // id -> AudioBuffer
export const peek = (id) => cache.get(id) || null;
export async function renderBuiltin(id) {
  if (cache.has(id)) return cache.get(id);
  const def = BUILTIN.find((b) => b.id === id);
  if (!def) throw new Error('Unknown sound: ' + id);
  const ctx = new OfflineAudioContext(1, Math.ceil(SR * def.len), SR);
  def.build(ctx);
  const buf = await ctx.startRendering();
  const d = buf.getChannelData(0);
  let peak = 0;
  for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
  if (peak > 0) { const k = 0.85 / peak; for (let i = 0; i < d.length; i++) d[i] *= k; }
  cache.set(id, buf);
  return buf;
}

/* ---------------------------------------------------------------- "My sounds" (saved on the phone) */
const DB = 'reel-studio';
function open() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('sounds', { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error || new Error('Could not open storage'));
  });
}
const tx = async (mode, fn) => {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction('sounds', mode);
    const out = fn(t.objectStore('sounds'));
    t.oncomplete = () => { db.close(); res(out && out.result !== undefined ? out.result : undefined); };
    t.onerror = () => { db.close(); rej(t.error || new Error('Storage error')); };
    t.onabort = () => { db.close(); rej(t.error || new Error('Storage was full or blocked')); };
  });
};
export async function listMine() { const all = await tx('readonly', (s) => s.getAll()); return (all || []).map(({ id, name, size, added }) => ({ id, name, size, added })).sort((a, b) => a.added - b.added); }
export async function saveMine(file) {
  const data = await file.arrayBuffer();
  const id = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  await tx('readwrite', (s) => s.put({ id, name: file.name.replace(/\.[^.]+$/, '').slice(0, 40), data, size: file.size, added: Date.now() }));
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch { /* ok */ }
  return id;
}
export async function deleteMine(id) { cache.delete(id); await tx('readwrite', (s) => s.delete(id)); }
export async function loadMine(id, audioCtx) {
  if (cache.has(id)) return cache.get(id);
  const rec = await tx('readonly', (s) => s.get(id));
  if (!rec) throw new Error('That sound is no longer saved on this phone.');
  const buf = await new Promise((res, rej) => audioCtx.decodeAudioData(rec.data.slice(0), res, rej));
  cache.set(id, buf);
  return buf;
}
export async function getBuffer(id, audioCtx) {
  return BUILTIN.some((b) => b.id === id) ? renderBuiltin(id) : loadMine(id, audioCtx);
}
export function soundName(id, mine) {
  const b = BUILTIN.find((x) => x.id === id);
  if (b) return b.name;
  const m = (mine || []).find((x) => x.id === id);
  return m ? m.name : 'Sound';
}
