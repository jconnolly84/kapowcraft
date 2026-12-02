// Comic stickers (all drawn for KapowCraft, free to use). Each is a small SVG, 100×100.

const S = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${body}</svg>`;
const star = (cx: number, cy: number, n: number, r1: number, r2: number, rot = 0) => {
  const pts: string[] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = rot + (i * Math.PI) / n, r = i % 2 ? r2 : r1;
    pts.push(`${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`);
  }
  return pts.join(' ');
};
const K = 'stroke="#111" stroke-width="3" stroke-linejoin="round"';

export const STICKERS: { id: string; name: string; svg: string }[] = [
  { id: 'burst', name: 'Impact burst', svg: S(`<polygon points="${star(50, 50, 12, 48, 26, 0.1)}" fill="#ffd23f" ${K}/><polygon points="${star(50, 50, 10, 28, 16, 0.3)}" fill="#ff4b3e" ${K}/>`) },
  { id: 'boom', name: 'Explosion', svg: S(`<path d="M50 6 C60 18 70 8 76 20 C90 18 92 32 88 40 C98 50 92 62 84 64 C88 78 74 86 64 80 C58 94 42 94 38 82 C26 90 12 80 16 68 C4 62 6 46 16 42 C10 28 24 18 34 22 C38 10 46 4 50 6 Z" fill="#ff7a1a" ${K}/><path d="M50 26 C56 32 62 28 66 36 C74 38 74 48 70 52 C74 60 66 68 60 64 C56 72 44 72 42 64 C34 66 28 58 32 52 C26 46 30 36 38 36 C40 28 46 24 50 26 Z" fill="#ffe14d" stroke="#111" stroke-width="2"/>`) },
  { id: 'speed', name: 'Speed lines', svg: S(`<g stroke="#111" stroke-width="4" stroke-linecap="round"><line x1="6" y1="22" x2="80" y2="22"/><line x1="20" y1="38" x2="94" y2="38"/><line x1="4" y1="54" x2="70" y2="54"/><line x1="26" y1="70" x2="96" y2="70"/><line x1="12" y1="86" x2="64" y2="86"/></g>`) },
  { id: 'motion', name: 'Motion lines', svg: S(`<g fill="none" stroke="#111" stroke-width="4" stroke-linecap="round"><path d="M20 20 Q40 50 20 80"/><path d="M36 26 Q52 50 36 74"/><path d="M52 32 Q64 50 52 68"/></g>`) },
  { id: 'focus', name: 'Focus lines', svg: S(`<g stroke="#111" stroke-width="3" stroke-linecap="round">${Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2; return `<line x1="${(50 + Math.cos(a) * 24).toFixed(1)}" y1="${(50 + Math.sin(a) * 24).toFixed(1)}" x2="${(50 + Math.cos(a) * 48).toFixed(1)}" y2="${(50 + Math.sin(a) * 48).toFixed(1)}"/>`; }).join('')}</g>`) },
  { id: 'heart', name: 'Heart', svg: S(`<path d="M50 88 C20 66 6 50 6 32 C6 18 18 8 30 8 C40 8 46 14 50 22 C54 14 60 8 70 8 C82 8 94 18 94 32 C94 50 80 66 50 88 Z" fill="#ff3d6e" ${K}/><ellipse cx="28" cy="28" rx="7" ry="5" fill="#fff" opacity=".7"/>`) },
  { id: 'exclaim', name: 'Exclamation', svg: S(`<path d="M38 8 H62 L56 64 H44 Z" fill="#ff4b3e" ${K}/><circle cx="50" cy="82" r="10" fill="#ff4b3e" ${K}/>`) },
  { id: 'question', name: 'Question', svg: S(`<path d="M28 34 C28 16 40 6 52 6 C66 6 76 16 76 30 C76 44 62 48 58 56 V64 H42 V54 C42 42 58 38 58 30 C58 24 54 22 50 22 C46 22 44 26 44 34 Z" fill="#3d8bff" ${K}/><circle cx="50" cy="82" r="10" fill="#3d8bff" ${K}/>`) },
  { id: 'sweat', name: 'Sweat drop', svg: S(`<path d="M50 6 C62 30 78 46 78 64 C78 82 64 94 50 94 C36 94 22 82 22 64 C22 46 38 30 50 6 Z" fill="#7cc8ff" ${K}/><path d="M36 62 C36 54 40 48 44 44" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/>`) },
  { id: 'zzz', name: 'Zzz', svg: S(`<g fill="#6b6bff" ${K}><path d="M8 52 H40 V60 L20 82 H40 V92 H8 V84 L28 62 H8 Z"/><path d="M46 30 H70 V36 L56 52 H70 V60 H46 V54 L60 38 H46 Z"/><path d="M74 8 H92 V13 L82 25 H92 V31 H74 V26 L84 14 H74 Z"/></g>`) },
  { id: 'idea', name: 'Idea bulb', svg: S(`<g ${K}><path d="M50 8 C30 8 18 22 18 38 C18 52 28 58 34 68 H66 C72 58 82 52 82 38 C82 22 70 8 50 8 Z" fill="#ffe14d"/><rect x="36" y="68" width="28" height="10" fill="#bbb"/><rect x="38" y="78" width="24" height="8" fill="#999"/></g><g stroke="#111" stroke-width="3" stroke-linecap="round"><line x1="50" y1="0" x2="50" y2="2"/></g><path d="M40 40 Q50 30 60 40" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/>`) },
  { id: 'anger', name: 'Cross mark', svg: S(`<g fill="none" stroke="#e0202a" stroke-width="9" stroke-linecap="round"><path d="M20 40 Q36 38 38 20"/><path d="M60 20 Q62 38 80 40"/><path d="M80 60 Q62 62 60 80"/><path d="M38 80 Q36 62 20 60"/></g>`) },
  { id: 'sparkle', name: 'Sparkles', svg: S(`<g fill="#ffd23f" ${K}><path d="M38 10 L44 34 L68 40 L44 46 L38 70 L32 46 L8 40 L32 34 Z"/><path d="M76 52 L80 66 L94 70 L80 74 L76 88 L72 74 L58 70 L72 66 Z"/></g>`) },
  { id: 'puff', name: 'Dust cloud', svg: S(`<path d="M20 70 C6 70 4 52 16 48 C12 34 28 26 36 34 C40 20 60 20 64 32 C74 24 90 32 86 46 C98 50 96 70 82 70 Z" fill="#e6e1d6" ${K}/>`) },
  { id: 'notes', name: 'Music notes', svg: S(`<g fill="#111"><path d="M30 20 L70 10 V66 A10 8 0 1 1 64 58 V26 L36 33 V74 A10 8 0 1 1 30 66 Z"/></g>`) },
  { id: 'arrow', name: 'Arrow', svg: S(`<path d="M8 40 H58 V22 L94 50 L58 78 V60 H8 Z" fill="#ffd23f" ${K}/>`) },
  { id: 'skull', name: 'Skull', svg: S(`<path d="M50 8 C28 8 14 24 14 44 C14 56 20 64 28 68 V84 H72 V68 C80 64 86 56 86 44 C86 24 72 8 50 8 Z" fill="#fff" ${K}/><circle cx="36" cy="46" r="9" fill="#111"/><circle cx="64" cy="46" r="9" fill="#111"/><path d="M46 64 L50 56 L54 64 Z" fill="#111"/><g stroke="#111" stroke-width="3"><line x1="40" y1="74" x2="40" y2="84"/><line x1="50" y1="74" x2="50" y2="84"/><line x1="60" y1="74" x2="60" y2="84"/></g>`) },
  { id: 'star', name: 'Star', svg: S(`<polygon points="${star(50, 52, 5, 46, 20, -Math.PI / 2)}" fill="#ffd23f" ${K}/>`) },
];
