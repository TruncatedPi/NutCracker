/**
 * Metric-mm SVG Exporter (Laser Cut + UV Print), Vivid Procedural Artwork Engine,
 * and Photoshop 2-Layer Aligned PNG Exporter (Layer 1: Cut Outline, Layer 2: Print Artwork).
 */

import { getPrimitiveEndpoints, translatePrimitive, samplePrimitivePoints } from './geometry2d.js';

const TAU = Math.PI * 2;

function fmt(n) {
  return Number(n).toFixed(3);
}

function escXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const NAMEPLATE_PALETTES = {
  navy_gold: { bg: '#0f172a', border: '#fbbf24', subBorder: 'rgba(251, 191, 36, 0.45)', text: '#fde68a', sub: '#cbd5e1', wood: false },
  crimson_gold: { bg: '#7f1d1d', border: '#facc15', subBorder: 'rgba(250, 204, 21, 0.45)', text: '#fef08a', sub: '#fde68a', wood: false },
  forest_gold: { bg: '#14532d', border: '#fbbf24', subBorder: 'rgba(251, 191, 36, 0.45)', text: '#fef3c7', sub: '#d1fae5', wood: false },
  wood_dark: { bg: '#d4a674', border: '#451a03', subBorder: 'rgba(69, 26, 3, 0.4)', text: '#291206', sub: '#5c2d10', wood: true },
};

const NAMEPLATE_FONTS = {
  serif: 'Georgia, "Times New Roman", serif',
  sans: '"Segoe UI", Arial, sans-serif',
  script: '"Brush Script MT", "Segoe Script", Georgia, cursive',
};

/**
 * Convert an array of CAD primitives (Y-up) into an SVG path `d` string (Y-down).
 */
export function primitivesToSvgPath(prims, sheetHeight) {
  const cmds = [];
  let penX = null;
  let penY = null;

  for (const p of prims) {
    if (p.type === 'circle') {
      const y = sheetHeight - p.cy;
      const r = p.r;
      cmds.push(
        `M ${fmt(p.cx - r)} ${fmt(y)} A ${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(p.cx + r)} ${fmt(y)} A ${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(p.cx - r)} ${fmt(y)} Z`
      );
      penX = null;
      penY = null;
      continue;
    }

    const ep = getPrimitiveEndpoints(p);
    if (!ep) continue;
    const sx = ep.x1;
    const sy = sheetHeight - ep.y1;
    const ex = ep.x2;
    const ey = sheetHeight - ep.y2;

    if (penX === null || Math.hypot(sx - penX, sy - penY) > 0.05) {
      cmds.push(`M ${fmt(sx)} ${fmt(sy)}`);
    }

    if (p.type === 'line') {
      cmds.push(`L ${fmt(ex)} ${fmt(ey)}`);
    } else if (p.type === 'arc') {
      let sweep = p.endAngle - p.startAngle;
      if (p.ccw) {
        while (sweep <= 0) sweep += TAU;
      } else {
        while (sweep >= 0) sweep -= TAU;
      }
      const largeArc = Math.abs(sweep) > Math.PI ? 1 : 0;
      const sweepFlag = p.ccw ? 0 : 1;
      cmds.push(`A ${fmt(p.r)} ${fmt(p.r)} 0 ${largeArc} ${sweepFlag} ${fmt(ex)} ${fmt(ey)}`);
    }
    penX = ex;
    penY = ey;
  }
  return cmds.join(' ');
}

/**
 * Trace an ordered outer primitive loop onto a CanvasRenderingContext2D.
 */
function traceOuterLoopOnCanvas(ctx, prims, toX, toY) {
  ctx.beginPath();
  let started = false;
  for (const p of prims) {
    const pts = samplePrimitivePoints(p, 18);
    for (const pt of pts) {
      const px = toX(pt.x);
      const py = toY(pt.y);
      if (!started) {
        ctx.moveTo(px, py);
        started = true;
      } else {
        ctx.lineTo(px, py);
      }
    }
  }
  ctx.closePath();
}

/**
 * Draw all primitives (lines, arcs, circles) onto CanvasRenderingContext2D.
 */
function strokePrimitivesOnCanvas(ctx, prims, toX, toY, scaleAvg) {
  for (const p of prims) {
    if (p.type === 'circle') {
      ctx.beginPath();
      ctx.arc(toX(p.cx), toY(p.cy), Math.max(0.5, p.r * scaleAvg), 0, TAU);
      ctx.stroke();
    } else if (p.type === 'line') {
      ctx.beginPath();
      ctx.moveTo(toX(p.x1), toY(p.y1));
      ctx.lineTo(toX(p.x2), toY(p.y2));
      ctx.stroke();
    } else if (p.type === 'arc') {
      const pts = samplePrimitivePoints(p, 20);
      if (pts.length < 2) continue;
      ctx.beginPath();
      ctx.moveTo(toX(pts[0].x), toY(pts[0].y));
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(toX(pts[i].x), toY(pts[i].y));
      }
      ctx.stroke();
    }
  }
}

/**
 * Draw subtle Baltic birch grain texture inside current clip.
 */
function drawWoodGrainBackground(ctx, pxW, pxH) {
  ctx.fillStyle = '#d4a674';
  ctx.fillRect(0, 0, pxW, pxH);
  ctx.strokeStyle = 'rgba(146, 94, 46, 0.14)';
  ctx.lineWidth = Math.max(1, pxW * 0.008);
  for (let y = 0; y < pxH; y += Math.max(4, pxH / 28)) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(pxW * 0.3, y + 3, pxW * 0.7, y - 3, pxW, y + 1);
    ctx.stroke();
  }
}

/**
 * Draw vivid, full-color printed graphics for any overlay part onto CanvasRenderingContext2D.
 * Used identically for 3D CanvasTexture rendering AND Photoshop Layer 2 print PNG export.
 */
export function renderPartUvArtworkToCanvas(
  ctx,
  part,
  pxW,
  pxH,
  { mirrorX = false, woodSubstrate = false, clipToSilhouette = false, bleedPx = 0 } = {}
) {
  const art = part.uvArt;
  if (!art) return;

  const scaleX = pxW / Math.max(1, part.bbox.width);
  const scaleY = pxH / Math.max(1, part.bbox.height);
  const scaleAvg = (scaleX + scaleY) * 0.5;

  const toX = (cadX) => (cadX - part.bbox.minX) * scaleX;
  const toY = (cadY) => (part.bbox.maxY - cadY) * scaleY;
  const s = (v) => v * scaleAvg;

  ctx.save();
  if (mirrorX) {
    ctx.translate(pxW, 0);
    ctx.scale(-1, 1);
  }

  if (clipToSilhouette) {
    traceOuterLoopOnCanvas(ctx, part.outer, toX, toY);
    if (bleedPx > 0) {
      // Stroke outline with bleed width first or clip expanded? Use shadow/stroke bleed trick after or pad fill
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.lineWidth = bleedPx * 2;
      ctx.strokeStyle = 'rgba(0,0,0,0)';
      ctx.restore();
    }
    ctx.clip();
  }

  // Slight padding around fill bounds so bleed covers past edge when not clipped tightly
  const pad = bleedPx;

  if (art.kind === 'head_face') {
    const cx = toX(0);
    const faceW = art.faceW;
    const hatW = art.hatW;
    const baseY = art.baseY;
    const headTopY = art.headTopY;
    const hatTopY = art.hatTopY;
    const faceH = headTopY - baseY;
    const hatH = hatTopY - headTopY;

    // 1. Face background (warm porcelain or wood grain)
    if (woodSubstrate) {
      drawWoodGrainBackground(ctx, pxW, pxH);
      ctx.fillStyle = 'rgba(255, 226, 198, 0.86)';
    } else {
      ctx.fillStyle = '#ffe2c6';
    }
    ctx.fillRect(-pad, toY(headTopY), pxW + pad * 2, pxH - toY(headTopY) + pad);

    // 2. Shako Hat crown (deep royal navy)
    const hatGrad = ctx.createLinearGradient(0, toY(hatTopY), 0, toY(headTopY));
    hatGrad.addColorStop(0, '#0f172a');
    hatGrad.addColorStop(1, '#1e293b');
    ctx.fillStyle = hatGrad;
    ctx.fillRect(-pad, -pad, pxW + pad * 2, toY(headTopY) + pad);

    // Gold hat crown piping & lower band
    ctx.fillStyle = '#facc15';
    ctx.fillRect(-pad, toY(hatTopY - 4), pxW + pad * 2, s(3.2));
    ctx.fillRect(-pad, toY(headTopY + 5), pxW + pad * 2, s(3.8));

    // Crimson cockade & radiant 8-point gold star crest on shako
    const crestY = toY(headTopY + hatH * 0.56);
    ctx.fillStyle = '#b91c1c';
    ctx.beginPath();
    ctx.arc(cx, crestY, s(hatH * 0.28), 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = s(1.6);
    ctx.stroke();

    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    const outerR = s(hatH * 0.25);
    const innerR = outerR * 0.42;
    for (let i = 0; i < 16; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (i * Math.PI) / 8 - Math.PI / 2;
      const px = cx + Math.cos(a) * r;
      const py = crestY + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    // Black glossy hat visor strip
    ctx.fillStyle = '#090d16';
    ctx.fillRect(-pad, toY(headTopY + 1.5), pxW + pad * 2, s(4.5));
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(toX(-hatW * 0.28), toY(headTopY + 0.5), s(hatW * 0.35), s(1.3));

    // 3. Rosy Cheeks
    ctx.fillStyle = 'rgba(239, 68, 68, 0.58)';
    ctx.beginPath();
    ctx.arc(toX(-faceW * 0.27), toY(baseY + faceH * 0.36), s(6.8), 0, TAU);
    ctx.arc(toX(faceW * 0.27), toY(baseY + faceH * 0.36), s(6.8), 0, TAU);
    ctx.fill();

    // 4. Expressive Soldier Eyes + Arched Eyebrows
    const eyeY = toY(baseY + faceH * 0.63);
    for (const side of [-1, 1]) {
      const ex = toX(side * faceW * 0.2);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = s(0.9);
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, s(5.6), s(4.3), 0, 0, TAU);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#1d4ed8';
      ctx.beginPath();
      ctx.arc(ex, eyeY, s(3.1), 0, TAU);
      ctx.fill();

      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(ex, eyeY, s(1.7), 0, TAU);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex - s(1.1), eyeY - s(1.1), s(0.95), 0, TAU);
      ctx.fill();

      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = s(2.8);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex - s(6.8), eyeY - s(7.2));
      ctx.quadraticCurveTo(ex, eyeY - s(11.2), ex + s(6.8), eyeY - s(6.8));
      ctx.stroke();
    }

    // 5. Sculpted Nose
    ctx.fillStyle = '#f3b78f';
    ctx.strokeStyle = '#b45309';
    ctx.lineWidth = s(1.1);
    ctx.beginPath();
    ctx.roundRect(cx - s(4.2), toY(baseY + faceH * 0.56), s(8.4), s(13.5), s(3.8));
    ctx.fill();
    ctx.stroke();

    // 6. Royal White Handlebar Mustache
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = s(1.3);
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(cx, toY(baseY + 13.5));
      ctx.quadraticCurveTo(
        toX(side * faceW * 0.24),
        toY(baseY + 17.5),
        toX(side * faceW * 0.42),
        toY(baseY + 9)
      );
      ctx.quadraticCurveTo(
        toX(side * faceW * 0.24),
        toY(baseY + 4.5),
        cx,
        toY(baseY + 9.5)
      );
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  } else if (art.kind === 'chin') {
    const cx = toX(0);
    const w = art.width;
    const h = art.height;

    if (woodSubstrate) {
      drawWoodGrainBackground(ctx, pxW, pxH);
      ctx.fillStyle = 'rgba(255, 226, 198, 0.86)';
    } else {
      ctx.fillStyle = '#ffe2c6';
    }
    ctx.fillRect(-pad, -pad, pxW + pad * 2, pxH + pad * 2);

    // Lower crimson lip
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.roundRect(cx - s(11), toY(-3.5), s(22), s(4.4), s(2.2));
    ctx.fill();

    // Royal white beard
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = s(1.3);
    ctx.beginPath();
    ctx.moveTo(toX(-w * 0.34), toY(-10));
    ctx.lineTo(toX(w * 0.34), toY(-10));
    ctx.lineTo(toX(w * 0.22), toY(-h + 2.5));
    ctx.lineTo(cx, toY(-h + 0.5));
    ctx.lineTo(toX(-w * 0.22), toY(-h + 2.5));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Beard hair lines
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = s(0.9);
    for (const bx of [-w * 0.14, 0, w * 0.14]) {
      ctx.beginPath();
      ctx.moveTo(toX(bx), toY(-12));
      ctx.lineTo(toX(bx * 0.5), toY(-h + 4));
      ctx.stroke();
    }
  } else if (art.kind === 'tunic_belt') {
    const cx = toX(0);
    const w = art.width;
    const h = art.height;

    // Crimson soldier coat
    const coatGrad = ctx.createLinearGradient(0, 0, 0, pxH);
    coatGrad.addColorStop(0, '#b91c1c');
    coatGrad.addColorStop(1, '#7f1d1d');
    ctx.fillStyle = coatGrad;
    ctx.fillRect(-pad, -pad, pxW + pad * 2, pxH + pad * 2);

    // Gold shoulder-collar trim
    ctx.fillStyle = '#facc15';
    ctx.fillRect(-pad, -pad, pxW + pad * 2, s(6) + pad);

    // Center gold placket
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = s(1.8);
    ctx.beginPath();
    ctx.moveTo(cx, toY(h * 0.42));
    ctx.lineTo(cx, toY(-h * 0.18));
    ctx.stroke();

    // Double-breasted gold braided frogs + brass buttons
    const rowYs = [h * 0.25, h * 0.08, -h * 0.09];
    for (const ry of rowYs) {
      const py = toY(ry);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = s(2.4);
      ctx.beginPath();
      ctx.moveTo(toX(-w * 0.26), py);
      ctx.lineTo(toX(w * 0.26), py);
      ctx.stroke();

      for (const side of [-1, 1]) {
        ctx.fillStyle = '#fde047';
        ctx.strokeStyle = '#a16207';
        ctx.lineWidth = s(0.9);
        ctx.beginPath();
        ctx.arc(toX(side * w * 0.26), py, s(3.2), 0, TAU);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Crisp Black Waist Belt across lower chest/waist
    const beltCenterY = -h * 0.32;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-pad, toY(beltCenterY + 10), pxW + pad * 2, s(20));

    // Ornate Gold Belt Buckle
    const buckleY = toY(beltCenterY);
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = s(3.6);
    ctx.beginPath();
    ctx.roundRect(cx - s(16), buckleY - s(9), s(32), s(18), s(3));
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(cx, buckleY, s(2.8), 0, TAU);
    ctx.fill();
  } else if (art.kind === 'nameplate') {
    const pal = NAMEPLATE_PALETTES[art.style] || NAMEPLATE_PALETTES.navy_gold;
    const fontFamily = NAMEPLATE_FONTS[art.font] || NAMEPLATE_FONTS.serif;
    const isItalic = art.font === 'script' ? 'italic ' : '';

    if (pal.wood) {
      drawWoodGrainBackground(ctx, pxW, pxH);
    } else {
      ctx.fillStyle = pal.bg;
      ctx.fillRect(-pad, -pad, pxW + pad * 2, pxH + pad * 2);
    }

    ctx.strokeStyle = pal.border;
    ctx.lineWidth = s(1.8);
    ctx.strokeRect(s(3), s(3), pxW - s(6), pxH - s(6));
    ctx.strokeStyle = pal.subBorder;
    ctx.lineWidth = s(0.8);
    ctx.strokeRect(s(5.5), s(5.5), pxW - s(11), pxH - s(11));

    const titleText = String(art.text ?? '');
    const subText = String(art.subtitle ?? '').trim();
    const hasSub = subText.length > 0;

    if (titleText.length > 0) {
      const maxTitleH = hasSub ? s(7.2) : s(9.2);
      const fontSize = Math.max(8, Math.min(maxTitleH, (pxW * 0.76) / Math.max(5, titleText.length * 0.52)));
      ctx.fillStyle = pal.text;
      ctx.font = `${isItalic}700 ${fontSize.toFixed(1)}px ${fontFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(titleText, pxW * 0.5, hasSub ? pxH * 0.38 : pxH * 0.52);
    }

    if (hasSub) {
      const subSize = Math.max(6, Math.min(s(4.6), (pxW * 0.72) / Math.max(6, subText.length * 0.5)));
      ctx.fillStyle = pal.sub;
      ctx.font = `600 ${subSize.toFixed(1)}px ${NAMEPLATE_FONTS.sans}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(subText, pxW * 0.5, pxH * 0.7);
    }
  }

  ctx.restore();
}

/**
 * Draw shared 4-corner green registration fiducials + 50 mm scale bar onto canvas.
 * Both Photoshop Outline and Print Artwork PNGs call this identically so layers snap 1:1.
 */
function drawCanvasFiducials(ctx, sheetWidth, sheetHeight, pxPerMm, { showLabel = true } = {}) {
  const offset = 8 * pxPerMm;
  const wPx = ctx.canvas.width;
  const hPx = ctx.canvas.height;
  const corners = [
    [offset, offset],
    [wPx - offset, offset],
    [offset, hPx - offset],
    [wPx - offset, hPx - offset],
  ];

  ctx.save();
  ctx.strokeStyle = '#10b981';
  ctx.fillStyle = '#10b981';
  ctx.lineWidth = Math.max(1.2, 0.35 * pxPerMm);

  for (const [cx, cy] of corners) {
    ctx.beginPath();
    ctx.arc(cx, cy, 3.5 * pxPerMm, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 0.8 * pxPerMm, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx - 5.5 * pxPerMm, cy);
    ctx.lineTo(cx + 5.5 * pxPerMm, cy);
    ctx.moveTo(cx, cy - 5.5 * pxPerMm);
    ctx.lineTo(cx, cy + 5.5 * pxPerMm);
    ctx.stroke();
  }

  // 50 mm calibration bar along bottom margin
  const barX = 24 * pxPerMm;
  const barY = (sheetHeight - 7) * pxPerMm;
  const barLen = 50 * pxPerMm;
  ctx.beginPath();
  ctx.moveTo(barX, barY);
  ctx.lineTo(barX + barLen, barY);
  ctx.moveTo(barX, barY - 2 * pxPerMm);
  ctx.lineTo(barX, barY + 2 * pxPerMm);
  ctx.moveTo(barX + barLen, barY - 2 * pxPerMm);
  ctx.lineTo(barX + barLen, barY + 2 * pxPerMm);
  ctx.stroke();

  if (showLabel) {
    ctx.font = `600 ${Math.round(3.4 * pxPerMm)}px monospace`;
    ctx.fillText('50.0 mm CAL', barX + barLen + 4 * pxPerMm, barY + 1.2 * pxPerMm);
  }
  ctx.restore();
}

function createSheetCanvas(sheet, params) {
  const dpi = Number(params.uvPrintDpi) === 720 ? 720 : 360;
  const pxPerMm = dpi / 25.4;
  const { sheetWidth, sheetHeight } = sheet.nesting;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(sheetWidth * pxPerMm));
  canvas.height = Math.max(1, Math.round(sheetHeight * pxPerMm));
  return { canvas, dpi, pxPerMm, sheetWidth, sheetHeight };
}

function canvasToPngBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode PNG blob'));
    }, 'image/png');
  });
}

/**
 * PHOTOSHOP LAYER 1: Transparent PNG with exact laser cut outlines, mounting holes,
 * score lines, part labels, and 4-corner registration fiducials.
 */
export async function exportPhotoshopOutlinePngBlob(sheet, params) {
  const { canvas, dpi, pxPerMm, sheetWidth, sheetHeight } = createSheetCanvas(sheet, params);
  const ctx = canvas.getContext('2d');
  const mirror = Boolean(params.reverseUvMirror);

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawCanvasFiducials(ctx, sheetWidth, sheetHeight, pxPerMm);

  ctx.save();
  if (mirror) {
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
  }

  const toX = (cadX) => cadX * pxPerMm;
  const toY = (cadY) => (sheetHeight - cadY) * pxPerMm;

  // Sheet border
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.7)';
  ctx.lineWidth = Math.max(1, 0.3 * pxPerMm);
  ctx.strokeRect(0, 0, canvas.width, canvas.height);

  for (const pl of sheet.nesting.placements) {
    const { part, offsetX, offsetY } = pl;
    const outerT = part.outer.map((p) => translatePrimitive(p, offsetX, offsetY));
    const innerT = part.inner.map((p) => translatePrimitive(p, offsetX, offsetY));
    const scoreT = part.score.map((p) => translatePrimitive(p, offsetX, offsetY));

    ctx.strokeStyle = '#ff0055';
    ctx.lineWidth = Math.max(1.2, 0.35 * pxPerMm);
    strokePrimitivesOnCanvas(ctx, outerT, toX, toY, pxPerMm);

    if (innerT.length > 0) {
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = Math.max(1.1, 0.3 * pxPerMm);
      strokePrimitivesOnCanvas(ctx, innerT, toX, toY, pxPerMm);
    }

    if (scoreT.length > 0) {
      ctx.strokeStyle = '#0ea5e9';
      ctx.lineWidth = Math.max(1, 0.25 * pxPerMm);
      strokePrimitivesOnCanvas(ctx, scoreT, toX, toY, pxPerMm);
    }
  }
  ctx.restore();

  // Right-reading header text & part labels outside artwork
  ctx.fillStyle = '#e2e8f0';
  ctx.font = `700 ${Math.round(3.6 * pxPerMm)}px monospace`;
  ctx.fillText(
    `PS LAYER 1: CUT OUTLINE | ${dpi} DPI | ${sheetWidth}x${sheetHeight} mm | ${mirror ? 'MIRRORED REVERSE-UV' : 'FRONT-READABLE'}`,
    16 * pxPerMm,
    10 * pxPerMm
  );

  return canvasToPngBlob(canvas);
}

/**
 * PHOTOSHOP LAYER 2: Transparent PNG with full-color print artwork (+printBleedMm bleed),
 * identical pixel dimensions & 4-corner fiducials, and ZERO cutlines.
 */
export async function exportPhotoshopArtworkPngBlob(sheet, params) {
  const { canvas, dpi, pxPerMm, sheetWidth, sheetHeight } = createSheetCanvas(sheet, params);
  const ctx = canvas.getContext('2d');
  const mirror = Boolean(params.reverseUvMirror);
  const bleedPx = (Number(params.printBleedMm) || 0) * pxPerMm;
  const woodSubstrate = params.overlayMaterial === 'plywood';

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawCanvasFiducials(ctx, sheetWidth, sheetHeight, pxPerMm);

  for (const pl of sheet.nesting.placements) {
    if (!pl.part.uvArt) continue;
    const rawXPx = pl.x * pxPerMm;
    const xPx = mirror ? canvas.width - rawXPx - pl.width * pxPerMm : rawXPx;
    const yPx = (sheetHeight - pl.y - pl.height) * pxPerMm;
    const wPx = pl.width * pxPerMm;
    const hPx = pl.height * pxPerMm;

    ctx.save();
    ctx.translate(xPx, yPx);

    // Clip artwork to expanded silhouette (+printBleedMm around part)
    const scaleX = wPx / Math.max(1, pl.part.bbox.width);
    const scaleY = hPx / Math.max(1, pl.part.bbox.height);
    const cxLocal = (pl.part.bbox.minX + pl.part.bbox.maxX) * 0.5;
    const cyLocal = (pl.part.bbox.minY + pl.part.bbox.maxY) * 0.5;
    const bleedExpandX = (pl.part.bbox.width + (bleedPx * 2) / scaleX) / Math.max(1, pl.part.bbox.width);
    const bleedExpandY = (pl.part.bbox.height + (bleedPx * 2) / scaleY) / Math.max(1, pl.part.bbox.height);

    const toClipX = (cadX) => {
      const lx = (cadX - cxLocal) * bleedExpandX + cxLocal;
      const px = (lx - pl.part.bbox.minX) * scaleX;
      return mirror ? wPx - px : px;
    };
    const toClipY = (cadY) => {
      const ly = (cadY - cyLocal) * bleedExpandY + cyLocal;
      return (pl.part.bbox.maxY - ly) * scaleY;
    };

    traceOuterLoopOnCanvas(ctx, pl.part.outer, toClipX, toClipY);
    ctx.clip();

    renderPartUvArtworkToCanvas(ctx, pl.part, wPx, hPx, {
      mirrorX: mirror,
      woodSubstrate,
      clipToSilhouette: false,
      bleedPx,
    });
    ctx.restore();
  }

  ctx.fillStyle = '#94a3b8';
  ctx.font = `700 ${Math.round(3.6 * pxPerMm)}px monospace`;
  ctx.fillText(
    `PS LAYER 2: PRINT ARTWORK | ${dpi} DPI | BLEED ${(Number(params.printBleedMm) || 0).toFixed(2)} mm | ${mirror ? 'MIRRORED REVERSE-UV' : 'FRONT-READABLE'}`,
    16 * pxPerMm,
    10 * pxPerMm
  );

  return canvasToPngBlob(canvas);
}

/**
 * Render vector UV artwork SVG elements for a placed part inside SVG sheet coords.
 */
function buildPartUvSvgGroup(placement, sheetHeight) {
  const { part, offsetX, offsetY } = placement;
  const art = part.uvArt;
  if (!art) return '';

  const toSvgX = (lx) => offsetX + lx;
  const toSvgY = (ly) => sheetHeight - (offsetY + ly);
  const outerTranslated = part.outer.map((p) => translatePrimitive(p, offsetX, offsetY));
  const clipId = `clip-${part.id}-${Math.round(offsetX)}-${Math.round(offsetY)}`;
  const clipPath = `<clipPath id="${clipId}"><path d="${primitivesToSvgPath(outerTranslated, sheetHeight)}"/></clipPath>`;

  const elements = [];
  if (art.kind === 'head_face') {
    const b = art.baseY;
    const headTop = art.headTopY;
    const hatTop = art.hatTopY;
    const faceH = headTop - b;
    const hatH = hatTop - headTop;
    const fw = art.faceW;
    const hw = art.hatW;
    const crestY = headTop + hatH * 0.56;

    elements.push(
      `<rect x="${fmt(toSvgX(part.bbox.minX))}" y="${fmt(toSvgY(headTop))}" width="${fmt(part.bbox.width)}" height="${fmt(headTop - b)}" fill="#ffe2c6"/>`,
      `<rect x="${fmt(toSvgX(part.bbox.minX))}" y="${fmt(toSvgY(hatTop))}" width="${fmt(part.bbox.width)}" height="${fmt(hatH)}" fill="#1e293b"/>`,
      `<rect x="${fmt(toSvgX(part.bbox.minX))}" y="${fmt(toSvgY(hatTop - 4))}" width="${fmt(part.bbox.width)}" height="3.2" fill="#facc15"/>`,
      `<rect x="${fmt(toSvgX(part.bbox.minX))}" y="${fmt(toSvgY(headTop + 5))}" width="${fmt(part.bbox.width)}" height="3.8" fill="#facc15"/>`,
      `<circle cx="${fmt(toSvgX(0))}" cy="${fmt(toSvgY(crestY))}" r="${fmt(hatH * 0.27)}" fill="#b91c1c" stroke="#fbbf24" stroke-width="1.4"/>`,
      `<circle cx="${fmt(toSvgX(0))}" cy="${fmt(toSvgY(crestY))}" r="${fmt(hatH * 0.14)}" fill="#fde047"/>`,
      `<rect x="${fmt(toSvgX(-hw * 0.5))}" y="${fmt(toSvgY(headTop + 1.5))}" width="${fmt(hw)}" height="4.5" fill="#090d16"/>`,
      `<circle cx="${fmt(toSvgX(-fw * 0.27))}" cy="${fmt(toSvgY(b + faceH * 0.36))}" r="6.4" fill="#ef4444" fill-opacity="0.55"/>`,
      `<circle cx="${fmt(toSvgX(fw * 0.27))}" cy="${fmt(toSvgY(b + faceH * 0.36))}" r="6.4" fill="#ef4444" fill-opacity="0.55"/>`,
      `<ellipse cx="${fmt(toSvgX(-fw * 0.2))}" cy="${fmt(toSvgY(b + faceH * 0.63))}" rx="5.4" ry="4.1" fill="#ffffff" stroke="#334155" stroke-width="0.7"/>`,
      `<ellipse cx="${fmt(toSvgX(fw * 0.2))}" cy="${fmt(toSvgY(b + faceH * 0.63))}" rx="5.4" ry="4.1" fill="#ffffff" stroke="#334155" stroke-width="0.7"/>`,
      `<circle cx="${fmt(toSvgX(-fw * 0.2))}" cy="${fmt(toSvgY(b + faceH * 0.63))}" r="2.8" fill="#1d4ed8"/>`,
      `<circle cx="${fmt(toSvgX(fw * 0.2))}" cy="${fmt(toSvgY(b + faceH * 0.63))}" r="2.8" fill="#1d4ed8"/>`,
      `<path d="M ${fmt(toSvgX(0))} ${fmt(toSvgY(b + 13.5))} Q ${fmt(toSvgX(-fw * 0.24))} ${fmt(toSvgY(b + 17.5))} ${fmt(toSvgX(-fw * 0.42))} ${fmt(toSvgY(b + 9))} Q ${fmt(toSvgX(-fw * 0.24))} ${fmt(toSvgY(b + 4.5))} ${fmt(toSvgX(0))} ${fmt(toSvgY(b + 9.5))} Z" fill="#ffffff" stroke="#334155" stroke-width="0.9"/>`,
      `<path d="M ${fmt(toSvgX(0))} ${fmt(toSvgY(b + 13.5))} Q ${fmt(toSvgX(fw * 0.24))} ${fmt(toSvgY(b + 17.5))} ${fmt(toSvgX(fw * 0.42))} ${fmt(toSvgY(b + 9))} Q ${fmt(toSvgX(fw * 0.24))} ${fmt(toSvgY(b + 4.5))} ${fmt(toSvgX(0))} ${fmt(toSvgY(b + 9.5))} Z" fill="#ffffff" stroke="#334155" stroke-width="0.9"/>`
    );
  } else if (art.kind === 'chin') {
    const w = art.width;
    const h = art.height;
    elements.push(
      `<rect x="${fmt(toSvgX(part.bbox.minX))}" y="${fmt(toSvgY(part.bbox.maxY))}" width="${fmt(part.bbox.width)}" height="${fmt(part.bbox.height)}" fill="#ffe2c6"/>`,
      `<rect x="${fmt(toSvgX(-11))}" y="${fmt(toSvgY(-3.5))}" width="22" height="4.2" rx="2" fill="#dc2626"/>`,
      `<polygon points="${fmt(toSvgX(-w * 0.34))},${fmt(toSvgY(-10))} ${fmt(toSvgX(w * 0.34))},${fmt(toSvgY(-10))} ${fmt(toSvgX(w * 0.22))},${fmt(toSvgY(-h + 2.5))} ${fmt(toSvgX(0))},${fmt(toSvgY(-h + 0.5))} ${fmt(toSvgX(-w * 0.22))},${fmt(toSvgY(-h + 2.5))}" fill="#ffffff" stroke="#475569" stroke-width="0.9"/>`
    );
  } else if (art.kind === 'tunic_belt') {
    const w = art.width;
    const h = art.height;
    const beltY = -h * 0.32;
    elements.push(
      `<rect x="${fmt(toSvgX(part.bbox.minX))}" y="${fmt(toSvgY(part.bbox.maxY))}" width="${fmt(part.bbox.width)}" height="${fmt(part.bbox.height)}" fill="#991b1b"/>`,
      `<rect x="${fmt(toSvgX(part.bbox.minX))}" y="${fmt(toSvgY(part.bbox.maxY))}" width="${fmt(part.bbox.width)}" height="6" fill="#facc15"/>`,
      `<line x1="${fmt(toSvgX(-w * 0.26))}" y1="${fmt(toSvgY(h * 0.25))}" x2="${fmt(toSvgX(w * 0.26))}" y2="${fmt(toSvgY(h * 0.25))}" stroke="#facc15" stroke-width="2.2"/>`,
      `<line x1="${fmt(toSvgX(-w * 0.26))}" y1="${fmt(toSvgY(h * 0.08))}" x2="${fmt(toSvgX(w * 0.26))}" y2="${fmt(toSvgY(h * 0.08))}" stroke="#facc15" stroke-width="2.2"/>`,
      `<line x1="${fmt(toSvgX(-w * 0.26))}" y1="${fmt(toSvgY(-h * 0.09))}" x2="${fmt(toSvgX(w * 0.26))}" y2="${fmt(toSvgY(-h * 0.09))}" stroke="#facc15" stroke-width="2.2"/>`,
      `<rect x="${fmt(toSvgX(part.bbox.minX))}" y="${fmt(toSvgY(beltY + 10))}" width="${fmt(part.bbox.width)}" height="20" fill="#0f172a"/>`,
      `<rect x="${fmt(toSvgX(-16))}" y="${fmt(toSvgY(beltY + 9))}" width="32" height="18" rx="3" fill="#1e293b" stroke="#facc15" stroke-width="3"/>`,
      `<circle cx="${fmt(toSvgX(0))}" cy="${fmt(toSvgY(beltY))}" r="2.8" fill="#fde047"/>`
    );
  } else if (art.kind === 'nameplate') {
    const pal = NAMEPLATE_PALETTES[art.style] || NAMEPLATE_PALETTES.navy_gold;
    const fontFamily = escXml(NAMEPLATE_FONTS[art.font] || NAMEPLATE_FONTS.serif);
    const fontStyleAttr = art.font === 'script' ? ' font-style="italic"' : '';
    const titleStr = String(art.text ?? '');
    const subStr = String(art.subtitle ?? '').trim();
    const hasSub = subStr.length > 0;
    const titleSize = Math.max(4, Math.min(hasSub ? 6.5 : 8.2, (art.width * 0.76) / Math.max(5, titleStr.length * 0.5)));
    const titleSvgY = hasSub ? toSvgY(art.height * 0.14) : toSvgY(-1.5);

    elements.push(
      `<rect x="${fmt(toSvgX(part.bbox.minX))}" y="${fmt(toSvgY(part.bbox.maxY))}" width="${fmt(part.bbox.width)}" height="${fmt(part.bbox.height)}" fill="${pal.bg}" rx="3"/>`,
      `<rect x="${fmt(toSvgX(part.bbox.minX + 3))}" y="${fmt(toSvgY(part.bbox.maxY - 3))}" width="${fmt(part.bbox.width - 6)}" height="${fmt(part.bbox.height - 6)}" fill="none" stroke="${pal.border}" stroke-width="1.2"/>`
    );
    if (titleStr.length > 0) {
      elements.push(
        `<text x="${fmt(toSvgX(0))}" y="${fmt(titleSvgY)}" text-anchor="middle" font-family="${fontFamily}"${fontStyleAttr} font-weight="700" font-size="${fmt(titleSize)}" fill="${pal.text}">${escXml(titleStr)}</text>`
      );
    }
    if (hasSub) {
      const subSize = Math.max(3, Math.min(4.2, (art.width * 0.72) / Math.max(6, subStr.length * 0.5)));
      elements.push(
        `<text x="${fmt(toSvgX(0))}" y="${fmt(toSvgY(-art.height * 0.24))}" text-anchor="middle" font-family="Arial, sans-serif" font-weight="600" font-size="${fmt(subSize)}" fill="${pal.sub}">${escXml(subStr)}</text>`
      );
    }
  }

  return `<defs>${clipPath}</defs><g data-part="${escXml(part.id)}" clip-path="url(#${clipId})">${elements.join('')}</g>`;
}

/**
 * Corner registration fiducials + 50 mm scale bar in metric mm.
 */
function buildFiducialsSvg(w, h) {
  const offset = 8;
  const pts = [
    [offset, offset],
    [w - offset, offset],
    [offset, h - offset],
    [w - offset, h - offset],
  ];
  const marks = pts.map(([fx, fy]) => {
    return `
      <g transform="translate(${fmt(fx)}, ${fmt(fy)})">
        <circle cx="0" cy="0" r="3.5" fill="none" stroke="#10b981" stroke-width="0.35"/>
        <circle cx="0" cy="0" r="0.8" fill="#10b981"/>
        <line x1="-5" y1="0" x2="5" y2="0" stroke="#10b981" stroke-width="0.3"/>
        <line x1="0" y1="-5" x2="0" y2="5" stroke="#10b981" stroke-width="0.3"/>
      </g>`;
  });
  const barX = 24;
  const barY = h - 7;
  marks.push(`
    <g>
      <line x1="${fmt(barX)}" y1="${fmt(barY)}" x2="${fmt(barX + 50)}" y2="${fmt(barY)}" stroke="#10b981" stroke-width="0.5"/>
      <line x1="${fmt(barX)}" y1="${fmt(barY - 2)}" x2="${fmt(barX)}" y2="${fmt(barY + 2)}" stroke="#10b981" stroke-width="0.5"/>
      <line x1="${fmt(barX + 50)}" y1="${fmt(barY - 2)}" x2="${fmt(barX + 50)}" y2="${fmt(barY + 2)}" stroke="#10b981" stroke-width="0.5"/>
      <text x="${fmt(barX + 54)}" y="${fmt(barY + 1.2)}" font-family="monospace" font-size="3.5" fill="#10b981">50.0 mm CAL</text>
    </g>
  `);
  return marks.join('');
}

/**
 * Export the 3 mm overlay sheet to layered metric-mm SVG
 * with separate `print-artwork`, `score-engrave`, `cut-outline`, and `fiducials` layers.
 * Supports viewMode ('both' | 'outline' | 'artwork') for interactive previewing.
 */
export function exportSheetToSvg(sheet, params, { viewMode = 'both' } = {}) {
  const { sheetWidth, sheetHeight, placements } = sheet.nesting;
  const mirror = Boolean(params.reverseUvMirror);

  const outerPaths = [];
  const innerPaths = [];
  const scorePaths = [];
  const uvGroups = [];
  const labelTexts = [];

  for (const pl of placements) {
    const { part, offsetX, offsetY, instanceLabel } = pl;

    const outerTranslated = part.outer.map((p) => translatePrimitive(p, offsetX, offsetY));
    outerPaths.push(
      `<path d="${primitivesToSvgPath(outerTranslated, sheetHeight)}" data-part="${escXml(part.id)}"/>`
    );

    if (part.inner.length > 0) {
      const innerTranslated = part.inner.map((p) => translatePrimitive(p, offsetX, offsetY));
      innerPaths.push(
        `<path d="${primitivesToSvgPath(innerTranslated, sheetHeight)}" data-part="${escXml(part.id)}"/>`
      );
    }

    if (part.score.length > 0) {
      const scoreTranslated = part.score.map((p) => translatePrimitive(p, offsetX, offsetY));
      scorePaths.push(
        `<path d="${primitivesToSvgPath(scoreTranslated, sheetHeight)}" data-part="${escXml(part.id)}"/>`
      );
    }

    if (part.uvArt) {
      uvGroups.push(buildPartUvSvgGroup(pl, sheetHeight));
    }

    labelTexts.push(
      `<text x="${fmt(pl.x + 1)}" y="${fmt(sheetHeight - pl.y + 4.5)}" font-family="monospace" font-size="3.2" fill="#94a3b8">${escXml(instanceLabel)}</text>`
    );
  }

  const mirrorOpen = mirror ? `<g id="mirror-sheet-transform" transform="translate(${sheetWidth}, 0) scale(-1, 1)">` : '<g>';
  const mirrorClose = '</g>';

  const showArt = viewMode === 'both' || viewMode === 'artwork';
  const showOutline = viewMode === 'both' || viewMode === 'outline';

  const headerNote = `${sheet.name} | ${sheetWidth} x ${sheetHeight} mm | Laser Kerf: ${params.laserKerf.toFixed(2)} mm | ${mirror ? 'MIRRORED REVERSE-UV' : 'FRONT PRINT'}`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${sheetWidth}mm" height="${sheetHeight}mm" viewBox="0 0 ${sheetWidth} ${sheetHeight}">
  <title>${escXml(sheet.name)}</title>
  <rect x="0" y="0" width="${sheetWidth}" height="${sheetHeight}" fill="none" stroke="#475569" stroke-width="0.35"/>
  ${mirrorOpen}
    <g id="print-artwork"${showArt ? '' : ' display="none"'}>${uvGroups.join('\n      ')}</g>
    <g id="score-engrave" fill="none" stroke="#0ea5e9" stroke-width="0.22"${showOutline ? '' : ' display="none"'}>${scorePaths.join('\n      ')}</g>
    <g id="cut-outline"${showOutline ? '' : ' display="none"'}>
      <g id="cut-inner" fill="none" stroke="#f59e0b" stroke-width="0.25">${innerPaths.join('\n        ')}</g>
      <g id="cut-outer" fill="none" stroke="#ff0055" stroke-width="0.3">${outerPaths.join('\n        ')}</g>
    </g>
  ${mirrorClose}
  <g id="fiducials">${buildFiducialsSvg(sheetWidth, sheetHeight)}</g>
  <g id="labels">
    <text x="16" y="10" font-family="monospace" font-size="4" fill="#cbd5e1">${escXml(headerNote)}</text>
    ${mirror ? '' : labelTexts.join('\n    ')}
  </g>
</svg>
`;
}
