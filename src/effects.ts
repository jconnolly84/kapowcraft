// Comic effects for pictures. Everything runs on the pupil's own computer; the original picture is
// never changed, so an effect can always be changed or taken off.

import { getAsset } from './assets';

export type Look = { effect: string; strength: number; bright: number; contrast: number; sat: number; flip?: boolean };

export const EFFECTS: { id: string; name: string; tip: string }[] = [
  { id: 'none', name: 'None', tip: 'The picture as it is' },
  { id: 'ink', name: 'Ink', tip: 'Bold outlines and flat colour, like a drawn comic' },
  { id: 'halftone', name: 'Halftone', tip: 'Printed-comic dots' },
  { id: 'posterise', name: 'Posterise', tip: 'Fewer, flatter colours' },
  { id: 'manga', name: 'Manga', tip: 'Black and white with screen-tone dots' },
  { id: 'sketch', name: 'Sketch', tip: 'Pencil lines' },
];

export const NO_LOOK: Look = { effect: 'none', strength: 50, bright: 0, contrast: 0, sat: 0, flip: false };

const cache = new Map<string, HTMLCanvasElement>();
const CACHE_MAX = 40;

export function isPlainLook(l: Look) {
  return (!l.effect || l.effect === 'none') && !l.bright && !l.contrast && !l.sat && !l.flip;
}

// The picture to draw for an asset with a look (the original image when nothing changes it).
export function picture(assetId: string, l: Look): CanvasImageSource | null {
  const a = getAsset(assetId);
  if (!a) return null;
  if (isPlainLook(l)) return a.img;
  const key = [assetId, l.effect, l.strength, l.bright, l.contrast, l.sat, l.flip ? 1 : 0].join('|');
  let c = cache.get(key);
  if (c) { cache.delete(key); cache.set(key, c); return c; }
  c = render(a.img, l);
  cache.set(key, c);
  while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
  return c;
}

function render(img: HTMLImageElement, l: Look): HTMLCanvasElement {
  const w = img.naturalWidth, h = img.naturalHeight;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  if (l.flip) { x.translate(w, 0); x.scale(-1, 1); }
  x.drawImage(img, 0, 0);
  x.setTransform(1, 0, 0, 1, 0, 0);
  if (isPlainLook({ ...l, flip: false })) return c;
  const id = x.getImageData(0, 0, w, h);
  adjust(id.data, l.bright || 0, l.contrast || 0, l.sat || 0);
  const s = Math.max(0, Math.min(100, l.strength ?? 50));
  switch (l.effect) {
    case 'ink': ink(id, s); break;
    case 'posterise': posterise(id, s); break;
    case 'manga': manga(id, s); break;
    case 'sketch': sketch(id, s); break;
    case 'halftone': x.putImageData(id, 0, 0); halftone(x, id, s); return c;
  }
  x.putImageData(id, 0, 0);
  return c;
}

const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

function adjust(d: Uint8ClampedArray, bright: number, contrast: number, sat: number) {
  if (!bright && !contrast && !sat) return;
  const b = bright * 1.6;
  const c = contrast * 1.28;
  const f = (259 * (c + 255)) / (255 * (259 - c));
  const s = 1 + sat / 100;
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i], g = d[i + 1], bl = d[i + 2];
    r = f * (r - 128) + 128 + b; g = f * (g - 128) + 128 + b; bl = f * (bl - 128) + 128 + b;
    const L = 0.299 * r + 0.587 * g + 0.114 * bl;
    d[i] = clamp(L + (r - L) * s); d[i + 1] = clamp(L + (g - L) * s); d[i + 2] = clamp(L + (bl - L) * s);
  }
}

function grey(d: Uint8ClampedArray, n: number): Float32Array {
  const g = new Float32Array(n);
  for (let p = 0, i = 0; p < n; p++, i += 4) g[p] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  return g;
}

// Box blur of one channel (two passes ≈ gaussian).
function blur1(src: Float32Array, w: number, h: number, r: number): Float32Array {
  if (r < 1) return src.slice();
  const a = src.slice(), b = new Float32Array(src.length);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < h; y++) {
      const o = y * w; let sum = 0;
      for (let x = -r; x <= r; x++) sum += a[o + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) {
        b[o + x] = sum / (2 * r + 1);
        sum += a[o + Math.min(w - 1, x + r + 1)] - a[o + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let y = -r; y <= r; y++) sum += b[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) {
        a[y * w + x] = sum / (2 * r + 1);
        sum += b[Math.min(h - 1, y + r + 1) * w + x] - b[Math.max(0, y - r) * w + x];
      }
    }
  }
  return a;
}

function blurRGB(id: ImageData, r: number) {
  const { data: d, width: w, height: h } = id, n = w * h;
  for (let ch = 0; ch < 3; ch++) {
    const c = new Float32Array(n);
    for (let p = 0; p < n; p++) c[p] = d[p * 4 + ch];
    const o = blur1(c, w, h, r);
    for (let p = 0; p < n; p++) d[p * 4 + ch] = o[p];
  }
}

// Edge strength 0–255 (Sobel) of a grey picture.
function edges(g: Float32Array, w: number, h: number): Float32Array {
  const e = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    const gx = -g[i - w - 1] - 2 * g[i - 1] - g[i + w - 1] + g[i - w + 1] + 2 * g[i + 1] + g[i + w + 1];
    const gy = -g[i - w - 1] - 2 * g[i - w] - g[i - w + 1] + g[i + w - 1] + 2 * g[i + w] + g[i + w + 1];
    e[i] = Math.min(255, Math.hypot(gx, gy) / 4);
  }
  return e;
}

function dilate(m: Uint8Array, w: number, h: number): Uint8Array {
  const o = m.slice();
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    if (!m[i] && (m[i - 1] || m[i + 1] || m[i - w] || m[i + w])) o[i] = 1;
  }
  return o;
}

const scaleFor = (w: number, h: number) => Math.max(1, Math.max(w, h) / 1000);

function lineMask(id: ImageData, s: number): Uint8Array {
  const { data: d, width: w, height: h } = id, n = w * h;
  const k = scaleFor(w, h);
  const g = blur1(grey(d, n), w, h, Math.round(1 * k));
  const e = edges(g, w, h);
  const thr = 30 - s * 0.2; // stronger = more lines
  let m: any = new Uint8Array(n);
  for (let p = 0; p < n; p++) m[p] = e[p] > thr ? 1 : 0;
  const thick = Math.round((0.6 + s / 60) * k);
  for (let t = 0; t < thick; t++) m = dilate(m, w, h);
  return m;
}

function posteriseData(d: Uint8ClampedArray, levels: number) {
  const step = 255 / (levels - 1);
  for (let i = 0; i < d.length; i += 4) {
    d[i] = Math.round(d[i] / step) * step; d[i + 1] = Math.round(d[i + 1] / step) * step; d[i + 2] = Math.round(d[i + 2] / step) * step;
  }
}

function ink(id: ImageData, s: number) {
  const { width: w, height: h, data: d } = id;
  const mask = lineMask(id, s);
  blurRGB(id, Math.round(2 * scaleFor(w, h)));
  adjust(d, 4, 10, 25);
  posteriseData(d, Math.round(6 - s / 33));
  for (let p = 0, i = 0; p < mask.length; p++, i += 4) if (mask[p]) { d[i] = 22; d[i + 1] = 20; d[i + 2] = 24; }
}

function posterise(id: ImageData, s: number) {
  blurRGB(id, Math.round(scaleFor(id.width, id.height)));
  adjust(id.data, 0, 8, 20);
  posteriseData(id.data, Math.round(8 - (s / 100) * 6));
}

function manga(id: ImageData, s: number) {
  const { width: w, height: h, data: d } = id, n = w * h;
  const k = scaleFor(w, h);
  const mask = lineMask(id, s);
  const g = blur1(grey(d, n), w, h, Math.round(k));
  const black = 28 + s * 0.3, white = 200 - s * 0.3;
  const cell = Math.max(4, Math.round(5 * k));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x, v = g[p];
    let out: number;
    if (mask[p] || v < black) out = 0;
    else if (v > white) out = 255;
    else {
      const t = 1 - (v - black) / (white - black); // 0 light … 1 dark
      const cx = (x % cell) - cell / 2 + 0.5, cy = (y % cell) - cell / 2 + 0.5;
      out = Math.hypot(cx, cy) < t * cell * 0.62 ? 0 : 255;
    }
    const i = p * 4; d[i] = d[i + 1] = d[i + 2] = out;
  }
}

function sketch(id: ImageData, s: number) {
  const { width: w, height: h, data: d } = id, n = w * h;
  const g = grey(d, n);
  const inv = new Float32Array(n);
  for (let p = 0; p < n; p++) inv[p] = 255 - g[p];
  const b = blur1(inv, w, h, Math.round((3 + s / 8) * scaleFor(w, h)));
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    let v = b[p] >= 255 ? 255 : Math.min(255, (g[p] * 255) / (255 - b[p]));
    v = 255 * Math.pow(v / 255, 1.6 + s / 60);
    d[i] = d[i + 1] = d[i + 2] = v;
  }
}

function halftone(x: CanvasRenderingContext2D, id: ImageData, s: number) {
  const { width: w, height: h, data: d } = id;
  const cell = Math.max(5, Math.round((Math.max(w, h) / (230 - s * 1.7))));
  // Light, flat base so the picture still reads, then coloured dots on top.
  const base = new ImageData(new Uint8ClampedArray(d), w, h);
  posteriseData(base.data, 4);
  for (let i = 0; i < base.data.length; i += 4) {
    base.data[i] = base.data[i] * 0.35 + 255 * 0.65; base.data[i + 1] = base.data[i + 1] * 0.35 + 255 * 0.65; base.data[i + 2] = base.data[i + 2] * 0.35 + 255 * 0.65;
  }
  x.putImageData(base, 0, 0);
  for (let cy = 0; cy < h; cy += cell) for (let cx = 0; cx < w; cx += cell) {
    let r = 0, g = 0, b = 0, cnt = 0;
    for (let y = cy; y < Math.min(h, cy + cell); y += 2) for (let xx = cx; xx < Math.min(w, cx + cell); xx += 2) {
      const i = (y * w + xx) * 4; r += d[i]; g += d[i + 1]; b += d[i + 2]; cnt++;
    }
    r /= cnt; g /= cnt; b /= cnt;
    const L = 0.299 * r + 0.587 * g + 0.114 * b;
    const dark = 1 - (L / 255) * 0.92;
    const rad = Math.min(cell * 0.72, cell * 0.5 * Math.sqrt(dark) * 1.5);
    if (rad < 0.6) continue;
    const S = 1.35;
    x.fillStyle = `rgb(${clamp(L + (r - L) * S) * 0.85},${clamp(L + (g - L) * S) * 0.85},${clamp(L + (b - L) * S) * 0.85})`;
    x.beginPath(); x.arc(cx + cell / 2, cy + cell / 2, rad, 0, Math.PI * 2); x.fill();
  }
}
