/**
 * Interactive Pan & Zoom 2D Nested Sheet Previewer (exact metric mm).
 * Supports Photoshop Layer Preview switching ('both' | 'outline' | 'artwork')
 * on the 3 mm overlay sheet.
 */

import { translatePrimitive } from './geometry2d.js';
import { primitivesToSvgPath, exportSheetToSvg } from './svgPngExporter.js';

export class SheetPreviewController {
  constructor(viewportEl, metaEl) {
    this.viewportEl = viewportEl;
    this.metaEl = metaEl;
    this.scale = 1;
    this.panX = 0;
    this.panY = 0;
    this.dragging = false;
    this.lastX = 0;
    this.lastY = 0;
    this.svgEl = null;
    this.overlayLayerMode = 'both';

    this._bindEvents();
  }

  _bindEvents() {
    this.viewportEl.addEventListener('wheel', (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.14 : 0.88;
      this.scale = Math.min(18, Math.max(0.2, this.scale * factor));
      this._applyTransform();
    });

    this.viewportEl.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.viewportEl.setPointerCapture?.(e.pointerId);
    });

    this.viewportEl.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      this.panX += e.clientX - this.lastX;
      this.panY += e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this._applyTransform();
    });

    this.viewportEl.addEventListener('pointerup', () => {
      this.dragging = false;
    });
  }

  _applyTransform() {
    if (!this.svgEl) return;
    this.svgEl.style.transform = `translate(${this.panX}px, ${this.panY}px) scale(${this.scale})`;
  }

  setOverlayLayerMode(mode) {
    this.overlayLayerMode = mode || 'both';
  }

  fitToView() {
    this.scale = 1;
    this.panX = 0;
    this.panY = 0;
    this._applyTransform();
  }

  render(sheet, params) {
    if (!sheet) return;
    const { sheetWidth, sheetHeight, placements } = sheet.nesting;

    if (this.metaEl) {
      const modeDesc =
        sheet.process === 'plasma'
          ? `Plasma Kerf: ${params.plasmaKerf.toFixed(2)} mm | Slot Clr: ${params.slotClearance.toFixed(2)} mm`
          : `Laser Kerf: ${params.laserKerf.toFixed(2)} mm | Bleed: ${params.printBleedMm.toFixed(2)} mm | ${params.reverseUvMirror ? 'Mirrored Reverse-UV' : 'Direct Front Print'} | PS View: ${this.overlayLayerMode.toUpperCase()}`;

      this.metaEl.innerHTML = `
        <span><strong>${sheet.name}</strong></span>
        <span>Stock: ${sheet.material} (${sheet.thickness.toFixed(2)} mm)</span>
        <span>Nested Sheet: <strong>${sheetWidth} x ${sheetHeight} mm</strong></span>
        <span>Parts: ${placements.length}</span>
        <span>${modeDesc}</span>
      `;
    }

    if (sheet.parts.length === 0) {
      this.viewportEl.innerHTML = `<div class="empty-sheet">No parts on this sheet.</div>`;
      this.svgEl = null;
      return;
    }

    if (sheet.process !== 'plasma') {
      this.viewportEl.innerHTML = exportSheetToSvg(sheet, params, {
        viewMode: this.overlayLayerMode,
      });
      this.svgEl = this.viewportEl.querySelector('svg');
      if (this.svgEl) {
        this.svgEl.removeAttribute('width');
        this.svgEl.removeAttribute('height');
        this.svgEl.classList.add('sheet-svg');
      }
      this.fitToView();
      return;
    }

    const outerPaths = [];
    const innerPaths = [];
    const pilotPaths = [];
    const labels = [];

    for (const pl of placements) {
      const { part, offsetX, offsetY, instanceLabel } = pl;
      const outerT = part.outer.map((p) => translatePrimitive(p, offsetX, offsetY));
      outerPaths.push(`<path d="${primitivesToSvgPath(outerT, sheetHeight)}"/>`);

      if (part.inner.length > 0) {
        const innerT = part.inner.map((p) => translatePrimitive(p, offsetX, offsetY));
        innerPaths.push(`<path d="${primitivesToSvgPath(innerT, sheetHeight)}"/>`);
      }

      for (const h of part.pilot) {
        const hp = translatePrimitive(h.prim, offsetX, offsetY);
        pilotPaths.push(`<path d="${primitivesToSvgPath([hp], sheetHeight)}"/>`);
        labels.push(
          `<text x="${(hp.cx + hp.r + 1.4).toFixed(2)}" y="${(sheetHeight - hp.cy + 1).toFixed(2)}" font-family="monospace" font-size="2.6" fill="#34d399">${h.label}</text>`
        );
      }

      labels.push(
        `<text x="${(pl.x + 1).toFixed(2)}" y="${(sheetHeight - pl.y + 4.8).toFixed(2)}" font-family="monospace" font-size="3.4" fill="#94a3b8">${instanceLabel}</text>`
      );
    }

    const svgMarkup = `
      <svg class="sheet-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${sheetWidth} ${sheetHeight}">
        <rect x="0" y="0" width="${sheetWidth}" height="${sheetHeight}" fill="#0c1322" stroke="#475569" stroke-width="0.6"/>
        <g fill="#1e293b" fill-opacity="0.55" stroke="#e2e8f0" stroke-width="0.45">${outerPaths.join('')}</g>
        <g fill="#0c1322" stroke="#22d3ee" stroke-width="0.4">${innerPaths.join('')}</g>
        <g fill="#ef4444" fill-opacity="0.35" stroke="#ef4444" stroke-width="0.35">${pilotPaths.join('')}</g>
        <g>${labels.join('')}</g>
      </svg>
    `;

    this.viewportEl.innerHTML = svgMarkup;
    this.svgEl = this.viewportEl.querySelector('svg');
    this.fitToView();
  }
}
