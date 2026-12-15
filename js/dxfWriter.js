/**
 * Strict ASCII DXF R12 (AC1009) Writer — Metric mm.
 * Emits ONLY LINE, ARC, CIRCLE entities on CUT_OUTER, CUT_INNER, DRILL_PILOT
 * (plus TEXT and sheet border LINEs on LABELS / SHEET_BOUNDS).
 * Zero SPLINE, ELLIPSE, or HATCH entities for reliable SheetCam/Fusion import.
 */

import { normAngle, translatePrimitive, makeRoundedRectPrimitives } from './geometry2d.js';

const RAD_TO_DEG = 180 / Math.PI;

function fmt(n) {
  return Number(n).toFixed(4);
}

function dxfLine(layer, x1, y1, x2, y2) {
  return [
    '0', 'LINE',
    '8', layer,
    '10', fmt(x1),
    '20', fmt(y1),
    '30', '0.0000',
    '11', fmt(x2),
    '21', fmt(y2),
    '31', '0.0000',
  ];
}

function dxfCircle(layer, cx, cy, r) {
  return [
    '0', 'CIRCLE',
    '8', layer,
    '10', fmt(cx),
    '20', fmt(cy),
    '30', '0.0000',
    '40', fmt(r),
  ];
}

function dxfArc(layer, cx, cy, r, startRad, endRad, ccw = true) {
  // DXF ARC always sweeps CCW from startAngle (50) to endAngle (51)
  const a0 = normAngle(ccw ? startRad : endRad) * RAD_TO_DEG;
  const a1 = normAngle(ccw ? endRad : startRad) * RAD_TO_DEG;
  return [
    '0', 'ARC',
    '8', layer,
    '10', fmt(cx),
    '20', fmt(cy),
    '30', '0.0000',
    '40', fmt(r),
    '50', fmt(a0),
    '51', fmt(a1),
  ];
}

function dxfText(layer, x, y, height, text) {
  const clean = String(text).replace(/[\r\n]+/g, ' ');
  return [
    '0', 'TEXT',
    '8', layer,
    '10', fmt(x),
    '20', fmt(y),
    '30', '0.0000',
    '40', fmt(height),
    '1', clean,
  ];
}

function emitPrimitive(layer, p) {
  if (p.type === 'line') {
    return dxfLine(layer, p.x1, p.y1, p.x2, p.y2);
  }
  if (p.type === 'circle') {
    return dxfCircle(layer, p.cx, p.cy, p.r);
  }
  if (p.type === 'arc') {
    return dxfArc(layer, p.cx, p.cy, p.r, p.startAngle, p.endAngle, p.ccw);
  }
  return [];
}

function buildDxfDocument(entityTokens, extMin, extMax) {
  const layers = [
    { name: '0', color: 7 },
    { name: 'CUT_OUTER', color: 7 },
    { name: 'CUT_INNER', color: 4 },
    { name: 'DRILL_PILOT', color: 1 },
    { name: 'LABELS', color: 3 },
    { name: 'SHEET_BOUNDS', color: 8 },
  ];

  const out = [
    '0', 'SECTION',
    '2', 'HEADER',
    '9', '$ACADVER',
    '1', 'AC1009',
    '9', '$INSUNITS',
    '70', '4',
    '9', '$MEASUREMENT',
    '70', '1',
    '9', '$EXTMIN',
    '10', fmt(extMin.x),
    '20', fmt(extMin.y),
    '30', '0.0000',
    '9', '$EXTMAX',
    '10', fmt(extMax.x),
    '20', fmt(extMax.y),
    '30', '0.0000',
    '0', 'ENDSEC',

    '0', 'SECTION',
    '2', 'TABLES',
    '0', 'TABLE',
    '2', 'LTYPE',
    '70', '1',
    '0', 'LTYPE',
    '2', 'CONTINUOUS',
    '70', '0',
    '3', 'Solid line',
    '72', '65',
    '73', '0',
    '40', '0.0',
    '0', 'ENDTAB',

    '0', 'TABLE',
    '2', 'LAYER',
    '70', String(layers.length),
  ];

  for (const lay of layers) {
    out.push(
      '0', 'LAYER',
      '2', lay.name,
      '70', '0',
      '62', String(lay.color),
      '6', 'CONTINUOUS'
    );
  }

  out.push(
    '0', 'ENDTAB',
    '0', 'ENDSEC',

    '0', 'SECTION',
    '2', 'ENTITIES',
    ...entityTokens,
    '0', 'ENDSEC',
    '0', 'EOF'
  );

  return out.join('\r\n') + '\r\n';
}

function appendSheetEntities(tokens, sheet, originX, originY, params) {
  const { sheetWidth, sheetHeight, placements } = sheet.nesting;
  // Sheet border rectangle on SHEET_BOUNDS
  const border = makeRoundedRectPrimitives(originX, originY, sheetWidth, sheetHeight, 0);
  for (const prim of border) {
    tokens.push(...emitPrimitive('SHEET_BOUNDS', prim));
  }
  tokens.push(
    ...dxfText(
      'LABELS',
      originX + 6,
      originY + sheetHeight - 9,
      5.0,
      `${sheet.name} | THK ${sheet.thickness.toFixed(1)}mm | KERF ${params.plasmaKerf.toFixed(2)}mm | SLOT_CLR ${params.slotClearance.toFixed(2)}mm`
    )
  );

  for (const pl of placements) {
    const { part, offsetX, offsetY, instanceLabel } = pl;
    const dx = originX + offsetX;
    const dy = originY + offsetY;

    for (const p of part.outer) {
      tokens.push(...emitPrimitive('CUT_OUTER', translatePrimitive(p, dx, dy)));
    }
    for (const p of part.inner) {
      tokens.push(...emitPrimitive('CUT_INNER', translatePrimitive(p, dx, dy)));
    }
    for (const hole of part.pilot) {
      const hp = translatePrimitive(hole.prim, dx, dy);
      tokens.push(...emitPrimitive('DRILL_PILOT', hp));
      tokens.push(
        ...dxfText('LABELS', hp.cx + hp.r + 1.2, hp.cy - 1.2, 2.2, hole.label)
      );
    }
    tokens.push(
      ...dxfText(
        'LABELS',
        originX + pl.x + 1.5,
        originY + pl.y - 4.5,
        3.0,
        instanceLabel
      )
    );
  }
}

/**
 * Export a single nested plasma sheet as ASCII DXF R12 (mm).
 */
export function exportSheetToDxf(sheet, params) {
  const tokens = [];
  appendSheetEntities(tokens, sheet, 0, 0, params);
  return buildDxfDocument(
    tokens,
    { x: 0, y: 0 },
    { x: sheet.nesting.sheetWidth, y: sheet.nesting.sheetHeight }
  );
}

/**
 * Export multiple plasma sheets stacked cleanly in a single ASCII DXF R12 (mm).
 */
export function exportMultiSheetsToDxf(sheetsList, params) {
  const tokens = [];
  let cursorY = 0;
  let maxW = 0;

  for (const sheet of sheetsList) {
    appendSheetEntities(tokens, sheet, 0, cursorY, params);
    maxW = Math.max(maxW, sheet.nesting.sheetWidth);
    cursorY += sheet.nesting.sheetHeight + 30;
  }

  return buildDxfDocument(
    tokens,
    { x: 0, y: 0 },
    { x: maxW, y: Math.max(0, cursorY - 30) }
  );
}
