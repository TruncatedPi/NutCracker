/**
 * Interactive Three.js 3D Assembly Viewport for the Simplified Soldier Nutcracker.
 * Uses locally vendored Three.js + OrbitControls (zero CDN dependency).
 * Renders vivid printed graphics on either 3 mm Acrylic (reverse-UV) or 3 mm Plywood (direct-UV).
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { getPrimitiveEndpoints } from './geometry2d.js';
import { renderPartUvArtworkToCanvas } from './svgPngExporter.js';
import { evaluateSqueezeState } from './kinematics.js';

/**
 * Convert ordered 2D CAD primitives (outer loop + optional inner/pilot hole loops)
 * into a THREE.Shape ready for ExtrudeGeometry or ShapeGeometry.
 */
function primitivesToThreeShape(outerPrims, holePrims = []) {
  const shape = new THREE.Shape();
  let started = false;

  for (const p of outerPrims) {
    if (p.type === 'line') {
      if (!started) {
        shape.moveTo(p.x1, p.y1);
        started = true;
      }
      shape.lineTo(p.x2, p.y2);
    } else if (p.type === 'arc') {
      const ep = getPrimitiveEndpoints(p);
      if (!started && ep) {
        shape.moveTo(ep.x1, ep.y1);
        started = true;
      }
      shape.absarc(p.cx, p.cy, p.r, p.startAngle, p.endAngle, !p.ccw);
    }
  }
  shape.closePath();

  let currentPath = null;
  let penX = null;
  let penY = null;

  for (const h of holePrims) {
    if (h.type === 'circle') {
      const path = new THREE.Path();
      path.absarc(h.cx, h.cy, h.r, 0, Math.PI * 2, true);
      shape.holes.push(path);
      currentPath = null;
      penX = null;
      penY = null;
      continue;
    }

    const ep = getPrimitiveEndpoints(h);
    if (!ep) continue;
    if (!currentPath || Math.hypot(ep.x1 - penX, ep.y1 - penY) > 0.15) {
      if (currentPath) {
        currentPath.closePath();
        shape.holes.push(currentPath);
      }
      currentPath = new THREE.Path();
      currentPath.moveTo(ep.x1, ep.y1);
    }
    if (h.type === 'line') {
      currentPath.lineTo(ep.x2, ep.y2);
    } else if (h.type === 'arc') {
      currentPath.absarc(h.cx, h.cy, h.r, h.startAngle, h.endAngle, !h.ccw);
    }
    penX = ep.x2;
    penY = ep.y2;
  }
  if (currentPath) {
    currentPath.closePath();
    shape.holes.push(currentPath);
  }

  return shape;
}

/**
 * Create extruded mesh + crisp CAD edge overlay.
 */
function createExtrudedPart(part, material, { centerZ = true, bevel = true, useNominalHoles = true } = {}) {
  const holePrims = [
    ...(part.inner || []),
    ...(useNominalHoles && part.pilot
      ? part.pilot.map((h) => ({ type: 'circle', cx: h.prim.cx, cy: h.prim.cy, r: h.nominalDia * 0.5 }))
      : []),
  ];

  const shape = primitivesToThreeShape(part.outer, holePrims);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: part.thickness,
    bevelEnabled: bevel,
    bevelThickness: bevel ? 0.25 : 0,
    bevelSize: bevel ? 0.2 : 0,
    bevelSegments: 1,
    curveSegments: 22,
  });

  if (centerZ) {
    geom.translate(0, 0, -part.thickness * 0.5);
  }

  const mesh = new THREE.Mesh(geom, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  const edges = new THREE.EdgesGeometry(geom, 28);
  const line = new THREE.LineSegments(
    edges,
    new THREE.LineBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.45 })
  );
  mesh.add(line);

  return mesh;
}

/**
 * Normalize ShapeGeometry planar UVs to [0..1] across part.bbox.
 */
function applyPlanarBBoxUVs(geometry, bbox) {
  const pos = geometry.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  const w = Math.max(1e-4, bbox.width);
  const h = Math.max(1e-4, bbox.height);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    uv[i * 2] = (x - bbox.minX) / w;
    uv[i * 2 + 1] = (y - bbox.minY) / h;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/**
 * Build a 3 mm printed overlay mesh (either clear acrylic with reverse-UV graphic on back face
 * or Baltic birch plywood with direct-UV graphic on front face).
 */
function createPrintedOverlayMesh(part, overlayMaterial, materials, texturesOut, extraMatsOut) {
  const group = new THREE.Group();
  const isPlywood = overlayMaterial === 'plywood';
  const bodyMat = isPlywood ? materials.wood : materials.acrylic;

  const body = createExtrudedPart(part, bodyMat, { centerZ: false, bevel: true });
  // Ensure acrylic lens renders after opaque graphic behind it
  if (!isPlywood) {
    body.renderOrder = 2;
    body.castShadow = false;
  }
  group.add(body);

  if (part.uvArt) {
    const pxPerMm = 8;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(96, Math.round(part.bbox.width * pxPerMm));
    canvas.height = Math.max(96, Math.round(part.bbox.height * pxPerMm));
    const ctx = canvas.getContext('2d');
    renderPartUvArtworkToCanvas(ctx, part, canvas.width, canvas.height, {
      mirrorX: false,
      woodSubstrate: isPlywood,
    });

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    texturesOut.push(tex);

    const artShape = primitivesToThreeShape(part.outer, part.inner || []);
    const artGeo = new THREE.ShapeGeometry(artShape, 22);
    applyPlanarBBoxUVs(artGeo, part.bbox);

    const artMat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: isPlywood ? 0.52 : 0.25,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    extraMatsOut.push(artMat);

    const artMesh = new THREE.Mesh(artGeo, artMat);
    // ExtrudeGeometry uses bevelThickness=0.25 (front face sits at part.thickness + 0.25).
    // Plywood: place direct-UV print cleanly outside front bevel; Acrylic: reverse-UV inside back face.
    artMesh.position.set(0, 0, isPlywood ? part.thickness + 0.36 : 0.14);
    artMesh.renderOrder = 1;
    group.add(artMesh);
  }

  return group;
}

function createFastenerPin(radius, length, mat, axis = 'x') {
  const geo = new THREE.CylinderGeometry(radius, radius, length, 20);
  if (axis === 'x') geo.rotateZ(Math.PI / 2);
  else if (axis === 'z') geo.rotateX(Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  return mesh;
}

function createHexHeadBolt(shaftR, shaftLen, headR, headH, mat, axis = 'x') {
  const g = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(shaftR, shaftR, shaftLen, 16), mat);
  const head = new THREE.Mesh(new THREE.CylinderGeometry(headR, headR, headH, 6), mat);
  head.position.y = shaftLen * 0.5 + headH * 0.5;
  g.add(shaft, head);
  if (axis === 'x') g.rotation.z = Math.PI / 2;
  else if (axis === 'z') g.rotation.x = Math.PI / 2;
  return g;
}

function buildHelicalSpringGeometry(p1, p2, radius = 3.6, coils = 9) {
  const dir = new THREE.Vector3().subVectors(p2, p1);
  const len = Math.max(8, dir.length());
  const quat = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    dir.clone().normalize()
  );

  const pts = [];
  const totalSteps = coils * 12;
  for (let i = 0; i <= totalSteps; i++) {
    const u = i / totalSteps;
    const angle = u * coils * Math.PI * 2;
    const local = new THREE.Vector3(
      Math.cos(angle) * radius * (u < 0.08 || u > 0.92 ? 0.2 : 1),
      u * len,
      Math.sin(angle) * radius * (u < 0.08 || u > 0.92 ? 0.2 : 1)
    );
    local.applyQuaternion(quat).add(p1);
    pts.push(local);
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, totalSteps, 0.55, 6, false);
}

export class NutcrackerScene3D {
  constructor(containerEl) {
    this.container = containerEl;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b101b);

    const w = containerEl.clientWidth || 800;
    const h = containerEl.clientHeight || 600;
    this.camera = new THREE.PerspectiveCamera(40, w / h, 1, 4000);
    this.camera.position.set(355, 330, 500);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    containerEl.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.target.set(0, 228, 0);
    this.controls.update();

    this._setupEnvironment();

    this.rootGroup = new THREE.Group();
    this.scene.add(this.rootGroup);

    this.layerGroups = {
      steel: new THREE.Group(),
      jaws: new THREE.Group(),
      overlays: new THREE.Group(),
      fasteners: new THREE.Group(),
      doll: new THREE.Group(),
      nut: new THREE.Group(),
    };

    this.visibility = {
      steel: true,
      jaws: true,
      overlays: true,
      fasteners: true,
      doll: false,
      cheekXray: false,
      nut: true,
    };

    this.explodeTargets = [];
    this.lever2Pivots = [];
    this.springMesh = null;
    this.springParams = null;
    this.disposables = [];
    this.textures = [];
    this.extraMaterials = [];
    this.materials = this._createMaterials();

    this.squeeze = 0;
    this.explode = 0;

    this._resizeObserver = new ResizeObserver(() => this.resize());
    this._resizeObserver.observe(containerEl);

    this._animId = 0;
    this._animate();
  }

  _setupEnvironment() {
    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x1e293b, 1.05);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffffff, 1.85);
    key.position.set(240, 520, 320);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 50;
    key.shadow.camera.far = 1400;
    key.shadow.camera.left = -280;
    key.shadow.camera.right = 280;
    key.shadow.camera.top = 560;
    key.shadow.camera.bottom = -40;
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x93c5fd, 0.85);
    rim.position.set(-280, 260, -260);
    this.scene.add(rim);

    const fill = new THREE.DirectionalLight(0xfef3c7, 0.55);
    fill.position.set(0, 160, 340);
    this.scene.add(fill);

    const grid = new THREE.GridHelper(600, 12, 0x334155, 0x1e293b);
    grid.position.y = -0.2;
    this.scene.add(grid);

    const floorGeo = new THREE.CircleGeometry(340, 48);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.9,
      metalness: 0.1,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.y = -0.5;
    floor.receiveShadow = true;
    this.scene.add(floor);
  }

  _createMaterials() {
    return {
      steel6mm: new THREE.MeshStandardMaterial({
        color: 0x3f4c5e,
        roughness: 0.42,
        metalness: 0.78,
      }),
      steel3mm: new THREE.MeshStandardMaterial({
        color: 0x5b6b82,
        roughness: 0.38,
        metalness: 0.74,
      }),
      cheek3mm: new THREE.MeshStandardMaterial({
        color: 0x5b6b82,
        roughness: 0.38,
        metalness: 0.74,
        transparent: false,
        opacity: 1.0,
      }),
      ss304: new THREE.MeshStandardMaterial({
        color: 0xd1d5db,
        roughness: 0.22,
        metalness: 0.92,
      }),
      acrylic: new THREE.MeshPhysicalMaterial({
        color: 0xe8f6ff,
        transparent: true,
        opacity: 0.24,
        roughness: 0.06,
        metalness: 0.05,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        depthWrite: false,
      }),
      wood: new THREE.MeshStandardMaterial({
        color: 0xcfa06c,
        roughness: 0.72,
        metalness: 0.05,
      }),
      bronze: new THREE.MeshStandardMaterial({
        color: 0xd99b38,
        roughness: 0.28,
        metalness: 0.88,
      }),
      hardware: new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        roughness: 0.3,
        metalness: 0.9,
      }),
      dollWire: new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        wireframe: true,
        transparent: true,
        opacity: 0.35,
      }),
      nutShell: new THREE.MeshStandardMaterial({
        color: 0x8b5a2b,
        roughness: 0.78,
        metalness: 0.04,
      }),
    };
  }

  _clearAssembly() {
    while (this.rootGroup.children.length > 0) {
      this.rootGroup.remove(this.rootGroup.children[0]);
    }
    for (const g of Object.values(this.layerGroups)) {
      g.clear();
    }
    this.rootGroup.add(
      this.layerGroups.steel,
      this.layerGroups.jaws,
      this.layerGroups.overlays,
      this.layerGroups.fasteners,
      this.layerGroups.doll,
      this.layerGroups.nut
    );

    for (const d of this.disposables) d.dispose?.();
    for (const t of this.textures) t.dispose?.();
    for (const m of this.extraMaterials) m.dispose?.();
    this.disposables = [];
    this.textures = [];
    this.extraMaterials = [];
    this.explodeTargets = [];
    this.lever2Pivots = [];
    this.springMesh = null;
  }

  _registerExplode(obj, baseX, baseY, baseZ, exX, exY, exZ) {
    obj.position.set(baseX, baseY, baseZ);
    this.explodeTargets.push({
      obj,
      base: new THREE.Vector3(baseX, baseY, baseZ),
      delta: new THREE.Vector3(exX, exY, exZ),
    });
  }

  rebuild(params, kin, partsData) {
    this._clearAssembly();
    this.kin = kin;
    this.params = params;
    this.partsData = partsData;

    const { byId, meta } = partsData;
    const { layout, mechanics } = kin;
    const {
      baseTopY,
      waistY,
      shoulderY,
      neckPivotY,
      pivotZ,
      cheekInnerX,
      spineHalfThick,
      jawOuterX,
      cheekOuterX,
      palmGripFrontZ,
      triggerOpenDz,
      triggerOpenDy,
      upperJawOffsetY,
    } = layout;

    const addPartToGroup = (group, mesh, basePos, explodeVec) => {
      group.add(mesh);
      this._registerExplode(mesh, ...basePos, ...explodeVec);
      mesh.traverse((c) => {
        if (c.geometry) this.disposables.push(c.geometry);
      });
      return mesh;
    };

    // ------------------------------------------------------------------
    // 1. STEEL CORE (Heavy + Thin Plates)
    // ------------------------------------------------------------------
    const upperSpine = createExtrudedPart(byId.UPPER_SPINE, this.materials.steel6mm);
    upperSpine.rotation.y = -Math.PI / 2;
    addPartToGroup(this.layerGroups.steel, upperSpine, [0, 0, 0], [0, 36, 0]);

    const lowerSpine = createExtrudedPart(byId.LOWER_SPINE_GRIP, this.materials.steel6mm);
    lowerSpine.rotation.y = -Math.PI / 2;
    addPartToGroup(this.layerGroups.steel, lowerSpine, [0, 0, 0], [0, 0, -14]);

    const legsArch = createExtrudedPart(byId.LEGS_PELVIS_ARCH, this.materials.steel6mm, { centerZ: true });
    addPartToGroup(this.layerGroups.steel, legsArch, [0, 0, 0], [0, -24, 18]);

    const basePlate = createExtrudedPart(byId.BASE_PLATE, this.materials.steel6mm, { centerZ: false });
    basePlate.rotation.x = Math.PI / 2;
    addPartToGroup(this.layerGroups.steel, basePlate, [0, baseTopY, 0], [0, -56, 0]);

    const cheekCenterX = cheekInnerX + params.cheekPlateThick * 0.5;
    for (const side of [-1, 1]) {
      const cheek = createExtrudedPart(byId.CHEEK_PLATE, this.materials.cheek3mm);
      cheek.rotation.y = -Math.PI / 2;
      addPartToGroup(
        this.layerGroups.steel,
        cheek,
        [side * cheekCenterX, 0, 0],
        [side * 55, 10, 0]
      );
    }

    const shoulderYoke = createExtrudedPart(byId.SHOULDER_YOKE, this.materials.steel3mm, { centerZ: false });
    shoulderYoke.rotation.x = Math.PI / 2;
    addPartToGroup(this.layerGroups.steel, shoulderYoke, [0, shoulderY, 0], [0, 14, 0]);

    const armX = meta.armMountX + params.cheekPlateThick * 0.5 + 1.5;
    for (const side of [-1, 1]) {
      const arm = createExtrudedPart(byId.ARM_BAR, this.materials.steel3mm);
      arm.rotation.y = -Math.PI / 2;
      addPartToGroup(
        this.layerGroups.steel,
        arm,
        [side * armX, shoulderY - 2, 0],
        [side * 85, 0, 0]
      );
    }

    const lever2PivotSteel = new THREE.Group();
    lever2PivotSteel.position.set(0, neckPivotY, pivotZ);
    this.layerGroups.steel.add(lever2PivotSteel);
    this.lever2Pivots.push(lever2PivotSteel);

    const lever2Mesh = createExtrudedPart(byId.LEVER2_JAW_TRIGGER, this.materials.steel6mm);
    lever2Mesh.rotation.y = -Math.PI / 2;
    addPartToGroup(lever2PivotSteel, lever2Mesh, [0, 0, 0], [0, -18, -32]);

    // ------------------------------------------------------------------
    // 2. 304 STAINLESS JAW INSERTS (Upper static L/R, Lower pivoting L/R)
    // ------------------------------------------------------------------
    const jawCenterX = spineHalfThick + params.jawPlateThick * 0.5;
    for (const side of [-1, 1]) {
      const uj = createExtrudedPart(byId.JAW_INSERT_UPPER_SS304, this.materials.ss304);
      uj.rotation.y = -Math.PI / 2;
      addPartToGroup(this.layerGroups.jaws, uj, [side * jawCenterX, 0, 0], [side * 40, 42, 16]);
    }

    const lever2PivotJaws = new THREE.Group();
    lever2PivotJaws.position.set(0, neckPivotY, pivotZ);
    this.layerGroups.jaws.add(lever2PivotJaws);
    this.lever2Pivots.push(lever2PivotJaws);

    for (const side of [-1, 1]) {
      const lj = createExtrudedPart(byId.JAW_INSERT_LOWER_SS304, this.materials.ss304);
      lj.rotation.y = -Math.PI / 2;
      addPartToGroup(lever2PivotJaws, lj, [side * jawCenterX, 0, 0], [side * 40, -18, 20]);
    }

    // ------------------------------------------------------------------
    // 3. UNIFIED 3 mm PRINTED OVERLAYS (3 mm Acrylic OR 3 mm Plywood)
    // ------------------------------------------------------------------
    const overlayMat = params.overlayMaterial;
    const faceZ = Math.max(28, meta.jawFrontZ - 1);

    const headFaceMesh = createPrintedOverlayMesh(
      byId.HEAD_FACE_OVERLAY,
      overlayMat,
      this.materials,
      this.textures,
      this.extraMaterials
    );
    addPartToGroup(this.layerGroups.overlays, headFaceMesh, [0, 0, faceZ], [0, 36, 78]);

    // Chin overlay pivots with Lever 2
    const lever2PivotOverlays = new THREE.Group();
    lever2PivotOverlays.position.set(0, neckPivotY, pivotZ);
    this.layerGroups.overlays.add(lever2PivotOverlays);
    this.lever2Pivots.push(lever2PivotOverlays);

    const chinMesh = createPrintedOverlayMesh(
      byId.CHIN_OVERLAY,
      overlayMat,
      this.materials,
      this.textures,
      this.extraMaterials
    );
    addPartToGroup(
      lever2PivotOverlays,
      chinMesh,
      [0, meta.chinTopOpenDy, mechanics.rFront + 2.5],
      [0, -18, 78]
    );

    if (params.includeTunicOverlay && byId.TUNIC_BELT_OVERLAY) {
      const tunicZ = params.torsoDepth * 0.5 + 2.5;
      const tunicMesh = createPrintedOverlayMesh(
        byId.TUNIC_BELT_OVERLAY,
        overlayMat,
        this.materials,
        this.textures,
        this.extraMaterials
      );
      addPartToGroup(
        this.layerGroups.overlays,
        tunicMesh,
        [0, (waistY + shoulderY) * 0.5 - 12, tunicZ],
        [0, 5, 68]
      );
    }

    if (params.includeNameplate && byId.BASE_NAMEPLATE_OVERLAY) {
      const nameplateZ = params.baseDepth * 0.5 - 12;
      const nameplateY = baseTopY + Math.max(10, (params.nameplateHeight || 26) * 0.42);
      const nameplate = createPrintedOverlayMesh(
        byId.BASE_NAMEPLATE_OVERLAY,
        overlayMat,
        this.materials,
        this.textures,
        this.extraMaterials
      );
      nameplate.rotation.x = -Math.PI / 4;
      addPartToGroup(
        this.layerGroups.overlays,
        nameplate,
        [0, nameplateY, nameplateZ],
        [0, -45, 78]
      );
    }

    // ------------------------------------------------------------------
    // 4. FASTENERS, BRONZE BUSHING, HARD-STOP PIN & RETURN SPRING
    // ------------------------------------------------------------------
    const pinLen = cheekOuterX * 2 + 8;
    const pivotPin = createHexHeadBolt(
      params.pivotPinDia * 0.5,
      pinLen,
      params.pivotPinDia * 0.85,
      5,
      this.materials.hardware,
      'x'
    );
    addPartToGroup(this.layerGroups.fasteners, pivotPin, [0, neckPivotY, pivotZ], [68, 10, 0]);

    const bushing = new THREE.Mesh(
      new THREE.CylinderGeometry(params.bushingOd * 0.5, params.bushingOd * 0.5, params.heavyPlateThick + 0.4, 24),
      this.materials.bronze
    );
    bushing.rotation.z = Math.PI / 2;
    addPartToGroup(this.layerGroups.fasteners, bushing, [0, neckPivotY, pivotZ], [-58, 10, 0]);

    const hardStopPin = createFastenerPin(3.0, cheekOuterX * 2 + 2, this.materials.bronze, 'x');
    addPartToGroup(
      this.layerGroups.fasteners,
      hardStopPin,
      [0, meta.hardStopPinY, meta.hardStopPinZ],
      [62, 22, 0]
    );

    const weldPins = [
      [pivotZ - 1, neckPivotY + 33],
      [pivotZ + 15, neckPivotY + 33],
      [pivotZ - 8, shoulderY + 10],
      [pivotZ + 10, shoulderY + 10],
    ];
    for (const [pz, py] of weldPins) {
      const wp = createFastenerPin(3.0, cheekOuterX * 2, this.materials.hardware, 'x');
      addPartToGroup(this.layerGroups.fasteners, wp, [0, py, pz], [-62, 8, 0]);
    }

    const jawBoltLen = jawOuterX * 2 + 4;
    for (const zPos of [meta.jawRearZ + 8, meta.jawFrontZ - 8]) {
      const ub = createHexHeadBolt(2.0, jawBoltLen, 3.6, 3, this.materials.ss304, 'x');
      addPartToGroup(this.layerGroups.fasteners, ub, [0, meta.upperJawSteelY + 9, zPos], [55, 45, 16]);
    }

    const lever2PivotFast = new THREE.Group();
    lever2PivotFast.position.set(0, neckPivotY, pivotZ);
    this.layerGroups.fasteners.add(lever2PivotFast);
    this.lever2Pivots.push(lever2PivotFast);

    for (const rPos of [mechanics.rRear + 8, mechanics.rFront - 8]) {
      const yPos =
        rPos < mechanics.rMid
          ? layout.lowerRearOpenDy - 2.2 - 9
          : layout.lowerFrontOpenDy - 2.2 - 10;
      const lb = createHexHeadBolt(2.0, jawBoltLen, 3.6, 3, this.materials.ss304, 'x');
      addPartToGroup(lever2PivotFast, lb, [0, yPos, rPos], [55, -20, 20]);
    }

    for (const side of [-1, 1]) {
      const sb = createHexHeadBolt(2.5, 14, 4.5, 3.5, this.materials.hardware, 'x');
      addPartToGroup(
        this.layerGroups.fasteners,
        sb,
        [side * (armX + 4), shoulderY - 2, 0],
        [side * 105, 0, 0]
      );
    }

    if (params.includeReturnSpring) {
      this.springParams = {
        spineAnchor: new THREE.Vector3(0, meta.gripTopY - 16, palmGripFrontZ + 3),
        trigLocalDz: triggerOpenDz * 0.72,
        trigLocalDy: triggerOpenDy * 0.72,
      };
      const trigWorld = new THREE.Vector3(
        0,
        neckPivotY + this.springParams.trigLocalDy,
        pivotZ + this.springParams.trigLocalDz
      );
      const springGeo = buildHelicalSpringGeometry(this.springParams.spineAnchor, trigWorld);
      this.springMesh = new THREE.Mesh(springGeo, this.materials.ss304);
      this.layerGroups.fasteners.add(this.springMesh);
    }

    // ------------------------------------------------------------------
    // 5. 18-INCH DOLL CLOTHING ENVELOPE (Wireframe)
    // ------------------------------------------------------------------
    const maxDollRx = 49;
    const maxDollRz = 32;
    const torsoEnvGeo = new THREE.CylinderGeometry(1, 0.94, params.shoulderToWaist + 16, 20, 4, true);
    torsoEnvGeo.scale(maxDollRx, 1, maxDollRz);
    const torsoEnv = new THREE.Mesh(torsoEnvGeo, this.materials.dollWire);
    torsoEnv.position.set(0, waistY + params.shoulderToWaist * 0.45, 0);
    this.layerGroups.doll.add(torsoEnv);
    this.disposables.push(torsoEnvGeo);

    for (const side of [-1, 1]) {
      const sleeveGeo = new THREE.CylinderGeometry(16, 13, params.armLength, 14, 2, true);
      const sleeve = new THREE.Mesh(sleeveGeo, this.materials.dollWire);
      sleeve.position.set(side * (params.shoulderWidth * 0.5), shoulderY - params.armLength * 0.5, 0);
      this.layerGroups.doll.add(sleeve);
      this.disposables.push(sleeveGeo);

      const pantGeo = new THREE.CylinderGeometry(20, 17, params.inseam - 8, 14, 2, true);
      const pant = new THREE.Mesh(pantGeo, this.materials.dollWire);
      pant.position.set(side * meta.legOffsetX, baseTopY + params.inseam * 0.5, 0);
      this.layerGroups.doll.add(pant);
      this.disposables.push(pantGeo);
    }

    // ------------------------------------------------------------------
    // 6. TEST WALNUT IN JAW CAVITY
    // ------------------------------------------------------------------
    const nutGeo = new THREE.SphereGeometry(15.5, 20, 16);
    nutGeo.scale(0.95, 0.9, 1.1);
    const nutMesh = new THREE.Mesh(nutGeo, this.materials.nutShell);
    nutMesh.position.set(
      0,
      neckPivotY + upperJawOffsetY - mechanics.gapFrontOpen * 0.48,
      pivotZ + mechanics.rMid + 4
    );
    nutMesh.castShadow = true;
    this.layerGroups.nut.add(nutMesh);
    this.disposables.push(nutGeo);

    this.applyVisibility();
    this.setSqueeze(this.squeeze);
    this.setExplode(this.explode);
  }

  setSqueeze(t) {
    this.squeeze = Math.min(1, Math.max(0, t));
    if (!this.kin) return;
    const state = evaluateSqueezeState(this.kin, this.squeeze);
    for (const g of this.lever2Pivots) {
      g.rotation.x = -state.theta;
    }

    if (this.springMesh && this.springParams) {
      const { spineAnchor, trigLocalDz, trigLocalDy } = this.springParams;
      const c = Math.cos(state.theta);
      const s = Math.sin(state.theta);
      const dzRot = trigLocalDz * c - trigLocalDy * s;
      const dyRot = trigLocalDz * s + trigLocalDy * c;
      const trigWorld = new THREE.Vector3(
        0,
        this.kin.layout.neckPivotY + dyRot,
        this.kin.layout.pivotZ + dzRot
      );
      this.springMesh.geometry.dispose();
      this.springMesh.geometry = buildHelicalSpringGeometry(spineAnchor, trigWorld);
    }
  }

  setExplode(t) {
    this.explode = Math.min(1, Math.max(0, t));
    for (const item of this.explodeTargets) {
      item.obj.position.copy(item.base).addScaledVector(item.delta, this.explode);
    }
  }

  setVisibility(key, val) {
    this.visibility[key] = Boolean(val);
    this.applyVisibility();
  }

  applyVisibility() {
    this.layerGroups.steel.visible = this.visibility.steel;
    this.layerGroups.jaws.visible = this.visibility.jaws;
    this.layerGroups.overlays.visible = this.visibility.overlays;
    this.layerGroups.fasteners.visible = this.visibility.fasteners;
    this.layerGroups.doll.visible = this.visibility.doll;
    this.layerGroups.nut.visible = this.visibility.nut;

    const xray = this.visibility.cheekXray;
    this.materials.cheek3mm.transparent = xray;
    this.materials.cheek3mm.opacity = xray ? 0.25 : 1.0;
    this.materials.cheek3mm.needsUpdate = true;
  }

  setCameraPreset(preset) {
    const h = this.params?.soldierHeight || 457;
    const pivotY = this.kin?.layout.neckPivotY || 304;
    const pivotZ = this.kin?.layout.pivotZ || -16;

    if (preset === 'iso') {
      this.camera.position.set(420, h * 0.78, 620);
      this.controls.target.set(0, h * 0.45, 0);
    } else if (preset === 'front') {
      this.camera.position.set(0, h * 0.48, 700);
      this.controls.target.set(0, h * 0.45, 0);
    } else if (preset === 'side') {
      this.camera.position.set(360, pivotY - 25, pivotZ);
      this.controls.target.set(0, pivotY - 25, pivotZ);
    } else if (preset === 'rear') {
      this.camera.position.set(-180, h * 0.5, -420);
      this.controls.target.set(0, h * 0.46, -20);
    } else if (preset === 'mouth') {
      this.camera.position.set(145, pivotY + 6, pivotZ + 45);
      this.controls.target.set(0, pivotY, pivotZ + 22);
    }
    this.controls.update();
  }

  resize() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  _animate() {
    this._animId = requestAnimationFrame(() => this._animate());
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    cancelAnimationFrame(this._animId);
    this._resizeObserver.disconnect();
    this._clearAssembly();
    this.controls.dispose();
    this.renderer.dispose();
  }
}
