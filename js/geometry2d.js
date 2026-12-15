/**
 * Exact 2D CAD primitive engine (LINE, ARC, CIRCLE) — single source of truth
 * for Three.js 3D extrusions, 2D interactive sheet previews, ASCII DXF R12,
 * and metric-mm SVG/PNG exports.
 *
 * Primitive types:
 *  - { type: 'line', x1, y1, x2, y2 }
 *  - { type: 'arc', cx, cy, r, startAngle, endAngle, ccw }  (angles in radians)
 *  - { type: 'circle', cx, cy, r }
 */

const TAU = Math.PI * 2;

export function normAngle(a) {
  let r = a % TAU;
  if (r < 0) r += TAU;
  return r;
}

export function linePrim(x1, y1, x2, y2) {
  return { type: 'line', x1, y1, x2, y2 };
}

export function arcPrim(cx, cy, r, startAngle, endAngle, ccw = true) {
  return { type: 'arc', cx, cy, r, startAngle, endAngle, ccw };
}

export function circlePrim(cx, cy, r) {
  return { type: 'circle', cx, cy, r };
}

/**
 * Compute start and end points of a line or arc primitive.
 */
export function getPrimitiveEndpoints(p) {
  if (p.type === 'line') {
    return { x1: p.x1, y1: p.y1, x2: p.x2, y2: p.y2 };
  }
  if (p.type === 'arc') {
    return {
      x1: p.cx + p.r * Math.cos(p.startAngle),
      y1: p.cy + p.r * Math.sin(p.startAngle),
      x2: p.cx + p.r * Math.cos(p.endAngle),
      y2: p.cy + p.r * Math.sin(p.endAngle),
    };
  }
  return null;
}

/**
 * Watertight CCW rounded rectangle centered at (cx, cy) or origin (x, y, w, h).
 */
export function makeRoundedRectPrimitives(x, y, w, h, radius = 0) {
  const r = Math.max(0, Math.min(radius, w * 0.49, h * 0.49));
  if (r < 0.01) {
    return [
      linePrim(x, y, x + w, y),
      linePrim(x + w, y, x + w, y + h),
      linePrim(x + w, y + h, x, y + h),
      linePrim(x, y + h, x, y),
    ];
  }
  const prims = [];
  // Bottom
  if (w - 2 * r > 1e-4) prims.push(linePrim(x + r, y, x + w - r, y));
  // BR arc
  prims.push(arcPrim(x + w - r, y + r, r, -Math.PI / 2, 0, true));
  // Right
  if (h - 2 * r > 1e-4) prims.push(linePrim(x + w, y + r, x + w, y + h - r));
  // TR arc
  prims.push(arcPrim(x + w - r, y + h - r, r, 0, Math.PI / 2, true));
  // Top
  if (w - 2 * r > 1e-4) prims.push(linePrim(x + w - r, y + h, x + r, y + h));
  // TL arc
  prims.push(arcPrim(x + r, y + h - r, r, Math.PI / 2, Math.PI, true));
  // Left
  if (h - 2 * r > 1e-4) prims.push(linePrim(x, y + h - r, x, y + r));
  // BL arc
  prims.push(arcPrim(x + r, y + r, r, Math.PI, Math.PI * 1.5, true));
  return prims;
}

/**
 * Watertight CCW rectangular plasma tab-slot with 4 corner-relief dogbone arcs.
 * Each corner has a 270-degree CCW arc centered at the nominal corner so a square
 * tab of dimensions (w - clearance) x (h - clearance) seats flush with zero interference.
 */
export function makeDogboneSlotPrimitives(cx, cy, w, h, dogboneR = 1.0) {
  const r = Math.max(0.4, Math.min(dogboneR, w * 0.42, h * 0.42));
  const x0 = cx - w / 2;
  const x1 = cx + w / 2;
  const y0 = cy - h / 2;
  const y1 = cy + h / 2;

  return [
    // Bottom edge -> BR corner dogbone (CCW pi -> pi/2)
    linePrim(x0 + r, y0, x1 - r, y0),
    arcPrim(x1, y0, r, Math.PI, Math.PI / 2, true),
    // Right edge -> TR corner dogbone (CCW -pi/2 -> pi)
    linePrim(x1, y0 + r, x1, y1 - r),
    arcPrim(x1, y1, r, -Math.PI / 2, Math.PI, true),
    // Top edge -> TL corner dogbone (CCW 0 -> -pi/2)
    linePrim(x1 - r, y1, x0 + r, y1),
    arcPrim(x0, y1, r, 0, -Math.PI / 2, true),
    // Left edge -> BL corner dogbone (CCW pi/2 -> 0)
    linePrim(x0, y1 - r, x0, y0 + r),
    arcPrim(x0, y0, r, Math.PI / 2, 0, true),
  ];
}

/**
 * Signed polygon area (>0 for CCW, <0 for CW).
 */
export function polygonSignedArea(points) {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area * 0.5;
}

/**
 * Offset a simple closed polygon outward (delta > 0) or inward (delta < 0).
 * Ensures CCW orientation first.
 */
export function offsetPolygon(points, delta) {
  if (Math.abs(delta) < 1e-6) return points.map((p) => ({ x: p.x, y: p.y }));
  const ccwPts = polygonSignedArea(points) >= 0 ? points : [...points].reverse();
  const n = ccwPts.length;
  const out = [];

  for (let i = 0; i < n; i++) {
    const prev = ccwPts[(i - 1 + n) % n];
    const curr = ccwPts[i];
    const next = ccwPts[(i + 1) % n];

    const dx1 = curr.x - prev.x;
    const dy1 = curr.y - prev.y;
    const l1 = Math.hypot(dx1, dy1) || 1;
    // Outward normal for CCW edge (dx, dy) is (dy, -dx)
    const nx1 = dy1 / l1;
    const ny1 = -dx1 / l1;

    const dx2 = next.x - curr.x;
    const dy2 = next.y - curr.y;
    const l2 = Math.hypot(dx2, dy2) || 1;
    const nx2 = dy2 / l2;
    const ny2 = -dx2 / l2;

    // Intersect offset lines: (curr + delta*n1) + t1*(u1) = (curr + delta*n2) + t2*(u2)
    const ux1 = dx1 / l1;
    const uy1 = dy1 / l1;
    const ux2 = dx2 / l2;
    const uy2 = dy2 / l2;
    const det = ux1 * uy2 - uy1 * ux2;

    if (Math.abs(det) < 1e-5) {
      out.push({ x: curr.x + nx1 * delta, y: curr.y + ny1 * delta });
    } else {
      const rx = delta * (nx2 - nx1);
      const ry = delta * (ny2 - ny1);
      const t1 = (rx * uy2 - ry * ux2) / det;
      // Clamp extreme miter spikes on acute corners
      const maxMiter = Math.abs(delta) * 4;
      const clampedT = Math.max(-maxMiter, Math.min(maxMiter, t1));
      out.push({
        x: curr.x + nx1 * delta + ux1 * clampedT,
        y: curr.y + ny1 * delta + uy1 * clampedT,
      });
    }
  }
  return out;
}

/**
 * Convert a 2D polygon with optional per-vertex fillet radii into an exact,
 * watertight sequence of LINE and ARC primitives (no splines or Beziers).
 */
export function makeFilletedPolygonPrimitives(points, radii = 0) {
  const ccwPts = polygonSignedArea(points) >= 0 ? points : [...points].reverse();
  const n = ccwPts.length;
  const radiusList = Array.isArray(radii)
    ? radii
    : new Array(n).fill(typeof radii === 'number' ? radii : 0);

  const cornerData = [];
  for (let i = 0; i < n; i++) {
    const prev = ccwPts[(i - 1 + n) % n];
    const curr = ccwPts[i];
    const next = ccwPts[(i + 1) % n];

    const v1x = prev.x - curr.x;
    const v1y = prev.y - curr.y;
    const l1 = Math.hypot(v1x, v1y) || 1;
    const u1x = v1x / l1;
    const u1y = v1y / l1;

    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const l2 = Math.hypot(v2x, v2y) || 1;
    const u2x = v2x / l2;
    const u2y = v2y / l2;

    const dot = Math.max(-0.999999, Math.min(0.999999, u1x * u2x + u1y * u2y));
    const angle = Math.acos(dot);
    // Cross product of incoming direction (-u1) and outgoing (u2)
    const cross = (-u1x) * u2y - (-u1y) * u2x;
    const reqR = radiusList[i] || 0;

    if (reqR < 0.05 || angle > Math.PI - 0.02 || angle < 0.05 || Math.abs(cross) < 1e-4) {
      cornerData.push({ hasArc: false, pIn: curr, pOut: curr });
      continue;
    }

    const halfAngle = angle * 0.5;
    const maxTangent = Math.min(l1, l2) * 0.45;
    let tangentDist = reqR / Math.tan(halfAngle);
    let r = reqR;
    if (tangentDist > maxTangent) {
      tangentDist = maxTangent;
      r = tangentDist * Math.tan(halfAngle);
    }
    if (r < 0.05) {
      cornerData.push({ hasArc: false, pIn: curr, pOut: curr });
      continue;
    }

    const pIn = { x: curr.x + u1x * tangentDist, y: curr.y + u1y * tangentDist };
    const pOut = { x: curr.x + u2x * tangentDist, y: curr.y + u2y * tangentDist };

    // Bisector from vertex toward arc center
    const bx = u1x + u2x;
    const by = u1y + u2y;
    const bl = Math.hypot(bx, by) || 1;
    const centerDist = r / Math.sin(halfAngle);
    const cx = curr.x + (bx / bl) * centerDist;
    const cy = curr.y + (by / bl) * centerDist;

    const startAngle = Math.atan2(pIn.y - cy, pIn.x - cx);
    const endAngle = Math.atan2(pOut.y - cy, pOut.x - cx);
    // For CCW polygon: convex turn (cross > 0) produces CCW arc; concave turn (cross < 0) produces CW arc
    const ccw = cross > 0;

    cornerData.push({ hasArc: true, pIn, pOut, cx, cy, r, startAngle, endAngle, ccw });
  }

  const prims = [];
  for (let i = 0; i < n; i++) {
    const c = cornerData[i];
    const nextC = cornerData[(i + 1) % n];
    if (c.hasArc) {
      prims.push(arcPrim(c.cx, c.cy, c.r, c.startAngle, c.endAngle, c.ccw));
    }
    if (Math.hypot(nextC.pIn.x - c.pOut.x, nextC.pIn.y - c.pOut.y) > 1e-4) {
      prims.push(linePrim(c.pOut.x, c.pOut.y, nextC.pIn.x, nextC.pIn.y));
    }
  }
  return prims;
}

/**
 * Build a primitive loop from a polygon spec with kerf offset applied before filleting.
 */
export function buildOffsetFilletedPolygon(points, radii, offsetDelta = 0) {
  const offsetPts = offsetPolygon(points, offsetDelta);
  const adjustedRadii = Array.isArray(radii)
    ? radii.map((r) => (r > 0 ? Math.max(0.2, r + offsetDelta) : 0))
    : radii > 0
      ? Math.max(0.2, radii + offsetDelta)
      : 0;
  return makeFilletedPolygonPrimitives(offsetPts, adjustedRadii);
}

/**
 * Offset a primitive loop (rounded rect, circle, or list of primitives) by delta.
 */
export function offsetPrimitives(prims, delta) {
  if (Math.abs(delta) < 1e-6) return prims;
  return prims.map((p) => {
    if (p.type === 'circle') {
      return circlePrim(p.cx, p.cy, Math.max(0.2, p.r + delta));
    }
    return p;
  });
}

/**
 * Sample any primitive into 2D points for bounding-box computation or rendering.
 */
export function samplePrimitivePoints(p, arcSegments = 24) {
  if (p.type === 'line') {
    return [
      { x: p.x1, y: p.y1 },
      { x: p.x2, y: p.y2 },
    ];
  }
  if (p.type === 'circle') {
    const pts = [];
    for (let i = 0; i <= arcSegments; i++) {
      const a = (i / arcSegments) * TAU;
      pts.push({ x: p.cx + p.r * Math.cos(a), y: p.cy + p.r * Math.sin(a) });
    }
    return pts;
  }
  if (p.type === 'arc') {
    const pts = [];
    let sweep = p.endAngle - p.startAngle;
    if (p.ccw) {
      while (sweep <= 0) sweep += TAU;
    } else {
      while (sweep >= 0) sweep -= TAU;
    }
    const steps = Math.max(6, Math.ceil((Math.abs(sweep) / TAU) * arcSegments));
    for (let i = 0; i <= steps; i++) {
      const a = p.startAngle + (sweep * i) / steps;
      pts.push({ x: p.cx + p.r * Math.cos(a), y: p.cy + p.r * Math.sin(a) });
    }
    return pts;
  }
  return [];
}

/**
 * Compute axis-aligned bounding box of an array of primitives.
 */
export function computePrimitivesBBox(prims) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const p of prims) {
    for (const pt of samplePrimitivePoints(p, 32)) {
      if (pt.x < minX) minX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y > maxY) maxY = pt.y;
    }
  }
  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

/**
 * Translate a primitive by (dx, dy).
 */
export function translatePrimitive(p, dx, dy) {
  if (p.type === 'line') {
    return linePrim(p.x1 + dx, p.y1 + dy, p.x2 + dx, p.y2 + dy);
  }
  if (p.type === 'arc') {
    return arcPrim(p.cx + dx, p.cy + dy, p.r, p.startAngle, p.endAngle, p.ccw);
  }
  if (p.type === 'circle') {
    return circlePrim(p.cx + dx, p.cy + dy, p.r);
  }
  return p;
}

/**
 * Mirror a primitive horizontally around x = mirrorX.
 */
export function mirrorPrimitiveX(p, mirrorX = 0) {
  const mx = (x) => 2 * mirrorX - x;
  if (p.type === 'line') {
    return linePrim(mx(p.x1), p.y1, mx(p.x2), p.y2);
  }
  if (p.type === 'circle') {
    return circlePrim(mx(p.cx), p.cy, p.r);
  }
  if (p.type === 'arc') {
    return arcPrim(
      mx(p.cx),
      p.cy,
      p.r,
      Math.PI - p.startAngle,
      Math.PI - p.endAngle,
      !p.ccw
    );
  }
  return p;
}

/**
 * Deterministic 2D shelf-packer nesting parts (expanding quantity > 1 into separate instances).
 */
export function nestPartsOnSheet(parts, { margin = 15, spacing = 10, maxWidth = 600 } = {}) {
  const expanded = [];
  for (const part of parts) {
    const qty = part.qty || 1;
    for (let q = 0; q < qty; q++) {
      expanded.push({
        part,
        instanceIndex: q + 1,
        instanceLabel: qty > 1 ? `${part.id} #${q + 1}` : part.id,
        width: part.bbox.width,
        height: part.bbox.height,
      });
    }
  }

  // Sort tallest first for compact shelf packing
  expanded.sort((a, b) => b.height - a.height || b.width - a.width);

  let cursorX = margin;
  let cursorY = margin;
  let rowHeight = 0;
  let usedMaxX = margin;

  const placements = [];
  for (const item of expanded) {
    if (cursorX > margin && cursorX + item.width + margin > maxWidth) {
      cursorX = margin;
      cursorY += rowHeight + spacing;
      rowHeight = 0;
    }
    // Offset so part's local bbox.minX/minY sits at (cursorX, cursorY)
    const offsetX = cursorX - item.part.bbox.minX;
    const offsetY = cursorY - item.part.bbox.minY;

    placements.push({
      part: item.part,
      instanceIndex: item.instanceIndex,
      instanceLabel: item.instanceLabel,
      x: cursorX,
      y: cursorY,
      offsetX,
      offsetY,
      width: item.width,
      height: item.height,
    });

    cursorX += item.width + spacing;
    rowHeight = Math.max(rowHeight, item.height);
    usedMaxX = Math.max(usedMaxX, cursorX - spacing);
  }

  const sheetWidth = Math.ceil(usedMaxX + margin);
  const sheetHeight = Math.ceil(cursorY + rowHeight + margin);

  return {
    sheetWidth,
    sheetHeight,
    margin,
    spacing,
    placements,
  };
}
