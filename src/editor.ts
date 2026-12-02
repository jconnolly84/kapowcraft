// The editor: one fabric canvas showing the current page, the list of pages, undo/redo,
// layouts, adding things, moving pictures inside panels, snapping, and drag-and-drop.

import { Canvas, Rect, Ellipse, Line, Path, IText, Textbox, Point, util, loadSVGFromString, FabricObject, ActiveSelection, Shadow, StaticCanvas } from 'fabric';
import { Frame, Bubble, newId, renderState, defaultTail } from './shapes';
import { PAGE_SIZES, pageSize, layout, layoutPanels, margins, DEFAULT_LAYOUT, type PageSize } from './layouts';
import { importPicture, getAsset, type Asset } from './assets';
import { ensureFont, ensureFonts, fontsIn, onFontLoaded, BUBBLE_FONT, SFX_FONT, TITLE_FONT } from './fonts';
import { STICKERS } from './stickers';

export type Page = { id: string; json: any; layoutId: string; gutter: number; border: number; borderColour: string; bg: string; thumb?: string };
export type Doc = { title: string; sizeId: string; pages: Page[]; panelsLocked?: boolean };

class KCanvas extends Canvas {
  kcInteractive = true;
}
// Clicks land on the real shape of panels and bubbles (not just their bounding box).
const baseHit = (Canvas.prototype as any)._pointIsInObjectSelectionArea;
(KCanvas.prototype as any)._pointIsInObjectSelectionArea = function (this: KCanvas, obj: any, point: Point) {
  if (obj.kcHit) {
    if (obj.kcHit(point)) return true;
    return obj === this.getActiveObject() && obj instanceof Bubble && baseHit.call(this, obj, point);
  }
  return baseHit.call(this, obj, point);
};

const EXTRA = ['kcId', 'kcType', 'kcLocked'];

export class Editor {
  canvas!: KCanvas;
  host!: HTMLElement;
  doc: Doc = { title: 'My comic', sizeId: 'a4p', pages: [] };
  current = 0;
  size: PageSize = PAGE_SIZES[0];
  pageBg!: Rect;
  loading = false;
  private undoStack: string[] = [];
  private redoStack: string[] = [];
  private last = '';
  adjusting: Frame | null = null;
  private drag: { start: Point; panX: number; panY: number } | null = null;
  private guides: { x?: number; y?: number }[] = [];
  private clip: any[] | null = null;
  // Called by the UI.
  onSelection: (objs: FabricObject[]) => void = () => {};
  onChange: () => void = () => {};
  onPages: () => void = () => {};
  onMessage: (msg: string, kind?: 'error' | 'info') => void = () => {};
  onAdjust: (f: Frame | null) => void = () => {};
  onPanelsLock: (locked: boolean) => void = () => {};

  mount(host: HTMLElement, el: HTMLCanvasElement) {
    this.host = host;
    this.canvas = new KCanvas(el, {
      preserveObjectStacking: true, selection: true, controlsAboveOverlay: true, fireRightClick: false,
      selectionColor: 'rgba(61,139,255,0.12)', selectionBorderColor: '#3d8bff', uniformScaling: true,
    });
    FabricObject.ownDefaults.borderColor = '#3d8bff';
    FabricObject.ownDefaults.cornerColor = '#ffffff';
    FabricObject.ownDefaults.cornerStrokeColor = '#3d8bff';
    FabricObject.ownDefaults.cornerStyle = 'circle';
    FabricObject.ownDefaults.transparentCorners = false;
    FabricObject.ownDefaults.cornerSize = 12;
    FabricObject.ownDefaults.touchCornerSize = 28;
    FabricObject.ownDefaults.borderScaleFactor = 1.5;
    const c = this.canvas;
    const sel = () => {
      const all = c.getActiveObjects();
      if (all.length > 1 && all.some(o => this.isLocked(o))) {
        const free = all.filter(o => !this.isLocked(o));
        c.discardActiveObject();
        if (free.length === 1) c.setActiveObject(free[0]);
        else if (free.length > 1) c.setActiveObject(new ActiveSelection(free, { canvas: c }));
        c.requestRenderAll();
        this.onSelection(c.getActiveObjects());
        return;
      }
      this.onSelection(all);
    };
    c.on('selection:created', sel);
    c.on('selection:updated', sel);
    c.on('selection:cleared', () => { if (this.adjusting && !this.drag) this.endAdjust(); sel(); });
    c.on('object:modified', () => this.commit());
    c.on('text:editing:exited', () => this.commit());
    c.on('text:changed', (e: any) => { if (e.target?.kcType === 'sfx' && e.target.kcCurve) this.applyCurve(e.target); });
    c.on('object:moving', (e: any) => this.snap(e.target));
    c.on('mouse:up', () => { if (this.guides.length) { this.guides = []; c.requestRenderAll(); } });
    c.on('after:render', () => this.drawGuides());
    c.on('mouse:dblclick', (e: any) => {
      const t = e.target;
      if (t instanceof Frame) { t.kcAsset ? this.startAdjust(t) : this.onFrameWantsPicture(t); }
    });
    c.on('mouse:down', (e: any) => {
      if (!this.adjusting) return;
      if (e.target === this.adjusting) {
        this.drag = { start: e.scenePoint, panX: this.adjusting.kcPanX, panY: this.adjusting.kcPanY };
      } else this.endAdjust();
    });
    c.on('mouse:move', (e: any) => {
      if (!this.adjusting || !this.drag) return;
      const f = this.adjusting, src = getAsset(f.kcAsset);
      if (!src) return;
      const d = e.scenePoint.subtract(this.drag.start);
      const a = util.degreesToRadians(-(f.angle || 0));
      const dx = d.x * Math.cos(a) - d.y * Math.sin(a), dy = d.x * Math.sin(a) + d.y * Math.cos(a);
      const b = f.pictureBox({ width: src.w, height: src.h });
      f.kcPanX = b.slackX > 0.5 ? Math.max(-1, Math.min(1, this.drag.panX - dx / b.slackX)) : 0;
      f.kcPanY = b.slackY > 0.5 ? Math.max(-1, Math.min(1, this.drag.panY - dy / b.slackY)) : 0;
      c.requestRenderAll();
    });
    c.on('mouse:up', () => { if (this.drag) { this.drag = null; this.commit(); this.onAdjust(this.adjusting); } });
    c.on('mouse:wheel', (e: any) => {
      const ev = e.e as WheelEvent;
      if (this.adjusting && e.target === this.adjusting) {
        this.setPictureZoom(this.adjusting, this.adjusting.kcZoom * Math.exp(-ev.deltaY * 0.0015));
        ev.preventDefault(); ev.stopPropagation();
        return;
      }
      if (ev.ctrlKey || ev.metaKey) {
        const z = Math.max(0.1, Math.min(6, c.getZoom() * Math.exp(-ev.deltaY * 0.002)));
        c.zoomToPoint(new Point(ev.offsetX, ev.offsetY), z);
        ev.preventDefault(); ev.stopPropagation();
        this.onZoom();
      } else {
        const v = c.viewportTransform!.slice() as any;
        v[4] -= ev.shiftKey ? ev.deltaY : ev.deltaX; v[5] -= ev.shiftKey ? 0 : ev.deltaY;
        c.setViewportTransform(v);
        ev.preventDefault();
      }
    });
    onFontLoaded(family => this.refreshFont(family));
    new ResizeObserver(() => this.resize()).observe(host);
    this.setupDrop();
    this.resize();
  }

  onFrameWantsPicture: (f: Frame) => void = () => {};
  onZoom: () => void = () => {};

  // ---- view -----------------------------------------------------------------------------
  resize() {
    if (!this.canvas) return;
    const r = this.host.getBoundingClientRect();
    this.canvas.setDimensions({ width: Math.max(50, r.width), height: Math.max(50, r.height) });
    this.zoomFit();
  }
  zoomFit() {
    const c = this.canvas, W = this.size.w, H = this.size.h;
    const cw = c.getWidth(), ch = c.getHeight();
    const z = Math.min((cw - 48) / W, (ch - 48) / H);
    c.setViewportTransform([z, 0, 0, z, (cw - W * z) / 2, (ch - H * z) / 2]);
    c.requestRenderAll();
    this.onZoom();
  }
  zoomBy(f: number) {
    const c = this.canvas;
    c.zoomToPoint(new Point(c.getWidth() / 2, c.getHeight() / 2), Math.max(0.1, Math.min(6, c.getZoom() * f)));
    this.onZoom();
  }
  zoomPercent() {
    const fit = Math.min((this.canvas.getWidth() - 48) / this.size.w, (this.canvas.getHeight() - 48) / this.size.h);
    return Math.round((this.canvas.getZoom() / fit) * 100);
  }
  // Middle of what is on screen, in page coordinates.
  viewCentre(): Point {
    const c = this.canvas;
    const p = util.transformPoint(new Point(c.getWidth() / 2, c.getHeight() / 2), util.invertTransform(c.viewportTransform!));
    return new Point(Math.max(0, Math.min(this.size.w, p.x)), Math.max(0, Math.min(this.size.h, p.y)));
  }

  // ---- pages and documents ---------------------------------------------------------------
  get page(): Page { return this.doc.pages[this.current]; }

  private makePageBg() {
    this.pageBg = new Rect({
      left: 0, top: 0, width: this.size.w, height: this.size.h, originX: 'left', originY: 'top',
      fill: this.page?.bg || '#ffffff', selectable: false, evented: false, excludeFromExport: true, hoverCursor: 'default',
      shadow: new Shadow({ color: 'rgba(0,0,0,0.18)', blur: 18, offsetX: 0, offsetY: 4 }),
    } as any);
    (this.pageBg as any).kcType = 'pagebg';
    this.canvas.clipPath = new Rect({ left: 0, top: 0, width: this.size.w, height: this.size.h, originX: 'left', originY: 'top', absolutePositioned: true } as any);
  }

  objects(): FabricObject[] { return this.canvas.getObjects().filter((o: any) => o.kcType !== 'pagebg'); }

  serialize(): any {
    return { objects: this.objects().map(o => o.toObject(EXTRA)) };
  }

  async newComic(sizeId: string, layoutId?: string) {
    this.size = pageSize(sizeId);
    this.doc = { title: 'My comic', sizeId: this.size.id, pages: [], panelsLocked: true };
    const m = margins(this.size.w, this.size.h);
    this.doc.pages.push({ id: newId(), json: { objects: [] }, layoutId: 'blank', gutter: m.gutter, border: m.border, borderColour: '#111111', bg: '#ffffff' });
    this.current = 0;
    await this.loadCurrent();
    // Not a change yet: the recovery copy of the last comic stays until the pupil changes this one.
    this.loading = true;
    try { await this.applyLayout(layoutId || DEFAULT_LAYOUT[this.size.id] || 'grid6', false); } finally { this.loading = false; }
    this.page.json = this.serialize();
    this.undoStack = []; this.redoStack = [];
    this.last = JSON.stringify(this.page.json);
    this.zoomFit();
    this.onPages();
    this.onPanelsLock(true);
  }

  async openDoc(doc: Doc) {
    if (doc.panelsLocked === undefined) doc.panelsLocked = true;
    this.doc = doc;
    this.size = pageSize(doc.sizeId);
    this.current = 0;
    await this.loadCurrent();
    this.undoStack = []; this.redoStack = [];
    this.onPanelsLock(this.panelsLocked);
    this.zoomFit();
    this.onPages();
    this.makeThumbs();
  }

  private async loadCurrent() {
    this.loading = true;
    const c = this.canvas;
    this.endAdjust();
    c.discardActiveObject();
    c.clear();
    this.makePageBg();
    c.add(this.pageBg);
    const json = this.page.json || { objects: [] };
    await ensureFonts(fontsIn(json.objects || []));
    const objs = await util.enlivenObjects<FabricObject>(json.objects || []);
    objs.forEach(o => { this.prepare(o); c.add(o); });
    c.requestRenderAll();
    this.last = JSON.stringify(this.serialize());
    this.loading = false;
    this.onSelection([]);
  }

  // Settings every object gets (also after loading).
  private prepare(o: any) {
    this.applyLock(o);
    if (o instanceof Frame) o.set({ lockSkewingX: true, lockSkewingY: true });
  }

  get panelsLocked() { return this.doc.panelsLocked !== false; }
  // Locked: can't be moved, resized or turned (it can still be clicked, and a panel's picture adjusted).
  isLocked(o: any) { return !!o && (!!o.kcLocked || (o.kcRole === 'panel' && this.panelsLocked)); }
  applyLock(o: any) {
    const l = this.isLocked(o);
    o.set({ lockMovementX: l, lockMovementY: l, lockRotation: l, lockScalingX: l, lockScalingY: l, hasControls: !l });
  }
  setPanelsLocked(v: boolean) {
    this.doc.panelsLocked = v;
    if (this.adjusting) this.endAdjust();
    for (const f of this.frames('panel')) { this.applyLock(f); f.setCoords(); }
    const a = this.canvas.getActiveObjects();
    this.canvas.requestRenderAll();
    this.onPanelsLock(v);
    this.onSelection(a);
    this.onChange();
  }

  flush() { if (this.page) this.page.json = this.serialize(); }

  async goToPage(i: number) {
    if (i === this.current || i < 0 || i >= this.doc.pages.length) return;
    this.flush();
    this.current = i;
    this.undoStack = []; this.redoStack = [];
    await this.loadCurrent();
    this.onPages();
  }

  async addPage(copy = false) {
    this.flush();
    const p = this.page;
    const np: Page = copy
      ? { ...JSON.parse(JSON.stringify(p)), id: newId(), thumb: p.thumb }
      : { id: newId(), json: { objects: [] }, layoutId: 'blank', gutter: p.gutter, border: p.border, borderColour: p.borderColour, bg: p.bg };
    if (copy) for (const o of np.json.objects) o.kcId = newId();
    this.doc.pages.splice(this.current + 1, 0, np);
    this.current += 1;
    this.undoStack = []; this.redoStack = [];
    await this.loadCurrent();
    if (!copy) await this.applyLayout(p.layoutId === 'blank' ? DEFAULT_LAYOUT[this.size.id] : p.layoutId, false);
    this.commit();
    this.onPages();
  }

  async deletePage() {
    if (this.doc.pages.length < 2) { this.onMessage('A comic needs at least one page.'); return; }
    this.doc.pages.splice(this.current, 1);
    this.current = Math.min(this.current, this.doc.pages.length - 1);
    this.undoStack = []; this.redoStack = [];
    await this.loadCurrent();
    this.onPages();
    this.onChange();
  }

  movePage(dir: -1 | 1) {
    const i = this.current, j = i + dir;
    if (j < 0 || j >= this.doc.pages.length) return;
    this.flush();
    const p = this.doc.pages;
    [p[i], p[j]] = [p[j], p[i]];
    this.current = j;
    this.onPages();
    this.onChange();
  }

  // ---- history ---------------------------------------------------------------------------
  commit() {
    if (this.loading || !this.page) return;
    const now = JSON.stringify(this.serialize());
    if (now === this.last) return;
    this.undoStack.push(this.last);
    if (this.undoStack.length > 80) this.undoStack.shift();
    this.redoStack = [];
    this.last = now;
    this.page.json = JSON.parse(now);
    this.changed();
  }
  private thumbTimer = 0;
  private changed() {
    this.onChange();
    clearTimeout(this.thumbTimer);
    this.thumbTimer = window.setTimeout(() => this.makeThumb(this.current), 700);
  }
  canUndo() { return this.undoStack.length > 0; }
  canRedo() { return this.redoStack.length > 0; }
  async undo() { await this.step(this.undoStack, this.redoStack); }
  async redo() { await this.step(this.redoStack, this.undoStack); }
  private async step(from: string[], to: string[]) {
    if (!from.length) return;
    to.push(this.last);
    const s = from.pop()!;
    this.page.json = JSON.parse(s);
    const keepU = this.undoStack, keepR = this.redoStack;
    await this.loadCurrent();
    this.undoStack = keepU; this.redoStack = keepR;
    this.last = s;
    this.changed();
  }

  // ---- layouts and panels ----------------------------------------------------------------
  frames(role?: 'panel' | 'picture'): Frame[] {
    return this.objects().filter(o => o instanceof Frame && (!role || (o as Frame).kcRole === role)) as Frame[];
  }

  private makePanel(pts: { x: number; y: number }[]): Frame {
    const p = this.page;
    const f = new Frame(pts, { fill: '#ffffff', stroke: p.borderColour, strokeWidth: p.border, kcRole: 'panel' } as any);
    this.prepare(f);
    return f;
  }

  // Changes the page's panels to a layout. Pictures already in panels move to the new panels in order.
  async applyLayout(id: string, keep = true) {
    const lay = layout(id);
    const p = this.page;
    const old = this.frames('panel');
    const pics = old.filter(f => f.kcAsset).map(f => ({ kcAsset: f.kcAsset, kcZoom: f.kcZoom, kcPanX: f.kcPanX, kcPanY: f.kcPanY, kcEffect: f.kcEffect, kcStrength: f.kcStrength, kcBright: f.kcBright, kcContrast: f.kcContrast, kcSat: f.kcSat, kcFlip: f.kcFlip }));
    // Panels go back where the old ones were in the stacking order (below bubbles and text).
    const objs = this.canvas.getObjects();
    let at = old.length ? Math.min(...old.map(f => objs.indexOf(f))) : 1;
    old.forEach(f => this.canvas.remove(f));
    this.canvas.getObjects().filter((o: any) => o.kcType === 'note').forEach(o => this.canvas.remove(o));
    const m = margins(this.size.w, this.size.h);
    const polys = layoutPanels(lay, this.size.w, this.size.h, p.gutter, m.margin);
    at = Math.max(1, Math.min(at, this.canvas.getObjects().length));
    polys.forEach((pts, i) => {
      const f = this.makePanel(pts);
      if (keep && pics[i]) Object.assign(f, pics[i]);
      this.canvas.insertAt(at + i, f);
    });
    if (lay.notes) {
      // Storyboard: a notes box under each frame.
      polys.forEach((pts, i) => {
        const minX = Math.min(...pts.map(q => q.x)), maxX = Math.max(...pts.map(q => q.x)), maxY = Math.max(...pts.map(q => q.y));
        const t = new Textbox(`Shot ${i + 1}: what happens, camera shot, sound`, {
          left: minX, top: maxY + m.gutter * 0.4, width: maxX - minX, fontSize: Math.round(this.size.w / 52), fontFamily: BUBBLE_FONT, fill: '#333', originX: 'left', originY: 'top',
        } as any);
        (t as any).kcType = 'note'; (t as any).kcId = newId();
        this.canvas.add(t);
      });
    }
    p.layoutId = lay.id;
    if (keep && pics.length > polys.length) this.onMessage(`${pics.length - polys.length} picture(s) did not fit the new layout. Undo (Ctrl+Z) brings them back.`, 'info');
    await ensureFont(BUBBLE_FONT);
    this.canvas.requestRenderAll();
    this.commit();
  }

  setGutter(g: number) { this.page.gutter = Math.round(g); return this.applyLayout(this.page.layoutId); }

  setBorder(width: number, colour?: string) {
    this.page.border = width;
    if (colour) this.page.borderColour = colour;
    this.frames('panel').forEach(f => f.set({ strokeWidth: width, stroke: this.page.borderColour }));
    this.canvas.requestRenderAll();
    this.commit();
  }

  setBackground(colour: string) {
    this.page.bg = colour;
    this.pageBg.set({ fill: colour });
    this.canvas.requestRenderAll();
    this.changed();
  }

  addPanel() {
    const c = this.viewCentre(), w = this.size.w * 0.3, h = this.size.h * 0.2;
    const f = this.makePanel([{ x: c.x - w / 2, y: c.y - h / 2 }, { x: c.x + w / 2, y: c.y - h / 2 }, { x: c.x + w / 2, y: c.y + h / 2 }, { x: c.x - w / 2, y: c.y + h / 2 }]);
    const panels = this.frames('panel');
    const idx = panels.length ? this.canvas.getObjects().indexOf(panels[panels.length - 1]) + 1 : 1;
    this.canvas.insertAt(idx, f);
    this.select(f);
    this.commit();
  }

  // Splits a panel in two (across = top and bottom halves, down = left and right).
  splitPanel(f: Frame, across: boolean) {
    const pts = f.scenePoints();
    const minX = Math.min(...pts.map(q => q.x)), maxX = Math.max(...pts.map(q => q.x));
    const minY = Math.min(...pts.map(q => q.y)), maxY = Math.max(...pts.map(q => q.y));
    const g = this.page.gutter;
    const r = (x: number, y: number, w: number, h: number) => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
    const parts = across
      ? [r(minX, minY, maxX - minX, (maxY - minY - g) / 2), r(minX, minY + (maxY - minY + g) / 2, maxX - minX, (maxY - minY - g) / 2)]
      : [r(minX, minY, (maxX - minX - g) / 2, maxY - minY), r(minX + (maxX - minX + g) / 2, minY, (maxX - minX - g) / 2, maxY - minY)];
    const idx = this.canvas.getObjects().indexOf(f);
    this.canvas.remove(f);
    const a = this.makePanel(parts[0]), b = this.makePanel(parts[1]);
    a.set({ stroke: f.stroke, strokeWidth: f.strokeWidth, fill: f.fill });
    b.set({ stroke: f.stroke, strokeWidth: f.strokeWidth, fill: f.fill });
    if (f.kcAsset) Object.assign(a, { kcAsset: f.kcAsset, kcEffect: f.kcEffect, kcStrength: f.kcStrength, kcBright: f.kcBright, kcContrast: f.kcContrast, kcSat: f.kcSat, kcFlip: f.kcFlip });
    this.canvas.insertAt(idx, a);
    this.canvas.insertAt(idx + 1, b);
    this.select(a);
    this.commit();
  }

  // ---- pictures --------------------------------------------------------------------------
  fillFrame(f: Frame, a: Asset) {
    f.set({ kcAsset: a.id, kcZoom: 1, kcPanX: 0, kcPanY: 0 } as any);
    if (f.kcRole === 'picture') {
      // A free picture keeps the picture's shape.
      const W = f.width * f.scaleX;
      f.set({ scaleY: (W * (a.h / a.w)) / f.height });
      f.setCoords();
    }
    this.canvas.requestRenderAll();
    this.commit();
    this.onSelection(this.canvas.getActiveObjects());
  }

  addFreePicture(a: Asset, at?: Point): Frame {
    const c = at || this.viewCentre();
    const w = Math.min(this.size.w * 0.4, a.w), h = (w * a.h) / a.w;
    const f = new Frame([{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }], {
      left: c.x, top: c.y, originX: 'center', originY: 'center', fill: '', stroke: '', strokeWidth: 0, kcRole: 'picture', kcAsset: a.id,
    } as any);
    this.canvas.add(f);
    this.select(f);
    this.commit();
    return f;
  }

  // Puts pictures into empty panels (starting with the selected one), or adds them as free pictures.
  async placePictures(files: File[] | Blob[], at?: Point) {
    const assets: Asset[] = [];
    for (const f of files) {
      try { assets.push(await importPicture(f, (f as File).name || 'picture')); } catch (e: any) { this.onMessage(e.message || String(e), 'error'); }
    }
    if (!assets.length) return;
    let target: Frame | null = null;
    if (at) target = this.frameAt(at);
    else {
      const a = this.canvas.getActiveObject();
      if (a instanceof Frame) target = a;
    }
    const empties = this.frames('panel').filter(f => !f.kcAsset && f !== target);
    for (const a of assets) {
      const f = target || (assets.length > 1 || !at ? empties.shift() : null);
      if (f) { this.fillFrame(f, a); target = null; }
      else this.addFreePicture(a, at);
    }
  }

  frameAt(p: Point): Frame | null {
    const fs = this.frames();
    for (let i = fs.length - 1; i >= 0; i--) if (fs[i].kcHit(p)) return fs[i];
    return null;
  }

  removePicture(f: Frame) {
    if (f.kcRole === 'picture') { this.canvas.remove(f); this.canvas.discardActiveObject(); }
    else f.set({ kcAsset: null } as any);
    this.endAdjust();
    this.canvas.requestRenderAll();
    this.commit();
    this.onSelection(this.canvas.getActiveObjects());
  }

  startAdjust(f: Frame) {
    if (this.adjusting && this.adjusting !== f) this.endAdjust();
    this.adjusting = f;
    f.kcAdjust = true;
    f.set({ lockMovementX: true, lockMovementY: true, hasControls: false, hoverCursor: 'grab', moveCursor: 'grabbing' } as any);
    this.canvas.setActiveObject(f);
    this.canvas.requestRenderAll();
    this.onAdjust(f);
  }
  endAdjust() {
    const f = this.adjusting;
    if (!f) return;
    this.adjusting = null;
    f.kcAdjust = false;
    f.set({ hoverCursor: null, moveCursor: null } as any);
    this.applyLock(f);
    this.canvas?.requestRenderAll();
    this.onAdjust(null);
  }
  setPictureZoom(f: Frame, z: number) {
    f.kcZoom = Math.max(1, Math.min(6, z));
    this.canvas.requestRenderAll();
    clearTimeout((this as any)._zt);
    (this as any)._zt = setTimeout(() => this.commit(), 400);
    this.onAdjust(this.adjusting);
  }

  setLook(f: Frame, look: Partial<{ kcEffect: string; kcStrength: number; kcBright: number; kcContrast: number; kcSat: number; kcFlip: boolean }>) {
    f.set(look as any);
    this.canvas.requestRenderAll();
    this.commit();
  }

  // ---- adding things ---------------------------------------------------------------------
  private place(o: FabricObject, at?: Point) {
    const c = at || this.viewCentre();
    o.set({ left: c.x, top: c.y, originX: 'center', originY: 'center' } as any);
    this.canvas.add(o);
    this.prepare(o);
    this.select(o);
    this.commit();
  }

  private fontPx(f: number) { return Math.round(Math.min(this.size.w, this.size.h) * f); }

  async addBubble(kind: string) {
    await ensureFont(BUBBLE_FONT);
    const fs = this.fontPx(0.03);
    const b = new Bubble(kind === 'caption' ? 'Meanwhile…' : kind === 'shout' ? 'WATCH OUT!' : kind === 'thought' ? 'I wonder…' : kind === 'robot' ? 'BEEP. HELLO.' : 'Type your words here', {
      width: Math.round(fs * (kind === 'caption' ? 9 : 7)), fontSize: fs, fontFamily: BUBBLE_FONT, fill: '#111', kcKind: kind,
      kcFill: kind === 'caption' ? '#fff3a8' : '#ffffff', kcLineWidth: Math.max(2, Math.round(fs / 9)),
      textAlign: kind === 'caption' ? 'left' : 'center', fontWeight: kind === 'shout' ? 'bold' : 'normal',
    } as any);
    if (kind !== 'caption') b.kcTails = [defaultTail(b)];
    const c = this.viewCentre();
    this.place(b, new Point(c.x, c.y - fs * 2));
    return b;
  }

  addSecondTail(b: Bubble) {
    const t = defaultTail(b);
    b.kcTails = [b.kcTails[0] || t, { x: -t.x, y: t.y }];
    b.dirty = true;
    this.canvas.requestRenderAll();
    this.commit();
  }
  removeTail(b: Bubble, i: number) {
    b.kcTails = b.kcTails.filter((_, j) => j !== i);
    this.canvas.requestRenderAll();
    this.commit();
  }

  // Adds a second bubble for the same speaker, joined to this one.
  async addJoined(b: Bubble) {
    const nb = new Bubble('And more words…', {
      width: b.width, fontSize: b.fontSize, fontFamily: b.fontFamily, fill: b.fill, kcKind: b.kcKind === 'caption' ? 'speech' : b.kcKind,
      kcFill: b.kcFill, kcLine: b.kcLine, kcLineWidth: b.kcLineWidth, textAlign: 'center', scaleX: b.scaleX, scaleY: b.scaleY,
    } as any);
    nb.kcJoin = b.kcId;
    const { ry } = b.radii();
    const c = b.getCenterPoint();
    nb.set({ left: c.x + b.width * 0.5 * b.scaleX, top: c.y + ry * 2.6 * b.scaleY, originX: 'center', originY: 'center' } as any);
    // The joined bubble sits just below its partner, so it can draw the shared outline.
    const idx = this.canvas.getObjects().indexOf(b);
    this.canvas.insertAt(idx, nb);
    this.select(nb);
    this.commit();
  }
  separate(b: Bubble) {
    const other = b.joinedBy();
    if (b.kcJoin) b.kcJoin = null;
    if (other) other.kcJoin = null;
    this.canvas.requestRenderAll();
    this.commit();
  }

  async addCaption() { return this.addBubble('caption'); }

  async addTitle() {
    await ensureFont(TITLE_FONT);
    const t = new IText('MY COMIC', {
      fontFamily: TITLE_FONT, fontSize: this.fontPx(0.085), fill: '#ffd23f', stroke: '#111', strokeWidth: this.fontPx(0.006), paintFirst: 'stroke', strokeLineJoin: 'round',
      shadow: new Shadow({ color: '#111', offsetX: this.fontPx(0.006), offsetY: this.fontPx(0.006), blur: 0 }),
    } as any);
    (t as any).kcType = 'sfx'; (t as any).kcId = newId();
    this.place(t, new Point(this.size.w / 2, this.size.h * 0.12));
  }

  async addSfx(word: string) {
    await ensureFont(SFX_FONT);
    const colours = ['#ff4b3e', '#ffd23f', '#3d8bff', '#ff7a1a', '#7ad151', '#ff3d7f'];
    const t = new IText(word, {
      fontFamily: SFX_FONT, fontSize: this.fontPx(0.1), fill: colours[Math.floor(Math.random() * colours.length)], stroke: '#111', strokeWidth: this.fontPx(0.007), paintFirst: 'stroke',
      strokeLineJoin: 'round', angle: -8, charSpacing: 40,
      shadow: new Shadow({ color: '#111', offsetX: this.fontPx(0.008), offsetY: this.fontPx(0.008), blur: 0 }),
    } as any);
    (t as any).kcType = 'sfx'; (t as any).kcId = newId();
    this.place(t);
  }

  async addText() {
    await ensureFont(BUBBLE_FONT);
    const t = new Textbox('Your text', { fontFamily: BUBBLE_FONT, fontSize: this.fontPx(0.032), fill: '#111', width: this.fontPx(0.4), textAlign: 'left' } as any);
    (t as any).kcType = 'text'; (t as any).kcId = newId();
    this.place(t);
  }

  // Curved lettering: text along an arc (curve from −100 to 100).
  setCurve(t: any, curve: number) {
    t.kcCurve = curve;
    this.applyCurve(t);
    this.commit();
  }
  applyCurve(t: any) {
    const k = t.kcCurve || 0;
    if (!k) { t.set({ path: undefined }); t.initDimensions(); t.setCoords(); this.canvas.requestRenderAll(); return; }
    t.set({ path: undefined });
    t.initDimensions();
    const L = Math.max(40, t.calcTextWidth() * 1.04);
    const sag = (k / 100) * L * 0.42;
    const p = new Path(`M ${-L / 2} 0 Q 0 ${-2 * sag} ${L / 2} 0`, { visible: false } as any);
    t.set({ path: p, pathAlign: 'center', textAlign: 'center', pathSide: 'left' });
    t.setPathInfo?.();
    t.initDimensions();
    t.setCoords();
    this.canvas.requestRenderAll();
  }

  async addSticker(id: string) {
    const s = STICKERS.find(x => x.id === id);
    if (!s) return;
    const { objects, options } = await loadSVGFromString(s.svg);
    const g = util.groupSVGElements(objects.filter(Boolean) as any, options);
    const size = this.fontPx(0.16);
    g.scaleToWidth(size);
    (g as any).kcType = 'sticker'; (g as any).kcId = newId();
    this.place(g);
  }

  addShape(kind: string) {
    const u = this.fontPx(0.18), sw = Math.max(2, this.fontPx(0.004));
    let o: FabricObject;
    if (kind === 'rect') o = new Rect({ width: u * 1.4, height: u, fill: '#ffffff', stroke: '#111', strokeWidth: sw, strokeUniform: true } as any);
    else if (kind === 'round') o = new Rect({ width: u * 1.4, height: u, rx: u * 0.18, ry: u * 0.18, fill: '#ffffff', stroke: '#111', strokeWidth: sw, strokeUniform: true } as any);
    else if (kind === 'circle') o = new Ellipse({ rx: u / 2, ry: u / 2, fill: '#ffffff', stroke: '#111', strokeWidth: sw, strokeUniform: true } as any);
    else if (kind === 'line') o = new Line([0, 0, u * 1.6, 0], { stroke: '#111', strokeWidth: sw * 1.5, strokeLineCap: 'round', strokeUniform: true } as any);
    else o = new Path(`M 0 ${u * 0.3} L ${u * 1.1} ${u * 0.3} L ${u * 1.1} 0 L ${u * 1.6} ${u * 0.5} L ${u * 1.1} ${u} L ${u * 1.1} ${u * 0.7} L 0 ${u * 0.7} Z`, { fill: '#ffd23f', stroke: '#111', strokeWidth: sw, strokeUniform: true, strokeLineJoin: 'round' } as any);
    (o as any).kcType = 'shape'; (o as any).kcId = newId();
    this.place(o);
  }

  // ---- selection tools -------------------------------------------------------------------
  select(o: FabricObject) { this.canvas.setActiveObject(o); this.canvas.requestRenderAll(); this.onSelection(this.canvas.getActiveObjects()); }

  deleteSelected() {
    let objs = this.canvas.getActiveObjects();
    if (!objs.length) return;
    if (objs.some(o => this.isLocked(o))) {
      objs = objs.filter(o => !this.isLocked(o));
      this.onMessage(this.panelsLocked && !objs.length ? 'The panels are locked. Click the padlock (bottom right) to unlock them first.' : 'Locked things are not deleted. Unlock them first.', 'info');
      if (!objs.length) return;
      this.canvas.discardActiveObject();
    }
    this.endAdjust();
    for (const o of objs) {
      if (o instanceof Bubble) { const j = o.joinedBy(); if (j) j.kcJoin = null; }
      this.canvas.remove(o);
    }
    this.canvas.discardActiveObject();
    this.canvas.requestRenderAll();
    this.commit();
  }

  async duplicate() {
    const objs = this.canvas.getActiveObjects();
    if (!objs.length) return;
    const off = this.fontPx(0.025);
    const copies: FabricObject[] = [];
    for (const o of objs) {
      const c = await o.clone(EXTRA);
      (c as any).kcId = newId();
      if (c instanceof Bubble) c.kcJoin = null;
      const p = o.getCenterPoint();
      c.setPositionByOrigin(new Point(p.x + off, p.y + off), 'center', 'center');
      this.canvas.add(c);
      copies.push(c);
    }
    this.canvas.discardActiveObject();
    if (copies.length === 1) this.canvas.setActiveObject(copies[0]);
    else this.canvas.setActiveObject(new ActiveSelection(copies, { canvas: this.canvas }));
    this.canvas.requestRenderAll();
    this.commit();
    this.onSelection(this.canvas.getActiveObjects());
  }

  copy() { this.clip = this.canvas.getActiveObjects().map(o => o.toObject(EXTRA)); }
  async paste() {
    if (!this.clip?.length) return false;
    const objs = await util.enlivenObjects<FabricObject>(this.clip);
    const off = this.fontPx(0.025);
    objs.forEach(o => { (o as any).kcId = newId(); if (o instanceof Bubble) o.kcJoin = null; o.set({ left: (o.left || 0) + off, top: (o.top || 0) + off }); this.canvas.add(o); });
    this.canvas.discardActiveObject();
    if (objs.length === 1) this.canvas.setActiveObject(objs[0]);
    else this.canvas.setActiveObject(new ActiveSelection(objs, { canvas: this.canvas }));
    this.canvas.requestRenderAll();
    this.commit();
    return true;
  }

  arrange(how: 'front' | 'forward' | 'backward' | 'back') {
    const objs = this.canvas.getActiveObjects();
    if (!objs.length) return;
    const c = this.canvas;
    for (const o of objs) {
      const i = c.getObjects().indexOf(o);
      if (how === 'front') c.bringObjectToFront(o);
      else if (how === 'forward') c.bringObjectForward(o, true);
      else if (how === 'backward') { if (i > 1) c.sendObjectBackwards(o, true); }
      else { c.sendObjectToBack(o); c.sendObjectToBack(this.pageBg); }
    }
    this.fixJoinOrder();
    c.requestRenderAll();
    this.commit();
  }

  // A joined bubble must stay just below its partner.
  private fixJoinOrder() {
    for (const o of this.objects()) {
      if (o instanceof Bubble && o.kcJoin) {
        const p = o.joinedTo();
        if (!p) continue;
        const objs = this.canvas.getObjects();
        if (objs.indexOf(o) > objs.indexOf(p)) { this.canvas.remove(o); this.canvas.insertAt(this.canvas.getObjects().indexOf(p), o); }
      }
    }
  }

  toggleLock() {
    const objs = this.canvas.getActiveObjects();
    const lock = !objs.every((o: any) => o.kcLocked);
    for (const o of objs as any[]) {
      o.kcLocked = lock;
      this.applyLock(o);
    }
    this.canvas.requestRenderAll();
    this.commit();
    this.onSelection(objs);
  }

  nudge(dx: number, dy: number) {
    const o = this.canvas.getActiveObject() as any;
    if (!o || this.isLocked(o) || (o.type === 'activeselection' && o.getObjects().some((x: any) => this.isLocked(x)))) return;
    o.set({ left: o.left + dx, top: o.top + dy });
    o.setCoords();
    this.canvas.requestRenderAll();
    clearTimeout((this as any)._nt);
    (this as any)._nt = setTimeout(() => this.commit(), 300);
  }

  setProp(o: any, props: any) {
    o.set(props);
    if (o.initDimensions && ('fontFamily' in props || 'fontSize' in props || 'fontWeight' in props || 'fontStyle' in props || 'charSpacing' in props)) {
      o.initDimensions();
      if (o.kcCurve) this.applyCurve(o);
    }
    o.setCoords?.();
    o.dirty = true;
    this.canvas.requestRenderAll();
    this.commit();
  }

  async setFont(o: any, family: string) {
    await ensureFont(family);
    this.setProp(o, { fontFamily: family });
  }

  private refreshFont(family: string) {
    if (!this.canvas) return;
    for (const o of this.objects() as any[]) if (o.fontFamily === family && o.initDimensions) { o.initDimensions(); if (o.kcCurve) this.applyCurve(o); o.setCoords(); o.dirty = true; }
    this.canvas.requestRenderAll();
  }

  // ---- snapping --------------------------------------------------------------------------
  private snap(t: any) {
    if (!t || this.adjusting) return;
    const z = this.canvas.getZoom(), th = 7 / z;
    const W = this.size.w, H = this.size.h, m = margins(W, H).margin;
    const xs = [0, W, W / 2, m, W - m], ys = [0, H, H / 2, m, H - m];
    const active = new Set(this.canvas.getActiveObjects());
    for (const o of this.objects()) {
      if (active.has(o) || o === t) continue;
      const r = o.getBoundingRect();
      xs.push(r.left, r.left + r.width, r.left + r.width / 2);
      ys.push(r.top, r.top + r.height, r.top + r.height / 2);
    }
    const r = t.getBoundingRect();
    const best = (vals: number[], cands: number[]) => {
      let b: { d: number; at: number } | null = null;
      for (const v of vals) for (const c of cands) { const d = c - v; if (Math.abs(d) < th && (!b || Math.abs(d) < Math.abs(b.d))) b = { d, at: c }; }
      return b;
    };
    const bx = best([r.left, r.left + r.width, r.left + r.width / 2], xs);
    const by = best([r.top, r.top + r.height, r.top + r.height / 2], ys);
    this.guides = [];
    if (bx) { t.set({ left: t.left + bx.d }); this.guides.push({ x: bx.at }); }
    if (by) { t.set({ top: t.top + by.d }); this.guides.push({ y: by.at }); }
    if (bx || by) t.setCoords();
  }
  private drawGuides() {
    if (!this.guides.length) return;
    const ctx = this.canvas.getTopContext?.() || (this.canvas as any).contextTop;
    if (!ctx) return;
    const v = this.canvas.viewportTransform!;
    ctx.save();
    ctx.strokeStyle = '#ff3d7f';
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 4]);
    for (const g of this.guides) {
      ctx.beginPath();
      if (g.x !== undefined) { const x = g.x * v[0] + v[4]; ctx.moveTo(x, 0); ctx.lineTo(x, this.canvas.getHeight()); }
      else { const y = g.y! * v[3] + v[5]; ctx.moveTo(0, y); ctx.lineTo(this.canvas.getWidth(), y); }
      ctx.stroke();
    }
    ctx.restore();
  }

  // ---- drag and drop files ---------------------------------------------------------------
  private setupDrop() {
    const el = this.host;
    el.addEventListener('dragover', e => {
      if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; el.classList.add('drop-over'); }
      else if (e.dataTransfer?.types.includes('application/x-kapow-asset')) { e.preventDefault(); el.classList.add('drop-over'); }
    });
    el.addEventListener('dragleave', () => el.classList.remove('drop-over'));
    el.addEventListener('drop', e => {
      el.classList.remove('drop-over');
      const rect = this.canvas.upperCanvasEl.getBoundingClientRect();
      const p = util.transformPoint(new Point(e.clientX - rect.left, e.clientY - rect.top), util.invertTransform(this.canvas.viewportTransform!));
      const assetId = e.dataTransfer?.getData('application/x-kapow-asset');
      if (assetId) {
        e.preventDefault();
        const a = getAsset(assetId);
        if (!a) return;
        const f = this.frameAt(p);
        if (f) { this.select(f); this.fillFrame(f, a); } else this.addFreePicture(a, p);
        return;
      }
      const files = [...(e.dataTransfer?.files || [])].filter(f => f.type.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|heic|heif)$/i.test(f.name));
      if (!files.length) return;
      e.preventDefault();
      this.placePictures(files, p);
    });
  }

  // ---- thumbnails and export -------------------------------------------------------------
  async renderPage(page: Page, scale: number, background = true): Promise<HTMLCanvasElement> {
    const W = Math.round(this.size.w * scale), H = Math.round(this.size.h * scale);
    const el = document.createElement('canvas');
    const sc = new StaticCanvas(el, { width: W, height: H, enableRetinaScaling: false, renderOnAddRemove: false, backgroundColor: background ? page.bg || '#fff' : undefined } as any);
    sc.setZoom(scale);
    const objects = page.json?.objects || [];
    await ensureFonts(fontsIn(objects));
    const objs = await util.enlivenObjects<FabricObject>(objects);
    objs.forEach(o => sc.add(o));
    renderState.exporting = true;
    try { sc.renderAll(); } finally { renderState.exporting = false; }
    const out = document.createElement('canvas');
    out.width = W; out.height = H;
    out.getContext('2d')!.drawImage(sc.getElement(), 0, 0);
    sc.dispose();
    return out;
  }

  private async makeThumb(i: number) {
    const p = this.doc.pages[i];
    if (!p) return;
    if (i === this.current) this.flush();
    const s = 150 / Math.max(this.size.w, this.size.h);
    try { p.thumb = (await this.renderPage(p, s)).toDataURL('image/png'); } catch { /* keep the old one */ }
    this.onPages();
  }
  async makeThumbs() { for (let i = 0; i < this.doc.pages.length; i++) await this.makeThumb(i); }
}
