// Transition effects played at the cut between two clips (like CapCut). They only need the
// current frame, so they work with a single video element.

export const TRANSITIONS = [
  { id: 'none', name: 'None', icon: '∅' },
  { id: 'fade', name: 'Fade to black', icon: '◐' },
  { id: 'flash', name: 'White flash', icon: '✺' },
  { id: 'zoom', name: 'Zoom punch', icon: '⤢' },
  { id: 'whip', name: 'Whip pan', icon: '⇄' },
  { id: 'glitch', name: 'Glitch', icon: '▤' },
  { id: 'shake', name: 'Shake', icon: '≋' },
  { id: 'spin', name: 'Spin', icon: '⟳' },
];
export const trById = (id) => TRANSITIONS.find((t) => t.id === id) || TRANSITIONS[0];

const ease = (x) => x * x * (3 - 2 * x);
const peak = (u) => Math.sin(Math.PI * u); // 0 -> 1 -> 0, highest at the cut

// Draws the video frame with the effect. Returns a function to call AFTER the captions are
// drawn (for overlays like fade and flash).
export function drawTransition(ctx, w, h, type, u, video) {
  const p = peak(u);
  const draw = () => ctx.drawImage(video, 0, 0, w, h);
  let over = null;
  switch (type) {
    case 'fade':
      draw(); over = () => { ctx.fillStyle = `rgba(0,0,0,${Math.min(1, p * 1.1)})`; ctx.fillRect(0, 0, w, h); };
      break;
    case 'flash':
      draw(); over = () => { ctx.fillStyle = `rgba(255,255,255,${Math.pow(p, 1.6)})`; ctx.fillRect(0, 0, w, h); };
      break;
    case 'zoom': {
      const s = 1 + 0.35 * p;
      ctx.save(); ctx.translate(w / 2, h / 2); ctx.scale(s, s); ctx.translate(-w / 2, -h / 2); draw(); ctx.restore();
      over = () => { ctx.fillStyle = `rgba(255,255,255,${0.35 * p * p})`; ctx.fillRect(0, 0, w, h); };
      break;
    }
    case 'whip': {
      const dx = u < 0.5 ? -ease(u * 2) * w : (1 - ease((u - 0.5) * 2)) * w;
      const amount = Math.abs(dx) / w;
      for (let k = 3; k >= 0; k--) { // trailing copies fake motion blur
        ctx.globalAlpha = k === 0 ? 1 : 0.22;
        ctx.drawImage(video, dx - Math.sign(dx) * k * amount * w * 0.08, 0, w, h);
      }
      ctx.globalAlpha = 1;
      break;
    }
    case 'glitch': {
      draw();
      const seed = Math.floor(u * 24);
      const rnd = (n) => { const x = Math.sin(seed * 12.9898 + n * 78.233) * 43758.5453; return x - Math.floor(x); };
      const vw = video.videoWidth || w, vh = video.videoHeight || h;
      for (let k = 0; k < 9; k++) {
        const y = rnd(k) * h, sh = (0.02 + rnd(k + 20) * 0.09) * h, off = (rnd(k + 40) - 0.5) * 0.25 * w * p;
        ctx.drawImage(video, 0, (y / h) * vh, vw, (sh / h) * vh, off, y, w, sh);
      }
      over = () => { ctx.fillStyle = `rgba(0,255,220,${0.10 * p})`; ctx.fillRect(0, 0, w, h); };
      break;
    }
    case 'shake': {
      const a = 0.035 * p * w;
      ctx.save(); ctx.translate(w / 2 + Math.sin(u * 60) * a, h / 2 + Math.cos(u * 47) * a);
      ctx.rotate(Math.sin(u * 33) * 0.03 * p); ctx.scale(1.08, 1.08); ctx.translate(-w / 2, -h / 2); draw(); ctx.restore();
      break;
    }
    case 'spin': {
      const s = 1 + 0.45 * p;
      ctx.save(); ctx.translate(w / 2, h / 2); ctx.rotate(ease(u) * Math.PI * 2); ctx.scale(s, s); ctx.translate(-w / 2, -h / 2); draw(); ctx.restore();
      break;
    }
    default: draw();
  }
  return over;
}
