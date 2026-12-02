import './style.css';
import { Editor } from './editor';
import { UI } from './ui';
import { ensureFont, loadCatalog } from './fonts';

const ed = new Editor();
const ui = new UI(ed);
(window as any).kapow = { ed, ui }; // for tests and debugging

async function boot() {
  loadCatalog();
  ensureFont('Bangers'); // the logo and sound-effect buttons
  ensureFont('Luckiest Guy');
  ed.mount(document.getElementById('canvas-host')!, document.getElementById('c') as HTMLCanvasElement);
  await ed.newComic('a4p');
  ui.start();
  ui.welcome(false);
}
boot();
