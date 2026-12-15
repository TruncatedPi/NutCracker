/**
 * Simplified Parametric 2D Part Definitions — 4 Fabrication Sheets, 13–14 Parts:
 *  - steel_heavy (6 mm or 1/4" Mild Steel — CNC Plasma, 5 pcs)
 *  - steel_thin  (3 mm or 1/8" Mild Steel — CNC Plasma, 5 pcs)
 *  - ss304_jaw   (3 mm or 1/8" 304 Stainless Steel — CNC Plasma, 4 pcs)
 *  - overlay_3mm (3 mm Acrylic or 3 mm Baltic Birch — Laser + UV / Photoshop, 3–4 pcs)
 *
 * Every part uses exact LINE, ARC, CIRCLE primitives (no splines/Beziers).
 */

import {
  linePrim,
  circlePrim,
  makeRoundedRectPrimitives,
  makeDogboneSlotPrimitives,
  makeFilletedPolygonPrimitives,
  buildOffsetFilletedPolygon,
  computePrimitivesBBox,
  nestPartsOnSheet,
} from './geometry2d.js';
import { METAL_PRESETS } from './params.js';

export function getSheetDefs(params) {
  const isImp = params.metalStandard === 'imperial';
  const heavyTag = isImp ? '1/4" (6.35 mm)' : '6 mm';
  const thinTag = isImp ? '1/8" (3.18 mm)' : '3 mm';
  const isPlywood = params.overlayMaterial === 'plywood';

  return [
    {
      id: 'steel_heavy',
      tabLabel: isImp ? '1/4" Steel' : '6 mm Steel',
      name: `${heavyTag} Mild Steel (Plasma)`,
      process: 'plasma',
      material: isImp ? 'Mild Steel (A36, 1/4")' : 'Mild Steel (A36, 6 mm)',
      thicknessKey: 'heavyPlateThick',
    },
    {
      id: 'steel_thin',
      tabLabel: isImp ? '1/8" Steel' : '3 mm Steel',
      name: `${thinTag} Mild Steel (Plasma)`,
      process: 'plasma',
      material: isImp ? 'Mild Steel (1/8")' : 'Mild Steel (11 ga, 3 mm)',
      thicknessKey: 'cheekPlateThick',
    },
    {
      id: 'ss304_jaw',
      tabLabel: isImp ? '1/8" 304 SS' : '3 mm 304 SS',
      name: `${thinTag} 304 Stainless Jaws (Plasma)`,
      process: 'plasma',
      material: isImp ? '304 Stainless Steel (1/8")' : '304 Stainless Steel (3 mm)',
      thicknessKey: 'jawPlateThick',
    },
    {
      id: 'overlay_3mm',
      tabLabel: isPlywood ? '3 mm Plywood (UV)' : '3 mm Acrylic (UV)',
      name: isPlywood
        ? '3 mm Baltic Birch (Laser + Direct-UV)'
        : '3 mm Clear Cast Acrylic (Laser + Reverse-UV)',
      process: 'laser_uv',
      material: isPlywood
        ? '3 mm Baltic Birch Plywood (Direct-UV)'
        : '3 mm Clear Cast Acrylic (Reverse-UV)',
      thicknessKey: 'overlayThick',
    },
  ];
}

function holeDia(params, nominalDia) {
  return params.exportPilotAsMark ? params.pilotMarkDia : nominalDia;
}

function makeDrillHole(cx, cy, nominalDia, params, label) {
  const d = holeDia(params, nominalDia);
  return {
    prim: circlePrim(cx, cy, d * 0.5),
    nominalDia,
    exportedDia: d,
    label: label || `Ø${nominalDia.toFixed(1)}`,
  };
}

/**
 * Generate serrated sawtooth profile (exact LINE segments) from (zStart, yStart) to (zEnd, yEnd).
 */
function buildSerratedJawTeethLines(zStart, yStart, zEnd, yEnd, toothCount = 5, toothDepth = 2.6, normalSign = -1) {
  const lines = [];
  const dx = zEnd - zStart;
  const dy = yEnd - yStart;
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * normalSign;
  const ny = (dx / len) * normalSign;

  for (let i = 0; i < toothCount; i++) {
    const tMid = (i + 0.5) / toothCount;
    const tNext = (i + 1) / toothCount;
    const tipX = zStart + dx * tMid + nx * toothDepth;
    const tipY = yStart + dy * tMid + ny * toothDepth;
    const valX = zStart + dx * tNext;
    const valY = yStart + dy * tNext;
    lines.push({ x: tipX, y: tipY });
    lines.push({ x: valX, y: valY });
  }
  return lines;
}

function finalizePart(spec) {
  const bbox = computePrimitivesBBox(spec.outer);
  return {
    ...spec,
    bbox,
  };
}

/**
 * Build all simplified parametric parts and nested sheets from params + kinematics.
 */
export function buildAllParts(params, kin) {
  const { layout, mechanics } = kin;
  const {
    heavyPlateThick,
    cheekPlateThick,
    jawPlateThick,
    overlayThick,
    slotClearance,
    laserKerf,
    includeTunicOverlay,
    includeReturnSpring,
    pivotPinDia,
    bushingOd,
    torsoWidth,
    torsoDepth,
    shoulderWidth,
    shoulderToWaist,
    armLength,
    baseWidth,
    baseDepth,
    includeNameplate,
    nameplateText,
    nameplateSubtitle,
    nameplateWidth,
    nameplateHeight,
    nameplateStyle,
    nameplateFont,
  } = params;

  const sheetDefs = getSheetDefs(params);
  const dogR = layout.dogboneRadius;
  const kerfHalf = laserKerf * 0.5;
  const tabFitHeavy = heavyPlateThick + slotClearance;
  const tabFitThin = cheekPlateThick + slotClearance;

  const {
    baseTopY,
    crotchY,
    waistY,
    shoulderY,
    neckPivotY,
    headTopY,
    hatTopY,
    pivotZ,
    palmGripFrontZ,
    palmGripBackZ,
    triggerOpenDz,
    triggerOpenDy,
    upperJawOffsetY,
    lowerRearOpenDy,
    lowerFrontOpenDy,
    faceBottomY,
    chinTopOpenDy,
    handleBarWidth,
  } = layout;

  const { rRear, rFront, deltaTheta } = mechanics;
  const jawRearZ = pivotZ + rRear;
  const jawFrontZ = pivotZ + rFront;
  const jawHole1Z = jawRearZ + 8;
  const jawHole2Z = jawFrontZ - 8;

  // =========================================================================
  // SHEET 1: Heavy Mild Steel (6 mm or 1/4") — 5 Parts
  // =========================================================================

  // 1. UPPER_SPINE (coords in world Z, Y)
  const upperJawSteelY = neckPivotY + upperJawOffsetY + 2.2;
  const upperSpineFrontZ = Math.max(24, jawFrontZ - 2);
  const upperSpineBackZ = -22;
  const upperSpinePts = [
    { x: upperSpineBackZ, y: neckPivotY + 22 },
    { x: pivotZ + 4, y: neckPivotY + 22 },
    { x: jawRearZ - 2, y: upperJawSteelY },
    { x: upperSpineFrontZ, y: upperJawSteelY },
    { x: upperSpineFrontZ, y: neckPivotY + 34 },
    { x: 22, y: neckPivotY + 38 },
    { x: 22, y: headTopY - 4 },
    { x: 18, y: hatTopY },
    { x: -18, y: hatTopY },
    { x: -20, y: headTopY },
    { x: upperSpineBackZ, y: neckPivotY + 46 },
  ];
  const upperSpineOuter = makeFilletedPolygonPrimitives(upperSpinePts, [4, 3, 2, 2, 3, 4, 4, 4, 4, 3, 4]);
  const upperSpinePilot = [
    makeDrillHole(jawHole1Z, upperJawSteelY + 9, 4.2, params, 'M4 Jaw'),
    makeDrillHole(jawHole2Z, upperJawSteelY + 9, 4.2, params, 'M4 Jaw'),
    makeDrillHole(pivotZ - 1, neckPivotY + 33, 6.0, params, 'Ø6 Pin'),
    makeDrillHole(pivotZ + 15, neckPivotY + 33, 6.0, params, 'Ø6 Pin'),
    makeDrillHole(14, neckPivotY + 54, 3.2, params, 'M3 Head'),
    makeDrillHole(14, hatTopY - 18, 3.2, params, 'M3 Head'),
  ];

  const upperSpinePart = finalizePart({
    id: 'UPPER_SPINE',
    name: 'Upper Spine & Jaw Mount',
    sheetId: 'steel_heavy',
    qty: 1,
    thickness: heavyPlateThick,
    plane: 'ZY',
    outer: upperSpineOuter,
    inner: [],
    pilot: upperSpinePilot,
    score: [],
    uvArt: null,
  });

  // 2. LOWER_SPINE_GRIP (coords in world Z, Y — half-lap interlock at Z=0 with LEGS_PELVIS_ARCH)
  const spineFrontZ = Math.min(20, torsoDepth * 0.5 - 6);
  const spineBackZ = -Math.min(18, torsoDepth * 0.5 - 6);
  const gripTopY = Math.min(shoulderY - 56, 224);
  const gripBotY = Math.max(baseTopY + 55, crotchY - 22);
  const halfLapW = tabFitHeavy;
  const halfLapDepth = 13;

  const lowerSpinePts = [
    { x: spineBackZ, y: crotchY },
    { x: -halfLapW * 0.5, y: crotchY },
    { x: -halfLapW * 0.5, y: crotchY + halfLapDepth },
    { x: halfLapW * 0.5, y: crotchY + halfLapDepth },
    { x: halfLapW * 0.5, y: crotchY },
    { x: spineFrontZ, y: crotchY },
    { x: spineFrontZ, y: shoulderY - 8 },
    { x: pivotZ + 4, y: neckPivotY - 12 },
    { x: pivotZ - 14, y: neckPivotY - 12 },
    { x: spineBackZ, y: shoulderY - 18 },
    { x: spineBackZ, y: gripTopY + 8 },
    { x: palmGripBackZ, y: gripTopY },
    { x: palmGripBackZ, y: gripBotY },
    { x: spineBackZ, y: gripBotY + 6 },
  ];
  const lowerSpineOuter = makeFilletedPolygonPrimitives(
    lowerSpinePts,
    [2, 0.5, 0.5, 0.5, 0.5, 3, 4, 4, 4, 4, 6, 6, 6, 5]
  );
  const lowerSpinePilot = [
    makeDrillHole(pivotZ - 8, shoulderY - 2, 6.0, params, 'Ø6 Pin'),
    makeDrillHole(pivotZ + 10, shoulderY - 4, 6.0, params, 'Ø6 Pin'),
    makeDrillHole(spineFrontZ - 5, waistY + 6, 3.2, params, 'M3 Tunic'),
    makeDrillHole(spineFrontZ - 5, shoulderY - 22, 3.2, params, 'M3 Tunic'),
  ];
  if (includeReturnSpring) {
    lowerSpinePilot.push(makeDrillHole(palmGripFrontZ + 3, gripTopY - 16, 3.5, params, 'Spring'));
  }

  const lowerSpinePart = finalizePart({
    id: 'LOWER_SPINE_GRIP',
    name: 'Lower Spine & Palm Grip',
    sheetId: 'steel_heavy',
    qty: 1,
    thickness: heavyPlateThick,
    plane: 'ZY',
    outer: lowerSpineOuter,
    inner: [],
    pilot: lowerSpinePilot,
    score: [],
    uvArt: null,
  });

  // 3. LEVER2_JAW_TRIGGER (local coords relative to pivot (0, 0) = (pivotZ, neckPivotY))
  const l2RearY = lowerRearOpenDy - 2.2;
  const l2FrontY = lowerFrontOpenDy - 2.2;
  const l2ChinY = l2FrontY - 24;
  const hardStopPinR = 3.0;
  const lugDz = 15;
  const lugTopY = 5.5;
  const trigAngle = Math.atan2(triggerOpenDy, triggerOpenDz);
  const trigDirZ = Math.cos(trigAngle);
  const trigDirY = Math.sin(trigAngle);
  const perpZ = -trigDirY;
  const perpY = trigDirZ;
  const trigEndZ = triggerOpenDz - trigDirZ * 26;
  const trigEndY = triggerOpenDy - trigDirY * 26;
  const trigStartZ = triggerOpenDz + trigDirZ * 48;
  const trigStartY = triggerOpenDy + trigDirY * 48;
  const hw = handleBarWidth * 0.5;

  const lever2Pts = [
    { x: 10, y: 12 },
    { x: lugDz + 3, y: lugTopY },
    { x: rRear - 1, y: l2RearY },
    { x: rFront + 2, y: l2FrontY },
    { x: rFront + 2, y: l2ChinY },
    { x: rRear + 4, y: l2ChinY - 4 },
    { x: -16, y: -18 },
    { x: trigStartZ + perpZ * hw, y: trigStartY + perpY * hw },
    { x: trigEndZ + perpZ * hw, y: trigEndY + perpY * hw },
    { x: trigEndZ - perpZ * hw, y: trigEndY - perpY * hw },
    { x: trigStartZ - perpZ * hw, y: trigStartY - perpY * hw },
    { x: -24, y: -6 },
    { x: -14, y: 12 },
  ];
  const lever2Outer = makeFilletedPolygonPrimitives(lever2Pts, [4, 2, 2, 2, 3, 4, 6, 4, 5, 5, 4, 6, 8]);
  const lever2Pilot = [
    makeDrillHole(0, 0, bushingOd, params, `Ø${bushingOd.toFixed(1)} Ream`),
    makeDrillHole(rRear + 8, l2RearY - 9, 4.2, params, 'M4 Jaw'),
    makeDrillHole(rFront - 8, l2FrontY - 10, 4.2, params, 'M4 Jaw'),
    makeDrillHole(rFront - 3, l2FrontY - 12, 3.2, params, 'M3 Chin'),
    makeDrillHole(rFront - 3, l2ChinY + 7, 3.2, params, 'M3 Chin'),
  ];
  if (includeReturnSpring) {
    lever2Pilot.push(
      makeDrillHole(triggerOpenDz + trigDirZ * 30, triggerOpenDy + trigDirY * 30, 3.5, params, 'Spring')
    );
  }

  const lever2Part = finalizePart({
    id: 'LEVER2_JAW_TRIGGER',
    name: 'Lever 2 (Lower Jaw & Rear Trigger)',
    sheetId: 'steel_heavy',
    qty: 1,
    thickness: heavyPlateThick,
    plane: 'ZY',
    outer: lever2Outer,
    inner: [],
    pilot: lever2Pilot,
    score: [],
    uvArt: null,
  });

  // 4. LEGS_PELVIS_ARCH (XY front plane at Z=0 — unifies 2 legs + pelvis plate into ONE part!)
  const legOffsetX = Math.max(20, Math.min(torsoWidth * 0.28, 28));
  const legColW = 22;
  const halfLegW = legColW * 0.5;
  const pelvisW = Math.max(torsoWidth - 6, legOffsetX * 2 + legColW + 6);
  const archTopY = crotchY + 26;

  const archPts = [
    { x: -legOffsetX - halfLegW, y: 0 },
    { x: -legOffsetX + halfLegW, y: 0 },
    { x: -legOffsetX + halfLegW, y: crotchY },
    { x: legOffsetX - halfLegW, y: crotchY },
    { x: legOffsetX - halfLegW, y: 0 },
    { x: legOffsetX + halfLegW, y: 0 },
    { x: legOffsetX + halfLegW, y: baseTopY },
    { x: legOffsetX + halfLegW + 2, y: baseTopY + 12 },
    { x: legOffsetX + halfLegW, y: crotchY },
    { x: pelvisW * 0.5, y: crotchY + 6 },
    { x: pelvisW * 0.5, y: archTopY },
    { x: halfLapW * 0.5, y: archTopY },
    { x: halfLapW * 0.5, y: archTopY - halfLapDepth },
    { x: -halfLapW * 0.5, y: archTopY - halfLapDepth },
    { x: -halfLapW * 0.5, y: archTopY },
    { x: -pelvisW * 0.5, y: archTopY },
    { x: -pelvisW * 0.5, y: crotchY + 6 },
    { x: -legOffsetX - halfLegW, y: crotchY },
    { x: -legOffsetX - halfLegW - 2, y: baseTopY + 12 },
    { x: -legOffsetX - halfLegW, y: baseTopY },
  ];
  const archOuter = makeFilletedPolygonPrimitives(
    archPts,
    [0.5, 0.5, 4, 4, 0.5, 0.5, 1, 3, 2, 4, 4, 0.5, 0.5, 0.5, 0.5, 4, 4, 2, 3, 1]
  );

  const legsPelvisArchPart = finalizePart({
    id: 'LEGS_PELVIS_ARCH',
    name: 'Monolithic Legs & Pelvis Arch',
    sheetId: 'steel_heavy',
    qty: 1,
    thickness: heavyPlateThick,
    plane: 'XY',
    outer: archOuter,
    inner: [],
    pilot: [],
    score: [],
    uvArt: null,
  });

  // 5. BASE_PLATE (XZ plane, Y = 0..baseTopY)
  const baseOuter = makeRoundedRectPrimitives(-baseWidth * 0.5, -baseDepth * 0.5, baseWidth, baseDepth, 12);
  const baseInner = [
    ...makeDogboneSlotPrimitives(-legOffsetX, 0, legColW + slotClearance, tabFitHeavy, dogR),
    ...makeDogboneSlotPrimitives(legOffsetX, 0, legColW + slotClearance, tabFitHeavy, dogR),
  ];
  const nameplateSpan = Math.min(nameplateWidth || 130, baseWidth - 16);
  const basePilot = includeNameplate
    ? [
        makeDrillHole(-nameplateSpan * 0.38, baseDepth * 0.5 - 12, 3.2, params, 'M3 Name'),
        makeDrillHole(nameplateSpan * 0.38, baseDepth * 0.5 - 12, 3.2, params, 'M3 Name'),
      ]
    : [];

  const basePart = finalizePart({
    id: 'BASE_PLATE',
    name: 'Base Plate (2-Slot Monolith)',
    sheetId: 'steel_heavy',
    qty: 1,
    thickness: heavyPlateThick,
    plane: 'XZ',
    outer: baseOuter,
    inner: baseInner,
    pilot: basePilot,
    score: [],
    uvArt: null,
  });

  // =========================================================================
  // SHEET 2: Thin Mild Steel (3 mm or 1/8") — 5 Pieces (3 Unique Parts)
  // =========================================================================

  // 6. CHEEK_PLATE (Qty 2, sandwich clevis side shrouds in world Z, Y)
  const lugRotAtClosed = {
    dz: lugDz * Math.cos(deltaTheta) - lugTopY * Math.sin(deltaTheta),
    dy: lugDz * Math.sin(deltaTheta) + lugTopY * Math.cos(deltaTheta),
  };
  const hardStopPinZ = pivotZ + lugRotAtClosed.dz - 1.5;
  const hardStopPinY = neckPivotY + lugRotAtClosed.dy + hardStopPinR;

  const cheekTabW = 14;
  const cheekPts = [
    { x: pivotZ - 20, y: shoulderY - cheekPlateThick },
    { x: pivotZ - 20 + cheekTabW, y: shoulderY - cheekPlateThick },
    { x: pivotZ - 20 + cheekTabW, y: shoulderY },
    { x: pivotZ + 22, y: shoulderY },
    { x: pivotZ + 22, y: neckPivotY + 42 },
    { x: pivotZ - 20, y: neckPivotY + 42 },
    { x: pivotZ - 26, y: neckPivotY + 12 },
    { x: pivotZ - 26, y: shoulderY },
    { x: pivotZ - 20, y: shoulderY },
  ];
  const cheekOuter = makeFilletedPolygonPrimitives(cheekPts, [1, 1, 2, 6, 8, 8, 6, 4, 1]);
  const cheekPilot = [
    makeDrillHole(pivotZ, neckPivotY, pivotPinDia, params, `Ø${pivotPinDia.toFixed(1)} Pivot`),
    makeDrillHole(hardStopPinZ, hardStopPinY, 6.0, params, 'Ø6 Stop'),
    makeDrillHole(pivotZ - 1, neckPivotY + 33, 6.0, params, 'Ø6 Pin'),
    makeDrillHole(pivotZ + 15, neckPivotY + 33, 6.0, params, 'Ø6 Pin'),
    makeDrillHole(pivotZ - 8, shoulderY + 10, 6.0, params, 'Ø6 Pin'),
    makeDrillHole(pivotZ + 10, shoulderY + 10, 6.0, params, 'Ø6 Pin'),
  ];

  const cheekPart = finalizePart({
    id: 'CHEEK_PLATE',
    name: 'Clevis Cheek Shroud Plate (x2)',
    sheetId: 'steel_thin',
    qty: 2,
    thickness: cheekPlateThick,
    plane: 'ZY',
    outer: cheekOuter,
    inner: [],
    pilot: cheekPilot,
    score: [],
    uvArt: null,
  });

  // 7. SHOULDER_YOKE (XZ plane — merges Shoulder Yoke + Torso Chest Contour!)
  const yokeD = Math.max(34, torsoDepth);
  const armEarD = 22;
  const halfTorsoW = torsoWidth * 0.5;
  const halfShoulderW = Math.max(halfTorsoW + 4, shoulderWidth * 0.5);
  const yokePts = [
    { x: -halfTorsoW, y: -yokeD * 0.5 },
    { x: halfTorsoW, y: -yokeD * 0.5 },
    { x: halfTorsoW, y: -armEarD * 0.5 },
    { x: halfShoulderW, y: -armEarD * 0.5 },
    { x: halfShoulderW, y: armEarD * 0.5 },
    { x: halfTorsoW, y: armEarD * 0.5 },
    { x: halfTorsoW, y: yokeD * 0.5 },
    { x: -halfTorsoW, y: yokeD * 0.5 },
    { x: -halfTorsoW, y: armEarD * 0.5 },
    { x: -halfShoulderW, y: armEarD * 0.5 },
    { x: -halfShoulderW, y: -armEarD * 0.5 },
    { x: -halfTorsoW, y: -armEarD * 0.5 },
  ];
  const yokeOuter = makeFilletedPolygonPrimitives(yokePts, [6, 6, 3, 6, 6, 3, 6, 6, 3, 6, 6, 3]);
  const yokeInner = [
    ...makeDogboneSlotPrimitives(0, 0, tabFitHeavy, 26, dogR),
    ...makeDogboneSlotPrimitives(-layout.cheekInnerX - cheekPlateThick * 0.5, pivotZ - 13, tabFitThin, cheekTabW + slotClearance, dogR),
    ...makeDogboneSlotPrimitives(layout.cheekInnerX + cheekPlateThick * 0.5, pivotZ - 13, tabFitThin, cheekTabW + slotClearance, dogR),
  ];
  const armMountX = halfShoulderW - 8;
  const yokePilot = [
    makeDrillHole(-armMountX, 0, 5.2, params, 'M5 Arm'),
    makeDrillHole(armMountX, 0, 5.2, params, 'M5 Arm'),
  ];

  const yokePart = finalizePart({
    id: 'SHOULDER_YOKE',
    name: 'Shoulder & Chest Yoke',
    sheetId: 'steel_thin',
    qty: 1,
    thickness: cheekPlateThick,
    plane: 'XZ',
    outer: yokeOuter,
    inner: yokeInner,
    pilot: yokePilot,
    score: [],
    uvArt: null,
  });

  // 8. ARM_BAR (Qty 2, removable bolted arms in world Z, Y)
  const armPts = [
    { x: -11, y: 10 },
    { x: 11, y: 10 },
    { x: 10, y: -armLength + 24 },
    { x: 12, y: -armLength + 10 },
    { x: 7, y: -armLength },
    { x: -6, y: -armLength },
    { x: -9, y: -armLength + 14 },
    { x: -11, y: -armLength + 30 },
  ];
  const armOuter = makeFilletedPolygonPrimitives(armPts, [9, 9, 4, 4, 5, 5, 4, 4]);
  const armPilot = [
    makeDrillHole(0, 0, 5.2, params, 'M5 Shoulder'),
  ];

  const armPart = finalizePart({
    id: 'ARM_BAR',
    name: 'Removable Arm Bar (x2)',
    sheetId: 'steel_thin',
    qty: 2,
    thickness: cheekPlateThick,
    plane: 'ZY',
    outer: armOuter,
    inner: [],
    pilot: armPilot,
    score: [],
    uvArt: null,
  });

  // =========================================================================
  // SHEET 3: 304 Stainless Steel Jaw Inserts (Qty 2 each, L & R)
  // =========================================================================

  // 9. JAW_INSERT_UPPER_SS304 (world Z, Y)
  const upperTeeth = buildSerratedJawTeethLines(
    jawRearZ,
    neckPivotY + upperJawOffsetY,
    jawFrontZ,
    neckPivotY + upperJawOffsetY,
    5,
    2.4,
    -1
  );
  const upperJawPts = [
    { x: jawRearZ - 2, y: neckPivotY + upperJawOffsetY + 18 },
    { x: jawFrontZ + 1, y: neckPivotY + upperJawOffsetY + 18 },
    { x: jawFrontZ, y: neckPivotY + upperJawOffsetY },
    ...upperTeeth.reverse(),
    { x: jawRearZ - 2, y: neckPivotY + upperJawOffsetY + 2 },
  ];
  const upperJawOuter = makeFilletedPolygonPrimitives(upperJawPts, 0);
  const upperJawPilot = [
    makeDrillHole(jawHole1Z, upperJawSteelY + 9, 4.2, params, 'M4'),
    makeDrillHole(jawHole2Z, upperJawSteelY + 9, 4.2, params, 'M4'),
  ];

  const upperJawPart = finalizePart({
    id: 'JAW_INSERT_UPPER_SS304',
    name: 'Upper Serrated Jaw (304 SS x2)',
    sheetId: 'ss304_jaw',
    qty: 2,
    thickness: jawPlateThick,
    plane: 'ZY',
    outer: upperJawOuter,
    inner: [],
    pilot: upperJawPilot,
    score: [],
    uvArt: null,
  });

  // 10. JAW_INSERT_LOWER_SS304 (local to Lever 2 pivot)
  const lowerTeeth = buildSerratedJawTeethLines(
    rRear,
    lowerRearOpenDy,
    rFront,
    lowerFrontOpenDy,
    5,
    2.4,
    1
  );
  const lowerJawPts = [
    { x: rRear - 1, y: lowerRearOpenDy },
    ...lowerTeeth,
    { x: rFront + 2, y: lowerFrontOpenDy - 18 },
    { x: rRear - 1, y: lowerRearOpenDy - 17 },
  ];
  const lowerJawOuter = makeFilletedPolygonPrimitives(lowerJawPts, 0);
  const lowerJawPilot = [
    makeDrillHole(rRear + 8, l2RearY - 9, 4.2, params, 'M4'),
    makeDrillHole(rFront - 8, l2FrontY - 10, 4.2, params, 'M4'),
  ];

  const lowerJawPart = finalizePart({
    id: 'JAW_INSERT_LOWER_SS304',
    name: 'Lower Serrated Jaw (304 SS x2)',
    sheetId: 'ss304_jaw',
    qty: 2,
    thickness: jawPlateThick,
    plane: 'ZY',
    outer: lowerJawOuter,
    inner: [],
    pilot: lowerJawPilot,
    score: [],
    uvArt: null,
  });

  // =========================================================================
  // SHEET 4: Unified 3 mm Printed Overlays (Acrylic OR Plywood) — 3–4 Parts
  // =========================================================================

  // 11. HEAD_FACE_OVERLAY (merges Face + Hat Front + Hat Crest into ONE sculpted piece)
  const faceW = Math.min(62, Math.max(48, torsoWidth * 0.72));
  const hatW = faceW + 8;
  const headFaceRawPts = [
    { x: -faceW * 0.44, y: faceBottomY },
    { x: -faceW * 0.16, y: faceBottomY + 4 },
    { x: 0, y: faceBottomY + 2 },
    { x: faceW * 0.16, y: faceBottomY + 4 },
    { x: faceW * 0.44, y: faceBottomY },
    { x: faceW * 0.48, y: headTopY - 4 },
    { x: hatW * 0.5, y: headTopY + 3 },
    { x: hatW * 0.46, y: hatTopY },
    { x: -hatW * 0.46, y: hatTopY },
    { x: -hatW * 0.5, y: headTopY + 3 },
    { x: -faceW * 0.48, y: headTopY - 4 },
  ];
  const headFaceOuter = buildOffsetFilletedPolygon(headFaceRawPts, [4, 2, 2, 2, 4, 3, 4, 5, 5, 4, 3], kerfHalf);
  const headFaceInner = [
    circlePrim(-faceW * 0.28, neckPivotY + 54, Math.max(0.4, 1.6 - kerfHalf)),
    circlePrim(faceW * 0.28, neckPivotY + 54, Math.max(0.4, 1.6 - kerfHalf)),
    circlePrim(-hatW * 0.3, hatTopY - 18, Math.max(0.4, 1.6 - kerfHalf)),
    circlePrim(hatW * 0.3, hatTopY - 18, Math.max(0.4, 1.6 - kerfHalf)),
  ];
  const headFaceScore = [
    linePrim(-faceW * 0.44, headTopY, faceW * 0.44, headTopY),
  ];

  const headFacePart = finalizePart({
    id: 'HEAD_FACE_OVERLAY',
    name: 'Unified Head, Face & Shako Hat',
    sheetId: 'overlay_3mm',
    qty: 1,
    thickness: overlayThick,
    plane: 'XY',
    outer: headFaceOuter,
    inner: headFaceInner,
    pilot: [],
    score: headFaceScore,
    uvArt: {
      kind: 'head_face',
      faceW,
      hatW,
      baseY: faceBottomY,
      headTopY,
      hatTopY,
    },
  });

  // 12. CHIN_OVERLAY (pivots with Lever 2)
  const chinW = Math.max(42, faceW - 8);
  const chinH = 28;
  const chinOuter = makeRoundedRectPrimitives(-chinW * 0.5 - kerfHalf, -chinH - kerfHalf, chinW + laserKerf, chinH + laserKerf, 6 + kerfHalf);
  const chinInner = [
    circlePrim(-chinW * 0.28, -9, Math.max(0.4, 1.6 - kerfHalf)),
    circlePrim(chinW * 0.28, -9, Math.max(0.4, 1.6 - kerfHalf)),
  ];
  const chinScore = [
    linePrim(-chinW * 0.24, -18, 0, -24),
    linePrim(0, -24, chinW * 0.24, -18),
  ];

  const chinPart = finalizePart({
    id: 'CHIN_OVERLAY',
    name: 'Moving Chin & Beard Plate',
    sheetId: 'overlay_3mm',
    qty: 1,
    thickness: overlayThick,
    plane: 'XY',
    outer: chinOuter,
    inner: chinInner,
    pilot: [],
    score: chinScore,
    uvArt: { kind: 'chin', width: chinW, height: chinH, baseY: -chinH },
  });

  // 13. BASE_NAMEPLATE_OVERLAY (Optional, configurable text/subtitle/size/style/font)
  const optionalOverlayParts = [];
  if (includeNameplate) {
    const plateW = nameplateSpan;
    const plateH = nameplateHeight || 26;
    const plateOuter = makeRoundedRectPrimitives(
      -plateW * 0.5 - kerfHalf,
      -plateH * 0.5 - kerfHalf,
      plateW + laserKerf,
      plateH + laserKerf,
      4 + kerfHalf
    );
    const plateInner = [
      circlePrim(-plateW * 0.38, 0, Math.max(0.4, 1.6 - kerfHalf)),
      circlePrim(plateW * 0.38, 0, Math.max(0.4, 1.6 - kerfHalf)),
    ];

    optionalOverlayParts.push(
      finalizePart({
        id: 'BASE_NAMEPLATE_OVERLAY',
        name: 'Base Nameplate',
        sheetId: 'overlay_3mm',
        qty: 1,
        thickness: overlayThick,
        plane: 'XY',
        outer: plateOuter,
        inner: plateInner,
        pilot: [],
        score: [...makeRoundedRectPrimitives(-plateW * 0.45, -plateH * 0.38, plateW * 0.9, plateH * 0.76, 2)],
        uvArt: {
          kind: 'nameplate',
          width: plateW,
          height: plateH,
          baseY: -plateH * 0.5,
          text: nameplateText,
          subtitle: nameplateSubtitle,
          style: nameplateStyle,
          font: nameplateFont,
        },
      })
    );
  }

  // 14. TUNIC_BELT_OVERLAY (Optional — uncheck when using fabric 18" doll jacket)
  if (includeTunicOverlay) {
    const tunicW = torsoWidth - 6;
    const tunicH = Math.max(68, shoulderToWaist - 4);
    const tunicOuter = makeRoundedRectPrimitives(-tunicW * 0.5 - kerfHalf, -tunicH * 0.5 - kerfHalf, tunicW + laserKerf, tunicH + laserKerf, 8 + kerfHalf);
    const tunicInner = [
      circlePrim(-tunicW * 0.32, tunicH * 0.36, Math.max(0.4, 1.6 - kerfHalf)),
      circlePrim(tunicW * 0.32, tunicH * 0.36, Math.max(0.4, 1.6 - kerfHalf)),
      circlePrim(-tunicW * 0.32, -tunicH * 0.36, Math.max(0.4, 1.6 - kerfHalf)),
      circlePrim(tunicW * 0.32, -tunicH * 0.36, Math.max(0.4, 1.6 - kerfHalf)),
    ];
    const beltY = -tunicH * 0.32;
    const tunicScore = [
      linePrim(-tunicW * 0.46, beltY + 10, tunicW * 0.46, beltY + 10),
      linePrim(-tunicW * 0.46, beltY - 10, tunicW * 0.46, beltY - 10),
      ...makeRoundedRectPrimitives(-16, beltY - 9, 32, 18, 2),
    ];

    optionalOverlayParts.push(
      finalizePart({
        id: 'TUNIC_BELT_OVERLAY',
        name: 'Unified Chest Tunic & Belt Buckle',
        sheetId: 'overlay_3mm',
        qty: 1,
        thickness: overlayThick,
        plane: 'XY',
        outer: tunicOuter,
        inner: tunicInner,
        pilot: [],
        score: tunicScore,
        uvArt: { kind: 'tunic_belt', width: tunicW, height: tunicH, baseY: -tunicH * 0.5 },
      })
    );
  }

  const allParts = [
    upperSpinePart,
    lowerSpinePart,
    lever2Part,
    legsPelvisArchPart,
    basePart,
    cheekPart,
    yokePart,
    armPart,
    upperJawPart,
    lowerJawPart,
    headFacePart,
    chinPart,
    ...optionalOverlayParts,
  ];

  const sheets = {};
  for (const def of sheetDefs) {
    const sheetParts = allParts.filter((p) => p.sheetId === def.id);
    const isLaser = def.process !== 'plasma';
    const margin = isLaser ? 22 : 16;
    const nesting = nestPartsOnSheet(sheetParts, {
      margin,
      spacing: isLaser ? 12 : 12,
      maxWidth: def.id === 'steel_heavy' ? 640 : 540,
    });
    sheets[def.id] = {
      ...def,
      thickness: params[def.thicknessKey],
      metalPreset: METAL_PRESETS[params.metalStandard] || METAL_PRESETS.metric,
      parts: sheetParts,
      nesting,
    };
  }

  return {
    parts: allParts,
    byId: Object.fromEntries(allParts.map((p) => [p.id, p])),
    sheets,
    meta: {
      legOffsetX,
      armMountX,
      hardStopPinZ,
      hardStopPinY,
      upperJawSteelY,
      chinTopOpenDy,
      jawRearZ,
      jawFrontZ,
      palmGripFrontZ,
      palmGripBackZ,
      gripTopY,
      gripBotY,
      faceBottomY,
    },
  };
}
