// Clip timeline maths. A clip is a piece of the ORIGINAL video: { id, s0, s1, tr }
// s0/s1 are seconds in the original video. tr = transition INTO this clip ({type, dur}) or null.
// Captions and sounds are stored in original-video seconds, so cutting never moves them.

let nextClipId = 1;
export const MIN_CLIP = 0.3;

export function makeClips(duration) { return [{ id: nextClipId++, s0: 0, s1: duration, tr: null }]; }
export function syncClipIds(clips) { nextClipId = Math.max(nextClipId, ...clips.map((c) => c.id + 1)); }

export function layout(clips) {
  let t = 0;
  for (const c of clips) { c.out = t; t += c.s1 - c.s0; }
  return t; // total length of the edited video
}
export function total(clips) { return clips.reduce((a, c) => a + (c.s1 - c.s0), 0); }

export function clipIndexAt(clips, t) {
  for (let i = 0; i < clips.length; i++) if (t >= clips[i].s0 && t < clips[i].s1) return i;
  return -1;
}
export function srcToOut(clips, t) {
  layout(clips);
  for (const c of clips) {
    if (t < c.s0) return c.out;
    if (t < c.s1) return c.out + (t - c.s0);
  }
  const last = clips[clips.length - 1];
  return last.out + (last.s1 - last.s0);
}
export function outToSrc(clips, o) {
  layout(clips);
  for (const c of clips) if (o < c.out + (c.s1 - c.s0)) return c.s0 + Math.max(0, o - c.out);
  return clips[clips.length - 1].s1;
}

// Split the clip that contains source time t. Returns the new clip's index or -1.
export function split(clips, t) {
  const i = clipIndexAt(clips, t);
  if (i < 0) return -1;
  const c = clips[i];
  if (t - c.s0 < MIN_CLIP || c.s1 - t < MIN_CLIP) return -1;
  const b = { id: nextClipId++, s0: t, s1: c.s1, tr: null };
  c.s1 = t;
  clips.splice(i + 1, 0, b);
  return i + 1;
}
export function canJoin(clips, i) {
  return i >= 0 && i < clips.length - 1 && Math.abs(clips[i].s1 - clips[i + 1].s0) < 0.001;
}
export function join(clips, i) {
  if (!canJoin(clips, i)) return false;
  clips[i].s1 = clips[i + 1].s1;
  clips.splice(i + 1, 1);
  return true;
}
export function remove(clips, i) {
  if (clips.length <= 1) return false;
  clips.splice(i, 1);
  if (clips[0]) clips[0].tr = null;
  return true;
}
// Move the start or end edge of a clip by d seconds, staying inside the neighbours.
export function trim(clips, i, edge, d, duration) {
  const c = clips[i];
  if (edge === 'start') {
    const lo = i > 0 ? clips[i - 1].s1 : 0;
    c.s0 = Math.round(Math.min(c.s1 - MIN_CLIP, Math.max(lo, c.s0 + d)) * 100) / 100;
  } else {
    const hi = i < clips.length - 1 ? clips[i + 1].s0 : duration;
    c.s1 = Math.round(Math.max(c.s0 + MIN_CLIP, Math.min(hi, c.s1 + d)) * 100) / 100;
  }
}

// Which transition (if any) is playing at output time o? Returns { type, u } with u in 0..1
export function transitionAt(clips, o) {
  layout(clips);
  for (let i = 1; i < clips.length; i++) {
    const tr = clips[i].tr;
    if (!tr || tr.type === 'none') continue;
    const half = Math.min(tr.dur, clips[i].s1 - clips[i].s0, clips[i - 1].s1 - clips[i - 1].s0) / 2;
    const cut = clips[i].out;
    if (o >= cut - half && o <= cut + half && half > 0) return { type: tr.type, u: (o - (cut - half)) / (2 * half) };
  }
  return null;
}
