// Reel Studio - speech-to-text worker.
// Runs Whisper on the phone (nothing is sent to any server except the one-time
// model download from huggingface.co). Runs in the background so the page stays alive.

let step = 'start';
const attempts = [];

function post(type, data) {
  self.postMessage(Object.assign({ type }, data || {}));
}

self.onmessage = async (e) => {
  const m = e.data;
  if (!m || m.type !== 'start') return;
  try {
    await run(m);
  } catch (err) {
    post('error', {
      message: String((err && err.message) || err),
      name: (err && err.name) || 'Error',
      stack: String((err && err.stack) || '').slice(0, 1200),
      step,
      attempts,
    });
  }
};

// Which model files to try, best first. If a name is missing on the server we try the next one.
const MODELS = {
  accurate: ['onnx-community/whisper-small_timestamped', 'Xenova/whisper-small'],
  fast: ['onnx-community/whisper-base_timestamped', 'Xenova/whisper-base'],
};

async function hasGpu() {
  try {
    if (!self.navigator || !navigator.gpu) return { ok: false, f16: false };
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) return { ok: false, f16: false };
    return { ok: true, f16: adapter.features && adapter.features.has('shader-f16') };
  } catch (e) {
    return { ok: false, f16: false };
  }
}

async function run(m) {
  step = 'loading the speech library';
  post('status', { phase: 'library', text: 'Starting the speech engine…' });
  const T = await import(new URL('./vendor/transformers.min.js', import.meta.url).href);
  const { pipeline, env } = T;
  env.allowLocalModels = false;
  env.useBrowserCache = true;
  env.backends.onnx.wasm.wasmPaths = new URL('./vendor/', import.meta.url).href;
  env.backends.onnx.wasm.numThreads = 1; // GitHub Pages cannot enable multi-threading

  // Download progress (all files added together)
  const files = {};
  const progress_callback = (p) => {
    if (!p) return;
    if (p.status === 'progress' && p.file) {
      files[p.file] = { loaded: p.loaded || 0, total: p.total || 0 };
      let loaded = 0, total = 0;
      for (const k in files) { loaded += files[k].loaded; total += files[k].total; }
      post('download', { loaded, total });
    } else if (p.status === 'initiate' || p.status === 'download') {
      post('status', { phase: 'download', text: 'Getting the speech model…' });
    }
  };

  // Decide engines to try
  const gpu = m.safeMode ? { ok: false, f16: false } : await hasGpu();
  const engines = [];
  if (gpu.ok) engines.push('webgpu');
  engines.push('wasm');

  let asr = null;
  let usedEngine = '';
  let usedModel = '';
  step = 'loading the speech model';
  outer: for (const engine of engines) {
    for (const id of MODELS[m.quality] || MODELS.accurate) {
      try {
        post('status', { phase: 'download', text: 'Loading the speech model…' });
        const opts = { progress_callback };
        if (engine === 'webgpu') {
          opts.device = 'webgpu';
          opts.dtype = {
            encoder_model: gpu.f16 ? 'fp16' : 'fp32',
            decoder_model_merged: 'q4',
          };
        } else {
          opts.device = 'wasm';
          opts.dtype = { encoder_model: 'q8', decoder_model_merged: 'q8' };
        }
        asr = await pipeline('automatic-speech-recognition', id, opts);
        usedEngine = engine;
        usedModel = id;
        break outer;
      } catch (err) {
        attempts.push(engine + ' + ' + id + ': ' + String((err && err.message) || err).slice(0, 300));
        asr = null;
      }
    }
  }
  if (!asr) {
    throw new Error('Could not load any speech model.');
  }
  post('engine', { engine: usedEngine, model: usedModel });

  // Listen, one window at a time (so we can show progress and stop cleanly)
  step = 'listening to the audio';
  const audio = m.audio; // Float32Array, 16 kHz mono
  const sr = 16000;
  const windows = planWindows(audio, sr);
  const out = [];
  let wordMode = !!m.wordTimestamps;
  for (let i = 0; i < windows.length; i++) {
    const [a, b] = windows[i];
    post('part', { index: i + 1, total: windows.length });
    const slice = audio.subarray(a, b);
    if (rms(slice) < 0.002) continue; // silence: skip, avoids made-up words
    const offset = a / sr;
    const opts = {
      task: m.task,
      return_timestamps: wordMode ? 'word' : true,
    };
    if (m.language) opts.language = m.language;
    let res;
    try {
      res = await asr(slice, opts);
    } catch (err) {
      if (wordMode) {
        // Word timing failed on this engine; fall back to phrases for the whole video
        post('status', { phase: 'listen', text: 'Switching to phrase timing…' });
        wordMode = false;
        opts.return_timestamps = true;
        res = await asr(slice, opts);
        post('wordsFailed', {});
      } else {
        throw err;
      }
    }
    const chunks = (res && res.chunks) || [];
    const winEnd = b / sr;
    for (const c of chunks) {
      const text = String(c.text || '').trim();
      if (!text) continue;
      const ts = c.timestamp || [null, null];
      let s = ts[0], e2 = ts[1];
      if (s == null) s = null;
      if (e2 == null) e2 = null;
      out.push({
        text,
        start: s == null ? null : s + offset,
        end: e2 == null ? (s == null ? null : Math.min(s + 0.4 + offset, winEnd)) : e2 + offset,
      });
    }
    post('partDone', { index: i + 1, total: windows.length });
  }
  step = 'finishing';
  post('result', { chunks: out, engine: usedEngine, model: usedModel, wordMode });
}

function rms(a) {
  let s = 0;
  const n = Math.min(a.length, 160000);
  const stepSize = Math.max(1, Math.floor(a.length / n));
  let c = 0;
  for (let i = 0; i < a.length; i += stepSize) { s += a[i] * a[i]; c++; }
  return Math.sqrt(s / Math.max(1, c));
}

// Cut the audio into pieces of at most ~28 s, cutting at the quietest spot near the end
// so we do not slice through a word.
function planWindows(audio, sr) {
  const total = audio.length;
  const maxLen = 28 * sr;
  const minLen = 20 * sr;
  const frame = Math.floor(0.05 * sr);
  const res = [];
  let start = 0;
  while (start < total) {
    if (total - start <= 30 * sr) { res.push([start, total]); break; }
    let best = start + maxLen, bestE = Infinity;
    for (let p = start + minLen; p <= start + maxLen; p += frame) {
      let e = 0;
      for (let i = p; i < p + frame && i < total; i++) e += audio[i] * audio[i];
      if (e < bestE) { bestE = e; best = p + (frame >> 1); }
    }
    res.push([start, best]);
    start = best;
  }
  return res.filter(([a, b]) => b - a > 0.3 * sr);
}
