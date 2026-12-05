// Reel Studio v1 - everything runs on your device.
import * as K from './clips.js';
import { TRANSITIONS, trById, drawTransition } from './fx.js';
import * as SFX from './sfx.js';
import { TEMPLATES, PALETTES, RULES, tplById, paletteById, defaultStyle, loadTemplateFonts, isAccent, drawCaption } from './style.js';
const APP_VERSION = '1.2.0';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const MOCK = new URLSearchParams(location.search).has('mock'); // test mode: fake captions, no model

/* ---------------------------------------------------------------- log + errors */
const LOG = [];
function log(msg) {
  const line = new Date().toISOString().slice(11, 19) + '  ' + msg;
  LOG.push(line);
  if (LOG.length > 60) LOG.shift();
  console.log('[reel]', msg);
}

function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  for (const k in attrs || {}) {
    if (k === 'class') n.className = attrs[k];
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), attrs[k]);
    else if (attrs[k] === true) n.setAttribute(k, '');
    else if (attrs[k] !== false && attrs[k] != null) n.setAttribute(k, attrs[k]);
  }
  for (const k of kids.flat()) if (k != null) n.append(k.nodeType ? k : document.createTextNode(String(k)));
  return n;
}

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

function closeModal() { $('#modal-root').replaceChildren(); }
function modal(content, cls = '') {
  const root = $('#modal-root');
  const box = el('div', { class: 'modal ' + cls, role: 'dialog', 'aria-modal': 'true' }, content);
  const back = el('div', { class: 'modal-back' + (cls.includes('light') ? ' light' : '') }, box);
  back.addEventListener('click', (e) => { if (e.target === back && !cls.includes('err')) closeModal(); });
  root.replaceChildren(back);
  return box;
}
function confirmBox(title, text, yesLabel, onYes, danger) {
  modal([
    el('h3', {}, title), el('p', {}, text),
    el('div', { class: 'row' },
      el('button', { class: 'btn', type: 'button', onclick: closeModal }, 'Cancel'),
      el('button', { class: 'btn ' + (danger ? 'danger' : 'primary'), type: 'button', onclick: () => { closeModal(); onYes(); } }, yesLabel)),
  ]);
}

function deviceInfo() {
  const lines = [];
  lines.push('App: Reel Studio ' + APP_VERSION + (MOCK ? ' (test mode)' : ''));
  lines.push('Time: ' + new Date().toString());
  lines.push('Phone/browser: ' + navigator.userAgent);
  lines.push('Screen: ' + screen.width + 'x' + screen.height + ' @' + (window.devicePixelRatio || 1) + 'x');
  lines.push('Graphics chip (WebGPU): ' + (navigator.gpu ? 'yes' : 'no'));
  lines.push('Memory hint: ' + (navigator.deviceMemory ? navigator.deviceMemory + ' GB' : 'unknown'));
  lines.push('Video recorder: ' + (typeof MediaRecorder !== 'undefined' ? 'yes (' + (pickMime() || 'default') + ')' : 'NO'));
  lines.push('Keep-awake: ' + ('wakeLock' in navigator ? 'yes' : 'no') + '   Share files: ' + (navigator.canShare ? 'yes' : 'no'));
  lines.push('Installed on home screen: ' + (navigator.standalone || matchMedia('(display-mode: standalone)').matches ? 'yes' : 'no'));
  if (state.file) lines.push('Video: ' + state.file.name + ', ' + (state.file.size / 1048576).toFixed(1) + ' MB, ' + state.duration.toFixed(1) + ' s, ' + state.vw + 'x' + state.vh);
  lines.push('Settings: language=' + settings.mode + ', quality=' + settings.quality + ', safe=' + settings.safe);
  return lines.join('\n');
}

// Turn a scary technical error into words a beginner can use.
function explain(err, where) {
  const msg = String((err && err.message) || err || '') + ' ' + ((err && err.attempts) || []).join(' ');
  const low = msg.toLowerCase();
  if (where === 'sound' || /decodeaudiodata|unable to decode|encoding/.test(low))
    return ['I could not read the sound in this video.', 'The video may have no sound, or an unusual format. Try another video, or save it again from Photos (Share → Save Video) and choose it again.'];
  if (/out of memory|allocation|memory|rangeerror|oom/.test(low))
    return ['The phone ran out of memory.', 'Close other apps and tabs. Then choose “Faster” quality and turn on Safe mode (under “More options”). Shorter videos help too.'];
  if (/failed to fetch|networkerror|load failed|could not locate|not found|404|could not load any speech model/.test(low))
    return ['I could not download the speech model.', 'This needs internet the first time only. Check your Wi-Fi or data, then try again. If it keeps happening, pick “Faster” quality.'];
  if (where === 'export')
    return ['The video export did not finish.', 'Keep Safari open and the screen on during export. Close other apps, then try again.'];
  if (where === 'video')
    return ['Safari could not open this video.', 'Try a different video. Videos saved from Photos usually work.'];
  return ['Something went wrong.', 'Please take a screenshot of this box and send it to me. Then tap Close and try again.'];
}

function showError(err, where, titleOverride) {
  const [title, help] = explain(err, where);
  const msg = String((err && err.message) || err || 'Unknown error');
  const extra = [];
  extra.push('What I was doing: ' + (where || 'unknown'));
  extra.push('Error: ' + (err && err.name && err.name !== 'Error' ? err.name + ': ' : '') + msg.slice(0, 700));
  if (err && err.step) extra.push('Step: ' + err.step);
  if (err && err.attempts && err.attempts.length) extra.push('Tried:\n - ' + err.attempts.join('\n - '));
  if (err && err.stack && where !== 'captions') extra.push('Where:\n' + String(err.stack).slice(0, 500));
  const details = extra.join('\n') + '\n\n' + deviceInfo() + '\n\nRecent steps:\n' + LOG.slice(-20).join('\n');
  log('ERROR (' + where + '): ' + msg.slice(0, 200));
  releaseWake();
  modal([
    el('h3', {}, '⚠️ ' + (titleOverride || title)),
    el('p', {}, help),
    el('p', { class: 'hint' }, 'To send me this: press the side button and the volume-up button together to take a screenshot.'),
    el('div', { class: 'errbox' }, details),
    el('div', { class: 'row' },
      el('button', { class: 'btn', type: 'button', onclick: () => copyText(details) }, 'Copy details'),
      el('button', { class: 'btn primary', type: 'button', onclick: closeModal }, 'Close')),
  ], 'err');
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast('Copied'); }
  catch {
    const ta = el('textarea', { style: 'position:fixed;opacity:0' }, text);
    document.body.append(ta); ta.select();
    try { document.execCommand('copy'); toast('Copied'); } catch { toast('Could not copy. Use a screenshot.'); }
    ta.remove();
  }
}

window.addEventListener('error', (e) => {
  if (/ResizeObserver/.test(e.message || '')) return;
  showError(e.error || new Error(e.message || 'Unknown error'), 'app');
});
window.addEventListener('unhandledrejection', (e) => showError(e.reason || new Error('Unknown error'), 'app'));

$('#btnLog').addEventListener('click', () => {
  let details = deviceInfo() + '\n\nRecent steps:\n' + LOG.slice(-25).join('\n');
  if (state.prevRun) details += '\n\nLAST RUN THAT CLOSED BY ITSELF:\n' + JSON.stringify({ ...state.prevRun, log: undefined }) + '\n' + (state.prevRun.log || []).join('\n');
  modal([
    el('h3', {}, 'Help info'),
    el('p', { class: 'hint' }, 'If something is not working, take a screenshot of this box and send it to me.'),
    el('div', { class: 'errbox' }, details),
    el('div', { class: 'row' },
      el('button', { class: 'btn', type: 'button', onclick: () => copyText(details) }, 'Copy'),
      el('button', { class: 'btn primary', type: 'button', onclick: closeModal }, 'Close')),
  ]);
});

/* ---------------------------------------------------------------- keep screen awake */
let wake = null;
async function keepAwake() { try { if ('wakeLock' in navigator) wake = await navigator.wakeLock.request('screen'); } catch { /* ok */ } }
function releaseWake() { try { wake && wake.release(); } catch { /* ok */ } wake = null; }

/* ---------------------------------------------------------------- state */
const settings = { mode: 'en', quality: 'accurate', safe: false };
const state = {
  file: null, url: null, duration: 0, vw: 0, vh: 0,
  audioBuffer: null, audio16k: null,
  captions: [], nWords: 1, selectedId: null, step: 0.1,
  history: [], worker: null, exporting: null, playUntil: null,
  style: defaultStyle(),
  clips: [], sfx: [], mine: [], tab: 'captions', selClip: null, selCut: null, trDur: 0.5,
};
let nextSfxId = 1;
let nextId = 1;
const vid = $('#vid');
const preview = $('#preview');
const pctx = preview.getContext('2d');

function loadSettings() {
  try { Object.assign(settings, JSON.parse(localStorage.getItem('reel:settings') || '{}')); } catch { /* ok */ }
  $(`input[name=mode][value=${settings.mode}]`).checked = true;
  $(`input[name=quality][value=${settings.quality}]`).checked = true;
  $('#safeMode').checked = !!settings.safe;
}
function saveSettings() { try { localStorage.setItem('reel:settings', JSON.stringify(settings)); } catch { /* ok */ } }
$$('input[name=mode]').forEach((i) => i.addEventListener('change', () => { settings.mode = i.value; saveSettings(); }));
$$('input[name=quality]').forEach((i) => i.addEventListener('change', () => { settings.quality = i.value; saveSettings(); }));
$('#safeMode').addEventListener('change', (e) => { settings.safe = e.target.checked; saveSettings(); });

function show(name) {
  for (const s of ['pick', 'work', 'edit', 'export']) $('#s-' + s).hidden = s !== name;
  $('#btnHome').hidden = name === 'pick';
  $('#btnExport').hidden = name !== 'edit';
  window.scrollTo(0, 0);
  state.screen = name;
}

function fmtClock(t) { t = Math.max(0, t); const m = Math.floor(t / 60); const s = t - m * 60; return m + ':' + s.toFixed(1).padStart(4, '0'); }
const r2 = (x) => Math.round(x * 100) / 100;

/* ---------------------------------------------------------------- captions model */
function newCap(start, end, words) { return { id: nextId++, start, end, words }; }
function capText(c) { return c.words.map((w) => w.t).join(' '); }
function sortCaps() { state.captions.sort((a, b) => a.start - b.start || a.id - b.id); }

function chunksToFlat(chunks) {
  const flat = [];
  for (const c of chunks) {
    const ws = String(c.text || '').split(/\s+/).filter(Boolean);
    if (!ws.length) continue;
    let s = c.start, e = c.end;
    const prevEnd = flat.length ? flat[flat.length - 1].end : 0;
    if (s == null) s = prevEnd;
    s = Math.max(s, flat.length ? flat[flat.length - 1].start : 0);
    if (e == null || e <= s) e = s + 0.3 * ws.length;
    const total = ws.reduce((a, w) => a + w.length + 1, 0);
    let t = s;
    for (const w of ws) {
      const d = (e - s) * (w.length + 1) / total;
      flat.push({ t: w, start: t, end: t + d, hl: null });
      t += d;
    }
  }
  return flat;
}
function capsToFlat(caps) {
  const flat = [];
  for (const c of caps) {
    const total = c.words.reduce((a, w) => a + w.t.length + 1, 0) || 1;
    let t = c.start;
    for (const w of c.words) {
      const d = (c.end - c.start) * (w.t.length + 1) / total;
      flat.push({ t: w.t, start: t, end: t + d, hl: w.hl });
      t += d;
    }
  }
  return flat;
}
function groupFlat(flat, n) {
  const caps = [];
  let cur = [];
  const flush = () => {
    if (!cur.length) return;
    caps.push(newCap(cur[0].start, cur[cur.length - 1].end, cur.map((w) => ({ t: w.t, hl: w.hl === undefined ? null : w.hl }))));
    cur = [];
  };
  for (let i = 0; i < flat.length; i++) {
    const w = flat[i];
    cur.push(w);
    const next = flat[i + 1];
    const sentenceEnd = n > 1 && /[.!?]["')\]]*$/.test(w.t);
    const bigGap = next && next.start - w.end > 1.0;
    if (cur.length >= n || sentenceEnd || bigGap) flush();
  }
  flush();
  // hold each caption until the next one starts when the gap is small (no flicker)
  for (let i = 0; i < caps.length; i++) {
    const c = caps[i], nx = caps[i + 1];
    if (c.end - c.start < 0.15) c.end = c.start + 0.15;
    if (nx) {
      if (c.end > nx.start) c.end = Math.max(c.start + 0.1, nx.start);
      else if (nx.start - c.end < 0.5) c.end = nx.start;
    }
    c.start = r2(c.start); c.end = r2(Math.min(c.end, state.duration || c.end));
  }
  return caps;
}
function wordsLookReliable(chunks) {
  const n = chunks.length;
  if (n < 5) return true;
  let bad = 0, zero = 0, prev = -1;
  for (const c of chunks) {
    if (c.start == null) { bad++; continue; }
    if (c.start < prev - 0.05) bad++;
    if (c.end != null && c.end - c.start < 0.03) zero++;
    prev = c.start;
  }
  return bad / n <= 0.1 && zero / n <= 0.3;
}

/* undo + save */
function snapshot() { return JSON.stringify({ captions: state.captions, nWords: state.nWords, style: state.style, clips: state.clips, sfx: state.sfx }); }
function commit() {
  state.history.push(snapshot());
  if (state.history.length > 40) state.history.shift();
  $$('#btnUndo, .undoBtn').forEach((b) => (b.disabled = false));
}
function afterChange() { sortCaps(); renderList(); renderSheet(); persist(); }
$$('#btnUndo, .undoBtn').forEach((b) => b.addEventListener('click', () => {
  const s = state.history.pop();
  if (!s) return;
  const o = JSON.parse(s);
  state.captions = o.captions; state.nWords = o.nWords; if (o.style) { state.style = o.style; applyStyleVars(); saveStyle(); }
  if (o.clips) { state.clips = o.clips; state.sfx = o.sfx || []; state.selClip = null; state.selCut = null; renderClips(); renderSounds(); }
  if (!state.captions.find((c) => c.id === state.selectedId)) state.selectedId = null;
  $$('#btnUndo, .undoBtn').forEach((x) => (x.disabled = state.history.length === 0));
  updateGrouper(); afterChange(); drawNow();
}));
function fileKey() { return state.file ? 'reel:caps:' + state.file.name + ':' + state.file.size + ':' + state.file.lastModified : null; }
function persist() {
  const k = fileKey();
  if (!k) return;
  try { localStorage.setItem(k, JSON.stringify({ captions: state.captions, nWords: state.nWords, mode: settings.mode, clips: state.clips, sfx: state.sfx, savedAt: Date.now() })); } catch { /* storage full: ok */ }
}

/* ---------------------------------------------------------------- drawing (preview + export share this) */
// Fonts for each template live in /fonts. They are loaded when a template is chosen.
function styleNow() {
  const s = state.style;
  return { tplId: s.tplId, main: s.main, accent: s.accent, rule: s.rule, shadow: s.shadow, pos: s.pos };
}
async function useFonts() {
  try { await loadTemplateFonts(tplById(state.style.tplId)); log('fonts ready: ' + state.style.tplId); }
  catch (e) { log('fonts failed: ' + e.message); }
}
function saveStyle() { try { localStorage.setItem('reel:style', JSON.stringify(state.style)); } catch { /* ok */ } }
function loadStyle() {
  try { const s = JSON.parse(localStorage.getItem('reel:style') || 'null'); if (s && s.tplId) state.style = { ...defaultStyle(), ...s }; } catch { /* ok */ }
  applyStyleVars();
}
// Lets the caption list and buttons use the same colours and second font as the video.
function applyStyleVars() {
  const t = tplById(state.style.tplId);
  const r = document.documentElement.style;
  r.setProperty('--cap-main', state.style.main);
  r.setProperty('--cap-accent', state.style.accent);
  r.setProperty('--cap-main-font', `"${t.main.family}", system-ui, sans-serif`);
  r.setProperty('--cap-accent-font', `"${t.accent.family}", cursive`);
  r.setProperty('--cap-main-weight', t.main.weight);
  r.setProperty('--cap-accent-weight', t.accent.weight);
}
function capIndex(c) { return state.captions.indexOf(c); }
function accentOf(c, wi) { return isAccent(c, wi, capIndex(c), state.style.rule); }

function activeCaption(t) {
  let found = null;
  for (const c of state.captions) if (c.start <= t && t < c.end) found = c;
  return found;
}
function drawFrame(ctx, w, h, t) {
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  let over = null;
  if (vid.readyState >= 2) {
    try {
      const tr = state.clips.length > 1 ? K.transitionAt(state.clips, K.srcToOut(state.clips, t)) : null;
      if (tr) over = drawTransition(ctx, w, h, tr.type, tr.u, vid);
      else ctx.drawImage(vid, 0, 0, w, h);
    } catch { /* frame not ready */ }
  }
  const c = activeCaption(t);
  if (c) drawCaption(ctx, w, h, c, capIndex(c), styleNow());
  if (over) over();
  return c;
}
function drawNow() { if (state.vw) drawFrame(pctx, preview.width, preview.height, vid.currentTime); }

let lastActive = null;
function previewLoop() {
  if (state.screen === 'edit') {
    if (!vid.paused) {
      const r = advancePlayhead();
      if (r === 'ended') { vid.pause(); const last = state.clips[state.clips.length - 1]; vid.currentTime = Math.max(last.s0, last.s1 - 0.05); }
    }
    const t = vid.currentTime;
    const c = drawFrame(pctx, preview.width, preview.height, t);
    drawGuides(pctx, preview.width, preview.height);
    const id = c ? c.id : null;
    if (id !== lastActive) { lastActive = id; markNow(id); }
    if (!vid.paused && state.playUntil != null && t >= state.playUntil) { vid.pause(); state.playUntil = null; }
    const o = K.srcToOut(state.clips, t), D = K.total(state.clips);
    $('#timeLabel').textContent = fmtClock(o) + ' / ' + fmtClock(D).replace(/\.\d$/, '');
    if (!seekDragging) $('#seek').value = String(Math.round((o / (D || 1)) * 1000));
    $('#btnPlay').textContent = vid.paused ? '▶ Play' : '❚❚ Pause';
    if (state.tab === 'clips') movePlayhead(t);
  }
  requestAnimationFrame(previewLoop);
}
requestAnimationFrame(previewLoop);

/* ---------------------------------------------------------------- picking a video */
const once = (t, ev) => new Promise((res) => t.addEventListener(ev, res, { once: true }));
const MB = (n) => (n / 1048576).toFixed(n > 10485760 ? 0 : 1);

$('#file').addEventListener('change', async (e) => {
  const f = e.target.files && e.target.files[0];
  if (!f) return;
  try { await openVideo(f); } catch (err) { showError(err, 'video'); }
  e.target.value = '';
});

async function openVideo(f) {
  log('picked ' + f.name + ' ' + f.size);
  if (state.url) URL.revokeObjectURL(state.url);
  state.file = f; state.audioBuffer = null; state.audio16k = null; state.captions = []; state.history = []; state.selectedId = null; state.sfx = []; state.selClip = null; state.selCut = null;
  state.url = URL.createObjectURL(f);
  vid.muted = true;
  vid.src = state.url;
  vid.load();
  await new Promise((res, rej) => {
    vid.addEventListener('loadedmetadata', res, { once: true });
    vid.addEventListener('error', () => rej(new Error('Video error code ' + (vid.error && vid.error.code) + ' ' + ((vid.error && vid.error.message) || ''))), { once: true });
  });
  state.duration = vid.duration; state.vw = vid.videoWidth; state.vh = vid.videoHeight;
  if (!state.vw || !isFinite(state.duration)) throw new Error('This file has no readable video picture.');
  const pw = Math.min(540, state.vw);
  preview.width = pw; preview.height = Math.round((pw * state.vh) / state.vw / 2) * 2;
  vid.currentTime = 0.01;

  $('#fileInfo').hidden = false;
  $('#fileInfo').replaceChildren(el('b', {}, f.name), el('div', { class: 'sub' }, fmtClock(state.duration).replace(/\.\d$/, '') + ' long · ' + MB(f.size) + ' MB · ' + state.vw + '×' + state.vh));
  const warns = [];
  const ratio = state.vw / state.vh;
  if (Math.abs(ratio - 9 / 16) > 0.06) warns.push('This video is not tall 9:16. It will still work, but captions may look different.');
  if (state.duration > 180) warns.push('This video is longer than 3 minutes. Safari may run out of memory. Try “Faster” quality, or a shorter video.');
  else if (state.duration > 90) warns.push('This video is longer than 90 seconds. It will take a while, and “Faster” quality is safer.');
  const w = $('#fileWarn');
  w.hidden = warns.length === 0;
  w.replaceChildren(...warns.map((x) => el('div', {}, x)));
  state.clips = K.makeClips(state.duration);
  $('#btnMake').disabled = false; $('#btnSkip').disabled = false;
  $('#makeHint').textContent = 'The first time, the app downloads the speech model. After that it works without internet.';

  const saved = (() => { try { return JSON.parse(localStorage.getItem(fileKey()) || 'null'); } catch { return null; } })();
  if (saved && ((saved.captions && saved.captions.length) || (saved.clips && saved.clips.length > 1) || (saved.sfx && saved.sfx.length))) {
    modal([
      el('h3', {}, 'Found your earlier work'),
      el('p', {}, 'You already edited this video before (captions, cuts or sounds). Use that?'),
      el('div', { class: 'row' },
        el('button', { class: 'btn', type: 'button', onclick: closeModal }, 'No, start fresh'),
        el('button', { class: 'btn primary', type: 'button', onclick: () => { closeModal(); restoreSaved(saved); state.captions.forEach((c) => c.words.forEach((w) => { if (w.hl === false) w.hl = null; })); state.nWords = saved.nWords || 1; nextId = Math.max(nextId, ...state.captions.map((c) => c.id + 1)); openEditor(); } }, 'Yes, use them')),
    ]);
  }
}

/* ---------------------------------------------------------------- audio */
let audioCtx = null;
function getAudioCtx() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  return audioCtx;
}
async function ensureAudio() {
  if (state.audioBuffer && state.audio16k) return;
  log('reading sound');
  const data = await state.file.arrayBuffer();
  const ctx = getAudioCtx();
  let buf;
  try {
    buf = await new Promise((res, rej) => ctx.decodeAudioData(data, res, rej));
  } catch (e) {
    const err = new Error('Could not decode the sound track. ' + ((e && e.message) || ''));
    err.name = 'AudioDecodeError';
    throw err;
  }
  if (!buf || buf.length === 0) throw new Error('The video has no sound.');
  state.audioBuffer = buf;
  const off = new OfflineAudioContext(1, Math.ceil(buf.duration * 16000), 16000);
  const src = off.createBufferSource();
  src.buffer = buf; src.connect(off.destination); src.start();
  const rendered = await off.startRendering();
  state.audio16k = rendered.getChannelData(0).slice();
  log('sound ok ' + buf.duration.toFixed(1) + 's ' + buf.sampleRate + 'Hz ch=' + buf.numberOfChannels);
}

/* ---------------------------------------------------------------- make captions */
const RUN_KEY = 'reel:running';
let runInfo = null;
function phase(p) {
  log('phase: ' + p);
  if (!runInfo) return;
  runInfo.phase = p; runInfo.log = LOG.slice(-15);
  try { localStorage.setItem(RUN_KEY, JSON.stringify(runInfo)); } catch { /* ok */ }
}
function endRun() { runInfo = null; try { localStorage.removeItem(RUN_KEY); } catch { /* ok */ } }
document.addEventListener('visibilitychange', () => {
  if (runInfo && document.hidden) { runInfo.hidden = true; phase('page went to the background'); }
});
function stepState(id, cls, sub, pct) {
  const li = $('#' + id);
  li.className = cls;
  if (sub != null) $('.sub', li).textContent = sub;
  const b = $('.bar i', li);
  if (b && pct != null) b.style.width = Math.round(pct * 100) + '%';
}

$('#btnMake').addEventListener('click', makeCaptions);
$('#btnCancelWork').addEventListener('click', () => { stopWorker(); endRun(); show('pick'); log('work stopped by user'); });
function stopWorker() { if (state.worker) { state.worker.terminate(); state.worker = null; } if (state.mockTimer) clearInterval(state.mockTimer); releaseWake(); }

async function makeCaptions() {
  if (!state.file) return;
  show('work');
  ['w-audio', 'w-model', 'w-listen'].forEach((i) => stepState(i, '', '', 0));
  $('#workInfo').textContent = '';
  await keepAwake();
  const started = Date.now();
  const tick = setInterval(() => {
    const s = Math.round((Date.now() - started) / 1000);
    $('#workInfo').textContent = 'Time so far: ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') + (state.engineNote ? '  ·  ' + state.engineNote : '');
  }, 1000);
  state.engineNote = '';
  try {
    runInfo = { quality: settings.quality, safe: settings.safe, mode: settings.mode, mb: Math.round(state.file.size / 1048576), sec: Math.round(state.duration), hidden: false, at: Date.now() };
    state.dlLogged = false;
    phase('reading the sound of the video');
    stepState('w-audio', 'active', 'Working…');
    try { await ensureAudio(); } catch (e) { showError(e, 'sound'); show('pick'); return; }
    stepState('w-audio', 'done', 'Done');
    state.audioBuffer = null; // free memory; export reads it again if needed
    stepState('w-model', 'active', 'Starting…', 0);

    runInfo = { quality: settings.quality, safe: settings.safe, mode: settings.mode, mb: Math.round(state.file.size / 1048576), sec: Math.round(state.duration), hidden: false, at: Date.now() };
    phase('starting the speech engine');
    const res = await runTranscribe();
    endRun();
    log('transcribed: ' + res.chunks.length + ' chunks via ' + res.engine + ' / ' + res.model);

    const wantWords = settings.mode === 'en' && res.wordMode !== false;
    const reliable = !wantWords || wordsLookReliable(res.chunks);
    const flat = chunksToFlat(res.chunks);
    flat.forEach((w) => { w.start = Math.min(w.start, state.duration); w.end = Math.min(w.end, state.duration); });
    state.nWords = wantWords && reliable ? 1 : 4;
    state.captions = groupFlat(flat, state.nWords);
    state.history = []; $$('#btnUndo, .undoBtn').forEach((x) => (x.disabled = true));
    persist();
    let note = '';
    if (!state.captions.length) note = 'I did not hear any speech. You can add captions by hand with “+ Add caption”.';
    else if (settings.mode !== 'en') note = 'Malayalam to English is a rough draft. Check each caption and fix words and timing. Short phrases are shown because single-word timing is not reliable here.';
    else if (!reliable || res.wordMode === false) note = 'Word timing was not reliable for this video, so I made short phrases. Use the − and + buttons next to “words at a time” to change it.';
    state.editNote = note;
    openEditor();
  } catch (err) {
    endRun();
    stopWorker();
    showError(err, 'captions');
    show('pick');
  } finally {
    clearInterval(tick);
    releaseWake();
  }
}

function runTranscribe() {
  const mode = settings.mode;
  const params = {
    task: mode === 'en' ? 'transcribe' : 'translate',
    language: mode === 'en' ? 'english' : mode === 'ml' ? 'malayalam' : null,
    wordTimestamps: mode === 'en',
  };
  if (MOCK) return mockTranscribe();
  return new Promise((resolve, reject) => {
    let w;
    try { w = new Worker('transcribe-worker.js', { type: 'module' }); } catch (e) { reject(e); return; }
    state.worker = w;
    let lastPart = 0;
    w.onerror = (e) => {
      const err = new Error('The speech engine could not start. ' + (e.message || '') + ' ' + (e.filename ? '(' + e.filename.split('/').pop() + ':' + e.lineno + ')' : ''));
      err.step = 'starting the worker';
      reject(err);
    };
    w.onmessageerror = () => reject(new Error('Message error from the speech engine.'));
    w.onmessage = (e) => {
      const m = e.data;
      switch (m.type) {
        case 'status':
          if (m.phase === 'download' || m.phase === 'library') { stepState('w-model', 'active', m.text); phase(m.text); }
          break;
        case 'download': {
          const pct = m.total ? m.loaded / m.total : 0;
          if (!state.dlLogged) { state.dlLogged = true; phase('downloading the speech model'); }
          stepState('w-model', 'active', 'Downloading: ' + MB(m.loaded) + ' of ' + MB(m.total) + ' MB (first time only)', pct);
          break;
        }
        case 'engine':
          phase('model ready: ' + m.engine + ' / ' + m.model);
          state.engineNote = m.engine === 'webgpu' ? 'Fast engine (graphics chip)' : 'Compatible engine (slower)';
          stepState('w-model', 'done', 'Ready (' + m.model.split('/')[1] + ')', 1);
          stepState('w-listen', 'active', 'Starting…', 0);
          break;
        case 'part':
          lastPart = m.index; phase('listening, part ' + m.index + ' of ' + m.total);
          stepState('w-listen', 'active', 'Part ' + m.index + ' of ' + m.total, (m.index - 1) / m.total);
          break;
        case 'partDone':
          stepState('w-listen', 'active', 'Part ' + m.index + ' of ' + m.total + ' done', m.index / m.total);
          break;
        case 'wordsFailed':
          log('word timing failed, using phrases');
          break;
        case 'result':
          stepState('w-listen', 'done', 'Done', 1);
          w.terminate(); state.worker = null;
          resolve(m);
          break;
        case 'error': {
          const err = new Error(m.message); err.name = m.name; err.stack = m.stack; err.step = m.step; err.attempts = m.attempts;
          w.terminate(); state.worker = null;
          reject(err);
          break;
        }
      }
    };
    // The audio is copied (not moved), so we can still use it if something fails.
    w.postMessage({ type: 'start', audio: state.audio16k, quality: settings.quality, safeMode: settings.safe, ...params });
  });
}

// Test mode only (?mock=1): fake captions so the editor and export can be tried without the model.
function mockTranscribe() {
  return new Promise((resolve) => {
    let p = 0;
    state.mockTimer = setInterval(() => {
      p += 0.25;
      stepState('w-model', p >= 1 ? 'done' : 'active', 'Test mode', Math.min(p, 1));
      if (p >= 1) { clearInterval(state.mockTimer); stepState('w-listen', 'done', 'Done', 1);
        const words = 'Hello everyone this is a test of Reel Studio and these captions are not real'.split(' ');
        const step = state.duration / words.length;
        resolve({ engine: 'mock', model: 'mock/mock', wordMode: true,
          chunks: words.map((t, i) => ({ text: t, start: i * step, end: i * step + step * 0.8 })) });
      }
    }, 300);
  });
}

/* ---------------------------------------------------------------- editor */
function openEditor() {
  show('edit');
  const n = $('#editNote');
  n.hidden = !state.editNote;
  n.textContent = state.editNote || '';
  state.editNote = '';
  state.selectedId = null;
  updateGrouper(); renderList(); renderSheet();
  state.selClip = null; state.selCut = null;
  setTab('captions'); refreshMine().then(() => { if (state.tab === 'sounds') renderSounds(); });
  vid.muted = false;
  vid.currentTime = 0.01;
  useFonts().then(drawNow);
  setTimeout(drawNow, 150);
  if (state.captions.length && !localStorage.getItem('reel:styled')) setTimeout(() => openStylePanel(), 400);
}
function updateGrouper() {
  $('#nWords').textContent = String(state.nWords);
  $('#nWordsS').textContent = state.nWords === 1 ? '' : 's';
  $('#btnFewer').disabled = state.nWords <= 1;
  $('#btnMore').disabled = state.nWords >= 6;
  $$('.nwVal').forEach((x) => (x.textContent = String(state.nWords)));
}
function setWords(n, quiet) {
  n = Math.min(6, Math.max(1, n));
  if (n === state.nWords) return;
  if (!quiet) commit();
  const flat = capsToFlat([...state.captions].sort((a, b) => a.start - b.start));
  state.nWords = n;
  state.captions = groupFlat(flat, n);
  state.selectedId = null;
  updateGrouper(); afterChange(); drawNow();
}
function regroup(delta) { setWords(state.nWords + delta); toast('Now ' + state.nWords + ' word' + (state.nWords === 1 ? '' : 's') + ' at a time'); }
$('#btnFewer').addEventListener('click', () => regroup(-1));
$('#btnMore').addEventListener('click', () => regroup(1));

function wordsEl(c) {
  const f = document.createDocumentFragment();
  c.words.forEach((w, i) => {
    if (i) f.append(' ');
    f.append(accentOf(c, i) ? el('span', { class: 'y' }, w.t) : w.t);
  });
  return f;
}
function renderList() {
  const ul = $('#list');
  ul.replaceChildren(...state.captions.map((c) => el('li', {
    'data-id': c.id, class: (c.id === state.selectedId ? 'sel' : '') + (K.clipIndexAt(state.clips, (c.start + c.end) / 2) < 0 ? ' cut' : ''), role: 'button', tabindex: '0',
    onclick: () => select(c.id),
  }, el('span', { class: 'tm' }, c.start.toFixed(1) + 's'), el('span', { class: 'tx' }, wordsEl(c)))));
  $('#emptyNote').hidden = state.captions.length > 0;
  $('#btnAddFirst').hidden = state.captions.length > 0;
  lastActive = null;
}
function markNow(id) {
  $$('#list li.now').forEach((l) => l.classList.remove('now'));
  if (id == null) return;
  const li = $(`#list li[data-id="${id}"]`);
  if (li) { li.classList.add('now'); if (!vid.paused && id !== state.selectedId) li.scrollIntoView({ block: 'nearest' }); }
}
function selCap() { return state.captions.find((c) => c.id === state.selectedId) || null; }
function select(id, noSeek) {
  state.selectedId = id;
  const c = selCap();
  $$('#list li').forEach((l) => l.classList.toggle('sel', Number(l.dataset.id) === id));
  renderSheet();
  if (c && !noSeek) { vid.pause(); vid.currentTime = Math.min(state.duration, c.start + 0.02); }
}
function renderSheet() {
  const c = selCap();
  const showIt = !!c && state.tab === 'captions';
  $('#sheet').hidden = !showIt;
  $('#s-edit').classList.toggle('has-sheet', showIt);
  if (!c || !showIt) return;
  $('#sheetText').replaceChildren(wordsEl(c));
  $('#vStart').textContent = c.start.toFixed(2) + ' s';
  $('#vEnd').textContent = c.end.toFixed(2) + ' s';
  const li = $(`#list li[data-id="${c.id}"]`);
  if (li) { $('.tx', li).replaceChildren(wordsEl(c)); $('.tm', li).textContent = c.start.toFixed(1) + 's'; }
}

// timing buttons
$$('.trow button[data-t]').forEach((b) => b.addEventListener('click', () => {
  const c = selCap(); if (!c) return;
  commit();
  const d = Number(b.dataset.d) * state.step;
  if (b.dataset.t === 'start') c.start = r2(Math.min(c.end - 0.1, Math.max(0, c.start + d)));
  else c.end = r2(Math.max(c.start + 0.1, Math.min(state.duration, c.end + d)));
  const edge = b.dataset.t === 'start' ? c.start + 0.02 : c.end - 0.05;
  vid.pause(); vid.currentTime = Math.max(0, Math.min(state.duration, edge));
  const keep = c.id; sortCaps(); renderList(); state.selectedId = keep;
  $$('#list li').forEach((l) => l.classList.toggle('sel', Number(l.dataset.id) === keep));
  renderSheet(); persist();
}));
function bindStepSeg(root) {
  $$('.stepSeg button', root).forEach((b) => b.addEventListener('click', () => {
    state.step = Number(b.dataset.s);
    $$('.stepSeg button').forEach((x) => x.classList.toggle('on', Number(x.dataset.s) === state.step));
  }));
}
bindStepSeg(document);

// edit text
$('#btnEditText').addEventListener('click', () => {
  const c = selCap(); if (!c) return;
  const input = el('input', { type: 'text', value: capText(c), autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'done' });
  const save = () => {
    const ws = input.value.split(/\s+/).filter(Boolean);
    if (!ws.length) { toast('Type at least one word'); return; }
    commit();
    const old = c.words;
    c.words = ws.map((t, i) => ({
      t,
      hl: old.length === ws.length ? old[i].hl : null,
    }));
    closeModal(); afterChange(); drawNow();
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
  modal([
    el('h3', {}, 'Edit the words'),
    input,
    el('div', { class: 'row' },
      el('button', { class: 'btn', type: 'button', onclick: closeModal }, 'Cancel'),
      el('button', { class: 'btn primary', type: 'button', onclick: save }, 'Save')),
  ]);
  setTimeout(() => { input.focus(); input.select(); }, 60);
});

// second font (auto by default; tap to force on or off)
$('#btnYellow').addEventListener('click', () => {
  const c = selCap(); if (!c) return;
  if (c.words.length === 1) { commit(); c.words[0].hl = !accentOf(c, 0); afterChange(); drawNow(); return; }
  const chips = el('div', { class: 'chips' });
  const draw = () => chips.replaceChildren(...c.words.map((w, i) => el('button', {
    class: 'chip' + (accentOf(c, i) ? ' y' : ''), type: 'button',
    onclick: () => { w.hl = !accentOf(c, i); draw(); drawNow(); },
  }, w.t)));
  commit(); draw();
  modal([
    el('h3', {}, 'Tap a word to switch its font'),
    el('p', { class: 'hint' }, 'Words in the second font are shown with colour.'),
    chips,
    el('div', { class: 'row' },
      el('button', { class: 'btn', type: 'button', onclick: () => { c.words.forEach((w) => (w.hl = null)); draw(); drawNow(); } }, 'Auto'),
      el('button', { class: 'btn primary', type: 'button', onclick: () => { closeModal(); afterChange(); drawNow(); } }, 'Done')),
  ]);
});

// delete / add / done / play-this
$('#btnDelete').addEventListener('click', () => {
  const c = selCap(); if (!c) return;
  commit();
  state.captions = state.captions.filter((x) => x !== c);
  state.selectedId = null; afterChange(); drawNow();
  toast('Deleted. Tap Undo to bring it back.');
});
function addCaption(after) {
  commit();
  const start = after ? Math.min(after.end, Math.max(0, state.duration - 0.6)) : Math.min(vid.currentTime, Math.max(0, state.duration - 0.6));
  const c = newCap(r2(start), r2(Math.min(state.duration, start + 0.6)), [{ t: 'word', hl: null }]);
  state.captions.push(c);
  sortCaps(); renderList(); select(c.id); persist();
  $('#btnEditText').click();
}
$('#btnAddAfter').addEventListener('click', () => addCaption(selCap()));
$('#btnAddFirst').addEventListener('click', () => addCaption(null));
$('#btnCloseSheet').addEventListener('click', () => { state.selectedId = null; $$('#list li.sel').forEach((l) => l.classList.remove('sel')); renderSheet(); });
$('#btnPlayCap').addEventListener('click', () => {
  const c = selCap(); if (!c) return;
  vid.currentTime = c.start; state.playUntil = c.end;
  vid.play().catch((e) => showError(e, 'play'));
});

// transport (the slider and clock show the EDITED video's time, after cuts)
let seekDragging = false;
const seek = $('#seek');
seek.addEventListener('input', () => {
  seekDragging = true;
  const D = K.total(state.clips);
  const t = K.outToSrc(state.clips, (Number(seek.value) / 1000) * D);
  vid.currentTime = t; lastSrc = t;
});
seek.addEventListener('change', () => { seekDragging = false; });
$('#btnPlay').addEventListener('click', async () => {
  if (!vid.paused) { vid.pause(); return; }
  try { getAudioCtx().resume(); } catch { /* ok */ }
  state.playUntil = null;
  const last = state.clips[state.clips.length - 1];
  if (vid.ended || vid.currentTime >= last.s1 - 0.05) vid.currentTime = state.clips[0].s0;
  await prefetchSfx();
  lastSrc = vid.currentTime;
  vid.muted = false;
  vid.play().catch((e) => showError(e, 'play'));
});
vid.addEventListener('seeked', () => { if (state.screen === 'edit') drawNow(); });

/* ---------------------------------------------------------------- playback core (cuts + sound effects) */
let lastSrc = 0;       // last original-video time seen while playing
let sfxOut = null;     // where sound effects go: null = speakers (preview), or the recorder (export)

// Call every frame while playing. Skips deleted parts, fires sound effects.
// Returns 'ended', 'jumped' or 'ok'.
function advancePlayhead(onJump) {
  const t = vid.currentTime, clips = state.clips;
  if (K.clipIndexAt(clips, t) === -1) {
    const next = clips.find((c) => c.s0 >= t);
    if (!next) return 'ended';
    vid.currentTime = next.s0; lastSrc = next.s0 - 0.001;
    if (onJump) onJump(next.s0);
    return 'jumped';
  }
  if (t > lastSrc && t - lastSrc < 0.35) {
    for (const e of state.sfx) if (e.t > lastSrc && e.t <= t) playSfx(e);
  }
  lastSrc = t;
  return 'ok';
}
function playSfx(e) {
  const buf = SFX.peek(e.sid);
  if (!buf) return;
  const ctx = getAudioCtx();
  const s = ctx.createBufferSource(); s.buffer = buf;
  const g = ctx.createGain(); g.gain.value = e.vol == null ? 1 : e.vol;
  s.connect(g); g.connect(sfxOut || ctx.destination);
  s.start();
}
async function prefetchSfx() {
  const ctx = getAudioCtx();
  for (const sid of new Set(state.sfx.map((e) => e.sid))) {
    try { await SFX.getBuffer(sid, ctx); } catch (e) { log('sound missing: ' + sid + ' ' + e.message); }
  }
}

/* ---------------------------------------------------------------- tabs */
$$('.tabs button').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));
function setTab(name) {
  state.tab = name;
  $('#s-edit').dataset.tab = name;
  $$('.tabs button').forEach((x) => x.classList.toggle('on', x.dataset.tab === name));
  for (const t of ['captions', 'clips', 'sounds']) $('#tab-' + t).hidden = t !== name;
  renderSheet();
  if (name === 'clips') renderClips();
  if (name === 'sounds') renderSounds();
}
function restoreSaved(saved) {
  state.captions = saved.captions || [];
  const ok = (c) => c && isFinite(c.s0) && isFinite(c.s1) && c.s1 > c.s0 && c.s1 <= state.duration + 0.05;
  if (Array.isArray(saved.clips) && saved.clips.length && saved.clips.every(ok)) { state.clips = saved.clips; K.syncClipIds(state.clips); }
  state.sfx = Array.isArray(saved.sfx) ? saved.sfx.filter((e) => e && isFinite(e.t)) : [];
  nextSfxId = Math.max(1, ...state.sfx.map((e) => e.id + 1));
}
$('#btnSkip').addEventListener('click', () => { state.captions = []; state.nWords = 1; state.editNote = 'No captions yet. Use “+ Add caption” on the Captions tab if you want some.'; openEditor(); });

/* ---------------------------------------------------------------- clips tab: split, trim, delete, effects between clips */
const secs = (x) => x.toFixed(2) + ' s';
function seekSrc(t) { vid.pause(); vid.currentTime = Math.max(0, Math.min(state.duration, t)); lastSrc = vid.currentTime; }
function changed() { persist(); renderClips(); renderList(); drawNow(); }

function renderClips() {
  K.layout(state.clips);
  const tl = $('#tl');
  const items = [];
  state.clips.forEach((c, i) => {
    if (i > 0) {
      const has = c.tr && c.tr.type !== 'none';
      items.push(el('button', { class: 'cutbtn' + (has ? ' has' : '') + (state.selCut === i ? ' on' : ''), type: 'button', 'aria-label': 'Effect between clips ' + i + ' and ' + (i + 1),
        onclick: () => { state.selCut = i; state.selClip = null; seekSrc(c.s0 + 0.02); renderClips(); } }, has ? trById(c.tr.type).icon : '+'));
    }
    const node = el('button', { class: 'clip' + (state.selClip === i ? ' on' : ''), type: 'button', style: `flex-grow:${Math.max(0.2, c.s1 - c.s0)}`,
      onclick: () => { state.selClip = i; state.selCut = null; seekSrc(c.s0 + 0.02); renderClips(); } },
      'Clip ' + (i + 1), el('small', {}, (c.s1 - c.s0).toFixed(1) + ' s'));
    state.sfx.forEach((e) => { if (e.t >= c.s0 && e.t < c.s1) node.append(el('i', { class: 'sfxdot', style: `left:${((e.t - c.s0) / (c.s1 - c.s0)) * 100}%` })); });
    items.push(node);
  });
  items.push(el('i', { class: 'playhead', id: 'playhead' }));
  tl.replaceChildren(...items);

  const cp = $('#clipPanel'), tp = $('#trPanel');
  cp.hidden = state.selClip == null;
  tp.hidden = state.selCut == null;
  $('#btnJoin').disabled = !(state.selClip != null && K.canJoin(state.clips, state.selClip));
  $('#btnDelClip').disabled = state.selClip == null || state.clips.length <= 1;
  if (state.selClip != null) {
    const i = Math.min(state.selClip, state.clips.length - 1), c = state.clips[i];
    const row = (label, edge) => el('div', { class: 'trow' }, el('span', { class: 'tl' }, label),
      el('button', { class: 'btn small', type: 'button', onclick: () => trimClip(i, edge, -1), 'aria-label': label + ' earlier' }, '−'),
      el('output', {}, secs(edge === 'start' ? c.s0 : c.s1)),
      el('button', { class: 'btn small', type: 'button', onclick: () => trimClip(i, edge, 1), 'aria-label': label + ' later' }, '+'));
    const seg = el('div', { class: 'seg stepSeg' }, [0.05, 0.1, 0.5].map((s) => el('button', { type: 'button', 'data-s': s, class: s === state.step ? 'on' : '' }, s + 's')));
    cp.replaceChildren(el('h4', {}, 'Clip ' + (i + 1) + ' of ' + state.clips.length + '  ·  ' + (c.s1 - c.s0).toFixed(1) + ' s long'),
      el('div', { class: 'hint', style: 'margin:0' }, 'Trim it with − and +. Times are from your original video.'),
      row('Starts at', 'start'), row('Ends at', 'end'), el('div', { class: 'trow' }, el('span', { class: 'tl' }, 'Step'), seg));
    bindStepSeg(cp);
  }
  if (state.selCut != null) {
    const i = Math.min(state.selCut, state.clips.length - 1), c = state.clips[i];
    const cur = c.tr ? c.tr.type : 'none';
    const grid = el('div', { class: 'trgrid' }, TRANSITIONS.map((t) => el('button', { class: 'trcard' + (t.id === cur ? ' on' : ''), type: 'button',
      onclick: () => setTransition(i, t.id) }, el('b', {}, t.icon), t.name)));
    const dseg = el('div', { class: 'seg' }, [0.3, 0.5, 0.8].map((d) => el('button', { type: 'button', class: d === (c.tr ? c.tr.dur : state.trDur) ? 'on' : '',
      onclick: () => { state.trDur = d; if (c.tr) { commit(); c.tr.dur = d; changed(); } else renderClips(); } }, d + ' s')));
    tp.replaceChildren(el('h4', {}, 'Effect between clip ' + i + ' and clip ' + (i + 1)), grid,
      el('div', { class: 'trow' }, el('span', { class: 'tl' }, 'Length'), dseg),
      el('div', { class: 'row' },
        el('button', { class: 'btn small primary', type: 'button', onclick: () => tryTransition(i) }, '▶ Try it'),
        el('button', { class: 'btn small', type: 'button', onclick: () => useOnAll(i) }, 'Use on all cuts')));
  }
}
function movePlayhead(t) {
  const ph = $('#playhead'); if (!ph) return;
  const i = K.clipIndexAt(state.clips, t);
  const node = $$('#tl .clip')[Math.max(0, i)];
  if (!node) return;
  const c = state.clips[Math.max(0, i)];
  const f = i < 0 ? 0 : (t - c.s0) / (c.s1 - c.s0);
  ph.style.left = (node.offsetLeft + node.offsetWidth * f) + 'px';
}
function trimClip(i, edge, dir) {
  commit();
  K.trim(state.clips, i, edge, dir * state.step, state.duration);
  const c = state.clips[i];
  seekSrc(edge === 'start' ? c.s0 + 0.02 : c.s1 - 0.08);
  changed();
}
function setTransition(i, type) {
  commit();
  const c = state.clips[i];
  c.tr = type === 'none' ? null : { type, dur: state.trDur };
  changed(); tryTransition(i);
}
function useOnAll(i) {
  const type = state.clips[i].tr ? state.clips[i].tr.type : null;
  if (!type) { toast('Pick an effect first'); return; }
  commit();
  state.clips.forEach((c, k) => { if (k > 0) c.tr = { type, dur: state.clips[i].tr.dur }; });
  changed(); toast('Used on all cuts');
}
async function tryTransition(i) {
  const c = state.clips[i], tr = c.tr;
  const lead = (tr ? tr.dur : 0.5) / 2 + 0.6;
  try { getAudioCtx().resume(); } catch { /* ok */ }
  await prefetchSfx();
  const prev = state.clips[i - 1];
  const from = Math.max(prev.s0, prev.s1 - lead);
  vid.currentTime = from; lastSrc = from; vid.muted = false;
  state.playUntil = Math.min(c.s1, c.s0 + lead);
  vid.play().catch((e) => showError(e, 'play'));
}
$('#btnSplit').addEventListener('click', () => {
  commit();
  const idx = K.split(state.clips, vid.currentTime);
  if (idx < 0) { state.history.pop(); toast('Move the video to a spot at least 0.3 s from the edges of a clip'); return; }
  state.selClip = idx; state.selCut = null; changed(); toast('Split into ' + state.clips.length + ' clips');
});
$('#btnJoin').addEventListener('click', () => {
  if (state.selClip == null) return;
  commit();
  if (K.join(state.clips, state.selClip)) { state.selCut = null; changed(); toast('Joined'); } else { state.history.pop(); }
});
$('#btnDelClip').addEventListener('click', () => {
  if (state.selClip == null || state.clips.length <= 1) return;
  commit();
  K.remove(state.clips, state.selClip);
  state.selClip = null; state.selCut = null; seekSrc(state.clips[0].s0 + 0.02);
  changed(); toast('Clip deleted. Tap Undo to bring it back.');
});

/* ---------------------------------------------------------------- sounds tab */
async function refreshMine() { try { state.mine = await SFX.listMine(); } catch (e) { log('my sounds: ' + e.message); state.mine = []; } }
async function auditionSound(sid) {
  try {
    const ctx = getAudioCtx(); try { await ctx.resume(); } catch { /* ok */ }
    const buf = await SFX.getBuffer(sid, ctx);
    const s = ctx.createBufferSource(); s.buffer = buf; s.connect(ctx.destination); s.start();
  } catch (e) { showError(e, 'sound effect'); }
}
async function addSfx(sid) {
  commit();
  const t = Math.min(state.duration, Math.max(0, vid.currentTime));
  state.sfx.push({ id: nextSfxId++, sid, t: r2(t), vol: 1 });
  state.sfx.sort((a, b) => a.t - b.t);
  try { await SFX.getBuffer(sid, getAudioCtx()); } catch (e) { showError(e, 'sound effect'); }
  persist(); renderSounds(); renderClips();
  toast('Added at ' + fmtClock(K.srcToOut(state.clips, t)));
}
function sRow(name, sub, buttons) {
  return el('div', { class: 'srow' }, el('div', { class: 'nm' }, name, sub ? el('small', {}, sub) : null), ...buttons);
}
const VOLS = [1, 0.7, 0.4, 1.4];
function renderSounds() {
  const pane = $('#soundsPane');
  const out = [];
  out.push(el('div', { class: 'sgroup' }, 'On your video (' + state.sfx.length + ')'));
  if (!state.sfx.length) out.push(el('p', { class: 'hint' }, 'Nothing yet. Move the video to the spot you want, then tap “+ Add” next to a sound below.'));
  state.sfx.forEach((e) => {
    const nudge = (d) => { commit(); e.t = r2(Math.max(0, Math.min(state.duration, e.t + d * state.step))); state.sfx.sort((a, b) => a.t - b.t); persist(); renderSounds(); renderClips(); seekSrc(e.t); };
    out.push(sRow(SFX.soundName(e.sid, state.mine), 'at ' + fmtClock(K.srcToOut(state.clips, e.t)) + ' · vol ' + Math.round((e.vol == null ? 1 : e.vol) * 100) + '%', [
      el('button', { class: 'btn', type: 'button', 'aria-label': 'Play', onclick: () => auditionSound(e.sid) }, '▶'),
      el('button', { class: 'btn', type: 'button', 'aria-label': 'Earlier', onclick: () => nudge(-1) }, '−'),
      el('button', { class: 'btn', type: 'button', 'aria-label': 'Later', onclick: () => nudge(1) }, '+'),
      el('button', { class: 'btn', type: 'button', 'aria-label': 'Volume', onclick: () => { commit(); e.vol = VOLS[(VOLS.indexOf(e.vol == null ? 1 : e.vol) + 1) % VOLS.length]; persist(); renderSounds(); } }, '🔊'),
      el('button', { class: 'btn danger', type: 'button', 'aria-label': 'Remove', onclick: () => { commit(); state.sfx = state.sfx.filter((x) => x !== e); persist(); renderSounds(); renderClips(); } }, '✕'),
    ]));
  });
  out.push(el('div', { class: 'sgroup' }, 'My sounds (saved on this phone)'));
  const input = el('input', { type: 'file', accept: 'audio/*,.mp3,.m4a,.wav,.aac,.ogg', multiple: true, class: 'visually-hidden', id: 'sfxFile' });
  input.addEventListener('change', async () => {
    const files = [...(input.files || [])];
    let ok = 0;
    for (const f of files) {
      try {
        const ab = await f.arrayBuffer();
        const buf = await new Promise((res, rej) => getAudioCtx().decodeAudioData(ab, res, rej)); // checks the file is real audio
        if (buf.duration > 60) throw new Error(f.name + ' is longer than 60 seconds.');
        await SFX.saveMine(f); ok++;
      } catch (e) { showError(e, 'sound upload', 'I could not add ' + f.name); }
    }
    input.value = '';
    await refreshMine(); renderSounds();
    if (ok) toast(ok + ' sound' + (ok === 1 ? '' : 's') + ' saved on this phone');
  });
  out.push(el('label', { class: 'btn uploadbtn', for: 'sfxFile' }, '＋ Add my own sounds'), input);
  if (!state.mine.length) out.push(el('p', { class: 'hint' }, 'Upload mp3, m4a or wav files once. They stay saved here, so you never have to upload them again.'));
  state.mine.forEach((m) => out.push(sRow(m.name, (m.size / 1024).toFixed(0) + ' KB', [
    el('button', { class: 'btn', type: 'button', onclick: () => auditionSound(m.id) }, '▶'),
    el('button', { class: 'btn primary', type: 'button', onclick: () => addSfx(m.id) }, '+ Add'),
    el('button', { class: 'btn danger', type: 'button', 'aria-label': 'Delete', onclick: () => confirmBox('Delete “' + m.name + '”?', 'It will be removed from this phone and from any video that uses it.', 'Delete', async () => {
      await SFX.deleteMine(m.id); state.sfx = state.sfx.filter((e) => e.sid !== m.id); persist(); await refreshMine(); renderSounds(); renderClips();
    }, true) }, '🗑'),
  ])));
  SFX.CATEGORIES.forEach((cat) => {
    out.push(el('div', { class: 'sgroup' }, cat));
    SFX.BUILTIN.filter((b) => b.cat === cat).forEach((b) => out.push(sRow(b.name, null, [
      el('button', { class: 'btn', type: 'button', 'aria-label': 'Play ' + b.name, onclick: () => auditionSound(b.id) }, '▶'),
      el('button', { class: 'btn primary', type: 'button', onclick: () => addSfx(b.id) }, '+ Add'),
    ])));
  });
  pane.replaceChildren(...out);
}

/* ---------------------------------------------------------------- style panel (templates, colours, position) */
function setStyle(patch, quiet) {
  if (!quiet) commit();
  Object.assign(state.style, patch);
  applyStyleVars(); saveStyle(); renderList(); renderSheet(); drawNow();
}
async function applyTemplate(t) {
  commit();
  const p = paletteById(t.palette);
  Object.assign(state.style, { tplId: t.id, paletteId: p.id, main: p.main, accent: p.accent, rule: t.rule });
  state.captions.forEach((c) => c.words.forEach((w) => { w.hl = null; }));
  applyStyleVars(); saveStyle();
  setWords(t.words, true);
  renderList(); renderSheet(); persist();
  await useFonts(); drawNow();
  openStylePanel(true);
}

function openStylePanel(keep) {
  const S = state.style;
  const prev = $('#modal-root .modal');
  const keepTop = keep && prev ? prev.scrollTop : 0;
  const keepLeft = keep && prev && $('.tpls', prev) ? $('.tpls', prev).scrollLeft : 0;
  const box = modal([], 'light');
  const body = [];
  body.push(el('div', { class: 'ph' }, el('h3', {}, 'Style'), el('button', { class: 'btn small primary', type: 'button', onclick: closeModal }, 'Done')));

  body.push(el('div', { class: 'sec' }, '1 · Pick a template (one tap changes the whole video)'));
  const row = el('div', { class: 'tpls' });
  TEMPLATES.forEach((t) => row.append(el('button', {
    class: 'tpl' + (t.id === S.tplId ? ' on' : ''), type: 'button', onclick: () => applyTemplate(t),
  },
  el('div', { class: 'tsample' },
    el('span', { style: `font-family:"${t.main.family}";font-weight:${t.main.weight};font-size:${22 * t.main.scale}px;color:${S.main}` }, t.main.upper ? t.sample[0].toUpperCase() : t.sample[0]),
    ' ',
    el('span', { style: `font-family:"${t.accent.family}";font-weight:${t.accent.weight};font-size:${22 * t.accent.scale}px;color:${S.accent}` }, t.sample[1])),
  el('div', { class: 'tname' }, t.name))));
  body.push(row);

  body.push(el('div', { class: 'sec' }, '2 · Colours'));
  const pal = el('div', { class: 'pals' });
  PALETTES.forEach((p) => pal.append(el('button', {
    class: 'pal' + (p.id === S.paletteId ? ' on' : ''), type: 'button', 'aria-label': p.name,
    onclick: () => { setStyle({ paletteId: p.id, main: p.main, accent: p.accent }); openStylePanel(true); },
  }, el('i', { style: `background:${p.main}` }), el('i', { style: `background:${p.accent}` }), el('small', {}, p.name))));
  body.push(pal);
  const mainIn = el('input', { type: 'color', value: S.main, 'aria-label': 'Main colour' });
  const accIn = el('input', { type: 'color', value: S.accent, 'aria-label': 'Second font colour' });
  mainIn.addEventListener('input', () => setStyle({ paletteId: 'custom', main: mainIn.value }, true));
  accIn.addEventListener('input', () => setStyle({ paletteId: 'custom', accent: accIn.value }, true));
  mainIn.addEventListener('change', () => { commit(); });
  body.push(el('div', { class: 'custom' }, el('span', {}, 'Your own colours:'), el('label', {}, 'Main ', mainIn), el('label', {}, 'Second font ', accIn)));

  body.push(el('div', { class: 'sec' }, '3 · Words on screen at a time'));
  body.push(el('div', { class: 'stepper' },
    el('button', { class: 'btn', type: 'button', onclick: () => { regroup(-1); } }, '−'),
    el('b', {}, el('span', { class: 'nwVal' }, String(state.nWords)), ' at a time'),
    el('button', { class: 'btn', type: 'button', onclick: () => { regroup(1); } }, '+')));

  body.push(el('div', { class: 'sec' }, '4 · Which words use the second font'));
  const seg = el('div', { class: 'seg wrap' });
  RULES.forEach((r) => seg.append(el('button', { type: 'button', class: r.id === S.rule ? 'on' : '', onclick: () => {
    setStyle({ rule: r.id }); state.captions.forEach((c) => c.words.forEach((w) => { w.hl = null; })); persist(); openStylePanel(true);
  } }, r.name)));
  body.push(seg);

  body.push(el('div', { class: 'sec' }, '5 · Where the caption goes'));
  body.push(el('p', { class: 'hint' }, 'Drag the caption on the video with your finger.'));
  const dseg = el('div', { class: 'seg' },
    el('button', { type: 'button', class: S.dragAll ? 'on' : '', onclick: () => { setStyle({ dragAll: true }, true); openStylePanel(true); } }, 'Move all captions'),
    el('button', { type: 'button', class: !S.dragAll ? 'on' : '', onclick: () => { setStyle({ dragAll: false }, true); openStylePanel(true); } }, 'Move just this one'));
  body.push(dseg);
  const quick = (label, y) => el('button', { class: 'btn small', type: 'button', onclick: () => {
    commit(); state.captions.forEach((c) => delete c.pos); setStyle({ pos: { x: 0.5, y } }, true); persist();
  } }, label);
  body.push(el('div', { class: 'row' }, quick('Top', 0.2), quick('Middle', 0.5), quick('Lower', 0.72), quick('Bottom', 0.85)));
  body.push(el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: S.shadow ? true : false, onchange: (e) => setStyle({ shadow: e.target.checked }) }), 'Soft shadow (helps reading on bright videos)'));

  box.replaceChildren(...body);
  box.scrollTop = keepTop; row.scrollLeft = keepLeft;
  localStorage.setItem('reel:styled', '1');
}
$('#btnStyle').addEventListener('click', () => openStylePanel());

// Dragging the caption on the preview
const drag = { on: false, moved: false, dx: 0, dy: 0, target: null, guideX: false, guideY: false };
function dragTarget() {
  if (state.style.dragAll) return { get: () => state.style.pos, set: (p) => { state.style.pos = p; } };
  const c = activeCaption(vid.currentTime) || selCap();
  if (!c) return null;
  return { get: () => c.pos || state.style.pos, set: (p) => { c.pos = p; } };
}
preview.addEventListener('pointerdown', (e) => {
  const t = dragTarget();
  if (!t) { toast('Tap a caption in the list first'); return; }
  const r = preview.getBoundingClientRect();
  const p = t.get();
  drag.on = true; drag.moved = false; drag.target = t;
  drag.dx = (e.clientX - r.left) / r.width - p.x; drag.dy = (e.clientY - r.top) / r.height - p.y;
  preview.setPointerCapture(e.pointerId);
  e.preventDefault();
});
preview.addEventListener('pointermove', (e) => {
  if (!drag.on) return;
  const r = preview.getBoundingClientRect();
  let x = (e.clientX - r.left) / r.width - drag.dx, y = (e.clientY - r.top) / r.height - drag.dy;
  x = Math.min(0.97, Math.max(0.03, x)); y = Math.min(0.97, Math.max(0.03, y));
  drag.guideX = Math.abs(x - 0.5) < 0.03; drag.guideY = Math.abs(y - 0.5) < 0.03;
  if (drag.guideX) x = 0.5;
  if (drag.guideY) y = 0.5;
  if (!drag.moved) { commit(); drag.moved = true; }
  drag.target.set({ x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 });
  drawNow();
});
const endDrag = () => { if (!drag.on) return; drag.on = false; drag.guideX = drag.guideY = false; if (drag.moved) { saveStyle(); persist(); } drawNow(); };
preview.addEventListener('pointerup', endDrag);
preview.addEventListener('pointercancel', endDrag);
function drawGuides(ctx, w, h) {
  if (!drag.on) return;
  ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 2; ctx.setLineDash([10, 8]);
  if (drag.guideX) { ctx.beginPath(); ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2, h); ctx.stroke(); }
  if (drag.guideY) { ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke(); }
  ctx.restore();
}

/* ---------------------------------------------------------------- export */
function pickMime() {
  if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) return '';
  const list = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  return list.find((m) => MediaRecorder.isTypeSupported(m)) || '';
}

$('#btnExport').addEventListener('click', () => {
  vid.pause();
  if (!state.captions.length) { toast('Add at least one caption first'); return; }
  const ex = $('#exCanvas');
  const w = Math.min(1080, state.vw);
  ex.width = w; ex.height = Math.round((w * state.vh) / state.vw / 2) * 2;
  drawFrame(ex.getContext('2d'), ex.width, ex.height, state.clips[0].s0);
  $('#exTitle').textContent = 'Export your video';
  $('#exInfo').textContent = 'Exporting takes about as long as your edited video (about ' + Math.ceil(K.total(state.clips)) + ' seconds). Keep Safari open, keep the screen on, and do not switch apps. The video plays quickly on this screen while it is recorded.';
  $('#exResult').hidden = true; $('#exBarWrap').hidden = true; $('#exStatus').textContent = '';
  $('#btnStartExport').hidden = false; $('#btnCancelExport').hidden = true; $('#btnBackEdit').hidden = false;
  show('export');
});
$('#btnBackEdit').addEventListener('click', () => { openEditorKeep(); });
function openEditorKeep() { show('edit'); vid.muted = false; renderList(); renderSheet(); drawNow(); }

let exportToken = 0;
$('#btnStartExport').addEventListener('click', () => {
  // The audio engine must be woken up directly inside this tap, or Safari keeps it silent.
  const ctx = getAudioCtx();
  try { ctx.resume(); } catch { /* ok */ }
  runExport(ctx).catch((err) => { endExportUi(); showError(err, 'export'); });
});
$('#btnCancelExport').addEventListener('click', () => { exportToken++; if (state.exporting) state.exporting.cancel(); });

function endExportUi() {
  $('#btnStartExport').hidden = false; $('#btnCancelExport').hidden = true; $('#btnBackEdit').hidden = false;
  $('#exBarWrap').hidden = true;
  releaseWake();
  try { vid.pause(); } catch { /* ok */ }
}

async function runExport(ctx) {
  if (typeof MediaRecorder === 'undefined') throw new Error('This browser has no video recorder (MediaRecorder).');
  const my = ++exportToken;
  await useFonts();
  await keepAwake();
  $('#btnStartExport').hidden = true; $('#btnCancelExport').hidden = false; $('#btnBackEdit').hidden = true;
  $('#exResult').hidden = true; $('#exBarWrap').hidden = false; $('#exBar').style.width = '0%';
  $('#exStatus').textContent = 'Getting ready…';
  if (!state.audioBuffer) { try { await ensureAudio(); } catch (e) { endExportUi(); showError(e, 'sound'); return; } }

  const ex = $('#exCanvas'), ectx = ex.getContext('2d');
  const stream = ex.captureStream(30);
  const dest = ctx.createMediaStreamDestination();
  let src = null;
  // The original sound follows the picture: it restarts after every cut-out gap.
  const startAudioAt = (t) => {
    try { if (src) src.stop(); } catch { /* ok */ }
    let end = t, i = K.clipIndexAt(state.clips, t);
    if (i < 0) return;
    end = state.clips[i].s1;
    while (i + 1 < state.clips.length && Math.abs(state.clips[i + 1].s0 - end) < 0.001) { i++; end = state.clips[i].s1; }
    src = ctx.createBufferSource(); src.buffer = state.audioBuffer; src.connect(dest);
    src.start(0, t, Math.max(0.01, end - t));
  };
  dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));

  const mime = pickMime();
  log('export mime=' + (mime || 'default'));
  const rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: 6_000_000, audioBitsPerSecond: 128_000 });
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  const stopped = new Promise((res) => (rec.onstop = res));
  let recErr = null;
  rec.onerror = (e) => { recErr = (e && e.error) || new Error('Recorder error'); };

  vid.muted = true;
  vid.pause();
  vid.currentTime = state.clips[0].s0;
  await new Promise((r) => { const t = setTimeout(r, 800); vid.addEventListener('seeked', () => { clearTimeout(t); r(); }, { once: true }); });

  let cancelled = false, hiddenAbort = false;
  const onHide = () => { if (document.hidden) { hiddenAbort = true; cancelled = true; } };
  document.addEventListener('visibilitychange', onHide);
  state.exporting = { cancel: () => { cancelled = true; } };

  await prefetchSfx();
  sfxOut = dest;
  lastSrc = state.clips[0].s0 - 0.001;
  const D = K.total(state.clips);
  rec.start();
  await vid.play();
  startAudioAt(vid.currentTime);
  $('#exStatus').textContent = 'Recording… keep this screen open.';

  let lastT = -1, lastMove = performance.now(), stalled = false;
  await new Promise((resolve) => {
    const frame = () => {
      const r = advancePlayhead(startAudioAt);
      const t = vid.currentTime;
      drawFrame(ectx, ex.width, ex.height, t);
      const o = K.srcToOut(state.clips, t);
      $('#exBar').style.width = Math.min(100, (o / D) * 100).toFixed(1) + '%';
      $('#exStatus').textContent = 'Recording… ' + o.toFixed(0) + ' of ' + Math.ceil(D) + ' seconds';
      if (t !== lastT) { lastT = t; lastMove = performance.now(); }
      if (performance.now() - lastMove > 8000) { stalled = true; return resolve(); }
      if (cancelled || r === 'ended' || vid.ended) return resolve();
      requestAnimationFrame(frame);
    };
    frame();
  });
  document.removeEventListener('visibilitychange', onHide);
  // let the last frames reach the recorder
  { const lc = state.clips[state.clips.length - 1]; drawFrame(ectx, ex.width, ex.height, Math.max(lc.s0, lc.s1 - 0.05)); }
  await new Promise((r) => setTimeout(r, 450));
  try { vid.pause(); } catch { /* ok */ }
  try { if (src) src.stop(); } catch { /* ok */ }
  sfxOut = null;
  if (rec.state !== 'inactive') rec.stop();
  await stopped;
  stream.getTracks().forEach((t) => t.stop());
  state.exporting = null;
  vid.muted = false;
  endExportUi();

  if (my !== exportToken && cancelled && !hiddenAbort) { $('#exStatus').textContent = 'Stopped.'; return; }
  if (hiddenAbort) { const e = new Error('You left the page while exporting, so Safari paused it. Stay on this screen until it finishes.'); e.name = 'ExportInterrupted'; throw e; }
  if (cancelled) { $('#exStatus').textContent = 'Stopped.'; return; }
  if (stalled) throw new Error('The video stopped moving during export (no progress for 8 seconds).');
  if (recErr) throw recErr;

  const type = rec.mimeType || mime || 'video/mp4';
  const blob = new Blob(chunks, { type });
  log('export done ' + blob.size + ' bytes ' + type);
  if (blob.size < 2000) throw new Error('The exported video is empty (' + blob.size + ' bytes).');
  const ext = /mp4/.test(type) ? 'mp4' : 'webm';
  const base = (state.file.name || 'video').replace(/\.[^.]+$/, '').replace(/[^\w\-]+/g, '_').slice(0, 40);
  const file = new File([blob], base + '-captions.' + ext, { type: type.split(';')[0] });
  showExportResult(file);
}

function showExportResult(file) {
  $('#exTitle').textContent = 'Your video is ready';
  $('#exStatus').textContent = 'Size: ' + MB(file.size) + ' MB';
  const url = URL.createObjectURL(file);
  const v = $('#exVideo');
  v.src = url;
  const a = $('#btnDownload');
  a.href = url; a.download = file.name;
  $('#exResult').hidden = false;
  $('#btnStartExport').hidden = true;
  $('#btnSave').onclick = async () => {
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Reel' });
      } else {
        a.click();
        toast('Your browser cannot open the share sheet. Downloading instead.');
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return; // you closed the sheet
      showError(e, 'saving');
    }
  };
  if (/webm/.test(file.type)) $('#exInfo').textContent = 'Note: this browser made a .webm file. iPhone Safari makes .mp4, which Photos accepts.';
  else $('#exInfo').textContent = 'Tap “Save to Photos”, then “Save Video” on the sheet.';
}

/* ---------------------------------------------------------------- misc */
$('#btnHome').addEventListener('click', () => {
  confirmBox('Start over?', 'Your captions for this video are saved on this phone. You can choose the same video later to bring them back.', 'Start over', () => {
    stopWorker(); vid.pause(); show('pick');
  }, true);
});

// Did Safari close the page by itself last time?
function checkCrash() {
  let r = null;
  try { r = JSON.parse(localStorage.getItem(RUN_KEY) || 'null'); } catch { /* ok */ }
  if (!r) return;
  try { localStorage.removeItem(RUN_KEY); } catch { /* ok */ }
  state.prevRun = r;
  const n = $('#crashNote');
  n.hidden = false;
  const where = r.phase ? ' It stopped at: “' + r.phase + '”.' : '';
  let msg;
  if (r.hidden) {
    msg = 'The page stopped because you left it while it was working (iPhone pauses and closes pages in the background).' + where + ' Tap “Choose video”, then “Make captions”, and stay on this page with the screen on until it finishes.';
  } else if (/reading the sound/.test(r.phase || '')) {
    msg = 'Safari closed the page while reading the sound of the video (' + r.mb + ' MB, ' + r.sec + ' s). Big video files can run the phone out of memory. Try a smaller or shorter video: save it again with a lower quality, or trim it.';
  } else if (r.quality === 'accurate') {
    settings.quality = 'fast'; saveSettings();
    $('input[name=quality][value=fast]').checked = true;
    msg = 'Safari closed the page while making captions, probably because the phone ran out of memory.' + where + ' I switched you to “Faster”. Tap “Choose video” and try again.';
  } else {
    settings.safe = true; saveSettings(); $('#safeMode').checked = true;
    msg = 'Safari closed the page even on “Faster”.' + where + ' I turned on Safe mode (slower, but gentler on memory). Close other apps and tabs, then try again with a short video (under 30 seconds).';
  }
  n.replaceChildren(el('div', {}, msg), el('button', { class: 'btn small', type: 'button', style: 'margin-top:10px', onclick: () => $('#btnLog').click() }, 'Show details'));
}

loadSettings();
loadStyle();
useFonts();
checkCrash();
show('pick');
log('app ready v' + APP_VERSION);

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch((e) => log('service worker failed: ' + e.message));
}
