# KapowCraft

**KapowCraft is a free comic maker that runs in your browser.** Pick a panel layout, drop in your photos, give them a comic look, then add speech bubbles, captions, sound effects and stickers. It was made for KS3 and KS4 students, for example for storyboards and comics in OCR Creative iMedia R094.

Live: **https://jconnolly84.github.io/kapowcraft/**

## What it does

- **Page sizes:** A4 portrait, A4 landscape, comic strip, square and phone story.
- **Panel layouts:** 3 or 4 in a row, 4, 6 or 9 panels, big top panel, wide-two-wide, L shape, angled action panels, splash and storyboard (with notes under each panel). You can split a panel, add a panel, and change the gaps, border and page colour. Changing the layout keeps your pictures.
- **Pictures:** drag photos onto panels (or click *Add pictures* to fill the empty panels in order). Double-click a panel to move and zoom the picture inside it. Pictures can also go anywhere on the page.
- **Comic looks:** Ink, Halftone, Posterise, Manga and Sketch, with strength, brightness, contrast, colour and flip controls. The original photo is never changed.
- **Bubbles:** speech, thought, shout, whisper, robot/radio and caption box. Drag the yellow dot to point the tail at the speaker. The handles resize the bubble (the words keep their size and wrap); Size changes the words. Bubbles can have a second tail or be joined to another bubble.
- **Text & FX:** titles, sound effects (outline, shadow, curve, slant, letter spacing) and plain text, using the school font library (148 families, all licensed for this).
- **Stickers and shapes:** 18 comic stickers (burst, speed lines, hearts, zzz…) plus boxes, circles, lines and arrows.
- **Panel padlock:** panels start locked so they cannot be dragged by accident; bubbles, text and stickers still move. Click the padlock under the page (or untick it in Layout) to move or resize panels.
- **Pages:** add, duplicate, reorder and delete pages.
- **Save and export:** *Save comic* downloads a `.kapow` file (a zip holding the comic and its pictures) to open again later. Export PNG/JPG (this page or all pages as a zip) or a PDF for printing.
- **Safe from lost work:** undo/redo, a recovery copy kept in the browser, a save reminder every 10 minutes and a warning before closing with unsaved changes.
- **Private:** nothing is uploaded and there are no accounts or analytics.

## How it works

- `src/editor.ts`: the editor (pages, panels, pictures, bubbles, history, snapping, export rendering), built on [Fabric.js](https://fabricjs.com).
- `src/shapes.ts`: the `Frame` (panel/picture) and `Bubble` objects.
- `src/layouts.ts`: page sizes and panel layouts. `src/effects.ts`: the comic looks. `src/stickers.ts`: sticker artwork.
- `src/assets.ts`: pictures, stored once by content hash and shrunk to 2000px.
- `src/fileio.ts`: `.kapow` files (JSZip), PNG/JPG/PDF export (jsPDF) and the IndexedDB recovery copy.
- `src/ui.ts`: the interface. `src/fonts.ts`: the school font library.
- `public/school-fonts/` is a copy of the VectorCraft font library made by `python scripts/sync_font_library.py`.

## Develop

```
npm install
npm run dev
npm run build
```

Pushing to `main` builds and deploys to GitHub Pages (`.github/workflows/deploy.yml`).

## Credits and licences

KapowCraft is MIT licensed. It uses Fabric.js (MIT), jsPDF (MIT) and JSZip (MIT or GPLv3); see `public/licences.txt`. The fonts are under the SIL Open Font License, Apache 2.0 or CC0, and each font's licence is in its folder under `public/school-fonts/`.
