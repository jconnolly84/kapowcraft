// The comic's own canvas objects:
//  - Frame: a panel (with a border) or a free picture (no border). It shows one picture, cropped by
//    its outline; the picture can be moved and zoomed inside it, and given a comic effect.
//  - Bubble: a speech/thought/shout/whisper/robot bubble or a caption box, around text that wraps.
//    The bubble grows with the words. Tails are dragged by their round handle.
//    Every handle resizes the bubble; the words keep their size (the Size slider changes that) and wrap to fit.

import { Polygon, Textbox, Control, Point, util, classRegistry, FabricObject, controlsUtils } from 'fabric';
import { picture, type Look } from './effects';
import { getAsset } from './assets';

FabricObject.customProperties = ['kcId', 'kcType', 'kcLocked'];

let nextId = 1;
export const newId = () => `o${Date.now().toString(36)}${(nextId++).toString(36)}`;

// True while drawing for an export (no on-screen hints).
export const renderState = { exporting: false };

const toLocal = (o: FabricObject, p: Point) => util.transformPoint(p, util.invertTransform(o.calcTransformMatrix()));
const toScene = (o: FabricObject, p: Point) => util.transformPoint(p, o.calcTransformMatrix());

function pointInPoly(x: number, y: number, pts: { x: number; y: number }[]) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

// ---------------------------------------------------------------------------------------------
export class Frame extends Polygon {
  static type = 'Frame';
  static customProperties = ['kcAsset', 'kcZoom', 'kcPanX', 'kcPanY', 'kcEffect', 'kcStrength', 'kcBright', 'kcContrast', 'kcSat', 'kcFlip', 'kcRole'];
  declare kcAsset: string | null;
  declare kcZoom: number;
  declare kcPanX: number;
  declare kcPanY: number;
  declare kcEffect: string;
  declare kcStrength: number;
  declare kcBright: number;
  declare kcContrast: number;
  declare kcSat: number;
  declare kcFlip: boolean;
  declare kcRole: 'panel' | 'picture';
  declare kcAdjust: boolean;
  declare kcId: string;
  declare kcType: string;

  constructor(points: { x: number; y: number }[], options: any = {}) {
    super(points, { strokeUniform: true, objectCaching: false, strokeLineJoin: 'miter', ...options });
    this.kcType = 'frame';
    this.kcId ??= newId();
    this.kcRole ??= 'panel';
    this.kcAsset ??= null;
    this.kcZoom ??= 1;
    this.kcPanX ??= 0;
    this.kcPanY ??= 0;
    this.kcEffect ??= 'none';
    this.kcStrength ??= 50;
    this.kcBright ??= 0;
    this.kcContrast ??= 0;
    this.kcSat ??= 0;
    this.kcFlip ??= false;
  }

  look(): Look {
    return { effect: this.kcEffect, strength: this.kcStrength, bright: this.kcBright, contrast: this.kcContrast, sat: this.kcSat, flip: this.kcFlip };
  }

  // Where the picture goes, in the frame's unscaled-by-object space (centre 0,0).
  pictureBox(src: { width: number; height: number }) {
    const W = this.width * this.scaleX, H = this.height * this.scaleY;
    const base = Math.max(W / src.width, H / src.height);
    const s = base * Math.max(1, this.kcZoom || 1);
    const dw = src.width * s, dh = src.height * s;
    const sx = (dw - W) / 2, sy = (dh - H) / 2;
    return { x: -dw / 2 - (this.kcPanX || 0) * sx, y: -dh / 2 - (this.kcPanY || 0) * sy, w: dw, h: dh, slackX: sx, slackY: sy, W, H };
  }

  private outline(ctx: CanvasRenderingContext2D) {
    const ox = this.pathOffset.x, oy = this.pathOffset.y;
    ctx.beginPath();
    this.points.forEach((p, i) => (i ? ctx.lineTo(p.x - ox, p.y - oy) : ctx.moveTo(p.x - ox, p.y - oy)));
    ctx.closePath();
  }

  _render(ctx: CanvasRenderingContext2D) {
    if (!this.points.length) return;
    const asset = getAsset(this.kcAsset);
    const src = asset ? picture(asset.id, this.look()) : null;
    this.outline(ctx);
    if (this.fill) this._renderFill(ctx);
    const sx = this.scaleX || 1, sy = this.scaleY || 1;
    if (src) {
      const dims = { width: (src as any).naturalWidth || (src as any).width, height: (src as any).naturalHeight || (src as any).height };
      const b = this.pictureBox(dims);
      if (this.kcAdjust && !renderState.exporting) {
        ctx.save(); ctx.scale(1 / sx, 1 / sy); ctx.globalAlpha = 0.3; ctx.drawImage(src, b.x, b.y, b.w, b.h); ctx.restore();
      }
      ctx.save();
      this.outline(ctx);
      ctx.clip();
      ctx.scale(1 / sx, 1 / sy);
      ctx.drawImage(src, b.x, b.y, b.w, b.h);
      ctx.restore();
    } else if (!renderState.exporting && this.canvas && (this.canvas as any).kcInteractive) {
      // A hint for an empty panel (not exported).
      const W = this.width * sx, H = this.height * sy;
      ctx.save();
      ctx.scale(1 / sx, 1 / sy);
      const fs = Math.max(14, Math.min(46, Math.min(W, H) / 9));
      ctx.fillStyle = 'rgba(40,60,90,0.38)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `600 ${fs * 1.6}px system-ui, sans-serif`;
      ctx.fillText('+', 0, -fs * 0.7);
      ctx.font = `600 ${fs * 0.62}px system-ui, sans-serif`;
      ctx.fillText(this.kcRole === 'panel' ? 'Drop a picture here' : 'Picture', 0, fs * 0.55);
      ctx.restore();
    }
    if (this.stroke && this.strokeWidth) {
      this.outline(ctx);
      this._renderStroke(ctx);
    }
    if (this.kcAdjust && !renderState.exporting) {
      ctx.save();
      this.outline(ctx);
      ctx.setLineDash([8 / sx, 6 / sx]);
      ctx.lineWidth = 3 / ((sx + sy) / 2) / ((this.canvas as any)?.getZoom?.() || 1);
      ctx.strokeStyle = '#ff3d7f';
      ctx.stroke();
      ctx.restore();
    }
  }

  // Clicks land on the real outline (matters for angled panels).
  kcHit(p: Point) {
    const l = toLocal(this, p);
    const pts = this.points.map(q => ({ x: q.x - this.pathOffset.x, y: q.y - this.pathOffset.y }));
    if (pointInPoly(l.x, l.y, pts)) return true;
    // Border width counts as inside too.
    const pad = (this.strokeWidth || 0) / 2 + 2;
    return Math.abs(l.x) <= this.width / 2 + pad && Math.abs(l.y) <= this.height / 2 + pad && pointInPoly(l.x * 0.98, l.y * 0.98, pts);
  }

  // The panel's outline in page coordinates.
  scenePoints() {
    return this.points.map(q => toScene(this, new Point(q.x - this.pathOffset.x, q.y - this.pathOffset.y)));
  }

  static fromObject(object: any) {
    return this._fromObject(object, { extraParam: 'points' }) as any;
  }
}
classRegistry.setClass(Frame, 'Frame');

// ---------------------------------------------------------------------------------------------
export const BUBBLE_KINDS = [
  { id: 'speech', name: 'Speech' },
  { id: 'thought', name: 'Thought' },
  { id: 'shout', name: 'Shout' },
  { id: 'whisper', name: 'Whisper' },
  { id: 'robot', name: 'Robot / radio' },
  { id: 'caption', name: 'Caption box' },
];

type Tail = { x: number; y: number };

function makeTailControl(i: number) {
  return new Control({
    x: 0, y: 0, cursorStyle: 'move', actionName: 'tail', sizeX: 18, sizeY: 18,
    positionHandler: (_dim, _m, obj: any) => {
      const t: Tail = obj.kcTails?.[i] || { x: 0, y: 0 };
      return toScene(obj, new Point(t.x, t.y)).transform(obj.canvas?.viewportTransform || [1, 0, 0, 1, 0, 0]);
    },
    actionHandler: (_e, transform: any, x: number, y: number) => {
      const obj = transform.target;
      const l = toLocal(obj, new Point(x, y));
      const tails = [...(obj.kcTails || [])];
      tails[i] = { x: Math.round(l.x), y: Math.round(l.y) };
      obj.kcTails = tails;
      obj.dirty = true;
      return true;
    },
    render: (ctx, left, top) => {
      ctx.save();
      ctx.fillStyle = '#ffd23f';
      ctx.strokeStyle = '#1b1b1f';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(left, top, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.restore();
    },
    getVisibility: (obj: any) => !!obj.kcTails?.[i] && obj.kcKind !== 'caption',
  } as any);
}

export class Bubble extends Textbox {
  static type = 'Bubble';
  static customProperties = ['kcKind', 'kcTails', 'kcFill', 'kcLine', 'kcLineWidth', 'kcJoin', 'kcBoxH'];
  declare kcKind: string;
  /** Height the bubble was dragged to (0 = just fits the words). The words stay in the middle. */
  declare kcBoxH: number;
  declare kcTextH: number;
  declare kcTails: Tail[];
  declare kcFill: string;
  declare kcLine: string;
  declare kcLineWidth: number;
  declare kcJoin: string | null;
  declare kcId: string;
  declare kcType: string;

  static createControls() {
    const base = (Textbox as any).createControls().controls;
    // A text box's corner and top/bottom handles stretch the words, while its side handles change the
    // width: so dragging a bubble sometimes made the words bigger and sometimes the bubble. Now every
    // handle changes the bubble's width and/or height, and the words wrap to fit.
    const { wrapWithFireEvent, wrapWithFixedAnchor, changeObjectWidth, changeObjectHeight } = controlsUtils as any;
    const resize = (w: boolean, h: boolean) => wrapWithFireEvent('resizing', wrapWithFixedAnchor((e: any, t: any, x: number, y: number) => {
      const b = t.target as Bubble;
      let changed = false;
      if (w) changed = changeObjectWidth(e, t, x, y) || changed;
      if (h) {
        const before = b.height;
        if (changeObjectHeight(e, t, x, y)) b.kcBoxH = b.height;
        b.height = before;
      }
      const old = b.height;
      b.initDimensions();
      return changed || old !== b.height || h;
    }));
    const set = (key: string, w: boolean, h: boolean) => new Control({ ...base[key], actionHandler: resize(w, h), actionName: 'resizing' } as any);
    return { controls: {
      ...base,
      tl: set('tl', true, true), tr: set('tr', true, true), bl: set('bl', true, true), br: set('br', true, true),
      ml: set('ml', true, false), mr: set('mr', true, false), mt: set('mt', false, true), mb: set('mb', false, true),
      tail0: makeTailControl(0), tail1: makeTailControl(1),
    } };
  }

  constructor(text: string, options: any = {}) {
    super(text, { textAlign: 'center', objectCaching: false, splitByGrapheme: false, ...options });
    this.kcType = 'bubble';
    this.kcId ??= newId();
    this.kcKind ??= 'speech';
    this.kcTails ??= [];
    this.kcFill ??= '#ffffff';
    this.kcLine ??= '#111111';
    this.kcLineWidth ??= 4;
    this.kcJoin ??= null;
    this.kcBoxH ??= 0;
    // Bubbles saved before this change may be scaled; the handles still work on them (the words keep that size).
    this.initDimensions();
  }

  initDimensions() {
    super.initDimensions();
    if (!this.initialized) return;
    this.kcTextH = this.height;
    if (this.kcBoxH > this.height) this.height = this.kcBoxH;
  }

  // The words sit in the middle of a bubble that was dragged taller than they need.
  _getTopOffset() { return -(this.kcTextH || this.height) / 2; }

  pad() { return this.fontSize * (this.kcKind === 'caption' ? 0.45 : 0.55); }

  // Half-size of the main shape (around the text box).
  radii() {
    const w = this.width / 2, h = this.height / 2, p = this.pad();
    switch (this.kcKind) {
      case 'caption': return { rx: w + p, ry: h + p * 0.8 };
      case 'robot': return { rx: w + p * 1.3, ry: h + p * 1.1 };
      case 'shout': return { rx: w * 1.38 + p * 1.2, ry: h * 1.45 + p * 1.3 };
      default: return { rx: w * 1.3 + p, ry: h * 1.32 + p * 1.15 };
    }
  }

  // Paths (in this bubble's local space) whose union is the bubble.
  shapePaths(): Path2D[] {
    const { rx, ry } = this.radii();
    const kind = this.kcKind;
    const out: Path2D[] = [];
    const main = new Path2D();
    if (kind === 'caption') {
      main.rect(-rx, -ry, rx * 2, ry * 2);
      return [main];
    }
    if (kind === 'robot') {
      const r = Math.min(rx, ry) * 0.25;
      (main as any).roundRect ? (main as any).roundRect(-rx, -ry, rx * 2, ry * 2, r) : main.rect(-rx, -ry, rx * 2, ry * 2);
    } else if (kind === 'shout') {
      const n = Math.max(14, Math.round((rx + ry) / (this.fontSize * 0.55)));
      for (let i = 0; i < n * 2; i++) {
        const a = (i / (n * 2)) * Math.PI * 2;
        const wob = 1 + 0.06 * Math.sin(i * 2.3);
        const k = i % 2 ? 0.86 : 1.12 * wob;
        const x = Math.cos(a) * rx * k, y = Math.sin(a) * ry * k;
        i ? main.lineTo(x, y) : main.moveTo(x, y);
      }
      main.closePath();
    } else if (kind === 'thought') {
      main.ellipse(0, 0, rx * 0.93, ry * 0.9, 0, 0, Math.PI * 2);
      const per = Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)));
      const n = Math.max(8, Math.round(per / (this.fontSize * 2.1)));
      const br = (per / n) * 0.62;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const c = new Path2D();
        c.arc(Math.cos(a) * rx * 0.92, Math.sin(a) * ry * 0.9, br, 0, Math.PI * 2);
        out.push(c);
      }
    } else {
      main.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    }
    out.unshift(main);
    for (const t of this.kcTails || []) if (t) out.push(...this.tailPaths(t));
    return out;
  }

  private edgeAt(a: number) {
    const { rx, ry } = this.radii();
    if (this.kcKind === 'robot' || this.kcKind === 'caption') {
      const c = Math.cos(a), s = Math.sin(a);
      const k = Math.min(Math.abs(rx / (c || 1e-9)), Math.abs(ry / (s || 1e-9)));
      return { x: c * k, y: s * k };
    }
    return { x: Math.cos(a) * rx, y: Math.sin(a) * ry };
  }

  private tailPaths(t: Tail): Path2D[] {
    const { rx, ry } = this.radii();
    if ((t.x / rx) ** 2 + (t.y / ry) ** 2 < 1.05) return [];
    const theta = Math.atan2(t.y / ry, t.x / rx);
    const kind = this.kcKind;
    if (kind === 'thought') {
      const b = this.edgeAt(theta);
      const out: Path2D[] = [];
      const sizes = [0.5, 0.34, 0.22];
      [0.28, 0.6, 0.88].forEach((f, i) => {
        const p = new Path2D();
        p.arc(b.x + (t.x - b.x) * f, b.y + (t.y - b.y) * f, this.fontSize * sizes[i] * 1.1, 0, Math.PI * 2);
        out.push(p);
      });
      return out;
    }
    const dist = Math.hypot(t.x, t.y);
    const d = Math.max(0.12, Math.min(0.32, (this.fontSize * 1.1) / Math.max(rx, ry)));
    const p1 = this.edgeAt(theta - d), p2 = this.edgeAt(theta + d);
    const inner = { x: (p1.x + p2.x) * 0.35, y: (p1.y + p2.y) * 0.35 }; // overlaps the body so there is no gap
    const p = new Path2D();
    p.moveTo(inner.x, inner.y);
    p.lineTo(p1.x, p1.y);
    if (kind === 'shout') {
      const m = { x: (p1.x + t.x) / 2, y: (p1.y + t.y) / 2 };
      const nx = -(t.y - p1.y) / dist, ny = (t.x - p1.x) / dist;
      p.lineTo(m.x + nx * this.fontSize * 0.6, m.y + ny * this.fontSize * 0.6);
      p.lineTo(t.x, t.y);
    } else if (kind === 'robot') {
      p.lineTo(t.x, t.y);
    } else {
      const c1 = { x: (p1.x + t.x) / 2 + (p2.x - p1.x) * 0.15, y: (p1.y + t.y) / 2 + (p2.y - p1.y) * 0.15 };
      p.quadraticCurveTo(c1.x, c1.y, t.x, t.y);
    }
    if (kind === 'speech' || kind === 'whisper') {
      const c2 = { x: (p2.x + t.x) / 2 + (p2.x - p1.x) * 0.05, y: (p2.y + t.y) / 2 + (p2.y - p1.y) * 0.05 };
      p.quadraticCurveTo(c2.x, c2.y, p2.x, p2.y);
    } else p.lineTo(p2.x, p2.y);
    p.closePath();
    return [p];
  }

  // Another bubble joined to this one (drawn as one shape by the lower of the two).
  joinedTo(): Bubble | null {
    if (!this.kcJoin || !this.canvas) return null;
    return (this.canvas.getObjects().find((o: any) => o.kcId === this.kcJoin) as Bubble) || null;
  }
  joinedBy(): Bubble | null {
    if (!this.canvas) return null;
    return (this.canvas.getObjects().find((o: any) => o instanceof Bubble && o.kcJoin === this.kcId) as Bubble) || null;
  }

  _render(ctx: CanvasRenderingContext2D) {
    if (!this.joinedBy()) {
      const paths = this.shapePaths();
      const partner = this.joinedTo();
      if (partner) {
        // Partner's shape in this bubble's space, plus a band between the two.
        const m = util.multiplyTransformMatrices(util.invertTransform(this.calcTransformMatrix()), partner.calcTransformMatrix());
        const dm = new DOMMatrix(m as any);
        for (const pp of partner.shapePaths()) { const q = new Path2D(); q.addPath(pp, dm); paths.push(q); }
        const c = util.transformPoint(new Point(0, 0), m);
        const { rx, ry } = this.radii();
        const bw = Math.min(rx, ry) * 0.55;
        const len = Math.hypot(c.x, c.y) || 1;
        const nx = (-c.y / len) * bw / 2, ny = (c.x / len) * bw / 2;
        const band = new Path2D();
        band.moveTo(nx, ny); band.lineTo(c.x + nx, c.y + ny); band.lineTo(c.x - nx, c.y - ny); band.lineTo(-nx, -ny); band.closePath();
        paths.push(band);
      }
      const sc = ((this.scaleX || 1) + (this.scaleY || 1)) / 2;
      const lw = (this.kcLineWidth || 0) / sc;
      ctx.save();
      if (lw > 0 && this.kcLine) {
        ctx.lineJoin = 'round';
        ctx.strokeStyle = this.kcLine;
        ctx.lineWidth = lw * 2;
        if (this.kcKind === 'whisper') ctx.setLineDash([lw * 3.2, lw * 2.4]);
        for (const p of paths) ctx.stroke(p);
        ctx.setLineDash([]);
      }
      ctx.fillStyle = this.kcFill || '#fff';
      for (const p of paths) ctx.fill(p);
      ctx.restore();
    }
    super._render(ctx);
  }

  kcHit(p: Point) {
    const l = toLocal(this, p);
    const { rx, ry } = this.radii();
    if (this.kcKind === 'caption' || this.kcKind === 'robot') return Math.abs(l.x) <= rx && Math.abs(l.y) <= ry;
    return (l.x / rx) ** 2 + (l.y / ry) ** 2 <= 1.1;
  }

  static fromObject(object: any) {
    return this._fromObject(object, { extraParam: 'text' }) as any;
  }
}
classRegistry.setClass(Bubble, 'Bubble');

// A default tail for a new bubble: down and to the left.
export function defaultTail(b: Bubble): Tail {
  const { rx, ry } = b.radii();
  return { x: Math.round(-rx * 0.35), y: Math.round(ry + Math.max(ry * 1.1, b.fontSize * 2.6)) };
}
