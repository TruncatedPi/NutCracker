/**
 * Application entry point for Simplified Soldier Nutcracker Parametric 3D CAD & Fabrication Exporter.
 */

import {
  DEFAULT_PARAMS,
  PARAM_GROUPS,
  sanitizeParams,
  applyMetalStandardPreset,
  applyOverlayMaterialPreset,
  serializeConfig,
  deserializeConfig,
} from './params.js';
import { computeKinematics, evaluateSqueezeState } from './kinematics.js';
import { buildAllParts } from './parts.js';
import { exportSheetToDxf, exportMultiSheetsToDxf } from './dxfWriter.js';
import {
  exportSheetToSvg,
  exportPhotoshopOutlinePngBlob,
  exportPhotoshopArtworkPngBlob,
} from './svgPngExporter.js';
import { generateShopPacket, renderShopPacketHtml } from './bomGenerator.js';
import { NutcrackerScene3D } from './scene3d.js';
import { SheetPreviewController } from './sheetPreview.js';

let state = { ...DEFAULT_PARAMS };
let activeTab = 'view-3d';
let activeSheetId = 'steel_heavy';
let squeezeValue = 0;
let playingSqueeze = false;
let squeezeDir = 1;
let lastFrameTime = 0;

let kin = computeKinematics(state);
let partsData = buildAllParts(state, kin);
let packet = generateShopPacket(state, kin, partsData);

const viewport3dEl = document.getElementById('viewport-3d');
const scene3d = new NutcrackerScene3D(viewport3dEl);
const sheetPreview = new SheetPreviewController(
  document.getElementById('sheet-viewport'),
  document.getElementById('sheet-meta')
);

function formatSliderValue(key, val, unit) {
  const numStr = Number(Number(val).toFixed(3)).toString();
  if (state.metalStandard === 'imperial') {
    if (Math.abs(val - 6.35) < 0.02) return `6.35 mm (1/4")`;
    if (Math.abs(val - 3.175) < 0.02) return `3.18 mm (1/8")`;
    if (Math.abs(val - 9.525) < 0.02) return `9.53 mm (3/8")`;
    if (Math.abs(val - 12.7) < 0.02) return `12.7 mm (1/2")`;
  }
  return `${numStr} ${unit || ''}`.trim();
}

function triggerDownload(filename, contentOrBlob, mime = 'text/plain;charset=utf-8') {
  const blob =
    contentOrBlob instanceof Blob
      ? contentOrBlob
      : new Blob([contentOrBlob], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function renderSidebar() {
  const container = document.getElementById('param-groups');
  container.innerHTML = '';

  for (const group of PARAM_GROUPS) {
    const section = document.createElement('div');
    section.className = `accordion${group.collapsed ? ' collapsed' : ''}`;

    const header = document.createElement('button');
    header.type = 'button';
    header.className = 'accordion-header';
    header.textContent = group.title;
    header.addEventListener('click', () => {
      section.classList.toggle('collapsed');
    });

    const body = document.createElement('div');
    body.className = 'accordion-body';

    for (const field of group.fields) {
      if (field.type === 'toggle') {
        const wrap = document.createElement('div');
        wrap.className = 'param-field';
        const top = document.createElement('div');
        top.className = 'param-top';
        const label = document.createElement('label');
        label.textContent = field.label;
        top.appendChild(label);

        const seg = document.createElement('div');
        seg.className = 'segmented-toggle';
        for (const opt of field.options) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `seg-btn${state[field.key] === opt.value ? ' active' : ''}`;
          btn.textContent = opt.label;
          btn.addEventListener('click', () => {
            if (field.key === 'metalStandard') {
              state = applyMetalStandardPreset(state, opt.value);
              rebuildAll({ refreshSidebar: true });
            } else if (field.key === 'overlayMaterial') {
              state = applyOverlayMaterialPreset(state, opt.value);
              rebuildAll({ refreshSidebar: true });
            } else {
              updateParam(field.key, opt.value, true);
            }
          });
          seg.appendChild(btn);
        }

        wrap.append(top, seg);
        body.appendChild(wrap);
      } else if (field.type === 'checkbox') {
        const row = document.createElement('div');
        row.className = 'param-check';
        const id = `param-${field.key}`;
        const label = document.createElement('label');
        label.htmlFor = id;
        label.textContent = field.label;

        const input = document.createElement('input');
        input.type = 'checkbox';
        input.id = id;
        input.checked = Boolean(state[field.key]);
        input.addEventListener('change', () => {
          updateParam(field.key, input.checked);
        });
        row.append(label, input);
        body.appendChild(row);
      } else if (field.type === 'range') {
        const wrap = document.createElement('div');
        wrap.className = 'param-field';
        const id = `param-${field.key}`;

        const top = document.createElement('div');
        top.className = 'param-top';
        const label = document.createElement('label');
        label.htmlFor = id;
        label.textContent = field.label;

        const valSpan = document.createElement('span');
        valSpan.className = 'param-val';
        valSpan.id = `val-${field.key}`;
        valSpan.textContent = formatSliderValue(field.key, state[field.key], field.unit);
        top.append(label, valSpan);

        const input = document.createElement('input');
        input.type = 'range';
        input.id = id;
        input.min = String(field.min);
        input.max = String(field.max);
        input.step = String(field.step);
        input.value = String(state[field.key]);
        input.addEventListener('input', () => {
          const val = Number(input.value);
          valSpan.textContent = formatSliderValue(field.key, val, field.unit);
          updateParam(field.key, val);
        });

        wrap.append(top, input);
        body.appendChild(wrap);
      } else if (field.type === 'text') {
        const wrap = document.createElement('div');
        wrap.className = 'param-field';
        const id = `param-${field.key}`;
        const top = document.createElement('div');
        top.className = 'param-top';
        const label = document.createElement('label');
        label.htmlFor = id;
        label.textContent = field.label;
        top.appendChild(label);

        const input = document.createElement('input');
        input.type = 'text';
        input.id = id;
        input.maxLength = field.maxLength || 48;
        if (field.placeholder) input.placeholder = field.placeholder;
        input.value = String(state[field.key]);
        input.addEventListener('input', () => {
          updateParam(field.key, input.value);
        });

        wrap.append(top, input);
        body.appendChild(wrap);
      } else if (field.type === 'select') {
        const wrap = document.createElement('div');
        wrap.className = 'param-field';
        const id = `param-${field.key}`;
        const top = document.createElement('div');
        top.className = 'param-top';
        const label = document.createElement('label');
        label.htmlFor = id;
        label.textContent = field.label;
        top.appendChild(label);

        const select = document.createElement('select');
        select.id = id;
        const isNumericSelect = typeof DEFAULT_PARAMS[field.key] === 'number';
        for (const opt of field.options) {
          const o = document.createElement('option');
          o.value = String(opt.value);
          o.textContent = opt.label;
          const matches = isNumericSelect
            ? Number(state[field.key]) === opt.value
            : String(state[field.key]) === String(opt.value);
          if (matches) o.selected = true;
          select.appendChild(o);
        }
        select.addEventListener('change', () => {
          updateParam(field.key, isNumericSelect ? Number(select.value) : select.value);
        });

        wrap.append(top, select);
        body.appendChild(wrap);
      }
    }

    section.append(header, body);
    container.appendChild(section);
  }
}

function renderValidationBar() {
  const bar = document.getElementById('validation-bar');
  bar.innerHTML = kin.checks
    .map((c) => {
      const badgeText = c.status === 'ok' ? 'PASS' : c.status === 'warn' ? 'WARN' : 'FAIL';
      return `
        <div class="val-card status-${c.status}" title="${c.note}">
          <div class="val-head">
            <span>${c.label}</span>
            <span class="val-badge">${badgeText}</span>
          </div>
          <div class="val-value">${c.value}</div>
          <div class="val-sub">${c.status === 'ok' ? c.sub : c.note}</div>
        </div>
      `;
    })
    .join('');
}

function updateLiveSqueezeReadout() {
  const sqState = evaluateSqueezeState(kin, squeezeValue);
  const pct = Math.round(squeezeValue * 100);
  document.getElementById('squeeze-readout').textContent =
    pct === 0 ? '0% Open' : pct === 100 ? '100% Closed' : `${pct}%`;
  document.getElementById('live-jaw-readout').textContent =
    `Gap F/R: ${sqState.gapFront.toFixed(1)} / ${sqState.gapRear.toFixed(1)} mm • Span: ${sqState.handleSpan.toFixed(1)} mm`;
}

function updateSheetTabsAndActions() {
  document.querySelectorAll('.sheet-tab').forEach((btn) => {
    const sheet = partsData.sheets[btn.dataset.sheet];
    if (sheet) btn.textContent = sheet.tabLabel;
    btn.classList.toggle('active', btn.dataset.sheet === activeSheetId);
  });

  const sheet = partsData.sheets[activeSheetId];
  const isPlasma = sheet?.process === 'plasma';

  document.getElementById('ps-layer-switch').style.display = isPlasma ? 'none' : 'inline-flex';
  document.getElementById('btn-dl-sheet-dxf').style.display = isPlasma ? 'inline-flex' : 'none';
  document.getElementById('btn-dl-ps-pair').style.display = isPlasma ? 'none' : 'inline-flex';
  document.getElementById('btn-dl-ps-outline').style.display = isPlasma ? 'none' : 'inline-flex';
  document.getElementById('btn-dl-ps-artwork').style.display = isPlasma ? 'none' : 'inline-flex';
  document.getElementById('btn-dl-sheet-svg').style.display = isPlasma ? 'none' : 'inline-flex';
}

function rebuildAll({ refreshSidebar = false } = {}) {
  state = sanitizeParams(state);
  kin = computeKinematics(state);
  partsData = buildAllParts(state, kin);
  packet = generateShopPacket(state, kin, partsData);

  if (refreshSidebar) renderSidebar();

  scene3d.rebuild(state, kin, partsData);
  scene3d.setSqueeze(squeezeValue);
  renderValidationBar();
  updateLiveSqueezeReadout();

  updateSheetTabsAndActions();
  if (activeTab === 'view-2d') {
    sheetPreview.render(partsData.sheets[activeSheetId], state);
  }
  document.getElementById('packet-content').innerHTML = renderShopPacketHtml(packet);
}

let rebuildTimer = 0;
function updateParam(key, value, immediateRefresh = false) {
  state[key] = value;
  clearTimeout(rebuildTimer);
  rebuildTimer = setTimeout(() => rebuildAll({ refreshSidebar: immediateRefresh }), 25);
}

async function downloadPhotoshopLayerPair() {
  const sheet = partsData.sheets.overlay_3mm;
  const dpi = state.uvPrintDpi;
  const outlineBlob = await exportPhotoshopOutlinePngBlob(sheet, state);
  triggerDownload(`nutcracker-ps-layer1-cut-outline-${dpi}dpi.png`, outlineBlob, 'image/png');
  const artBlob = await exportPhotoshopArtworkPngBlob(sheet, state);
  setTimeout(() => {
    triggerDownload(`nutcracker-ps-layer2-print-artwork-${dpi}dpi.png`, artBlob, 'image/png');
  }, 180);
}

// ============================================================================
// Wire Navigation & Controls
// ============================================================================

document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    activeTab = btn.dataset.tab;
    document.querySelectorAll('.tab-btn').forEach((b) => {
      const active = b.dataset.tab === activeTab;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('.tab-panel').forEach((p) => {
      p.classList.toggle('active', p.id === activeTab);
    });
    if (activeTab === 'view-3d') {
      scene3d.resize();
    } else if (activeTab === 'view-2d') {
      updateSheetTabsAndActions();
      sheetPreview.render(partsData.sheets[activeSheetId], state);
    }
  });
});

document.querySelectorAll('.sheet-tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    activeSheetId = btn.dataset.sheet;
    updateSheetTabsAndActions();
    sheetPreview.render(partsData.sheets[activeSheetId], state);
  });
});

document.querySelectorAll('.ps-view-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const mode = btn.dataset.psview;
    document.querySelectorAll('.ps-view-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.psview === mode);
    });
    sheetPreview.setOverlayLayerMode(mode);
    sheetPreview.render(partsData.sheets[activeSheetId], state);
  });
});

// Camera presets
document.querySelectorAll('.pill-btn[data-cam]').forEach((btn) => {
  btn.addEventListener('click', () => {
    scene3d.setCameraPreset(btn.dataset.cam);
  });
});

// Layer visibility toggles
document.querySelectorAll('.chip-toggle input[data-vis]').forEach((chk) => {
  chk.addEventListener('change', () => {
    scene3d.setVisibility(chk.dataset.vis, chk.checked);
  });
});

// Squeeze & Explode sliders
const squeezeSlider = document.getElementById('slider-squeeze');
squeezeSlider.addEventListener('input', () => {
  squeezeValue = Number(squeezeSlider.value) / 100;
  scene3d.setSqueeze(squeezeValue);
  updateLiveSqueezeReadout();
});

const explodeSlider = document.getElementById('slider-explode');
explodeSlider.addEventListener('input', () => {
  const val = Number(explodeSlider.value);
  document.getElementById('explode-readout').textContent = `${val}%`;
  scene3d.setExplode(val / 100);
});

const playBtn = document.getElementById('btn-play-squeeze');
playBtn.addEventListener('click', () => {
  playingSqueeze = !playingSqueeze;
  playBtn.textContent = playingSqueeze ? 'Pause' : 'Play';
  lastFrameTime = performance.now();
});

function animateSqueezeLoop(now) {
  if (playingSqueeze) {
    const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
    lastFrameTime = now;
    squeezeValue += squeezeDir * dt * 0.55;
    if (squeezeValue >= 1) {
      squeezeValue = 1;
      squeezeDir = -1;
    } else if (squeezeValue <= 0) {
      squeezeValue = 0;
      squeezeDir = 1;
    }
    squeezeSlider.value = String(Math.round(squeezeValue * 100));
    scene3d.setSqueeze(squeezeValue);
    updateLiveSqueezeReadout();
  }
  requestAnimationFrame(animateSqueezeLoop);
}
requestAnimationFrame(animateSqueezeLoop);

// Reset, Save/Load JSON
document.getElementById('btn-reset-defaults').addEventListener('click', () => {
  state = { ...DEFAULT_PARAMS };
  rebuildAll({ refreshSidebar: true });
});

document.getElementById('btn-save-json').addEventListener('click', () => {
  triggerDownload('soldier-nutcracker-config.json', serializeConfig(state), 'application/json');
});

document.getElementById('input-load-json').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    state = deserializeConfig(text);
    rebuildAll({ refreshSidebar: true });
  } catch (err) {
    alert(`Invalid JSON configuration: ${err.message}`);
  } finally {
    e.target.value = '';
  }
});

// Fabrication Exports
document.getElementById('btn-dl-all-dxf').addEventListener('click', () => {
  const dxf = exportMultiSheetsToDxf(
    [partsData.sheets.steel_heavy, partsData.sheets.steel_thin, partsData.sheets.ss304_jaw],
    state
  );
  triggerDownload(`nutcracker-all-steel-${state.metalStandard}-r12.dxf`, dxf, 'application/dxf');
});

document.getElementById('btn-dl-ps-pair-top').addEventListener('click', downloadPhotoshopLayerPair);
document.getElementById('btn-dl-ps-pair').addEventListener('click', downloadPhotoshopLayerPair);

document.getElementById('btn-dl-ps-outline').addEventListener('click', async () => {
  const blob = await exportPhotoshopOutlinePngBlob(partsData.sheets.overlay_3mm, state);
  triggerDownload(`nutcracker-ps-layer1-cut-outline-${state.uvPrintDpi}dpi.png`, blob, 'image/png');
});

document.getElementById('btn-dl-ps-artwork').addEventListener('click', async () => {
  const blob = await exportPhotoshopArtworkPngBlob(partsData.sheets.overlay_3mm, state);
  triggerDownload(`nutcracker-ps-layer2-print-artwork-${state.uvPrintDpi}dpi.png`, blob, 'image/png');
});

document.getElementById('btn-fit-2d').addEventListener('click', () => {
  sheetPreview.fitToView();
});

document.getElementById('btn-dl-sheet-dxf').addEventListener('click', () => {
  const sheet = partsData.sheets[activeSheetId];
  if (!sheet || sheet.process !== 'plasma') return;
  triggerDownload(`nutcracker-${sheet.id}-${state.metalStandard}-r12.dxf`, exportSheetToDxf(sheet, state), 'application/dxf');
});

document.getElementById('btn-dl-sheet-svg').addEventListener('click', () => {
  const sheet = partsData.sheets[activeSheetId];
  if (!sheet || sheet.process === 'plasma') return;
  triggerDownload(`nutcracker-${state.overlayMaterial}-3mm-layered.svg`, exportSheetToSvg(sheet, state), 'image/svg+xml');
});

document.getElementById('btn-print-packet').addEventListener('click', () => {
  window.print();
});

document.getElementById('btn-dl-packet-json').addEventListener('click', () => {
  triggerDownload(
    'nutcracker-shop-packet.json',
    JSON.stringify({ params: state, kinematics: kin.mechanics, shopPacket: packet }, null, 2),
    'application/json'
  );
});

// Initial render
renderSidebar();
rebuildAll({ refreshSidebar: false });
scene3d.setCameraPreset('iso');
