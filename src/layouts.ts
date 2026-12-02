// Page sizes and panel layouts.
// A layout is a list of panels, each a convex polygon in fractions (0–1) of the page's content area
// (the page inside its margin). Edges on the content area's outside keep their place; inside edges
// are pulled in by half the gutter, so every gap between panels is one gutter wide.

export type Pt = { x: number; y: number };

export type PageSize = { id: string; name: string; note: string; w: number; h: number; pdf: [number, number] | 'a4p' | 'a4l' };

// Sizes in pixels at 150 pixels per inch for print sizes (exports are made at 2× for print quality).
export const PAGE_SIZES: PageSize[] = [
  { id: 'a4p', name: 'A4 portrait', note: 'A comic page to print', w: 1240, h: 1754, pdf: 'a4p' },
  { id: 'a4l', name: 'A4 landscape', note: 'A wide page to print', w: 1754, h: 1240, pdf: 'a4l' },
  { id: 'strip', name: 'Comic strip', note: 'One row of panels', w: 2400, h: 800, pdf: [406.4, 135.5] },
  { id: 'square', name: 'Square', note: 'For social media posts', w: 1600, h: 1600, pdf: [270.9, 270.9] },
  { id: 'story', name: 'Phone story', note: 'Tall, for phone screens', w: 1080, h: 1920, pdf: [182.9, 325.1] },
];

export function pageSize(id: string): PageSize {
  return PAGE_SIZES.find(s => s.id === id) || PAGE_SIZES[0];
}

export type Layout = { id: string; name: string; panels: Pt[][]; notes?: boolean };

const R = (x: number, y: number, w: number, h: number): Pt[] => [
  { x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h },
];
const grid = (rows: number, cols: number): Pt[][] => {
  const out: Pt[][] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out.push(R(c / cols, r / rows, 1 / cols, 1 / rows));
  return out;
};

export const LAYOUTS: Layout[] = [
  { id: 'strip3', name: '3 in a row', panels: grid(1, 3) },
  { id: 'strip4', name: '4 in a row', panels: grid(1, 4) },
  { id: 'grid4', name: '4 panels', panels: grid(2, 2) },
  { id: 'grid6', name: '6 panels', panels: grid(3, 2) },
  { id: 'grid9', name: '9 panels', panels: grid(3, 3) },
  { id: 'bigtop', name: 'Big top panel', panels: [R(0, 0, 1, 0.5), R(0, 0.5, 1 / 3, 0.5), R(1 / 3, 0.5, 1 / 3, 0.5), R(2 / 3, 0.5, 1 / 3, 0.5)] },
  { id: 'wide', name: 'Wide, two, wide', panels: [R(0, 0, 1, 0.3), R(0, 0.3, 0.5, 0.4), R(0.5, 0.3, 0.5, 0.4), R(0, 0.7, 1, 0.3)] },
  { id: 'lshape', name: 'L shape', panels: [R(0, 0, 0.62, 0.62), R(0.62, 0, 0.38, 0.31), R(0.62, 0.31, 0.38, 0.31), R(0, 0.62, 0.38, 0.38), R(0.38, 0.62, 0.62, 0.38)] },
  {
    id: 'action', name: 'Action (angled)', panels: [
      [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 0.28 }, { x: 0, y: 0.38 }],
      [{ x: 0, y: 0.38 }, { x: 0.55, y: 0.325 }, { x: 0.45, y: 0.72 }, { x: 0, y: 0.68 }],
      [{ x: 0.55, y: 0.325 }, { x: 1, y: 0.28 }, { x: 1, y: 0.76 }, { x: 0.45, y: 0.72 }],
      [{ x: 0, y: 0.68 }, { x: 0.45, y: 0.72 }, { x: 1, y: 0.76 }, { x: 1, y: 1 }, { x: 0, y: 1 }],
    ],
  },
  { id: 'splash', name: 'Splash (one big)', panels: [R(0, 0, 1, 1)] },
  { id: 'storyboard', name: 'Storyboard sheet', notes: true, panels: [R(0, 0, 0.5, 0.25), R(0.5, 0, 0.5, 0.25), R(0, 1 / 3, 0.5, 0.25), R(0.5, 1 / 3, 0.5, 0.25), R(0, 2 / 3, 0.5, 0.25), R(0.5, 2 / 3, 0.5, 0.25)] },
  { id: 'blank', name: 'Blank page', panels: [] },
];

export function layout(id: string): Layout {
  return LAYOUTS.find(l => l.id === id) || LAYOUTS[3];
}

export const DEFAULT_LAYOUT: Record<string, string> = { a4p: 'grid6', a4l: 'grid4', strip: 'strip3', square: 'grid4', story: 'wide' };

export function margins(w: number, h: number) {
  const m = Math.round(Math.min(w, h) * 0.045);
  return { margin: m, gutter: Math.round(Math.min(w, h) * 0.025), border: Math.max(3, Math.round(Math.min(w, h) / 220)) };
}

// Offset a convex polygon inwards: edge i moves in by d[i] (0 keeps it in place).
function insetPolygon(pts: Pt[], d: number[]): Pt[] {
  const n = pts.length;
  // Signed area tells the winding, so "inwards" is the right side.
  let area = 0;
  for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; area += a.x * b.y - b.x * a.y; }
  const sgn = area > 0 ? 1 : -1;
  const lines = pts.map((a, i) => {
    const b = pts[(i + 1) % n];
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * sgn, ny = (dx / len) * sgn; // inward normal
    return { p: { x: a.x + nx * d[i], y: a.y + ny * d[i] }, v: { x: dx, y: dy } };
  });
  return pts.map((_, i) => {
    const l1 = lines[(i - 1 + n) % n], l2 = lines[i];
    const cross = l1.v.x * l2.v.y - l1.v.y * l2.v.x;
    if (Math.abs(cross) < 1e-9) return l2.p;
    const t = ((l2.p.x - l1.p.x) * l2.v.y - (l2.p.y - l1.p.y) * l2.v.x) / cross;
    return { x: l1.p.x + l1.v.x * t, y: l1.p.y + l1.v.y * t };
  });
}

// Panels in page pixels.
export function layoutPanels(lay: Layout, w: number, h: number, gutter: number, margin: number): Pt[][] {
  const cw = w - margin * 2, ch = h - margin * 2;
  const onEdge = (a: Pt, b: Pt) => (a.x <= 1e-6 && b.x <= 1e-6) || (a.x >= 1 - 1e-6 && b.x >= 1 - 1e-6) || (a.y <= 1e-6 && b.y <= 1e-6) || (a.y >= 1 - 1e-6 && b.y >= 1 - 1e-6);
  return lay.panels.map(poly => {
    const px = poly.map(p => ({ x: margin + p.x * cw, y: margin + p.y * ch }));
    const d = poly.map((a, i) => (onEdge(a, poly[(i + 1) % poly.length]) ? 0 : gutter / 2));
    return insetPolygon(px, d).map(p => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 }));
  });
}

// A small SVG picture of a layout, for the Layouts list.
export function layoutIcon(lay: Layout, w: number, h: number): string {
  const W = 60, H = Math.round((60 * h) / w);
  const { margin, gutter } = margins(w, h);
  const s = W / w;
  const panels = layoutPanels(lay, w, h, gutter, margin);
  const polys = panels.map(p => `<polygon points="${p.map(q => `${(q.x * s).toFixed(1)},${(q.y * s).toFixed(1)}`).join(' ')}"/>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><rect width="${W}" height="${H}" fill="#fff" stroke="#bbb"/><g fill="#dfe8f0" stroke="#222" stroke-width="1">${polys}</g></svg>`;
}
