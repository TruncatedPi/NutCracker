/**
 * Parametric schema, defaults, clamping, design toggles, and JSON serialization
 * for the Soldier Nutcracker CAD & Fabrication Exporter (internal geometry in metric mm).
 */

export const METAL_PRESETS = {
  metric: {
    label: 'Metric (3 mm + 6 mm)',
    heavyPlateThick: 6.0,
    cheekPlateThick: 3.0,
    jawPlateThick: 3.0,
    pivotPinDia: 8.0,
    bushingOd: 12.0,
    heavyLabel: '6.0 mm',
    thinLabel: '3.0 mm',
    pivotLabel: 'Ø8.0 mm',
  },
  imperial: {
    label: 'Imperial (1/8" + 1/4")',
    heavyPlateThick: 6.35,   // 1/4"
    cheekPlateThick: 3.175,  // 1/8"
    jawPlateThick: 3.175,    // 1/8"
    pivotPinDia: 9.525,      // 3/8"
    bushingOd: 12.7,         // 1/2"
    heavyLabel: '1/4" (6.35 mm)',
    thinLabel: '1/8" (3.18 mm)',
    pivotLabel: '3/8" (9.53 mm)',
  },
};

export const DEFAULT_PARAMS = {
  // 1. Mechanism & Leverage
  handleArmLength: 165,      // mm, pivot center to grip center
  jawRearRadius: 20,         // mm, pivot center to rear of jaw cavity
  jawLength: 34,             // mm, active serrated jaw length (front = rear + length)
  gapFrontOpen: 40.0,        // mm, front jaw opening (walnuts)
  gapRearOpen: 16.2,         // mm, rear jaw opening (hazelnuts/almonds)
  jawStrokeMid: 10.5,        // mm, vertical travel at jaw midpoint
  handleSpanClosed: 40.0,    // mm, outer-to-outer rear handle span when closed
  pivotPinDia: 8.0,          // mm, clevis shoulder bolt / pin diameter
  bushingOd: 12.0,           // mm, bronze sleeve bushing OD in Lever 2
  pivotLossPct: 15,          // %, pivot & bushing friction loss
  walnutCrackForceN: 250,    // N, target cracking load for walnut
  includeReturnSpring: true, // bool, include spring anchor holes & 3D helical spring

  // 2. Steel Stock & Plasma Tolerances
  metalStandard: 'metric',   // 'metric' (3+6 mm) | 'imperial' (1/8"+1/4")
  heavyPlateThick: 6.0,      // mm, 6 mm or 1/4" mild steel
  cheekPlateThick: 3.0,      // mm, 3 mm or 1/8" mild steel
  jawPlateThick: 3.0,        // mm, 3 mm or 1/8" 304 stainless steel serrated jaw plates
  plasmaKerf: 1.5,           // mm, CNC plasma kerf width (drives dogbone corner relief)
  slotClearance: 0.4,        // mm, tab-and-slot slip fit clearance
  pilotMarkDia: 2.0,         // mm, DRILL_PILOT circle diameter in DXF
  exportPilotAsMark: true,   // bool, export DRILL_PILOT as small pilot marks vs full drill size

  // 3. Soldier & Doll Proportions (18-inch doll scale default = 457 mm)
  soldierHeight: 457,        // mm, overall height including shako hat
  torsoWidth: 82,            // mm, chest width across steel yoke/tunic
  torsoDepth: 48,            // mm, chest front-to-back depth
  shoulderWidth: 110,        // mm, outer shoulder-to-shoulder width
  shoulderToWaist: 120,      // mm, vertical torso span
  armLength: 130,            // mm, shoulder pivot to wrist tip
  inseam: 135,               // mm, base top to crotch/pelvis underside
  baseWidth: 170,            // mm, base plate width
  baseDepth: 140,            // mm, base plate depth

  // 4. 3 mm Printed Overlays & Laser / Photoshop Export
  overlayMaterial: 'plywood', // 'acrylic' | 'plywood' (visual & UV mirror default)
  overlayThick: 3.0,          // mm, laser-cut clear acrylic or Baltic birch thickness
  includeTunicOverlay: true,  // bool, uncheck when dressing in fabric 18" doll clothes
  laserKerf: 0.15,            // mm, laser kerf compensation (+kerf/2 outer, -kerf/2 inner)
  reverseUvMirror: false,     // bool, horizontally mirror print/cut sheets for reverse-acrylic UV
  printBleedMm: 1.5,          // mm, full-color bleed outside cutline on Photoshop artwork layer
  uvPrintDpi: 360,            // 360 or 720 DPI Photoshop / UV flatbed PNG export

  // 5. Configurable Base Name / Message Plate
  includeNameplate: true,
  nameplateText: "Reya's Nutcracker",
  nameplateSubtitle: '',
  nameplateWidth: 130,        // mm, nameplate width (clamped to baseWidth - 16)
  nameplateHeight: 26,        // mm, nameplate height
  nameplateStyle: 'navy_gold', // 'navy_gold' | 'crimson_gold' | 'forest_gold' | 'wood_dark'
  nameplateFont: 'serif',     // 'serif' | 'sans' | 'script'
};

export const PARAM_GROUPS = [
  {
    id: 'nameplate',
    title: 'Base Name / Message Plate',
    collapsed: false,
    fields: [
      { key: 'includeNameplate', label: 'Include Base Nameplate', type: 'checkbox' },
      { key: 'nameplateText', label: 'Name / Title', type: 'text', maxLength: 42, placeholder: "Reya's Nutcracker" },
      { key: 'nameplateSubtitle', label: 'Message / Subtitle (Optional)', type: 'text', maxLength: 48, placeholder: 'e.g. Christmas 2026' },
      { key: 'nameplateWidth', label: 'Nameplate Width', unit: 'mm', type: 'range', min: 70, max: 190, step: 2 },
      { key: 'nameplateHeight', label: 'Nameplate Height', unit: 'mm', type: 'range', min: 18, max: 44, step: 1 },
      {
        key: 'nameplateStyle',
        label: 'Plaque Color Theme',
        type: 'select',
        options: [
          { value: 'navy_gold', label: 'Royal Navy & Gold' },
          { value: 'crimson_gold', label: 'Crimson & Gold' },
          { value: 'forest_gold', label: 'Evergreen & Gold' },
          { value: 'wood_dark', label: 'Warm Birch & Dark' },
        ],
      },
      {
        key: 'nameplateFont',
        label: 'Lettering Style',
        type: 'select',
        options: [
          { value: 'serif', label: 'Classic Serif' },
          { value: 'sans', label: 'Clean Sans' },
          { value: 'script', label: 'Elegant Script' },
        ],
      },
    ],
  },
  {
    id: 'mechanism',
    title: 'Mechanism & Leverage',
    collapsed: false,
    fields: [
      { key: 'handleArmLength', label: 'Handle Arm Length', unit: 'mm', type: 'range', min: 110, max: 210, step: 1 },
      { key: 'jawRearRadius', label: 'Jaw Rear Radius', unit: 'mm', type: 'range', min: 14, max: 32, step: 0.5 },
      { key: 'jawLength', label: 'Jaw Active Length', unit: 'mm', type: 'range', min: 24, max: 48, step: 1 },
      { key: 'gapFrontOpen', label: 'Jaw Gap Front (Open)', unit: 'mm', type: 'range', min: 28, max: 52, step: 0.5 },
      { key: 'gapRearOpen', label: 'Jaw Gap Rear (Open)', unit: 'mm', type: 'range', min: 11, max: 24, step: 0.2 },
      { key: 'jawStrokeMid', label: 'Jaw Midpoint Stroke', unit: 'mm', type: 'range', min: 6, max: 16, step: 0.5 },
      { key: 'handleSpanClosed', label: 'Handle Span (Closed)', unit: 'mm', type: 'range', min: 28, max: 58, step: 1 },
      { key: 'pivotPinDia', label: 'Pivot Pin Diameter', unit: 'mm', type: 'range', min: 6, max: 12, step: 0.025 },
      { key: 'bushingOd', label: 'Bronze Bushing OD', unit: 'mm', type: 'range', min: 9, max: 18, step: 0.025 },
      { key: 'pivotLossPct', label: 'Pivot Friction Loss', unit: '%', type: 'range', min: 0, max: 35, step: 1 },
      { key: 'walnutCrackForceN', label: 'Walnut Crack Load', unit: 'N', type: 'range', min: 150, max: 400, step: 10 },
      { key: 'includeReturnSpring', label: 'Include Return Spring Holes', type: 'checkbox' },
    ],
  },
  {
    id: 'steel',
    title: 'Steel Stock & Plasma Tolerances',
    collapsed: false,
    fields: [
      {
        key: 'metalStandard',
        label: 'Metal Stock Standard',
        type: 'toggle',
        options: [
          { value: 'metric', label: 'Metric (3+6 mm)' },
          { value: 'imperial', label: 'Imperial (1/8"+1/4")' },
        ],
      },
      { key: 'heavyPlateThick', label: 'Heavy Plate (Spine/Lever)', unit: 'mm', type: 'range', min: 4.5, max: 8.0, step: 0.025 },
      { key: 'cheekPlateThick', label: 'Thin Plate (Cheek/Arm)', unit: 'mm', type: 'range', min: 2.0, max: 4.5, step: 0.025 },
      { key: 'jawPlateThick', label: '304 SS Jaw Plate (each)', unit: 'mm', type: 'range', min: 2.0, max: 5.0, step: 0.025 },
      { key: 'plasmaKerf', label: 'Plasma Kerf (Dogbone)', unit: 'mm', type: 'range', min: 0.8, max: 2.5, step: 0.1 },
      { key: 'slotClearance', label: 'Tab-and-Slot Clearance', unit: 'mm', type: 'range', min: 0.1, max: 1.0, step: 0.05 },
      { key: 'pilotMarkDia', label: 'DRILL_PILOT Mark Dia', unit: 'mm', type: 'range', min: 1.0, max: 4.0, step: 0.2 },
      { key: 'exportPilotAsMark', label: 'Pilot Marks Instead of Full Holes', type: 'checkbox' },
    ],
  },
  {
    id: 'proportions',
    title: 'Soldier & Doll Proportions',
    collapsed: true,
    fields: [
      { key: 'soldierHeight', label: 'Soldier Total Height', unit: 'mm', type: 'range', min: 380, max: 680, step: 1 },
      { key: 'torsoWidth', label: 'Torso Width', unit: 'mm', type: 'range', min: 64, max: 120, step: 1 },
      { key: 'torsoDepth', label: 'Torso Depth', unit: 'mm', type: 'range', min: 36, max: 72, step: 1 },
      { key: 'shoulderWidth', label: 'Shoulder Width', unit: 'mm', type: 'range', min: 88, max: 150, step: 1 },
      { key: 'shoulderToWaist', label: 'Shoulder to Waist', unit: 'mm', type: 'range', min: 95, max: 160, step: 1 },
      { key: 'armLength', label: 'Arm Length (Removable)', unit: 'mm', type: 'range', min: 100, max: 180, step: 1 },
      { key: 'inseam', label: 'Inseam Height', unit: 'mm', type: 'range', min: 105, max: 190, step: 1 },
      { key: 'baseWidth', label: 'Base Plate Width', unit: 'mm', type: 'range', min: 130, max: 230, step: 2 },
      { key: 'baseDepth', label: 'Base Plate Depth', unit: 'mm', type: 'range', min: 110, max: 190, step: 2 },
    ],
  },
  {
    id: 'overlays',
    title: '3 mm Overlays & Print Export',
    collapsed: false,
    fields: [
      {
        key: 'overlayMaterial',
        label: '3 mm Overlay Material',
        type: 'toggle',
        options: [
          { value: 'acrylic', label: '3 mm Acrylic' },
          { value: 'plywood', label: '3 mm Plywood' },
        ],
      },
      { key: 'includeTunicOverlay', label: 'Include Chest Tunic & Belt Panel', type: 'checkbox' },
      { key: 'overlayThick', label: 'Overlay Thickness', unit: 'mm', type: 'range', min: 2.0, max: 5.0, step: 0.5 },
      { key: 'laserKerf', label: 'Laser Kerf Compensation', unit: 'mm', type: 'range', min: 0.0, max: 0.4, step: 0.01 },
      { key: 'printBleedMm', label: 'PS Print Artwork Bleed', unit: 'mm', type: 'range', min: 0.0, max: 3.0, step: 0.25 },
      { key: 'reverseUvMirror', label: 'Mirror Sheet (Reverse-UV Acrylic)', type: 'checkbox' },
      {
        key: 'uvPrintDpi',
        label: 'Photoshop / UV PNG DPI',
        type: 'select',
        options: [
          { value: 360, label: '360 DPI' },
          { value: 720, label: '720 DPI' },
        ],
      },
    ],
  },
];

const FIELD_MAP = new Map();
for (const group of PARAM_GROUPS) {
  for (const field of group.fields) {
    FIELD_MAP.set(field.key, field);
  }
}

/**
 * Apply Metric (3 mm + 6 mm) or Imperial (1/8" + 1/4") stock preset to params.
 */
export function applyMetalStandardPreset(params, standard) {
  const key = standard === 'imperial' ? 'imperial' : 'metric';
  const preset = METAL_PRESETS[key];
  return {
    ...params,
    metalStandard: key,
    heavyPlateThick: preset.heavyPlateThick,
    cheekPlateThick: preset.cheekPlateThick,
    jawPlateThick: preset.jawPlateThick,
    pivotPinDia: preset.pivotPinDia,
    bushingOd: preset.bushingOd,
  };
}

/**
 * Apply 3 mm Acrylic (reverse-UV mirrored) or 3 mm Plywood (direct-UV front) preset.
 */
export function applyOverlayMaterialPreset(params, material) {
  const key = material === 'plywood' ? 'plywood' : 'acrylic';
  return {
    ...params,
    overlayMaterial: key,
    reverseUvMirror: key === 'acrylic',
  };
}

/**
 * Clamp and sanitize any partial/loaded parameter object against schema bounds.
 */
export function sanitizeParams(input = {}) {
  const normalized = { ...(input || {}) };
  if ('enableWoodOverlays' in normalized && !('includeTunicOverlay' in normalized)) {
    normalized.includeTunicOverlay = Boolean(normalized.enableWoodOverlays);
  }

  const out = { ...DEFAULT_PARAMS };

  for (const [key, defVal] of Object.entries(DEFAULT_PARAMS)) {
    if (!(key in normalized)) continue;
    const raw = normalized[key];
    const meta = FIELD_MAP.get(key);

    if (typeof defVal === 'boolean') {
      out[key] = Boolean(raw);
    } else if (typeof defVal === 'string') {
      if (meta?.type === 'toggle' || meta?.type === 'select') {
        const allowed = meta.options.map((o) => o.value);
        out[key] = allowed.includes(raw) ? raw : defVal;
      } else if (raw === null || raw === undefined) {
        out[key] = defVal;
      } else {
        out[key] = String(raw).slice(0, meta?.maxLength || 48);
      }
    } else if (typeof defVal === 'number') {
      const num = Number(raw);
      if (!Number.isFinite(num)) continue;
      if (meta?.type === 'select') {
        const allowed = meta.options.map((o) => o.value);
        out[key] = allowed.includes(num) ? num : defVal;
      } else if (meta && typeof meta.min === 'number' && typeof meta.max === 'number') {
        out[key] = Math.min(meta.max, Math.max(meta.min, num));
      } else {
        out[key] = num;
      }
    }
  }

  // Enforce physical coherence: bushing OD must exceed pivot pin diameter by at least 2 mm
  if (out.bushingOd < out.pivotPinDia + 2.0) {
    out.bushingOd = Math.min(18, out.pivotPinDia + 2.0);
  }
  return out;
}

export function serializeConfig(params) {
  return JSON.stringify(
    {
      format: 'soldier-nutcracker-cad',
      version: 2,
      units: 'mm',
      params: sanitizeParams(params),
    },
    null,
    2
  );
}

export function deserializeConfig(jsonText) {
  const parsed = JSON.parse(jsonText);
  const rawParams = parsed && typeof parsed === 'object' && parsed.params ? parsed.params : parsed;
  return sanitizeParams(rawParams);
}
