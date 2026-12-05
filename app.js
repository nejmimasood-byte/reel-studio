// Reel Studio v1 - everything runs on your device.
const APP_VERSION = '1.0.0';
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
  const back = el('div', { class: 'modal-back' }, box);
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
};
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
      flat.push({ t: w, start: t, end: t + d, hl: false });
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
    caps.push(newCap(cur[0].start, cur[cur.length - 1].end, cur.map((w) => ({ t: w.t, hl: !!w.hl }))));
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
function snapshot() { return JSON.stringify({ captions: state.captions, nWords: state.nWords }); }
function commit() {
  state.history.push(snapshot());
  if (state.history.length > 40) state.history.shift();
  $('#btnUndo').disabled = false;
}
function afterChange() { sortCaps(); renderList(); renderSheet(); persist(); }
$('#btnUndo').addEventListener('click', () => {
  const s = state.history.pop();
  if (!s) return;
  const o = JSON.parse(s);
  state.captions = o.captions; state.nWords = o.nWords;
  if (!state.captions.find((c) => c.id === state.selectedId)) state.selectedId = null;
  $('#btnUndo').disabled = state.history.length === 0;
  updateGrouper(); afterChange(); drawNow();
});
function fileKey() { return state.file ? 'reel:caps:' + state.file.name + ':' + state.file.size + ':' + state.file.lastModified : null; }
function persist() {
  const k = fileKey();
  if (!k) return;
  try { localStorage.setItem(k, JSON.stringify({ captions: state.captions, nWords: state.nWords, mode: settings.mode, savedAt: Date.now() })); } catch { /* storage full: ok */ }
}

/* ---------------------------------------------------------------- drawing (preview + export share this) */
// Brand fonts (files in /fonts). White = Playfair Display Bold, yellow = Playfair Display Bold Italic.
const FONT_BOLD = (s) => `700 ${s}px "Playfair Display", Georgia, serif`;
const FONT_FANCY = (s) => `italic 700 ${s}px "Playfair Display", Georgia, serif`;
async function loadFonts() {
  try {
    await Promise.all([document.fonts.load('700 40px "Playfair Display"'), document.fonts.load('italic 700 40px "Playfair Display"'), document.fonts.load('700 40px "Caveat"')]);
    log('fonts ready');
  } catch (e) { log('fonts failed: ' + e.message); }
}
loadFonts();

function drawCaption(ctx, w, h, cap) {
  const n = cap.words.length;
  if (!n) return;
  const maxW = w * 0.9;
  let size = w * (n === 1 ? 0.15 : n === 2 ? 0.12 : 0.095);
  const layout = (sz) => {
    const items = cap.words.map((wd, i) => {
      let txt = wd.t;
      if (i === n - 1) txt = txt.replace(/[.,;:]+$/, '');
      ctx.font = wd.hl ? FONT_FANCY(sz) : FONT_BOLD(sz);
      return { txt, hl: wd.hl, w: ctx.measureText(txt).width };
    });
    ctx.font = FONT_BOLD(sz);
    const space = ctx.measureText(' ').width;
    const lines = [];
    let cur = { items: [], w: 0 };
    for (const it of items) {
      if (cur.items.length && cur.w + space + it.w > maxW) { lines.push(cur); cur = { items: [it], w: it.w }; }
      else { cur.w = cur.items.length ? cur.w + space + it.w : it.w; cur.items.push(it); }
    }
    lines.push(cur);
    return { lines, space };
  };
  let L = layout(size);
  while (L.lines.some((l) => l.w > maxW) && size > 12) { size *= 0.92; L = layout(size); }
  const lineH = size * 1.18;
  let y = h / 2 - (L.lines.length * lineH) / 2 + lineH / 2;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  for (const line of L.lines) {
    let x = w / 2 - line.w / 2;
    for (const it of line.items) {
      ctx.font = it.hl ? FONT_FANCY(size) : FONT_BOLD(size);
      ctx.lineWidth = size * 0.17;
      ctx.strokeStyle = 'rgba(0,0,0,.9)';
      ctx.strokeText(it.txt, x, y);
      ctx.fillStyle = it.hl ? '#FFD60A' : '#FFFFFF';
      ctx.fillText(it.txt, x, y);
      x += it.w + L.space;
    }
    y += lineH;
  }
}
function activeCaption(t) {
  let found = null;
  for (const c of state.captions) if (c.start <= t && t < c.end) found = c;
  return found;
}
function drawFrame(ctx, w, h, t) {
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  if (vid.readyState >= 2) { try { ctx.drawImage(vid, 0, 0, w, h); } catch { /* frame not ready */ } }
  const c = activeCaption(t);
  if (c) drawCaption(ctx, w, h, c);
  return c;
}
function drawNow() { if (state.vw) drawFrame(pctx, preview.width, preview.height, vid.currentTime); }

let lastActive = null;
function previewLoop() {
  if (state.screen === 'edit') {
    const t = vid.currentTime;
    const c = drawFrame(pctx, preview.width, preview.height, t);
    const id = c ? c.id : null;
    if (id !== lastActive) { lastActive = id; markNow(id); }
    if (!vid.paused && state.playUntil != null && t >= state.playUntil) { vid.pause(); state.playUntil = null; }
    $('#timeLabel').textContent = fmtClock(t) + ' / ' + fmtClock(state.duration).slice(0, -2);
    if (!seekDragging) $('#seek').value = String(Math.round((t / (state.duration || 1)) * 1000));
    $('#btnPlay').textContent = vid.paused ? '▶ Play' : '❚❚ Pause';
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
  state.file = f; state.audioBuffer = null; state.audio16k = null; state.captions = []; state.history = []; state.selectedId = null;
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
  $('#btnMake').disabled = false;
  $('#makeHint').textContent = 'The first time, the app downloads the speech model. After that it works without internet.';

  const saved = (() => { try { return JSON.parse(localStorage.getItem(fileKey()) || 'null'); } catch { return null; } })();
  if (saved && saved.captions && saved.captions.length) {
    modal([
      el('h3', {}, 'Found your earlier captions'),
      el('p', {}, 'You already made captions for this video. Use them?'),
      el('div', { class: 'row' },
        el('button', { class: 'btn', type: 'button', onclick: closeModal }, 'No, start fresh'),
        el('button', { class: 'btn primary', type: 'button', onclick: () => { closeModal(); state.captions = saved.captions; state.nWords = saved.nWords || 1; nextId = Math.max(nextId, ...state.captions.map((c) => c.id + 1)); openEditor(); } }, 'Yes, use them')),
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
    state.history = []; $('#btnUndo').disabled = true;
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
  vid.muted = false;
  vid.currentTime = 0.01;
  setTimeout(drawNow, 150);
}
function updateGrouper() {
  $('#nWords').textContent = String(state.nWords);
  $('#nWordsS').textContent = state.nWords === 1 ? '' : 's';
  $('#btnFewer').disabled = state.nWords <= 1;
  $('#btnMore').disabled = state.nWords >= 6;
}
function regroup(delta) {
  const n = Math.min(6, Math.max(1, state.nWords + delta));
  if (n === state.nWords) return;
  commit();
  const flat = capsToFlat([...state.captions].sort((a, b) => a.start - b.start));
  state.nWords = n;
  state.captions = groupFlat(flat, n);
  state.selectedId = null;
  updateGrouper(); afterChange(); drawNow();
  toast('Now ' + n + ' word' + (n === 1 ? '' : 's') + ' at a time');
}
$('#btnFewer').addEventListener('click', () => regroup(-1));
$('#btnMore').addEventListener('click', () => regroup(1));

function wordsEl(c) {
  const f = document.createDocumentFragment();
  c.words.forEach((w, i) => {
    if (i) f.append(' ');
    f.append(w.hl ? el('span', { class: 'y' }, w.t) : w.t);
  });
  return f;
}
function renderList() {
  const ul = $('#list');
  ul.replaceChildren(...state.captions.map((c) => el('li', {
    'data-id': c.id, class: c.id === state.selectedId ? 'sel' : '', role: 'button', tabindex: '0',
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
  $('#sheet').hidden = !c;
  $('#s-edit').classList.toggle('has-sheet', !!c);
  if (!c) return;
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
$$('#stepSeg button').forEach((b) => b.addEventListener('click', () => {
  state.step = Number(b.dataset.s);
  $$('#stepSeg button').forEach((x) => x.classList.toggle('on', x === b));
}));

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
      hl: old.length === ws.length ? old[i].hl : !!(old.find((o) => o.t.toLowerCase() === t.toLowerCase()) || {}).hl,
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

// yellow style
$('#btnYellow').addEventListener('click', () => {
  const c = selCap(); if (!c) return;
  if (c.words.length === 1) { commit(); c.words[0].hl = !c.words[0].hl; afterChange(); drawNow(); return; }
  const chips = el('div', { class: 'chips' });
  const draw = () => chips.replaceChildren(...c.words.map((w, i) => el('button', {
    class: 'chip' + (w.hl ? ' y' : ''), type: 'button',
    onclick: () => { w.hl = !w.hl; draw(); drawNow(); },
  }, w.t)));
  commit(); draw();
  modal([
    el('h3', {}, 'Tap the words to make yellow'),
    chips,
    el('div', { class: 'row' },
      el('button', { class: 'btn', type: 'button', onclick: () => { c.words.forEach((w) => (w.hl = false)); draw(); drawNow(); } }, 'None'),
      el('button', { class: 'btn', type: 'button', onclick: () => { c.words.forEach((w) => (w.hl = true)); draw(); drawNow(); } }, 'All'),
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
  const c = newCap(r2(start), r2(Math.min(state.duration, start + 0.6)), [{ t: 'word', hl: false }]);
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

// transport
let seekDragging = false;
const seek = $('#seek');
seek.addEventListener('input', () => { seekDragging = true; vid.currentTime = (Number(seek.value) / 1000) * state.duration; });
seek.addEventListener('change', () => { seekDragging = false; });
$('#btnPlay').addEventListener('click', () => {
  if (vid.paused) { state.playUntil = null; if (vid.ended || vid.currentTime >= state.duration - 0.05) vid.currentTime = 0; vid.muted = false; vid.play().catch((e) => showError(e, 'play')); }
  else vid.pause();
});
vid.addEventListener('seeked', () => { if (state.screen === 'edit') drawNow(); });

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
  drawFrame(ex.getContext('2d'), ex.width, ex.height, 0);
  $('#exTitle').textContent = 'Export your video';
  $('#exInfo').textContent = 'Exporting takes about as long as your video (about ' + Math.ceil(state.duration) + ' seconds). Keep Safari open, keep the screen on, and do not switch apps. The video plays quickly on this screen while it is recorded.';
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
  await loadFonts();
  await keepAwake();
  $('#btnStartExport').hidden = true; $('#btnCancelExport').hidden = false; $('#btnBackEdit').hidden = true;
  $('#exResult').hidden = true; $('#exBarWrap').hidden = false; $('#exBar').style.width = '0%';
  $('#exStatus').textContent = 'Getting ready…';
  if (!state.audioBuffer) { try { await ensureAudio(); } catch (e) { endExportUi(); showError(e, 'sound'); return; } }

  const ex = $('#exCanvas'), ectx = ex.getContext('2d');
  const stream = ex.captureStream(30);
  const dest = ctx.createMediaStreamDestination();
  const src = ctx.createBufferSource();
  src.buffer = state.audioBuffer;
  src.connect(dest);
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
  vid.currentTime = 0;
  await new Promise((r) => { const t = setTimeout(r, 800); vid.addEventListener('seeked', () => { clearTimeout(t); r(); }, { once: true }); });

  let cancelled = false, hiddenAbort = false;
  const onHide = () => { if (document.hidden) { hiddenAbort = true; cancelled = true; } };
  document.addEventListener('visibilitychange', onHide);
  state.exporting = { cancel: () => { cancelled = true; } };

  rec.start();
  await vid.play();
  src.start(0, vid.currentTime);
  $('#exStatus').textContent = 'Recording… keep this screen open.';

  let lastT = -1, lastMove = performance.now(), stalled = false;
  await new Promise((resolve) => {
    const frame = () => {
      const t = vid.currentTime;
      drawFrame(ectx, ex.width, ex.height, t);
      $('#exBar').style.width = Math.min(100, (t / state.duration) * 100).toFixed(1) + '%';
      $('#exStatus').textContent = 'Recording… ' + t.toFixed(0) + ' of ' + Math.ceil(state.duration) + ' seconds';
      if (t !== lastT) { lastT = t; lastMove = performance.now(); }
      if (performance.now() - lastMove > 8000) { stalled = true; return resolve(); }
      if (cancelled || vid.ended || t >= state.duration - 0.04) return resolve();
      requestAnimationFrame(frame);
    };
    frame();
  });
  document.removeEventListener('visibilitychange', onHide);
  // let the last frames reach the recorder
  drawFrame(ectx, ex.width, ex.height, Math.max(0, state.duration - 0.05));
  await new Promise((r) => setTimeout(r, 450));
  try { vid.pause(); } catch { /* ok */ }
  try { src.stop(); } catch { /* ok */ }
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
checkCrash();
show('pick');
log('app ready v' + APP_VERSION);

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch((e) => log('service worker failed: ' + e.message));
}
