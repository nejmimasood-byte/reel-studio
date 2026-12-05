// Caption looks: templates (font pairs), colour combos, and the drawing code.
// Plain text, no outline. Used by both the preview and the export so they match exactly.

export const PALETTES = [
  { id: 'classic', name: 'Classic', main: '#FFFFFF', accent: '#FFD60A' },
  { id: 'blush', name: 'Blush', main: '#FFFFFF', accent: '#FF8FB1' },
  { id: 'ocean', name: 'Ocean', main: '#FFFFFF', accent: '#5BE0FF' },
  { id: 'mint', name: 'Mint', main: '#F4FFF8', accent: '#7CFFB2' },
  { id: 'sunset', name: 'Sunset', main: '#FFF1E0', accent: '#FF7A3D' },
  { id: 'lavender', name: 'Lavender', main: '#FFFFFF', accent: '#C9A7FF' },
  { id: 'cherry', name: 'Cherry', main: '#FFF6E5', accent: '#FF3B4E' },
  { id: 'gold', name: 'Champagne', main: '#FFFFFF', accent: '#F5C26B' },
  { id: 'ink', name: 'Ink (for light videos)', main: '#111111', accent: '#E4002B' },
];

// main = the first font, accent = the second (handwriting / script) font
export const TEMPLATES = [
  { id: 'editorial', name: 'Editorial', sample: ['Dream', 'big'], palette: 'classic', words: 2, rule: 'last', size: 1,
    main: { family: 'Playfair Display', weight: 700, scale: 1 }, accent: { family: 'Caveat', weight: 700, scale: 1.35 } },
  { id: 'cleanscript', name: 'Clean Script', sample: ['Feel', 'good'], palette: 'blush', words: 2, rule: 'last', size: 0.95,
    main: { family: 'Montserrat', weight: 700, scale: 0.9 }, accent: { family: 'Pacifico', weight: 400, scale: 1.05 } },
  { id: 'softhand', name: 'Soft Hand', sample: ['Just', 'breathe'], palette: 'lavender', words: 1, rule: 'key', size: 1,
    main: { family: 'Poppins', weight: 600, scale: 0.95 }, accent: { family: 'Dancing Script', weight: 700, scale: 1.3 } },
  { id: 'poster', name: 'Poster', sample: ['MAKE', 'it'], palette: 'sunset', words: 1, rule: 'key', size: 1.05,
    main: { family: 'Bebas Neue', weight: 400, scale: 1.25, upper: true }, accent: { family: 'Permanent Marker', weight: 400, scale: 0.9 } },
  { id: 'vogue', name: 'Vogue', sample: ['Pure', 'love'], palette: 'gold', words: 2, rule: 'last', size: 1,
    main: { family: 'Cormorant Garamond', weight: 700, scale: 1.2 }, accent: { family: 'Great Vibes', weight: 400, scale: 1.45 } },
  { id: 'notebook', name: 'Notebook', sample: ['Note', 'to self'], palette: 'mint', words: 2, rule: 'last', size: 1,
    main: { family: 'Space Grotesk', weight: 700, scale: 1 }, accent: { family: 'Reenie Beanie', weight: 400, scale: 1.7 } },
  { id: 'retro', name: 'Retro', sample: ['Good', 'vibes'], palette: 'cherry', words: 1, rule: 'key', size: 1,
    main: { family: 'DM Serif Display', weight: 400, scale: 1.05 }, accent: { family: 'Yellowtail', weight: 400, scale: 1.3 } },
  { id: 'friendly', name: 'Friendly', sample: ['Hey', 'you'], palette: 'ocean', words: 2, rule: 'last', size: 1,
    main: { family: 'Nunito', weight: 800, scale: 1 }, accent: { family: 'Kalam', weight: 700, scale: 1.1 } },
];

export const RULES = [
  { id: 'key', name: 'Key words' },
  { id: 'last', name: 'Last word' },
  { id: 'alt', name: 'Every other' },
  { id: 'all', name: 'All' },
  { id: 'none', name: 'None' },
];

export const tplById = (id) => TEMPLATES.find((t) => t.id === id) || TEMPLATES[0];
export const paletteById = (id) => PALETTES.find((p) => p.id === id) || PALETTES[0];

export function defaultStyle() {
  const t = TEMPLATES[0];
  const p = paletteById(t.palette);
  return { tplId: t.id, paletteId: p.id, main: p.main, accent: p.accent, rule: t.rule, shadow: false, pos: { x: 0.5, y: 0.5 }, dragAll: true };
}

export function fontCss(f, px) {
  return `${f.weight} ${px}px "${f.family}", system-ui, sans-serif`;
}
export function loadTemplateFonts(tpl) {
  return Promise.all([tpl.main, tpl.accent].map((f) => document.fonts.load(fontCss(f, 40), 'Abc')));
}

const STOP = new Set(('a an the and or but if so as of at by for from in into on onto to up with is are was were be been am do does did ' +
  'i me my we our you your he him his she her it its they them their this that these those there here not no yes oh just very too ' +
  'have has had will would can could should than then what when who how why which about like really also').split(' '));
const clean = (s) => s.toLowerCase().replace(/[^a-z']/g, '');

// Should this word use the second (accent) font?
export function isAccent(cap, wi, capIndex, rule) {
  const w = cap.words[wi];
  if (w.hl === true) return true;
  if (w.hl === false) return false;
  const n = cap.words.length;
  switch (rule) {
    case 'none': return false;
    case 'all': return true;
    case 'alt': return capIndex % 2 === 1;
    case 'last': if (n > 1) return wi === n - 1; // single words fall through to key words
    // eslint-disable-next-line no-fallthrough
    default: {
      if (n === 1) { const c = clean(w.t); return c.length >= 5 && !STOP.has(c); }
      let best = -1, bl = 0;
      cap.words.forEach((x, i) => { const c = clean(x.t); if (c.length >= 4 && !STOP.has(c) && c.length > bl) { best = i; bl = c.length; } });
      return wi === best;
    }
  }
}

export let lastBox = null; // where the caption was drawn (used for drag guides)

export function drawCaption(ctx, w, h, cap, capIndex, st) {
  const n = cap.words.length;
  lastBox = null;
  if (!n) return;
  const tpl = tplById(st.tplId);
  const maxW = w * 0.9;
  let size = w * (n === 1 ? 0.14 : n === 2 ? 0.11 : n === 3 ? 0.09 : 0.075) * tpl.size;
  const acc = cap.words.map((_, i) => isAccent(cap, i, capIndex, st.rule));

  const layout = (sz) => {
    const items = cap.words.map((wd, i) => {
      const f = acc[i] ? tpl.accent : tpl.main;
      const px = sz * f.scale;
      let txt = wd.t;
      if (i === n - 1) txt = txt.replace(/[.,;:]+$/, '');
      if (f.upper || (!acc[i] && tpl.main.upper)) txt = txt.toUpperCase();
      ctx.font = fontCss(f, px);
      return { txt, acc: acc[i], px, font: ctx.font, w: ctx.measureText(txt).width };
    });
    ctx.font = fontCss(tpl.main, sz * tpl.main.scale);
    const space = ctx.measureText(' ').width;
    const lines = [];
    let cur = { items: [], w: 0, px: 0 };
    for (const it of items) {
      if (cur.items.length && cur.w + space + it.w > maxW) { lines.push(cur); cur = { items: [], w: 0, px: 0 }; }
      cur.w = cur.items.length ? cur.w + space + it.w : it.w;
      cur.px = Math.max(cur.px, it.px);
      cur.items.push(it);
    }
    lines.push(cur);
    return { lines, space };
  };
  let L = layout(size);
  while (L.lines.some((l) => l.w > maxW) && size > 12) { size *= 0.92; L = layout(size); }

  const lineHs = L.lines.map((l) => l.px * 1.15);
  const totalH = lineHs.reduce((a, b) => a + b, 0);
  const blockW = Math.max(...L.lines.map((l) => l.w));
  const pos = cap.pos || st.pos || { x: 0.5, y: 0.5 };
  let cx = pos.x * w, cy = pos.y * h;
  cx = Math.min(w - blockW / 2 - w * 0.02, Math.max(blockW / 2 + w * 0.02, cx));
  cy = Math.min(h - totalH / 2 - h * 0.01, Math.max(totalH / 2 + h * 0.01, cy));

  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  if (st.shadow) { ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = size * 0.2; ctx.shadowOffsetY = size * 0.03; }
  let top = cy - totalH / 2;
  L.lines.forEach((line, li) => {
    const lh = lineHs[li];
    const base = top + lh * 0.78;
    let x = cx - line.w / 2;
    for (const it of line.items) {
      ctx.font = it.font;
      ctx.fillStyle = it.acc ? st.accent : st.main;
      ctx.fillText(it.txt, x, base);
      x += it.w + L.space;
    }
    top += lh;
  });
  ctx.restore();
  lastBox = { x: cx - blockW / 2, y: cy - totalH / 2, w: blockW, h: totalH, cx, cy };
}
