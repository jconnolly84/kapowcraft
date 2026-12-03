// The interface around the canvas: tabs on the left, settings for what is selected on the right,
// the pages strip, the welcome screen, Help, Recovery and keyboard shortcuts.

import { FabricObject, Group, IText, Textbox, Rect, Ellipse, Line, Path, Shadow, ActiveSelection } from 'fabric';
import type { Editor } from './editor';
import { Frame, Bubble, BUBBLE_KINDS } from './shapes';
import { LAYOUTS, PAGE_SIZES, layoutIcon, pageSize } from './layouts';
import { EFFECTS } from './effects';
import { allAssets, onAssetsChanged, getAsset, clearAssets } from './assets';
import { STICKERS } from './stickers';
import { families, loadCatalog, COMIC_FONTS, SYSTEM_FONTS, ensureFont } from './fonts';
import * as io from './fileio';

type Attrs = Record<string, any>;
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: any[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k in el && typeof v !== 'string') (el as any)[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) el.append(kid instanceof Node ? kid : String(kid));
  return el;
}
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;

const COLOURS = ['#111111', '#ffffff', '#e8323c', '#ff7a1a', '#ffd23f', '#7ad151', '#2bb3a3', '#3d8bff', '#7b5cff', '#ff3d7f', '#8a5a2b', '#9aa0a6'];
const SFX_WORDS = ['POW!', 'BAM!', 'KAPOW!', 'CRASH!', 'BOOM!', 'WHOOSH!', 'ZAP!', 'SPLAT!', 'THUD!', 'BEEP!', 'ZZZ…', 'OUCH!'];

export function toast(msg: string, kind: 'info' | 'error' = 'info', ms = 5000) {
  const t = h('div', { class: `toast ${kind === 'error' ? 'error' : ''}`, role: kind === 'error' ? 'alert' : 'status' }, msg);
  $('#toasts').append(t);
  setTimeout(() => t.remove(), kind === 'error' ? ms * 1.6 : ms);
}

// ---- icons (simple line drawings) ----------------------------------------------------------------
const ic = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICONS: Record<string, string> = {
  layout: ic('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 11h18M12 11v10"/>'),
  pictures: ic('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>'),
  bubbles: ic('<path d="M4 5h16v10H10l-5 4v-4H4z"/>'),
  text: ic('<path d="M5 6V4h14v2M12 4v16M9 20h6"/>'),
  stickers: ic('<path d="m12 3 2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.5 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/>'),
  shapes: ic('<rect x="3" y="12" width="9" height="9" rx="1"/><circle cx="16.5" cy="7.5" r="4.5"/>'),
  page: ic('<path d="M6 2h9l5 5v15H6z"/><path d="M14 2v6h6"/>'),
};
const bubbleIcon = (k: string) => {
  const p: Record<string, string> = {
    speech: '<ellipse cx="24" cy="18" rx="19" ry="12"/><path d="M14 27 9 38l12-10"/>',
    thought: '<ellipse cx="24" cy="17" rx="19" ry="12" stroke-dasharray="6 3"/><circle cx="12" cy="34" r="3"/><circle cx="7" cy="41" r="2"/>',
    shout: '<path d="m24 3 4 6 7-4 1 7 8 0-4 7 6 5-8 3 2 7-8-2-4 7-4-7-8 2 2-7-8-3 6-5-4-7 8 0 1-7 7 4z"/>',
    whisper: '<ellipse cx="24" cy="18" rx="19" ry="12" stroke-dasharray="4 4"/><path d="M14 27 9 38l12-10" stroke-dasharray="3 3"/>',
    robot: '<rect x="5" y="6" width="38" height="24" rx="4"/><path d="M14 30 10 41l12-11"/>',
    caption: '<rect x="4" y="10" width="40" height="18" fill="#fff3a8"/>',
  };
  return `<svg viewBox="0 0 48 44" width="48" height="44" fill="#fff" stroke="#111" stroke-width="2" stroke-linejoin="round" aria-hidden="true">${p[k]}</svg>`;
};

// ---- small controls -------------------------------------------------------------------------------
function slider(label: string, value: number, min: number, max: number, step: number, onInput: (v: number) => void, onChange?: (v: number) => void, fmt = (v: number) => String(Math.round(v))) {
  const out = h('output', {}, fmt(value));
  const inp = h('input', { type: 'range', min, max, step, value: String(value), 'aria-label': label }) as HTMLInputElement;
  inp.addEventListener('input', () => { out.textContent = fmt(+inp.value); onInput(+inp.value); });
  if (onChange) inp.addEventListener('change', () => onChange(+inp.value));
  return h('div', { class: 'field' }, h('label', {}, label, out), inp);
}
function colour(label: string, value: string, onPick: (v: string) => void, allowNone = false) {
  const inp = h('input', { type: 'color', value: toHex(value), 'aria-label': label }) as HTMLInputElement;
  inp.addEventListener('change', () => onPick(inp.value));
  const sw = h('div', { class: 'swatches' }, COLOURS.map(c => h('button', { type: 'button', style: `background:${c}`, title: c, 'aria-label': `${label}: ${c}`, onclick: () => { inp.value = c; onPick(c); } })));
  if (allowNone) sw.append(h('button', { type: 'button', title: 'None', 'aria-label': `${label}: none`, style: 'background:linear-gradient(135deg,#fff 45%,#e8323c 45%,#e8323c 55%,#fff 55%)', onclick: () => onPick('') }));
  return h('div', { class: 'field' }, h('label', {}, label), h('div', { class: 'row' }, inp, sw));
}
function toHex(c: any): string {
  if (typeof c !== 'string' || !c) return '#ffffff';
  if (/^#[0-9a-f]{6}$/i.test(c)) return c;
  if (/^#[0-9a-f]{3}$/i.test(c)) return '#' + [...c.slice(1)].map(x => x + x).join('');
  const d = document.createElement('canvas').getContext('2d')!;
  d.fillStyle = c;
  return /^#/.test(d.fillStyle) ? d.fillStyle : '#ffffff';
}
function chips(items: { id: string; name: string; tip?: string }[], current: string, pick: (id: string) => void) {
  return h('div', { class: 'chips' }, items.map(i => h('button', { type: 'button', class: i.id === current ? 'on' : '', title: i.tip || i.name, 'aria-pressed': String(i.id === current), onclick: () => pick(i.id) }, i.name)));
}
function fontSelect(current: string, pick: (f: string) => void) {
  const sel = h('select', { 'aria-label': 'Font' }) as HTMLSelectElement;
  const fams = families();
  const add = (label: string, list: string[]) => {
    if (!list.length) return;
    const g = h('optgroup', { label });
    list.forEach(f => g.append(h('option', { value: f, selected: f === current }, f)));
    sel.append(g);
  };
  add('Comic favourites', COMIC_FONTS.filter(f => fams.some(x => x.family === f)));
  const cats = [...new Set(fams.map(f => f.category))].sort();
  cats.forEach(c => add(c, fams.filter(f => f.category === c).map(f => f.family)));
  add('Computer fonts', SYSTEM_FONTS);
  if (![...sel.options].some(o => o.value === current)) sel.prepend(h('option', { value: current, selected: true }, current));
  sel.addEventListener('change', () => pick(sel.value));
  return h('div', { class: 'field' }, h('label', {}, 'Font'), sel);
}

// ---------------------------------------------------------------------------------------------------
export class UI {
  tab = 'layout';
  constructor(public ed: Editor) {}

  start() {
    const ed = this.ed;
    ed.onSelection = objs => this.props(objs);
    ed.onAdjust = f => { $('#adjust-hint').hidden = !f; this.props(ed.canvas.getActiveObjects()); };
    ed.onPages = () => this.pages();
    ed.onMessage = (m, k) => toast(m, k === 'error' ? 'error' : 'info');
    const LOCK = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" fill="currentColor"/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>';
    const UNLOCK = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" fill="currentColor"/><path d="M8 11V8a4 4 0 0 1 7.6-1.7" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>';
    ed.onPanelsLock = v => {
      const b = $('#panel-lock');
      b.innerHTML = (v ? LOCK : UNLOCK) + `<span>${v ? 'Panels locked' : 'Panels unlocked'}</span>`;
      b.setAttribute('aria-pressed', String(v));
      b.classList.toggle('unlocked', !v);
      if (this.tab === 'layout' && ed.page) this.drawer();
      b.title = v ? "Panels are locked so they can't be dragged by accident. Click to unlock and move or resize them." : 'Panels can be moved and resized. Click to lock them again.';
    };
    ed.onPanelsLock(ed.panelsLocked);
    $('#panel-lock').addEventListener('click', () => {
      const v = !ed.panelsLocked; ed.setPanelsLocked(v);
      toast(v ? 'Panels locked. Bubbles, text and stickers still move.' : 'Panels unlocked. Drag a panel to move it, or its corners to resize.');
    });
    ed.onZoom = () => { $('#zoom-label').textContent = `${ed.zoomPercent()}%`; };
    ed.onFrameWantsPicture = f => this.choosePictures(f);
    let rt = 0;
    ed.onChange = () => {
      io.markChanged();
      this.undoState();
      clearTimeout(rt);
      rt = window.setTimeout(() => io.writeRecovery(ed).catch(() => {}), 2500);
    };
    onAssetsChanged(() => { if (this.tab === 'pictures') this.drawer(); });
    this.tabs();
    this.drawer();
    this.topbar();
    this.helpText();
    this.recoveryText();
    this.keys();
    this.props([]);
    $('#zoom').addEventListener('click', e => {
      const z = (e.target as HTMLElement).closest('button')?.dataset.zoom;
      if (z === 'in') ed.zoomBy(1.25); else if (z === 'out') ed.zoomBy(0.8); else if (z === 'fit') ed.zoomFit();
    });
    $('#pg-add').onclick = () => ed.addPage(false);
    $('#pg-dup').onclick = () => ed.addPage(true);
    $('#pg-del').onclick = () => { if (confirm(`Delete page ${ed.current + 1}? (Undo cannot bring a deleted page back.)`)) ed.deletePage(); };
    $('#pg-left').onclick = () => ed.movePage(-1);
    $('#pg-right').onclick = () => ed.movePage(1);
    const fp = $('#file-pictures') as HTMLInputElement;
    fp.onchange = () => { const files = [...(fp.files || [])]; fp.value = ''; if (files.length) ed.placePictures(files).then(() => this.props(ed.canvas.getActiveObjects())); };
    const fc = $('#file-comic') as HTMLInputElement;
    fc.onchange = async () => { const f = fc.files?.[0]; fc.value = ''; if (f) this.openFile(f); };
    // Save reminder every 10 minutes.
    setInterval(() => { if (io.hasUnsaved() && io.unsavedMinutes() >= 10) toast('You have not saved for a while. Click "Save comic" to keep a copy of your comic.', 'info', 9000); }, 10 * 60000);
    window.addEventListener('beforeunload', e => { if (io.hasUnsaved()) { e.preventDefault(); e.returnValue = ''; } });
    loadCatalog().then(() => this.props(ed.canvas.getActiveObjects()));
  }

  undoState() {
    ($('#btn-undo') as HTMLButtonElement).disabled = !this.ed.canUndo();
    ($('#btn-redo') as HTMLButtonElement).disabled = !this.ed.canRedo();
  }

  status(t: string) { $('#status').textContent = t; }

  // ---- top bar -------------------------------------------------------------------------------
  topbar() {
    const ed = this.ed;
    const title = $('#title') as HTMLInputElement;
    title.value = ed.doc.title;
    title.addEventListener('input', () => { ed.doc.title = title.value || 'My comic'; ed.onChange(); });
    $('#btn-new').onclick = () => this.welcome(true);
    $('#btn-save').onclick = async () => { this.status('Saving…'); try { await io.saveComic(ed); toast('Your comic file (.kapow) is in your Downloads. Keep it safe, and open it again with "New / open".'); } finally { this.status(''); } };
    $('#btn-export').onclick = () => this.run(() => io.exportImage(ed, 'png', 'this', t => this.status(t)), 'Exported a PNG picture to your Downloads.');
    $('#more-exports').addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b) return;
      ($('#more-exports') as HTMLDetailsElement).open = false;
      const k = b.dataset.export;
      if (k === 'pdf') this.run(() => io.exportPdf(ed, t => this.status(t)), 'Exported a PDF to your Downloads.');
      else if (k === 'jpg-this') this.run(() => io.exportImage(ed, 'jpg', 'this', t => this.status(t)), 'Exported a JPG picture to your Downloads.');
      else if (k === 'png-all') this.run(() => io.exportImage(ed, 'png', 'all', t => this.status(t)), 'Exported your pages to your Downloads.');
    });
    $('#btn-undo').onclick = () => ed.undo().then(() => this.undoState());
    $('#btn-redo').onclick = () => ed.redo().then(() => this.undoState());
    $('#btn-full').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {}));
    document.addEventListener('fullscreenchange', () => { $('#btn-full').textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen'; });
    // Only one menu open at a time; clicking elsewhere closes them.
    const menus = [...document.querySelectorAll<HTMLDetailsElement>('details.menu')];
    menus.forEach(m => m.addEventListener('toggle', () => { if (m.open) menus.forEach(o => o !== m && (o.open = false)); }));
    document.addEventListener('pointerdown', e => menus.forEach(m => { if (m.open && !m.contains(e.target as Node)) m.open = false; }));
    this.undoState();
  }

  async run(fn: () => Promise<any>, done: string) {
    try { await fn(); toast(done); } catch (e: any) { toast(`That did not work: ${e?.message || e}`, 'error'); } finally { this.status(''); }
  }

  // ---- left tabs and drawer ------------------------------------------------------------------
  tabs() {
    const names: [string, string][] = [['layout', 'Layout'], ['pictures', 'Pictures'], ['bubbles', 'Bubbles'], ['text', 'Text & FX'], ['stickers', 'Stickers'], ['shapes', 'Shapes'], ['page', 'Page']];
    const nav = $('#tabs');
    nav.replaceChildren(...names.map(([id, name]) => h('button', {
      type: 'button', role: 'tab', 'aria-selected': String(this.tab === id), html: `${ICONS[id]}<span>${name}</span>`,
      onclick: () => { this.tab = id; this.tabs(); this.drawer(); },
    })));
  }

  drawer() {
    const ed = this.ed, d = $('#drawer');
    const size = ed.size;
    const kids: any[] = [];
    if (this.tab === 'layout') {
      kids.push(h('h2', {}, 'Panel layout'), h('p', {}, 'Pick a layout for this page. Pictures already in panels move into the new panels.'));
      kids.push(h('div', { class: 'grid2' }, LAYOUTS.map(l => h('button', {
        type: 'button', class: `tile ${ed.page?.layoutId === l.id ? 'on' : ''}`, title: l.name, html: `${layoutIcon(l, size.w, size.h)}<span>${l.name}</span>`,
        onclick: async () => { await ed.applyLayout(l.id); this.drawer(); },
      }))));
      kids.push(h('h3', {}, 'Panels'));
      kids.push(h('button', { type: 'button', class: 'wide-btn', onclick: () => ed.addPanel() }, '+ Add a panel'));
      kids.push(h('label', { class: 'row', style: 'font-weight:600' }, h('input', { type: 'checkbox', checked: ed.panelsLocked, onchange: (e: any) => { ed.setPanelsLocked(e.target.checked); } }), 'Lock the panels (stops them being dragged by accident)'));
      kids.push(h('p', {}, ed.panelsLocked ? 'Click a panel to split it or change its border. To move or resize panels, untick the lock (or click the padlock under the page).' : 'Click a panel to resize it, split it or change its border. Drag the round handles to resize.'));
      kids.push(slider('Gap between panels', ed.page.gutter, 0, Math.round(Math.min(size.w, size.h) * 0.08), 1, () => {}, v => ed.setGutter(v)));
      kids.push(slider('Border thickness (all panels)', ed.page.border, 0, Math.round(Math.min(size.w, size.h) / 50), 1, v => ed.setBorder(v)));
      kids.push(colour('Border colour (all panels)', ed.page.borderColour, c => ed.setBorder(ed.page.border, c || '#111111')));
    } else if (this.tab === 'pictures') {
      kids.push(h('h2', {}, 'Pictures'));
      kids.push(h('button', { type: 'button', class: 'primary wide-btn', onclick: () => this.choosePictures() }, 'Choose pictures…'));
      kids.push(h('p', {}, 'Pictures go into the selected panel, then into empty panels. You can also drag pictures from your computer straight onto a panel, or paste one (Ctrl+V).'));
      kids.push(h('p', { class: 'tip' }, 'Double-click a panel to move or zoom its picture. Choose a comic effect on the right.'));
      const as = allAssets();
      kids.push(h('h3', {}, `In this comic (${as.length})`));
      if (!as.length) kids.push(h('p', {}, 'No pictures yet.'));
      kids.push(h('div', { class: 'lib' }, as.map(a => {
        const img = h('img', { src: a.img.src, alt: a.name, title: `${a.name}: click to use, or drag onto a panel`, draggable: 'true' }) as HTMLImageElement;
        img.addEventListener('dragstart', e => e.dataTransfer!.setData('application/x-kapow-asset', a.id));
        img.addEventListener('click', () => {
          const sel = ed.canvas.getActiveObject();
          const target = sel instanceof Frame ? sel : ed.frames('panel').find(f => !f.kcAsset);
          if (target) { ed.select(target); ed.fillFrame(target, a); } else ed.addFreePicture(a);
        });
        return img;
      })));
      kids.push(h('p', {}, 'Use your own photos and drawings, or ones you have permission to use. Photos of people need their permission.'));
    } else if (this.tab === 'bubbles') {
      kids.push(h('h2', {}, 'Speech bubbles'));
      kids.push(h('div', { class: 'grid2' }, BUBBLE_KINDS.map(k => h('button', { type: 'button', class: 'tile', html: `${bubbleIcon(k.id)}<span>${k.name}</span>`, onclick: () => ed.addBubble(k.id) }))));
      kids.push(h('p', { class: 'tip' }, 'Double-click a bubble to type. Drag the yellow dot to point the tail at the speaker. The bubble grows with your words.'));
      kids.push(h('p', {}, 'Speech: talking. Thought: thinking. Shout: loud. Whisper: quiet. Robot: a machine, phone or radio. Caption box: the narrator.'));
    } else if (this.tab === 'text') {
      kids.push(h('h2', {}, 'Text and sound effects'));
      kids.push(h('div', { class: 'grid2' },
        h('button', { type: 'button', class: 'tile', onclick: () => ed.addCaption() }, h('strong', {}, 'Caption box'), h('span', {}, 'Narrator')),
        h('button', { type: 'button', class: 'tile', onclick: () => ed.addTitle() }, h('strong', { style: 'font-family:Luckiest Guy,Impact;font-size:18px;color:#e8323c' }, 'TITLE'), h('span', {}, 'Comic title')),
        h('button', { type: 'button', class: 'tile', onclick: () => ed.addText() }, h('strong', {}, 'Plain text'), h('span', {}, 'Notes, labels')),
      ));
      kids.push(h('h3', {}, 'Sound effects'));
      kids.push(h('div', { class: 'grid2' }, SFX_WORDS.map(w => h('button', { type: 'button', class: 'sfx-btn', onclick: () => ed.addSfx(w) }, w))));
      const own = h('input', { type: 'text', placeholder: 'Your own word', 'aria-label': 'Your own sound effect word', maxlength: '24' }) as HTMLInputElement;
      const addOwn = () => { const w = own.value.trim(); if (w) { ed.addSfx(w.toUpperCase()); own.value = ''; } };
      own.addEventListener('keydown', e => { if (e.key === 'Enter') addOwn(); });
      kids.push(h('div', { class: 'row' }, own, h('button', { type: 'button', onclick: addOwn }, 'Add')));
      kids.push(h('p', {}, 'Select a sound effect to curve it, slant it or change its colours.'));
    } else if (this.tab === 'stickers') {
      kids.push(h('h2', {}, 'Stickers'));
      kids.push(h('div', { class: 'grid3' }, STICKERS.map(s => h('button', {
        type: 'button', class: 'tile', title: s.name, onclick: () => ed.addSticker(s.id),
      }, h('img', { src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s.svg), alt: '', width: '48', height: '48' }), h('span', {}, s.name)))));
      kids.push(h('p', {}, 'Lines and marks that comics use to show movement, feelings and sound.'));
    } else if (this.tab === 'shapes') {
      kids.push(h('h2', {}, 'Shapes'));
      const sh: [string, string, string][] = [['rect', 'Rectangle', '<rect x="6" y="12" width="36" height="24"/>'], ['round', 'Rounded', '<rect x="6" y="12" width="36" height="24" rx="7"/>'], ['circle', 'Circle', '<circle cx="24" cy="24" r="15"/>'], ['line', 'Line', '<line x1="6" y1="24" x2="42" y2="24"/>'], ['arrow', 'Arrow', '<path d="M6 19h22v-7l14 12-14 12v-7H6z"/>']];
      kids.push(h('div', { class: 'grid2' }, sh.map(([id, name, svg]) => h('button', { type: 'button', class: 'tile', html: `<svg viewBox="0 0 48 48" width="44" height="44" fill="#fff" stroke="#111" stroke-width="2.5">${svg}</svg><span>${name}</span>`, onclick: () => ed.addShape(id) }))));
    } else if (this.tab === 'page') {
      kids.push(h('h2', {}, 'Page'));
      kids.push(h('p', {}, `Page size: ${size.name} (${size.note.toLowerCase()}). Choose the size when you start a new comic.`));
      kids.push(colour('Page colour', ed.page.bg, c => ed.setBackground(c || '#ffffff')));
      kids.push(h('h3', {}, 'Pages'));
      kids.push(h('p', {}, `This comic has ${ed.doc.pages.length} page${ed.doc.pages.length > 1 ? 's' : ''}. Use the strip at the bottom to add, copy, move or delete pages.`));
    }
    d.replaceChildren(...kids);
  }

  choosePictures(target?: Frame) {
    if (target) this.ed.select(target);
    ($('#file-pictures') as HTMLInputElement).click();
  }

  // ---- settings for the selection --------------------------------------------------------------
  props(objs: FabricObject[]) {
    const ed = this.ed, p = $('#props');
    const k: any[] = [];
    const arrange = () => [
      h('h3', {}, 'Arrange'),
      h('div', { class: 'grid2' },
        h('button', { type: 'button', onclick: () => ed.arrange('front'), title: 'Bring to front' }, 'To front'),
        h('button', { type: 'button', onclick: () => ed.arrange('back'), title: 'Send to back' }, 'To back'),
        h('button', { type: 'button', onclick: () => ed.arrange('forward') }, 'Forward'),
        h('button', { type: 'button', onclick: () => ed.arrange('backward') }, 'Backward'),
        h('button', { type: 'button', onclick: () => ed.duplicate(), title: 'Duplicate (Ctrl+D)' }, 'Duplicate'),
        objs.some((o: any) => o.kcRole === 'panel' && !o.kcLocked) && ed.panelsLocked
          ? h('button', { type: 'button', onclick: () => ed.setPanelsLocked(false), title: 'Unlock all the panels' }, 'Unlock panels')
          : h('button', { type: 'button', onclick: () => ed.toggleLock() }, objs.every((o: any) => o.kcLocked) ? 'Unlock' : 'Lock'),
      ),
      h('button', { type: 'button', class: 'wide-btn danger', onclick: () => ed.deleteSelected(), title: 'Delete (Delete key)' }, 'Delete'),
    ];
    if (!objs.length) {
      k.push(h('h2', {}, 'Make your comic'));
      k.push(h('ol', { style: 'padding-left:18px;line-height:1.6;margin:0;color:#5d5a55;font-size:13px' },
        h('li', {}, 'Pick a panel layout (Layout).'),
        h('li', {}, 'Put pictures in the panels (Pictures).'),
        h('li', {}, 'Give them a comic effect: click a panel.'),
        h('li', {}, 'Add speech bubbles and captions.'),
        h('li', {}, 'Add sound effects and stickers.'),
        h('li', {}, 'Save comic, then Export.'),
      ));
      k.push(h('p', { class: 'tip' }, 'Click something on the page to change it. Double-click a bubble or text to type.'));
    } else if (objs.length > 1) {
      k.push(h('h2', {}, `${objs.length} things selected`), h('p', {}, 'Move them together, or use Arrange.'), ...arrange());
    } else {
      const o: any = objs[0];
      if (o instanceof Frame) k.push(...this.frameProps(o));
      else if (o instanceof Bubble) k.push(...this.bubbleProps(o));
      else if (o instanceof IText || o instanceof Textbox) k.push(...this.textProps(o));
      else if (o instanceof Group) {
        k.push(h('h2', {}, 'Sticker'));
        k.push(h('div', { class: 'row' }, h('button', { type: 'button', onclick: () => ed.setProp(o, { flipX: !o.flipX }) }, 'Flip'), h('button', { type: 'button', onclick: () => ed.setProp(o, { angle: 0 }) }, 'Straighten')));
      } else if (o instanceof Rect || o instanceof Ellipse || o instanceof Line || o instanceof Path) {
        k.push(h('h2', {}, 'Shape'));
        if (!(o instanceof Line)) k.push(colour('Fill', o.fill as any, c => ed.setProp(o, { fill: c }), true));
        k.push(colour('Outline', o.stroke as any, c => ed.setProp(o, { stroke: c }), !(o instanceof Line)));
        k.push(slider('Outline thickness', o.strokeWidth || 0, 0, 30, 1, v => ed.setProp(o, { strokeWidth: v })));
      }
      k.push(...arrange());
    }
    p.replaceChildren(...k);
  }

  frameProps(f: Frame): any[] {
    const ed = this.ed;
    const k: any[] = [];
    const isPanel = f.kcRole === 'panel';
    k.push(h('h2', {}, isPanel ? 'Panel' : 'Picture'));
    const asset = getAsset(f.kcAsset);
    k.push(h('h3', {}, 'Picture'));
    if (asset) {
      const adj = ed.adjusting === f;
      k.push(h('div', { class: 'grid2' },
        h('button', { type: 'button', class: adj ? 'primary' : '', onclick: () => (adj ? ed.endAdjust() : ed.startAdjust(f)) }, adj ? 'Done' : 'Move / zoom'),
        h('button', { type: 'button', onclick: () => this.choosePictures(f) }, 'Change…'),
        h('button', { type: 'button', onclick: () => { f.set({ kcZoom: 1, kcPanX: 0, kcPanY: 0 } as any); ed.canvas.requestRenderAll(); ed.commit(); this.props([f]); } }, 'Reset'),
        h('button', { type: 'button', class: 'danger', onclick: () => ed.removePicture(f) }, 'Remove'),
      ));
      k.push(slider('Zoom picture', f.kcZoom, 1, 6, 0.05, v => ed.setPictureZoom(f, v), undefined, v => `${Math.round(v * 100)}%`));
      k.push(h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: f.kcFlip, onchange: (e: any) => ed.setLook(f, { kcFlip: e.target.checked }) }), 'Flip (mirror)'));
      k.push(h('h3', {}, 'Comic effect'));
      k.push(chips(EFFECTS, f.kcEffect || 'none', id => { ed.setLook(f, { kcEffect: id }); this.props([f]); }));
      if (f.kcEffect && f.kcEffect !== 'none') k.push(slider('Strength', f.kcStrength, 0, 100, 1, () => {}, v => ed.setLook(f, { kcStrength: v })));
      k.push(slider('Brightness', f.kcBright, -100, 100, 1, () => {}, v => ed.setLook(f, { kcBright: v })));
      k.push(slider('Contrast', f.kcContrast, -100, 100, 1, () => {}, v => ed.setLook(f, { kcContrast: v })));
      k.push(slider('Colour', f.kcSat, -100, 100, 1, () => {}, v => ed.setLook(f, { kcSat: v })));
    } else {
      k.push(h('button', { type: 'button', class: 'primary wide-btn', onclick: () => this.choosePictures(f) }, 'Add a picture…'));
      k.push(h('p', {}, 'Or drag a picture from your computer onto the panel.'));
    }
    if (isPanel) {
      k.push(h('h3', {}, 'This panel'));
      k.push(slider('Border thickness', f.strokeWidth || 0, 0, Math.round(Math.min(ed.size.w, ed.size.h) / 50), 1, v => ed.setProp(f, { strokeWidth: v })));
      k.push(colour('Border colour', f.stroke as any, c => ed.setProp(f, { stroke: c || '#111111' })));
      k.push(colour('Panel colour (behind the picture)', f.fill as any, c => ed.setProp(f, { fill: c || '#ffffff' })));
      k.push(h('div', { class: 'grid2' },
        h('button', { type: 'button', onclick: () => ed.splitPanel(f, true), title: 'Split into a top and a bottom panel' }, 'Split across'),
        h('button', { type: 'button', onclick: () => ed.splitPanel(f, false), title: 'Split into a left and a right panel' }, 'Split down'),
      ));
    } else {
      k.push(h('h3', {}, 'Border'));
      k.push(slider('Border thickness', f.strokeWidth || 0, 0, 30, 1, v => ed.setProp(f, { strokeWidth: v, stroke: f.stroke || '#111111' })));
    }
    return k;
  }

  bubbleProps(b: Bubble): any[] {
    const ed = this.ed;
    const k: any[] = [];
    k.push(h('h2', {}, BUBBLE_KINDS.find(x => x.id === b.kcKind)?.name || 'Bubble'));
    k.push(h('p', { class: 'tip' }, 'Double-click to type. Drag the yellow dot to aim the tail. Drag the handles to make the bubble bigger; Size changes the words.'));
    k.push(h('h3', {}, 'Bubble type'));
    k.push(chips(BUBBLE_KINDS, b.kcKind, id => {
      const props: any = { kcKind: id };
      if (id === 'caption') { props.kcFill = b.kcFill === '#ffffff' ? '#fff3a8' : b.kcFill; props.textAlign = 'left'; }
      else if (b.kcKind === 'caption') { props.kcFill = b.kcFill === '#fff3a8' ? '#ffffff' : b.kcFill; props.textAlign = 'center'; if (!b.kcTails.length) props.kcTails = [{ x: -b.width * 0.4, y: b.height * 2.2 }]; }
      ed.setProp(b, props);
      this.props([b]);
    }));
    k.push(...this.fontFields(b));
    k.push(h('h3', {}, 'Bubble'));
    k.push(colour('Bubble colour', b.kcFill, c => ed.setProp(b, { kcFill: c || '#ffffff' })));
    k.push(colour('Outline colour', b.kcLine, c => ed.setProp(b, { kcLine: c || '#111111' })));
    k.push(slider('Outline thickness', b.kcLineWidth, 0, 16, 1, v => { b.kcLineWidth = v; ed.canvas.requestRenderAll(); }, () => ed.commit()));
    if (b.kcKind !== 'caption') {
      k.push(h('h3', {}, 'Tails'));
      const tails = b.kcTails.length;
      const row = h('div', { class: 'grid2' });
      if (tails === 0) row.append(h('button', { type: 'button', onclick: () => { ed.addSecondTail(b); ed.removeTail(b, 1); this.props([b]); } }, 'Add a tail'));
      if (tails === 1) row.append(h('button', { type: 'button', onclick: () => { ed.addSecondTail(b); this.props([b]); } }, 'Add a second tail'), h('button', { type: 'button', onclick: () => { ed.removeTail(b, 0); this.props([b]); } }, 'No tail'));
      if (tails === 2) row.append(h('button', { type: 'button', onclick: () => { ed.removeTail(b, 1); this.props([b]); } }, 'Remove second tail'));
      k.push(row);
    }
    k.push(h('h3', {}, 'Same speaker'));
    if (b.kcJoin || b.joinedBy()) k.push(h('button', { type: 'button', class: 'wide-btn', onclick: () => { ed.separate(b); this.props([b]); } }, 'Separate the bubbles'));
    else k.push(h('button', { type: 'button', class: 'wide-btn', onclick: () => ed.addJoined(b) }, '+ Add a joined bubble'), h('p', {}, 'For a speaker who pauses: two bubbles joined together.'));
    return k;
  }

  fontFields(t: any): any[] {
    const ed = this.ed;
    const align = (a: string, label: string) => h('button', { type: 'button', class: t.textAlign === a ? 'on' : '', 'aria-label': label, title: label, onclick: () => { ed.setProp(t, { textAlign: a }); this.props([t]); } }, label[0]);
    return [
      h('h3', {}, 'Words'),
      fontSelect(t.fontFamily, f => ed.setFont(t, f)),
      slider('Size', t.fontSize, 8, Math.round(Math.min(ed.size.w, ed.size.h) / 4), 1, v => { t.set({ fontSize: v }); t.initDimensions(); if (t.kcCurve) ed.applyCurve(t); t.setCoords(); ed.canvas.requestRenderAll(); }, () => ed.commit()),
      h('div', { class: 'row' },
        h('div', { class: 'seg' },
          h('button', { type: 'button', class: t.fontWeight === 'bold' ? 'on' : '', 'aria-label': 'Bold', title: 'Bold', style: 'font-weight:700', onclick: () => { ed.setProp(t, { fontWeight: t.fontWeight === 'bold' ? 'normal' : 'bold' }); this.props([t]); } }, 'B'),
          h('button', { type: 'button', class: t.fontStyle === 'italic' ? 'on' : '', 'aria-label': 'Italic', title: 'Italic', style: 'font-style:italic', onclick: () => { ed.setProp(t, { fontStyle: t.fontStyle === 'italic' ? 'normal' : 'italic' }); this.props([t]); } }, 'I'),
        ),
        t.kcCurve ? null : h('div', { class: 'seg' }, align('left', 'Left'), align('center', 'Centre'), align('right', 'Right')),
      ),
      colour('Text colour', t.fill, c => ed.setProp(t, { fill: c || '#111111' })),
    ];
  }

  textProps(t: any): any[] {
    const ed = this.ed;
    const sfx = t.kcType === 'sfx';
    const k: any[] = [h('h2', {}, sfx ? 'Lettering' : 'Text'), h('p', { class: 'tip' }, 'Double-click to change the words.')];
    k.push(...this.fontFields(t));
    k.push(h('h3', {}, 'Outline and shadow'));
    k.push(colour('Outline colour', t.stroke || '#111111', c => ed.setProp(t, { stroke: c || null, paintFirst: 'stroke', strokeLineJoin: 'round' }), true));
    k.push(slider('Outline thickness', t.strokeWidth || 0, 0, Math.max(30, Math.round(t.fontSize / 6)), 1, v => ed.setProp(t, { strokeWidth: v, stroke: t.stroke || '#111111', paintFirst: 'stroke', strokeLineJoin: 'round' })));
    k.push(h('label', { class: 'row' }, h('input', {
      type: 'checkbox', checked: !!t.shadow, onchange: (e: any) => ed.setProp(t, { shadow: e.target.checked ? new Shadow({ color: '#111', offsetX: Math.round(t.fontSize / 14), offsetY: Math.round(t.fontSize / 14), blur: 0 }) : null }),
    }), 'Drop shadow'));
    if (sfx) {
      k.push(h('h3', {}, 'Shape'));
      k.push(slider('Curve', t.kcCurve || 0, -100, 100, 1, v => { t.kcCurve = v; ed.applyCurve(t); }, () => ed.commit()));
      k.push(slider('Slant', t.skewX || 0, -35, 35, 1, v => { t.set({ skewX: v }); t.setCoords(); ed.canvas.requestRenderAll(); }, () => ed.commit()));
      k.push(slider('Letter spacing', t.charSpacing || 0, -50, 400, 5, v => { t.set({ charSpacing: v }); t.initDimensions(); if (t.kcCurve) ed.applyCurve(t); t.setCoords(); ed.canvas.requestRenderAll(); }, () => ed.commit()));
      k.push(slider('Tilt', Math.round(((t.angle + 180) % 360) - 180), -45, 45, 1, v => { t.rotate(v); t.setCoords(); ed.canvas.requestRenderAll(); }, () => ed.commit()));
    } else {
      k.push(colour('Highlight behind the text', t.backgroundColor || '', c => ed.setProp(t, { backgroundColor: c }), true));
    }
    return k;
  }

  // ---- pages strip ---------------------------------------------------------------------------
  pages() {
    const ed = this.ed;
    const list = $('#page-list');
    list.replaceChildren(...ed.doc.pages.map((pg, i) => h('button', {
      type: 'button', role: 'listitem', class: `pg ${i === ed.current ? 'on' : ''}`, title: `Page ${i + 1}`, 'aria-current': i === ed.current ? 'page' : null,
      onclick: () => ed.goToPage(i),
    }, pg.thumb ? h('img', { src: pg.thumb, alt: '' }) : h('div', { style: `width:${Math.round((58 * ed.size.w) / ed.size.h)}px;height:58px;background:#fff;border:1px solid #ddd6c8` }), `Page ${i + 1}`)));
    ($('#pg-del') as HTMLButtonElement).disabled = ed.doc.pages.length < 2;
    ($('#pg-left') as HTMLButtonElement).disabled = ed.current === 0;
    ($('#pg-right') as HTMLButtonElement).disabled = ed.current >= ed.doc.pages.length - 1;
    ($('#title') as HTMLInputElement).value = ed.doc.title;
    this.undoState();
    if (this.tab === 'layout' || this.tab === 'page') this.drawer();
  }

  // ---- welcome ---------------------------------------------------------------------------------
  async welcome(closable = false) {
    const ed = this.ed, dlg = $('#welcome') as HTMLDialogElement;
    const rec = await io.recoveryInfo();
    const when = rec ? new Date(rec.savedAt).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
    const start = async (id: string) => {
      if (io.hasUnsaved() && closable && !confirm('Start a new comic? Your comic is still kept as a recovery copy until you change the new one, but save it first if you want to keep it.')) return;
      dlg.close();
      io.markSaved();
      clearAssets();
      await ed.newComic(id);
      this.after();
    };
    const sizes = h('div', { class: 'sizes' }, PAGE_SIZES.map(s => {
      const k = 64 / Math.max(s.w, s.h);
      return h('button', { type: 'button', class: 'tile size-card', onclick: () => start(s.id) },
        h('div', { class: 'shape', style: `width:${Math.round(s.w * k)}px;height:${Math.round(s.h * k)}px` }), h('strong', {}, s.name), h('span', {}, s.note));
    }));
    const kids: any[] = [
      h('div', { class: 'wel-head' }, h('img', { src: './favicon.svg', alt: '', width: '64', height: '64' }), h('div', {}, h('h1', { id: 'welcome-title' }, 'KapowCraft'), h('p', {}, 'Make comics from your own photos and drawings. Free, in your browser. Nothing is uploaded.'))),
      h('h2', { style: 'font-size:17px;margin:18px 0 4px' }, 'Start a new comic: pick a page size'),
      sizes,
    ];
    if (rec) kids.push(h('div', { class: 'recover' }, rec.thumb ? h('img', { src: rec.thumb, alt: '' }) : null,
      h('div', { style: 'flex:1' }, h('strong', {}, 'Carry on with my last comic'), h('p', { style: 'margin:2px 0;color:#5d5a55' }, `"${rec.title}", ${rec.pages} page${rec.pages > 1 ? 's' : ''}, last changed ${when} on this computer.`)),
      h('button', { type: 'button', class: 'primary', onclick: async () => { dlg.close(); const doc = await io.readRecovery(); if (doc) { await ed.openDoc(doc); io.markSaved(); this.after(); } } }, 'Carry on')));
    kids.push(h('div', { class: 'wel-actions' },
      h('button', { type: 'button', onclick: () => ($('#file-comic') as HTMLInputElement).click() }, 'Open my comic (.kapow)…'),
      h('button', { type: 'button', onclick: () => { dlg.close(); ($('#help') as HTMLDetailsElement).open = true; } }, 'How it works'),
      closable ? h('button', { type: 'button', onclick: () => dlg.close() }, 'Back to my comic') : null,
    ));
    dlg.replaceChildren(h('div', { class: 'wel' }, kids));
    dlg.oncancel = e => { if (!closable) e.preventDefault(); };
    if (!dlg.open) dlg.showModal();
  }

  async openFile(f: File) {
    try {
      const doc = await io.readComic(f);
      ($('#welcome') as HTMLDialogElement).close();
      await this.ed.openDoc(doc);
      io.markSaved();
      this.after();
      toast(`Opened "${doc.title}".`);
    } catch (e: any) { toast(e?.message || String(e), 'error'); }
  }

  after() {
    ($('#title') as HTMLInputElement).value = this.ed.doc.title;
    this.tab = 'layout'; this.tabs(); this.drawer(); this.pages(); this.props([]);
  }

  // ---- keyboard ---------------------------------------------------------------------------------
  keys() {
    const ed = this.ed;
    const typing = () => {
      const a = document.activeElement as HTMLElement | null;
      if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable)) {
        // fabric's hidden textarea while editing text counts as typing
        return true;
      }
      return !!(ed.canvas.getActiveObject() as any)?.isEditing;
    };
    document.addEventListener('keydown', e => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); $('#btn-save').click(); return; }
      if (($('#welcome') as HTMLDialogElement).open || typing()) return;
      if (e.key === 'Escape') { if (ed.adjusting) ed.endAdjust(); else { ed.canvas.discardActiveObject(); ed.canvas.requestRenderAll(); } return; }
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); (e.shiftKey ? ed.redo() : ed.undo()).then(() => this.undoState()); return; }
      if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); ed.redo().then(() => this.undoState()); return; }
      if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); ed.duplicate(); return; }
      if (mod && e.key.toLowerCase() === 'c') { ed.copy(); return; }
      if (mod && e.key.toLowerCase() === 'a') { e.preventDefault(); const all = ed.objects().filter((o: any) => !o.kcLocked); if (all.length) { ed.canvas.discardActiveObject(); ed.canvas.setActiveObject(new ActiveSelection(all, { canvas: ed.canvas })); ed.canvas.requestRenderAll(); this.props(all); } return; }
      if (e.key === 'Delete' || e.key === 'Backspace') { if (ed.canvas.getActiveObject()) { e.preventDefault(); ed.deleteSelected(); } return; }
      const step = e.shiftKey ? 10 : 1;
      if (e.key.startsWith('Arrow') && ed.canvas.getActiveObject()) {
        e.preventDefault();
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        ed.nudge(dx, dy);
      }
    });
    document.addEventListener('paste', async e => {
      if (typing() || ($('#welcome') as HTMLDialogElement).open) return;
      const files = [...(e.clipboardData?.files || [])].filter(f => f.type.startsWith('image/'));
      if (files.length) { e.preventDefault(); await ed.placePictures(files); return; }
      if (await ed.paste()) e.preventDefault();
    });
  }

  // ---- help and recovery ---------------------------------------------------------------------
  helpText() {
    const sec = (title: string, body: string, open = false) => `<details${open ? ' open' : ''}><summary>${title}</summary>${body}</details>`;
    $('#help-content').innerHTML = `
      <h2>How to make a comic</h2>
      ${sec('1. Start a comic', '<p>Pick a page size on the start screen. Then pick a <strong>panel layout</strong> in the Layout tab. You can change the layout at any time: pictures move into the new panels.</p>', true)}
      ${sec('2. Put pictures in the panels', '<p>Click a panel, then <strong>Add a picture</strong>. Or drag pictures from your computer onto the panels, or paste one with <kbd>Ctrl</kbd>+<kbd>V</kbd>.</p><p><strong>Double-click</strong> a panel to move or zoom the picture inside it. Scroll to zoom. Click outside when you have finished.</p>')}
      ${sec('3. Make it look like a comic', '<p>Click a panel with a picture and choose a <strong>comic effect</strong>: Ink, Halftone, Posterise, Manga or Sketch. Change the strength, brightness, contrast and colour.</p>')}
      ${sec('4. Speech bubbles and captions', '<p>Open Bubbles and choose a type. <strong>Double-click</strong> a bubble to type: it grows with your words. Drag its handles to make the bubble bigger or smaller: the words stay the same size and wrap to fit. To make the words bigger, use <strong>Size</strong>. Drag the <strong>yellow dot</strong> to point the tail at the speaker.</p><p>Use <em>Add a second tail</em> for two speakers, and <em>Add a joined bubble</em> when one speaker pauses. Caption boxes are for the narrator ("Meanwhile…").</p>')}
      ${sec('5. Titles and sound effects', '<p>Open Text &amp; FX for a title, a sound effect (POW!) or your own word. Select it to change the colours, outline, curve and slant.</p>')}
      ${sec('6. Panels', '<p>Panels start <strong>locked</strong> (the padlock under the page), so they cannot be dragged by accident while you add bubbles and text. Speech bubbles, text, stickers and shapes still move as normal. Click the padlock to unlock the panels, then drag a panel to move it or its round handles to resize it. <em>Split across</em> and <em>Split down</em> make two panels from one. Change the gap and border thickness for the whole page in the Layout tab.</p>')}
      ${sec('7. Pages', '<p>Use the strip at the bottom to add, copy, move and delete pages.</p>')}
      ${sec('8. Save, export and print', '<p><strong>Save comic</strong> downloads a <code>.kapow</code> file with everything in it, pictures too. Open it next lesson with <em>New / open</em>.</p><p><strong>Export PNG</strong> makes a picture of this page for your portfolio. <em>Other exports</em> makes a PDF of every page (to print) or JPG pictures.</p>')}
      ${sec('Keyboard shortcuts', '<ul><li><kbd>Ctrl</kbd>+<kbd>Z</kbd> undo, <kbd>Ctrl</kbd>+<kbd>Y</kbd> redo</li><li><kbd>Ctrl</kbd>+<kbd>D</kbd> duplicate, <kbd>Ctrl</kbd>+<kbd>C</kbd> / <kbd>V</kbd> copy and paste</li><li><kbd>Delete</kbd> delete, arrow keys nudge (hold <kbd>Shift</kbd> for bigger steps)</li><li><kbd>Ctrl</kbd>+scroll zooms the page, <kbd>Esc</kbd> deselects</li><li><kbd>Ctrl</kbd>+<kbd>S</kbd> save comic</li></ul>')}
      ${sec('Something went wrong', '<p><strong>Lost your work?</strong> Open KapowCraft again on the same computer and browser and choose <em>Carry on with my last comic</em>. See Recovery.</p><p><strong>A photo will not open?</strong> iPhone HEIC photos must be changed to JPG first. Very big pictures are made smaller automatically.</p><p><strong>Text in the wrong font?</strong> Fonts download the first time you use them. Wait a moment.</p>')}
      ${sec('About KapowCraft', '<p>KapowCraft is a free comic maker made for <a href="https://imediagenius.co.uk/tools/index.html" target="_blank" rel="noopener">iMedia Genius</a>. It runs in your browser: your pictures are never uploaded.</p><p>Made with <a href="https://fabricjs.com" target="_blank" rel="noopener">Fabric.js</a> (MIT), <a href="https://github.com/parallax/jsPDF" target="_blank" rel="noopener">jsPDF</a> (MIT) and <a href="https://stuk.github.io/jszip/" target="_blank" rel="noopener">JSZip</a> (MIT). Fonts from the school font library (SIL Open Font Licence and similar; each licence is in <a href="./school-fonts/" target="_blank" rel="noopener">school-fonts</a>). Stickers and icons drawn for KapowCraft. <a href="./licences.txt" target="_blank" rel="noopener">Licences</a>.</p>')}
    `;
  }

  recoveryText() {
    $('#recovery-content').innerHTML = `
      <h2>If the browser crashes</h2>
      <p>KapowCraft keeps a copy of your comic, pictures included, in this browser a few seconds after every change. Open KapowCraft again on the <strong>same computer and browser</strong> and choose <em>Carry on with my last comic</em>.</p>
      <p>This copy is not online. Private browsing or a school clean-up can erase it, and starting a new comic replaces it.</p>
      <h2>Keep your own copy</h2>
      <p><strong>Save comic</strong> downloads a <code>.kapow</code> file with everything in it. Save it in your work folder at the end of each lesson.</p>
      <p><button type="button" id="rec-clear">Delete the recovery copy on this computer</button></p>`;
    $('#rec-clear').onclick = async () => { if (confirm('Delete the recovery copy kept in this browser? Your saved .kapow files are not affected.')) { await io.clearRecovery(); toast('Recovery copy deleted.'); } };
  }
}

export { ensureFont, pageSize };
