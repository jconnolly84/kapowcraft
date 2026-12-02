// Save and open comics (.kapow files), recovery copies in this browser, and exports
// (PNG, JPG, PDF). Nothing is uploaded: files are downloaded to the pupil's own computer.

import JSZip from 'jszip';
import { jsPDF } from 'jspdf';
import type { Editor, Doc } from './editor';
import { allAssets, getAsset, restoreAsset, clearAssets } from './assets';

const FORMAT = 'kapowcraft-comic';
const VERSION = 1;

function usedAssets(doc: Doc): Set<string> {
  const used = new Set<string>();
  const walk = (o: any) => { if (o?.kcAsset) used.add(o.kcAsset); (o?.objects || []).forEach(walk); };
  doc.pages.forEach(p => (p.json?.objects || []).forEach(walk));
  return used;
}

function docForSaving(doc: Doc) {
  return { format: FORMAT, version: VERSION, title: doc.title, sizeId: doc.sizeId, panelsLocked: doc.panelsLocked !== false, pages: doc.pages.map(({ thumb, ...p }) => p) };
}

export const safeName = (s: string) => (s || 'my-comic').trim().replace(/[^\w\- ]+/g, '').replace(/\s+/g, '-').toLowerCase().slice(0, 60) || 'my-comic';

export function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

export async function comicBlob(ed: Editor): Promise<Blob> {
  ed.flush();
  const zip = new JSZip();
  zip.file('comic.json', JSON.stringify(docForSaving(ed.doc)));
  const used = usedAssets(ed.doc);
  const list: any[] = [];
  for (const id of used) {
    const a = getAsset(id);
    if (!a) continue;
    const ext = a.type === 'image/png' ? 'png' : a.type === 'image/webp' ? 'webp' : a.type === 'image/gif' ? 'gif' : 'jpg';
    zip.file(`pictures/${id}.${ext}`, a.blob);
    list.push({ id, file: `pictures/${id}.${ext}`, type: a.type, name: a.name });
  }
  zip.file('pictures.json', JSON.stringify(list));
  zip.file('README.txt', 'A comic made in KapowCraft (https://jconnolly84.github.io/kapowcraft/). Open it there with "Open my comic".\n');
  return zip.generateAsync({ type: 'blob', mimeType: 'application/zip' });
}

export async function saveComic(ed: Editor) {
  download(await comicBlob(ed), `${safeName(ed.doc.title)}.kapow`);
  markSaved();
}

export async function readComic(file: Blob): Promise<Doc> {
  let zip: JSZip;
  try { zip = await JSZip.loadAsync(file); } catch { throw new Error('This is not a KapowCraft comic (.kapow) file.'); }
  const main = zip.file('comic.json');
  if (!main) throw new Error('This is not a KapowCraft comic (.kapow) file.');
  const doc = JSON.parse(await main.async('string'));
  if (doc.format !== FORMAT) throw new Error('This is not a KapowCraft comic (.kapow) file.');
  const list = JSON.parse((await zip.file('pictures.json')?.async('string')) || '[]');
  clearAssets();
  for (const p of list) {
    const f = zip.file(p.file);
    if (!f) continue;
    const blob = new Blob([await f.async('arraybuffer')], { type: p.type });
    await restoreAsset(p.id, blob, p.type, p.name);
  }
  return { title: doc.title || 'My comic', sizeId: doc.sizeId, pages: doc.pages, panelsLocked: doc.panelsLocked };
}

// ---- recovery copies (IndexedDB, this browser only) ----------------------------------------
const DB = 'kapowcraft';
function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('recovery'); r.result.createObjectStore('assets'); };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  return db().then(d => new Promise<T>((resolve, reject) => {
    const t = d.transaction(store, mode);
    const s = t.objectStore(store);
    const r = fn(s);
    t.oncomplete = () => { resolve(r ? (r as IDBRequest<T>).result : (undefined as any)); d.close(); };
    t.onerror = () => { reject(t.error); d.close(); };
  }));
}

let lastSaved = 0;
let lastChange = 0;
export function markChanged() { lastChange = Date.now(); }
export function markSaved() { lastSaved = Date.now(); }
export function unsavedMinutes() { return lastChange > lastSaved ? Math.floor((Date.now() - Math.max(lastSaved, sessionStart)) / 60000) : 0; }
const sessionStart = Date.now();
export const hasUnsaved = () => lastChange > lastSaved;

export async function writeRecovery(ed: Editor) {
  ed.flush();
  const used = usedAssets(ed.doc);
  const have = new Set<string>((await tx<IDBValidKey[]>('assets', 'readonly', s => s.getAllKeys())) as string[]);
  for (const id of used) {
    if (have.has(id)) continue;
    const a = getAsset(id);
    if (a) await tx('assets', 'readwrite', s => s.put({ blob: a.blob, type: a.type, name: a.name }, id));
  }
  // Pictures no longer used by the comic are removed from the recovery store.
  for (const id of have) if (!used.has(id)) await tx('assets', 'readwrite', s => s.delete(id));
  const first = ed.doc.pages[0]?.thumb || '';
  await tx('recovery', 'readwrite', s => s.put({ doc: docForSaving(ed.doc), savedAt: Date.now(), thumb: first, pages: ed.doc.pages.length }, 'last'));
}

export async function recoveryInfo(): Promise<{ savedAt: number; thumb: string; pages: number; title: string } | null> {
  try {
    const r: any = await tx('recovery', 'readonly', s => s.get('last'));
    return r ? { savedAt: r.savedAt, thumb: r.thumb, pages: r.pages, title: r.doc?.title || 'My comic' } : null;
  } catch { return null; }
}

export async function readRecovery(): Promise<Doc | null> {
  const r: any = await tx('recovery', 'readonly', s => s.get('last'));
  if (!r) return null;
  clearAssets();
  const keys = (await tx<IDBValidKey[]>('assets', 'readonly', s => s.getAllKeys())) as string[];
  for (const id of keys) {
    const a: any = await tx('assets', 'readonly', s => s.get(id));
    if (a) await restoreAsset(id, a.blob, a.type, a.name);
  }
  return { title: r.doc.title, sizeId: r.doc.sizeId, pages: r.doc.pages, panelsLocked: r.doc.panelsLocked };
}

export async function clearRecovery() {
  await tx('recovery', 'readwrite', s => s.clear());
  await tx('assets', 'readwrite', s => s.clear());
}

// ---- exports --------------------------------------------------------------------------------
// High quality: about 300 pixels per inch for A4, never more than 4000 pixels on a side.
const exportScale = (ed: Editor) => Math.min(2, 4000 / Math.max(ed.size.w, ed.size.h));

export async function exportImage(ed: Editor, kind: 'png' | 'jpg', which: 'this' | 'all', progress?: (t: string) => void) {
  ed.flush();
  const s = exportScale(ed);
  const type = kind === 'png' ? 'image/png' : 'image/jpeg';
  const name = safeName(ed.doc.title);
  if (which === 'this' || ed.doc.pages.length === 1) {
    progress?.('Making the picture…');
    const c = await ed.renderPage(ed.page, s);
    const blob = await new Promise<Blob>(r => c.toBlob(b => r(b!), type, 0.92));
    download(blob, ed.doc.pages.length > 1 ? `${name}-page-${ed.current + 1}.${kind}` : `${name}.${kind}`);
    return;
  }
  const zip = new JSZip();
  for (let i = 0; i < ed.doc.pages.length; i++) {
    progress?.(`Making page ${i + 1} of ${ed.doc.pages.length}…`);
    const c = await ed.renderPage(ed.doc.pages[i], s);
    zip.file(`${name}-page-${i + 1}.${kind}`, await new Promise<Blob>(r => c.toBlob(b => r(b!), type, 0.92)));
  }
  download(await zip.generateAsync({ type: 'blob' }), `${name}-pages.zip`);
}

export async function exportPdf(ed: Editor, progress?: (t: string) => void) {
  ed.flush();
  const s = exportScale(ed);
  const size = ed.size;
  const fmt: any = size.pdf === 'a4p' ? 'a4' : size.pdf === 'a4l' ? 'a4' : size.pdf;
  const orientation = size.w > size.h ? 'landscape' : 'portrait';
  const pdf = new jsPDF({ orientation, unit: 'mm', format: fmt, compress: true });
  const pw = pdf.internal.pageSize.getWidth(), ph = pdf.internal.pageSize.getHeight();
  for (let i = 0; i < ed.doc.pages.length; i++) {
    progress?.(`Making page ${i + 1} of ${ed.doc.pages.length}…`);
    if (i) pdf.addPage(fmt, orientation);
    const c = await ed.renderPage(ed.doc.pages[i], s);
    pdf.addImage(c.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, pw, ph, undefined, 'FAST');
  }
  pdf.setProperties({ title: ed.doc.title, creator: 'KapowCraft' });
  download(pdf.output('blob'), `${safeName(ed.doc.title)}.pdf`);
}

export { allAssets };
