import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_PARAMS,
  applyMetalStandardPreset,
  applyOverlayMaterialPreset,
  sanitizeParams,
  serializeConfig,
  deserializeConfig,
} from '../js/params.js';
import { computeKinematics, evaluateSqueezeState } from '../js/kinematics.js';
import { buildAllParts } from '../js/parts.js';
import { getPrimitiveEndpoints } from '../js/geometry2d.js';
import { exportSheetToDxf, exportMultiSheetsToDxf } from '../js/dxfWriter.js';
import { exportSheetToSvg } from '../js/svgPngExporter.js';
import { generateShopPacket } from '../js/bomGenerator.js';

test('Both Metric (3+6 mm) and Imperial (1/8"+1/4") presets pass all 6 validation checks', () => {
  for (const std of ['metric', 'imperial']) {
    const p = applyMetalStandardPreset(DEFAULT_PARAMS, std);
    const kin = computeKinematics(p);
    assert.equal(kin.checks.length, 6);
    for (const check of kin.checks) {
      assert.equal(
        check.status,
        'ok',
        `Expected ${std} check "${check.id}" to be ok, got ${check.status}: ${check.note}`
      );
    }
  }

  const imp = applyMetalStandardPreset(DEFAULT_PARAMS, 'imperial');
  assert.equal(imp.heavyPlateThick, 6.35);
  assert.equal(imp.cheekPlateThick, 3.175);
  assert.equal(imp.jawPlateThick, 3.175);
  assert.equal(imp.pivotPinDia, 9.525);
  assert.equal(imp.bushingOd, 12.7);
});

test('Overlay material toggle switches Acrylic vs Plywood & reverse-UV mirror defaults cleanly', () => {
  assert.equal(DEFAULT_PARAMS.overlayMaterial, 'plywood');
  assert.equal(DEFAULT_PARAMS.reverseUvMirror, false);

  const acrylic = applyOverlayMaterialPreset(DEFAULT_PARAMS, 'acrylic');
  assert.equal(acrylic.overlayMaterial, 'acrylic');
  assert.equal(acrylic.reverseUvMirror, true);

  const plywood = applyOverlayMaterialPreset(DEFAULT_PARAMS, 'plywood');
  assert.equal(plywood.overlayMaterial, 'plywood');
  assert.equal(plywood.reverseUvMirror, false);

  const partsPlywood = buildAllParts(plywood, computeKinematics(plywood));
  assert.match(partsPlywood.sheets.overlay_3mm.name, /Baltic Birch/);
  assert.equal(partsPlywood.sheets.overlay_3mm.parts.length, 4);
});

test('Simplified architecture uses 4 sheets and 14 unique parts (13 without tunic)', () => {
  const kin = computeKinematics(DEFAULT_PARAMS);
  const partsWithTunic = buildAllParts(DEFAULT_PARAMS, kin);
  assert.equal(Object.keys(partsWithTunic.sheets).length, 4);
  assert.equal(partsWithTunic.parts.length, 14);
  assert.ok(partsWithTunic.byId.LEGS_PELVIS_ARCH);
  assert.ok(partsWithTunic.byId.HEAD_FACE_OVERLAY);
  assert.ok(partsWithTunic.byId.TUNIC_BELT_OVERLAY);

  const noTunicParams = { ...DEFAULT_PARAMS, includeTunicOverlay: false };
  const partsNoTunic = buildAllParts(noTunicParams, computeKinematics(noTunicParams));
  assert.equal(partsNoTunic.parts.length, 13);
  assert.equal(partsNoTunic.sheets.overlay_3mm.parts.length, 3);
});

test('Out-of-spec mutations trigger red fail flags reliably', () => {
  const pinchKin = computeKinematics({ ...DEFAULT_PARAMS, jawStrokeMid: 15.5, gapRearOpen: 14.0 });
  assert.equal(pinchKin.checks.find((c) => c.id === 'jaw').status, 'fail');

  const fatTorsoKin = computeKinematics({ ...DEFAULT_PARAMS, torsoWidth: 112 });
  assert.equal(fatTorsoKin.checks.find((c) => c.id === 'torso').status, 'fail');

  const wideGripKin = computeKinematics({ ...DEFAULT_PARAMS, handleArmLength: 205, handleSpanClosed: 50 });
  assert.equal(wideGripKin.checks.find((c) => c.id === 'span').status, 'fail');

  const narrowGripKin = computeKinematics({ ...DEFAULT_PARAMS, handleSpanClosed: 30 });
  assert.equal(narrowGripKin.checks.find((c) => c.id === 'span').status, 'fail');

  const collisionKin = computeKinematics({ ...DEFAULT_PARAMS, gapFrontOpen: 28, jawStrokeMid: 16 });
  assert.equal(collisionKin.checks.find((c) => c.id === 'overlay').status, 'fail');
});

test('Squeeze state evaluation monotonically closes jaw & handle span', () => {
  const kin = computeKinematics(DEFAULT_PARAMS);
  const open = evaluateSqueezeState(kin, 0);
  const mid = evaluateSqueezeState(kin, 0.5);
  const closed = evaluateSqueezeState(kin, 1);

  assert.ok(open.gapFront > mid.gapFront && mid.gapFront > closed.gapFront);
  assert.ok(open.gapRear > mid.gapRear && mid.gapRear > closed.gapRear);
  assert.ok(open.handleSpan > mid.handleSpan && mid.handleSpan > closed.handleSpan);
});

test('All simplified 2D part outer contours are watertight closed loops', () => {
  for (const std of ['metric', 'imperial']) {
    const p = applyMetalStandardPreset(DEFAULT_PARAMS, std);
    const kin = computeKinematics(p);
    const partsData = buildAllParts(p, kin);

    for (const part of partsData.parts) {
      assert.ok(part.outer.length >= 4, `${part.id} should have >= 4 outer primitives`);
      for (let i = 0; i < part.outer.length; i++) {
        const curr = getPrimitiveEndpoints(part.outer[i]);
        const next = getPrimitiveEndpoints(part.outer[(i + 1) % part.outer.length]);
        assert.ok(curr && next);
        const gap = Math.hypot(next.x1 - curr.x2, next.y1 - curr.y2);
        assert.ok(gap < 0.05, `${std} ${part.id} outer loop gap ${gap} mm at segment ${i}`);
      }
    }
  }
});

test('ASCII DXF R12 writer emits valid AC1009, mm units, required layers, and zero forbidden entities', () => {
  const kin = computeKinematics(DEFAULT_PARAMS);
  const partsData = buildAllParts(DEFAULT_PARAMS, kin);
  const dxf = exportMultiSheetsToDxf(
    [partsData.sheets.steel_heavy, partsData.sheets.steel_thin, partsData.sheets.ss304_jaw],
    DEFAULT_PARAMS
  );

  assert.match(dxf, /\$ACADVER\r\n1\r\nAC1009/);
  assert.match(dxf, /\$INSUNITS\r\n70\r\n4/);
  assert.match(dxf, /\$MEASUREMENT\r\n70\r\n1/);
  assert.match(dxf, /\r\nCUT_OUTER\r\n/);
  assert.match(dxf, /\r\nCUT_INNER\r\n/);
  assert.match(dxf, /\r\nDRILL_PILOT\r\n/);
  assert.equal(/\r\nSPLINE\r\n/.test(dxf), false);
  assert.equal(/\r\nELLIPSE\r\n/.test(dxf), false);
  assert.equal(/\r\nHATCH\r\n/.test(dxf), false);

  const singleDxf = exportSheetToDxf(partsData.sheets.steel_heavy, DEFAULT_PARAMS);
  assert.match(singleDxf, /0\r\nEOF\r\n$/);
});

test('SVG exporter creates separated print-artwork + cut-outline layers, fiducials, mirror, and kerf offset', () => {
  const paramsMirrored = { ...DEFAULT_PARAMS, laserKerf: 0.2, reverseUvMirror: true };
  const partsMirrored = buildAllParts(paramsMirrored, computeKinematics(paramsMirrored));
  const svgMirrored = exportSheetToSvg(partsMirrored.sheets.overlay_3mm, paramsMirrored);

  const sheetW = partsMirrored.sheets.overlay_3mm.nesting.sheetWidth;
  const sheetH = partsMirrored.sheets.overlay_3mm.nesting.sheetHeight;
  assert.ok(svgMirrored.includes(`width="${sheetW}mm" height="${sheetH}mm" viewBox="0 0 ${sheetW} ${sheetH}"`));
  assert.ok(svgMirrored.includes('id="print-artwork"'));
  assert.ok(svgMirrored.includes('id="cut-outline"'));
  assert.ok(svgMirrored.includes('id="fiducials"'));
  assert.ok(svgMirrored.includes('50.0 mm CAL'));
  assert.ok(svgMirrored.includes('id="mirror-sheet-transform"'));

  const paramsFront = { ...DEFAULT_PARAMS, laserKerf: 0.0, reverseUvMirror: false };
  const partsFront = buildAllParts(paramsFront, computeKinematics(paramsFront));
  const svgFront = exportSheetToSvg(partsFront.sheets.overlay_3mm, paramsFront, { viewMode: 'artwork' });
  assert.equal(svgFront.includes('id="mirror-sheet-transform"'), false);
  assert.ok(svgFront.includes('id="cut-outline" display="none"'));

  // Kerf check on CHIN_OVERLAY
  const chinWithKerf = partsMirrored.byId.CHIN_OVERLAY;
  const chinNoKerf = partsFront.byId.CHIN_OVERLAY;
  assert.ok(Math.abs((chinWithKerf.bbox.width - chinNoKerf.bbox.width) - 0.2) < 1e-4);
  assert.ok(Math.abs((chinNoKerf.inner[0].r - chinWithKerf.inner[0].r) - 0.1) < 1e-4);
});

test('JSON config round-trip, legacy migration, and BOM generation', () => {
  const custom = {
    ...applyMetalStandardPreset(DEFAULT_PARAMS, 'imperial'),
    ...applyOverlayMaterialPreset(DEFAULT_PARAMS, 'plywood'),
    metalStandard: 'imperial',
    heavyPlateThick: 6.35,
    cheekPlateThick: 3.175,
    jawPlateThick: 3.175,
    pivotPinDia: 9.525,
    bushingOd: 12.7,
    soldierHeight: 510,
    includeTunicOverlay: false,
    nameplateText: 'CLARA 2026',
  };
  const json = serializeConfig(custom);
  const loaded = deserializeConfig(json);
  assert.deepEqual(loaded, custom);

  // Legacy enableWoodOverlays maps to includeTunicOverlay
  const legacy = sanitizeParams({ enableWoodOverlays: false });
  assert.equal(legacy.includeTunicOverlay, false);

  const packet = generateShopPacket(
    custom,
    computeKinematics(custom),
    buildAllParts(custom, computeKinematics(custom))
  );
  assert.equal(packet.stockSheets.length, 4);
  assert.match(packet.summary.metalStandard, /Imperial/);
});

test('Configurable Base Name / Message Plate defaults to "Reya\'s Nutcracker" and toggles cleanly', () => {
  assert.equal(DEFAULT_PARAMS.nameplateText, "Reya's Nutcracker");
  assert.equal(DEFAULT_PARAMS.includeNameplate, true);

  const kinDefault = computeKinematics(DEFAULT_PARAMS);
  const partsDefault = buildAllParts(DEFAULT_PARAMS, kinDefault);
  const svgDefault = exportSheetToSvg(partsDefault.sheets.overlay_3mm, DEFAULT_PARAMS);
  assert.ok(svgDefault.includes('Reya&#39;s Nutcracker'), 'SVG must preserve mixed case and escape apostrophe');

  // Custom subtitle, size, style, and font
  const customPlate = sanitizeParams({
    ...DEFAULT_PARAMS,
    nameplateText: "Auntie & Uncle's Gift",
    nameplateSubtitle: 'Christmas 2026',
    nameplateWidth: 144,
    nameplateHeight: 34,
    nameplateStyle: 'crimson_gold',
    nameplateFont: 'script',
  });
  const partsCustom = buildAllParts(customPlate, computeKinematics(customPlate));
  const np = partsCustom.byId.BASE_NAMEPLATE_OVERLAY;
  assert.ok(Math.abs(np.bbox.width - (144 + customPlate.laserKerf)) < 1e-4);
  assert.ok(Math.abs(np.bbox.height - (34 + customPlate.laserKerf)) < 1e-4);
  const svgCustom = exportSheetToSvg(partsCustom.sheets.overlay_3mm, customPlate);
  assert.ok(svgCustom.includes('Auntie &amp; Uncle&#39;s Gift'));
  assert.ok(svgCustom.includes('Christmas 2026'));
  assert.ok(svgCustom.includes('fill="#7f1d1d"'));

  // Disabling nameplate removes BASE_NAMEPLATE_OVERLAY, removes base M3 holes, and updates BOM M3 count
  const noPlate = { ...DEFAULT_PARAMS, includeNameplate: false };
  const partsNoPlate = buildAllParts(noPlate, computeKinematics(noPlate));
  assert.equal(partsNoPlate.byId.BASE_NAMEPLATE_OVERLAY, undefined);
  assert.equal(partsNoPlate.byId.BASE_PLATE.pilot.length, 0);
  const bomNoPlate = generateShopPacket(noPlate, computeKinematics(noPlate), partsNoPlate);
  const m3Row = bomNoPlate.hardwareBom.find((b) => b.item.includes('M3'));
  assert.equal(m3Row.qty, 10);
});
