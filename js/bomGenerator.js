/**
 * Shop Packet, Stock Cut List, Hardware BOM, and Simplified Weld Sequence.
 */

import { METAL_PRESETS } from './params.js';

export function generateShopPacket(params, kin, partsData) {
  const { sheets, parts } = partsData;
  const { layout, mechanics } = kin;
  const isImp = params.metalStandard === 'imperial';
  const preset = METAL_PRESETS[params.metalStandard] || METAL_PRESETS.metric;

  const stockSheets = Object.values(sheets)
    .filter((s) => s.parts.length > 0)
    .map((s) => ({
      id: s.id,
      name: s.name,
      material: s.material,
      thicknessMm: s.thickness,
      sheetSizeMm: `${s.nesting.sheetWidth} x ${s.nesting.sheetHeight} mm`,
      partCount: s.nesting.placements.length,
      process: s.process === 'plasma' ? 'CNC Plasma' : 'Laser + UV / PS',
    }));

  const cutList = parts.map((p) => ({
    id: p.id,
    name: p.name,
    material: sheets[p.sheetId]?.material || p.sheetId,
    thicknessMm: p.thickness,
    qty: p.qty,
    sizeMm: `${p.bbox.width.toFixed(1)} x ${p.bbox.height.toFixed(1)} mm`,
    holes: (p.pilot.length || 0) + (p.inner.length || 0),
  }));

  const m3OverlayCount =
    6 + (params.includeTunicOverlay ? 4 : 0) + (params.includeNameplate ? 2 : 0);
  const pivotSpec = isImp
    ? `3/8" (${params.pivotPinDia.toFixed(2)} mm) Shoulder Bolt x ${(layout.cheekOuterX * 2 + 12).toFixed(0)} mm`
    : `Ø${params.pivotPinDia.toFixed(1)} mm Shoulder Bolt x ${(layout.cheekOuterX * 2 + 12).toFixed(0)} mm`;
  const bushingSpec = isImp
    ? `1/2" OD x 3/8" ID Bronze Sleeve (${params.bushingOd.toFixed(2)}/${params.pivotPinDia.toFixed(2)} mm)`
    : `Ø${params.bushingOd.toFixed(1)} mm OD x Ø${params.pivotPinDia.toFixed(1)} mm ID Bronze Sleeve`;

  const hardwareBom = [
    {
      item: `Clevis Pivot Bolt (${pivotSpec})`,
      qty: 1,
      spec: 'Alloy steel 12.9 grade shoulder screw + Nyloc nut (or clevis pin + e-clips)',
    },
    {
      item: `Flanged Bronze Sleeve Bushing (${bushingSpec})`,
      qty: 1,
      spec: 'SAE 841 oil-impregnated bronze, reamed press-fit into Lever 2 pivot bore',
    },
    {
      item: `Stainless Shim Washers (${params.pivotPinDia.toFixed(1)} mm ID x 0.3 mm)`,
      qty: 4,
      spec: '2 per side between Lever 2 and cheek shrouds to prevent galling',
    },
    {
      item: `Hard-Stop & Clevis Alignment Dowel Pins (Ø6.0 mm x ${(layout.cheekOuterX * 2).toFixed(1)} mm)`,
      qty: 5,
      spec: '4x clevis weld alignment dowels + 1x mechanical jaw hard-stop cross-pin',
    },
    {
      item: '304 Stainless Jaw Fasteners (M4 x 16 mm SHCS + Locknuts)',
      qty: 4,
      spec: '2x Upper Jaw sandwich bolts, 2x Lower Jaw sandwich bolts (replaceable jaws)',
    },
    {
      item: 'Removable Shoulder Bolts for Arms (M5 x 14 mm + Locknut)',
      qty: 2,
      spec: 'Allows 18" doll jacket sleeves to slide over arms before bolting',
    },
    {
      item: 'Overlay Stand-Offs & Screws (M3 x 10 mm Button Head + 4 mm Standoffs)',
      qty: m3OverlayCount,
      spec: `Fastens unified 3 mm ${params.overlayMaterial} panels cleanly without glue`,
    },
  ];

  if (params.includeReturnSpring) {
    hardwareBom.push({
      item: 'Extension Return Spring (302 SS, ~45 mm free length, 0.8 mm wire)',
      qty: 1,
      spec: 'Hooks between Lower Spine Grip and Lever 2 trigger inside rear handle gap',
    });
  }

  const weldSequence = [
    `Deburr & Drill/Ream: Ream Lever 2 pivot bore to ${params.bushingOd.toFixed(2)} mm; drill/tap DRILL_PILOT marks (M3, M4, M5, Ø6 dowel/stop, ${preset.pivotLabel} pivot).`,
    `Dry-Fit Closed-Loop Cassette: Insert 4x Ø6 alignment pins and ${preset.pivotLabel} dummy pivot pin through Cheek Plates, Upper Spine, and Lower Spine. Verify Lever 2 swings freely and hits the Ø6 hard-stop pin at ${mechanics.minJawGap.toFixed(1)} mm min jaw gap.`,
    'Tack & Plug-Weld Clevis: Remove Lever 2, clamp Upper Spine + Lower Spine + Cheek Plates flat, plug-weld the 4x Ø6 alignment holes and stitch-weld cheek-to-spine perimeter (alternating sides).',
    'Interlock Lower Chassis (Only 3 Joints!): Slide Lower Spine half-lap notch down onto the monolithic Legs & Pelvis Arch at 90°, drop the 2 arch leg tabs into Base Plate dogbone slots, and seat Shoulder Yoke onto the top Spine + Cheek tabs. Square & tack-weld.',
    'Final Weld & Finish: Complete structural stitch welds on Base, Arch half-lap, and Yoke. Grind smooth and coat mild steel (powder coat or matte enamel).',
    `Final Assembly & Printed Overlays: Press bronze bushing into Lever 2, install shim washers + pivot bolt, bolt on 304 SS serrated jaws (M4), attach unified 3 mm ${params.overlayMaterial} graphics (M3), dress in 18" doll clothes, and bolt on removable arms last.`,
  ];

  return {
    summary: {
      metalStandard: preset.label,
      overlayMaterial: params.overlayMaterial === 'plywood' ? '3 mm Baltic Birch (Direct-UV)' : '3 mm Clear Acrylic (Reverse-UV)',
      soldierHeightMm: params.soldierHeight,
      theoreticalMA: `${mechanics.maTheoretical.toFixed(2)}:1`,
      effectiveMA: `${mechanics.maEffective.toFixed(2)}:1`,
      handForce: `${mechanics.handForceN.toFixed(1)} N (${mechanics.handForceLbf.toFixed(1)} lbf)`,
      torsoPerimeterMm: `${mechanics.effectiveTorsoPerimeter.toFixed(1)} mm (limit 285 mm)`,
    },
    stockSheets,
    cutList,
    hardwareBom,
    weldSequence,
  };
}

export function renderShopPacketHtml(packet) {
  const sheetRows = packet.stockSheets
    .map(
      (s) => `<tr>
        <td><strong>${s.name}</strong></td>
        <td>${s.material}</td>
        <td>${s.thicknessMm.toFixed(2)} mm</td>
        <td>${s.sheetSizeMm}</td>
        <td>${s.partCount}</td>
        <td>${s.process}</td>
      </tr>`
    )
    .join('');

  const cutRows = packet.cutList
    .map(
      (c) => `<tr>
        <td><code>${c.id}</code></td>
        <td>${c.name}</td>
        <td>${c.material}</td>
        <td>${c.thicknessMm.toFixed(2)} mm</td>
        <td>${c.qty}</td>
        <td>${c.sizeMm}</td>
        <td>${c.holes}</td>
      </tr>`
    )
    .join('');

  const bomRows = packet.hardwareBom
    .map(
      (b) => `<tr>
        <td><strong>${b.item}</strong></td>
        <td>${b.qty}</td>
        <td>${b.spec}</td>
      </tr>`
    )
    .join('');

  const weldItems = packet.weldSequence.map((step) => `<li>${step}</li>`).join('');

  return `
    <div class="packet-grid">
      <section class="packet-card">
        <h3>Stock Sheet Requirements (${packet.summary.metalStandard})</h3>
        <table class="packet-table">
          <thead><tr><th>Sheet</th><th>Material</th><th>Thick</th><th>Nested Size</th><th>Parts</th><th>Process</th></tr></thead>
          <tbody>${sheetRows}</tbody>
        </table>
      </section>

      <section class="packet-card">
        <h3>Hardware &amp; Fastener BOM</h3>
        <table class="packet-table">
          <thead><tr><th>Hardware Item</th><th>Qty</th><th>Specification &amp; Role</th></tr></thead>
          <tbody>${bomRows}</tbody>
        </table>
      </section>

      <section class="packet-card packet-wide">
        <h3>Simplified Parametric Part Cut List (${packet.cutList.length} Unique Parts)</h3>
        <table class="packet-table">
          <thead><tr><th>Part ID</th><th>Description</th><th>Material</th><th>Thick</th><th>Qty</th><th>Bounding Box</th><th>Holes/Slots</th></tr></thead>
          <tbody>${cutRows}</tbody>
        </table>
      </section>

      <section class="packet-card packet-wide">
        <h3>Fabrication, Weld Sequence &amp; Child-Safety Assembly</h3>
        <ol class="weld-list">${weldItems}</ol>
      </section>
    </div>
  `;
}
