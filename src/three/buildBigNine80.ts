import * as THREE from 'three';
import { BIG_NINE_80_PARTS, PartId } from '../data/bigNine80Data';
import { FrameColorwayConfig, ProceduralTextureSet } from './proceduralTextures';
import {
  b2t,
  b2tDir,
  b2tVec,
  bv,
  BVec3,
  catmullRom,
  createBoltGeometry,
  createCylinderBetweenGeometry,
  createExtrudedXZGeometry,
  createGearSprocketGeometry,
  createLatheGeometry,
  createLocalExtrudedGeometry,
  createLoftGeometry,
  createPlanarDecalGeometry,
  createTireSidewallDecalGeometry,
  ensureOutwardWinding,
  smoothstep,
  squircleXZProfile,
} from './bikeGeometryBuilders';

export interface BikePartHandle {
  id: PartId;
  group: THREE.Group;
  materials: (THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial)[];
  baseAnchor: THREE.Vector3;
  explodeVector: THREE.Vector3;
}

export interface BuiltBigNine80 {
  root: THREE.Group;
  parts: Map<PartId, BikePartHandle>;
  raycastTargets: THREE.Object3D[];
  applyColorway: (cfg: FrameColorwayConfig) => void;
  setXRayFrame: (enabled: boolean) => void;
  setSpinPhase: (crankRad: number) => void;
  updateLeaderLines: (visible: boolean) => void;
  getPartWorldAnchor: (id: PartId, out: THREE.Vector3) => THREE.Vector3;
  dispose: () => void;
}

// =====================================================================
// Exact 2021 Merida BIG.NINE 80 (Size M) World Anchors & Dimensions (Blender m)
// =====================================================================
const GEO_ANCHORS = {
  bb: bv(0.0, 0.0, 0.305),
  ra: bv(-0.4359, 0.0, 0.365),
  fa: bv(0.6541, 0.0, 0.365),
  stTop: bv(-0.1257, 0.0, 0.7162),
  htTop: bv(0.398, 0.0, 0.933),
  htBot: bv(0.4373, 0.0, 0.8249),
  fc: bv(0.438, 0.0, 0.8229),
  stemTarget: bv(0.464, 0.0, 1.005),
  saddleRailBase: bv(-0.205, 0.0, 0.925),
} as const;

const GEO_DIMS = {
  tireOuterR: 0.365,
  frontHubOld: 0.1,
  rearHubOld: 0.135,
  frontRotorY: 0.0347,
  rearRotorY: 0.0522,
  bbShellWidth: 0.073,
  bbShellOD: 0.042,
  htTopOD: 0.05,
  htBotOD: 0.062,
  stOD: 0.0349,
  seatpostOD: 0.0309,
  stanchionOD: 0.03,
  lowerOD: 0.039,
  rimInnerW: 0.017,
  rimOuterW: 0.023,
  tireW: 0.055,
  rotorDia: 0.16,
  rotorThick: 0.0018,
  barWidth: 0.69,
  barClampOD: 0.0318,
  barGripOD: 0.0222,
  barRise: 0.015,
  stemLen: 0.08,
  crankLen: 0.175,
  crankQ: 0.176,
  chainlineY: -0.052,
  saddleLen: 0.275,
  saddleWid: 0.145,
} as const;

const EXPLODE_VECTORS: Record<PartId, [number, number, number]> = BIG_NINE_80_PARTS.reduce(
  (acc, part) => {
    acc[part.id] = part.explodeVector;
    return acc;
  },
  {} as Record<PartId, [number, number, number]>
);

// =====================================================================
// Exact 2D Chain Tangent & Arc Helpers (ported from 05_drivetrain_cables.py)
// =====================================================================
function tangentSegment2D(
  c1: [number, number],
  r1: number,
  s1: number,
  c2: [number, number],
  r2: number,
  s2: number
): [number, number] {
  const dx = c2[0] - c1[0];
  const dz = c2[1] - c1[1];
  const d = Math.hypot(dx, dz);
  const base = Math.atan2(dz, dx);
  const val = Math.max(-0.999, Math.min(0.999, (r1 * s1 - r2 * s2) / Math.max(1e-6, d)));
  const phi = base + Math.asin(val);
  const a1 = Math.atan2(-s1 * Math.cos(phi), s1 * Math.sin(phi));
  const a2 = Math.atan2(-s2 * Math.cos(phi), s2 * Math.sin(phi));
  return [a1, a2];
}

function sampleArc2D(
  c: [number, number],
  r: number,
  aStart: number,
  aEnd: number,
  spin: number,
  stepArc = 0.004
): [number, number][] {
  let da = (aEnd - aStart) % (2 * Math.PI);
  if (da < 0) da += 2 * Math.PI;
  if (spin < 0) {
    da = da - 2 * Math.PI;
    if (Math.abs(da) < 1e-6) da = 0;
  }
  const arcLen = Math.abs(da) * r;
  const nSteps = Math.max(2, Math.ceil(arcLen / stepArc));
  const pts: [number, number][] = [];
  for (let k = 0; k < nSteps; k++) {
    const t = k / nSteps;
    const ang = aStart + da * t;
    pts.push([c[0] + r * Math.cos(ang), c[1] + r * Math.sin(ang)]);
  }
  return pts;
}

/**
 * Create a single merged tread-knob cluster BufferGeometry in local wheel-surface coords:
 * local +X = tangent, local +Y = radial out (Three.js), local +Z = lateral (-Blender Y).
 */
function createTreadClusterGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];

  const addKnob = (
    cx: number,
    cy: number,
    cz: number,
    lx: number,
    ly: number,
    hz: number,
    yawDeg = 0,
    rollDeg = 0,
    taper = 0.74,
    ramp = 0
  ) => {
    // Build in Blender local (x=tangent, y=lateral, z=radial), then convert (x, y, z) -> Three.js (x, z, -y)
    const bot = [
      new THREE.Vector3(-lx * 0.5, -ly * 0.5, 0),
      new THREE.Vector3(+lx * 0.5, -ly * 0.5, 0),
      new THREE.Vector3(+lx * 0.5, +ly * 0.5, 0),
      new THREE.Vector3(-lx * 0.5, +ly * 0.5, 0),
    ];
    const top = [
      new THREE.Vector3(-lx * 0.5 * taper, -ly * 0.5 * taper, hz * (1 - ramp)),
      new THREE.Vector3(+lx * 0.5 * taper, -ly * 0.5 * taper, hz),
      new THREE.Vector3(+lx * 0.5 * taper, +ly * 0.5 * taper, hz),
      new THREE.Vector3(-lx * 0.5 * taper, +ly * 0.5 * taper, hz * (1 - ramp)),
    ];
    const eul = new THREE.Euler(THREE.MathUtils.degToRad(rollDeg), 0, THREE.MathUtils.degToRad(yawDeg), 'XYZ');
    const offset = new THREE.Vector3(cx, cy, cz);
    const baseIdx = positions.length / 3;

    for (const v of [...bot, ...top]) {
      const p = v.clone().applyEuler(eul).add(offset);
      // Local Blender (tang, lat, rad) -> Local Three.js (tang, rad, -lat)
      positions.push(p.x, p.z, -p.y);
    }

    // Bottom face (0..3) and top face (4..7)
    indices.push(baseIdx + 0, baseIdx + 3, baseIdx + 2, baseIdx + 0, baseIdx + 2, baseIdx + 1);
    indices.push(baseIdx + 4, baseIdx + 5, baseIdx + 6, baseIdx + 4, baseIdx + 6, baseIdx + 7);
    for (let k = 0; k < 4; k++) {
      const kn = (k + 1) % 4;
      indices.push(baseIdx + k, baseIdx + kn, baseIdx + 4 + kn);
      indices.push(baseIdx + k, baseIdx + 4 + kn, baseIdx + 4 + k);
    }
  };

  // MERIDA K1080 staggered ramped XC tread blocks
  addKnob(-0.0085, -0.0038, -0.0012, 0.0115, 0.0055, 0.0057, 12, 0, 0.74, 0.22);
  addKnob(-0.0085, +0.0038, -0.0012, 0.0115, 0.0055, 0.0057, -12, 0, 0.74, 0.22);
  addKnob(+0.0105, 0.0, -0.0012, 0.012, 0.0085, 0.0057, 0, 0, 0.72, 0.18);
  addKnob(+0.0005, -0.0135, -0.0038, 0.011, 0.0068, 0.0058, -22, -16, 0.72, 0);
  addKnob(+0.0005, +0.0135, -0.0038, 0.011, 0.0068, 0.0058, +22, +16, 0.72, 0);
  addKnob(-0.0095, -0.0215, -0.0082, 0.0135, 0.0065, 0.0066, 14, -34, 0.7, 0);
  addKnob(+0.0095, -0.022, -0.0085, 0.0095, 0.0062, 0.0065, -10, -36, 0.72, 0);
  addKnob(-0.0095, +0.0215, -0.0082, 0.0135, 0.0065, 0.0066, -14, +34, 0.7, 0);
  addKnob(+0.0095, +0.022, -0.0085, 0.0095, 0.0062, 0.0065, +10, +36, 0.72, 0);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return ensureOutwardWinding(geo);
}

/**
 * Create figure-8 chain link plate + pin/roller prototype BufferGeometries in local chain space:
 * local +X = chain travel, local +Y = radial, local +Z = lateral.
 */
function createChainLinkGeometries(): { outerGeo: THREE.BufferGeometry; innerGeo: THREE.BufferGeometry } {
  const halfP = 0.0127 * 0.5;

  const makeLink = (
    yOff: number,
    plateThick: number,
    plateH: number,
    pinR: number,
    pinLen: number
  ): THREE.BufferGeometry => {
    const profile: [number, number][] = [
      [-halfP - 0.0036, 0],
      [-halfP - 0.0026, +plateH * 0.48],
      [-halfP + 0.0022, +plateH * 0.48],
      [0, +plateH * 0.34],
      [+halfP - 0.0022, +plateH * 0.48],
      [+halfP + 0.0026, +plateH * 0.48],
      [+halfP + 0.0036, 0],
      [+halfP + 0.0026, -plateH * 0.48],
      [+halfP - 0.0022, -plateH * 0.48],
      [0, -plateH * 0.34],
      [-halfP + 0.0022, -plateH * 0.48],
      [-halfP - 0.0026, -plateH * 0.48],
    ];
    const shape = new THREE.Shape();
    profile.forEach(([x, y], i) => {
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    });
    shape.closePath();

    const parts: THREE.BufferGeometry[] = [];
    for (const s of [-1, 1]) {
      const pGeo = new THREE.ExtrudeGeometry(shape, { depth: plateThick, bevelEnabled: false });
      pGeo.translate(0, 0, s * yOff - plateThick * 0.5);
      parts.push(pGeo);
    }
    for (const sx of [-halfP, halfP]) {
      const cGeo = new THREE.CylinderGeometry(pinR, pinR, pinLen, 8);
      cGeo.rotateX(Math.PI / 2);
      cGeo.translate(sx, 0, 0);
      parts.push(cGeo.toNonIndexed());
      cGeo.dispose();
    }

    // Merge non-indexed geometries
    let totalVerts = 0;
    for (const g of parts) totalVerts += g.getAttribute('position').count;
    const mergedPos = new Float32Array(totalVerts * 3);
    const mergedNorm = new Float32Array(totalVerts * 3);
    let offset = 0;
    for (const g of parts) {
      g.computeVertexNormals();
      const pos = g.getAttribute('position') as THREE.BufferAttribute;
      const norm = g.getAttribute('normal') as THREE.BufferAttribute;
      mergedPos.set(pos.array as Float32Array, offset * 3);
      mergedNorm.set(norm.array as Float32Array, offset * 3);
      offset += pos.count;
      g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(mergedPos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(mergedNorm, 3));
    return out;
  };

  return {
    outerGeo: makeLink(0.0024, 0.00085, 0.008, 0.0018, 0.0058),
    innerGeo: makeLink(0.00155, 0.00075, 0.0074, 0.00365, 0.0023),
  };
}

/**
 * Create a ventilated slotted Shimano RT10 160mm Centerlock rotor track geometry.
 */
function createRT10RotorTrackGeometry(
  centerB: THREE.Vector3,
  rotorY: number,
  pivotB: THREE.Vector3
): THREE.BufferGeometry {
  const rOut = GEO_DIMS.rotorDia * 0.5; // 0.080
  const rIn = 0.0645;
  const halfT = GEO_DIMS.rotorThick * 0.5;
  const nBays = 15;
  const subPerBay = 6;
  const nAng = nBays * subPerBay;
  const rLevels = [rIn, rIn + 0.0042, rIn + 0.0082, rIn + 0.0115, rOut];

  const positions: number[] = [];
  const indices: number[] = [];

  const gridF: number[][] = [];
  const gridB: number[][] = [];
  for (let ir = 0; ir < rLevels.length; ir++) {
    const rBase = rLevels[ir];
    const ringF: number[] = [];
    const ringB: number[] = [];
    for (let ia = 0; ia < nAng; ia++) {
      const ang = (2 * Math.PI * ia) / nAng;
      let r = rBase;
      if (ir === rLevels.length - 1) r += 0.0007 * Math.sin(nBays * ang);
      const bx = centerB.x + r * Math.cos(ang);
      const bz = centerB.z + r * Math.sin(ang);
      const idxF = positions.length / 3;
      positions.push(bx - pivotB.x, bz - pivotB.z, -(rotorY + halfT - pivotB.y));
      const idxB = positions.length / 3;
      positions.push(bx - pivotB.x, bz - pivotB.z, -(rotorY - halfT - pivotB.y));
      ringF.push(idxF);
      ringB.push(idxB);
    }
    gridF.push(ringF);
    gridB.push(ringB);
  }

  const solid: boolean[][] = Array.from({ length: rLevels.length - 1 }, () =>
    Array.from({ length: nAng }, () => true)
  );
  for (let ia = 0; ia < nAng; ia++) {
    const loc = ia % subPerBay;
    if (loc === 1) solid[1][ia] = false;
    if (loc === 4) solid[2][ia] = false;
  }

  const pushQuad = (a: number, b: number, c: number, d: number) => {
    indices.push(a, b, c, a, c, d);
  };

  for (let ir = 0; ir < rLevels.length - 1; ir++) {
    for (let ia = 0; ia < nAng; ia++) {
      if (!solid[ir][ia]) continue;
      const ian = (ia + 1) % nAng;
      const iap = (ia - 1 + nAng) % nAng;
      pushQuad(gridF[ir][ia], gridF[ir + 1][ia], gridF[ir + 1][ian], gridF[ir][ian]);
      pushQuad(gridB[ir][ia], gridB[ir][ian], gridB[ir + 1][ian], gridB[ir + 1][ia]);
      if (ir === 0 || !solid[ir - 1][ia]) {
        pushQuad(gridB[ir][ia], gridF[ir][ia], gridF[ir][ian], gridB[ir][ian]);
      }
      if (ir === rLevels.length - 2 || !solid[ir + 1][ia]) {
        pushQuad(gridF[ir + 1][ia], gridB[ir + 1][ia], gridB[ir + 1][ian], gridF[ir + 1][ian]);
      }
      if (!solid[ir][iap]) {
        pushQuad(gridB[ir][ia], gridB[ir + 1][ia], gridF[ir + 1][ia], gridF[ir][ia]);
      }
      if (!solid[ir][ian]) {
        pushQuad(gridF[ir][ian], gridF[ir + 1][ian], gridB[ir + 1][ian], gridB[ir][ian]);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return ensureOutwardWinding(geo);
}

/**
 * Build the complete 2021 Merida BIG.NINE 80 (Size M) 3D interactive model.
 */
export function buildBigNine80(
  textures: ProceduralTextureSet,
  initialColorway: FrameColorwayConfig
): BuiltBigNine80 {
  const root = new THREE.Group();
  root.name = 'MeridaBigNine80_2021_M';

  const parts = new Map<PartId, BikePartHandle>();
  const raycastTargets: THREE.Object3D[] = [];
  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMats.push(m);
    return m;
  };

  // Dedicated Frame Paint Materials (shared color/clearcoat, supports colorway swap & X-Ray mode)
  const framePaintMaterials: THREE.MeshPhysicalMaterial[] = [];
  const frameDecalMaterials: THREE.MeshStandardMaterial[] = [];

  const makeFramePaintMat = () => {
    const m = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(initialColorway.baseHex),
        metalness: initialColorway.metalness,
        roughness: initialColorway.roughness,
        clearcoat: initialColorway.clearcoat,
        clearcoatRoughness: initialColorway.clearcoatRoughness,
        bumpMap: textures.paintFlakeBump,
        bumpScale: 0.0006,
      })
    );
    framePaintMaterials.push(m);
    return m;
  };

  const makeDecalMat = (map: THREE.Texture, tintHex = '#FFFFFF', isFrameDecal = false) => {
    const m = trackMat(
      new THREE.MeshStandardMaterial({
        map,
        color: new THREE.Color(tintHex),
        transparent: true,
        alphaTest: 0.05,
        depthWrite: false,
        roughness: 0.25,
        metalness: 0.05,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    if (isFrameDecal) frameDecalMaterials.push(m);
    return m;
  };

  // Part registration helper so every part has independent highlight/opacity/emissive materials
  const makePart = (id: PartId, anchorB: THREE.Vector3): BikePartHandle => {
    const group = new THREE.Group();
    group.name = `part_${id}`;
    root.add(group);
    const ev = EXPLODE_VECTORS[id];
    const handle: BikePartHandle = {
      id,
      group,
      materials: [],
      baseAnchor: b2tVec(anchorB),
      explodeVector: new THREE.Vector3(ev[0], ev[1], ev[2]),
    };
    parts.set(id, handle);
    return handle;
  };

  const regMat = <T extends THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial>(
    part: BikePartHandle,
    mat: T
  ): T => {
    if (!part.materials.includes(mat)) part.materials.push(mat);
    return mat;
  };

  const addMesh = (
    part: BikePartHandle,
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial,
    opts: { castShadow?: boolean; receiveShadow?: boolean; raycast?: boolean } = {}
  ): THREE.Mesh => {
    trackGeo(geo);
    regMat(part, mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = opts.castShadow ?? true;
    mesh.receiveShadow = opts.receiveShadow ?? true;
    mesh.userData.partId = part.id;
    parent.add(mesh);
    if (opts.raycast !== false) {
      raycastTargets.push(mesh);
    }
    return mesh;
  };

  const makeStdMat = (
    part: BikePartHandle,
    params: THREE.MeshStandardMaterialParameters
  ): THREE.MeshStandardMaterial => {
    const m = trackMat(new THREE.MeshStandardMaterial(params));
    return regMat(part, m);
  };

  const { bb, ra, fa, stTop, htTop, htBot, fc, stemTarget, saddleRailBase } = GEO_ANCHORS;
  const uHt = htTop.clone().sub(htBot).normalize();
  const uSt = stTop.clone().sub(bb).normalize();
  const uDn = uHt.clone().negate();
  const uFwd = bv(uHt.z, 0, -uHt.x).normalize();
  const htLen = htTop.distanceTo(htBot);

  // Shared cross-module anchors (populated during build, matching Blender `scene[...]` dict)
  const dtPortL = bv(0, 0, 0);
  const dtPortR = bv(0, 0, 0);
  const bbCableExit = bb.clone().add(bv(-0.01, 0, -0.0205));
  const rdHangerPos = bv(ra.x + 0.006, -(GEO_DIMS.rearHubOld * 0.5 + 0.0105), ra.z - 0.031);
  const rearPmRear = bv(ra.x + 0.056, GEO_DIMS.rearRotorY, ra.z + 0.01);
  const rearPmFront = rearPmRear
    .clone()
    .add(bv(0.072, 0, -0.016).normalize().multiplyScalar(0.0742));
  const frontPmMid = bv(fa.x, GEO_DIMS.frontRotorY, fa.z)
    .addScaledVector(uFwd, -0.085)
    .addScaledVector(uHt, 0.034);
  const frontPmBot = frontPmMid.clone().addScaledVector(uDn, 0.0371);
  const frontPmTop = frontPmMid.clone().addScaledVector(uHt, 0.0371);

  const leverHoseL = bv(0, 0, 0);
  const leverHoseR = bv(0, 0, 0);
  const shifterCableExit = bv(0, 0, 0);
  const caliperHoseFront = bv(0, 0, 0);
  const caliperHoseRear = bv(0, 0, 0);
  const rdCablePort = bv(0, 0, 0);

  // Spin groups for live drivetrain & wheelset animation
  let frontWheelSpinGroup = new THREE.Group();
  let rearWheelSpinGroup = new THREE.Group();
  let frontRotorSpinGroup = new THREE.Group();
  let rearRotorSpinGroup = new THREE.Group();
  let cassetteSpinGroup = new THREE.Group();
  let crankSpinGroup = new THREE.Group();
  let pedalRightGroup = new THREE.Group();
  let pedalLeftGroup = new THREE.Group();
  let upperPulleySpinGroup = new THREE.Group();
  let lowerPulleySpinGroup = new THREE.Group();

  // =========================================================================
  // 1. FRAME — 2021 BIG.NINE TFS III 6061 Aluminum (Glossy Metallic Blue)
  // =========================================================================
  const framePart = makePart('frame', bv(0.11, 0, 0.61));
  const matFrameBlue = regMat(framePart, makeFramePaintMat());
  const matFrameBlack = makeStdMat(framePart, { color: 0x171a20, metalness: 0.72, roughness: 0.34 });
  const matFrameSteel = makeStdMat(framePart, { color: 0xcbd5e1, metalness: 0.94, roughness: 0.22 });
  const matCable = makeStdMat(framePart, { color: 0x14161b, metalness: 0.1, roughness: 0.36 });
  const matDtDecal = regMat(
    framePart,
    makeDecalMat(textures.downTubeDecalMap, initialColorway.decalTintHex, true)
  );
  const matTtDecal = regMat(
    framePart,
    makeDecalMat(textures.topTubeStripeMap, initialColorway.decalTintHex, true)
  );

  // 1a. X-Taper Conical Head Tube
  const rHtBot = GEO_DIMS.htBotOD * 0.5;
  const rHtTop = GEO_DIMS.htTopOD * 0.5;
  const htProf: [number, number][] = [
    [rHtBot - 0.0035, 0.006],
    [rHtBot, 0.0075],
    [rHtBot, 0.024],
    [rHtBot - 0.0018, 0.038],
    [0.0256, 0.066],
    [0.025, 0.09],
    [rHtTop + 0.001, 0.104],
    [rHtTop + 0.001, htLen - 0.0015],
    [rHtTop - 0.0028, htLen],
    [rHtTop - 0.0035, htLen - 0.004],
    [rHtBot - 0.005, 0.01],
  ];
  addMesh(
    framePart,
    framePart.group,
    createLatheGeometry(htProf, { segs: 32, centerB: htBot, alignAxisB: uHt, closed: true }),
    matFrameBlue
  );

  // 1b. Iconic Merida Hydroformed S-Bend Down Tube + Dual-Side Italic MERIDA Decal
  const htDtJoin = htBot.clone().addScaledVector(uHt, 0.052);
  const dtPts = catmullRom(
    [
      bb.clone().add(bv(0.004, 0, 0.008)),
      bb.clone().add(bv(0.092, 0, 0.145)),
      bb.clone().add(bv(0.188, 0, 0.296)),
      bb.clone().add(bv(0.278, 0, 0.435)),
      bb.clone().add(bv(0.332, 0, 0.512)),
      htDtJoin.clone().add(bv(-0.032, 0, -0.016)),
      htDtJoin.clone().add(bv(0.002, 0, 0.002)),
    ],
    6
  );
  const dtGeo = createLoftGeometry(
    dtPts,
    (u) => {
      const flareBB = 0.004 * (1 - smoothstep(0, 0.14, u));
      const flareHT = 0.006 * smoothstep(0.76, 1, u);
      const rLat = 0.0205 + 0.0018 * u + flareBB * 0.8 + flareHT * 0.6;
      const rVert = 0.0215 + 0.0045 * u + flareBB * 0.7 + flareHT * 1.1;
      return [rLat, rVert];
    },
    { segs: 26, profileFn: squircleXZProfile(0.8, 0.84) }
  );
  addMesh(framePart, framePart.group, dtGeo, matFrameBlue);

  // Planar MERIDA decal overlay on BOTH flanks of Down Tube
  {
    const dtP0 = bb.clone().add(bv(0.085, 0, 0.132));
    const dtP1 = bb.clone().add(bv(0.305, 0, 0.472));
    const uDt = dtP1.clone().sub(dtP0).normalize();
    const vDt = bv(-uDt.z, 0, uDt.x).normalize();
    const dtDecalGeo = createPlanarDecalGeometry(dtGeo, {
      originB: dtP0,
      uAxisB: uDt,
      vAxisB: vDt,
      uRange: [0, dtP1.distanceTo(dtP0)],
      vRange: [-0.025, 0.025],
      flipUOnPosY: true,
      sideFilter: (wn) => Math.abs(wn.y) > 0.4,
    });
    addMesh(framePart, framePart.group, dtDecalGeo, matDtDecal, {
      castShadow: false,
      receiveShadow: false,
      raycast: false,
    });
  }

  // Molded Black Internal Cable Routing Ports on both sides of upper Down Tube
  {
    const idxPort = Math.floor(dtPts.length * 0.82);
    const pPortC = dtPts[idxPort];
    const tPort = dtPts[idxPort + 1].clone().sub(dtPts[idxPort - 1]).normalize();
    for (const side of [1, -1]) {
      const pPos = bv(pPortC.x, side * 0.0215, pPortC.z + 0.003);
      if (side > 0) dtPortL.copy(pPos);
      else dtPortR.copy(pPos);
      addMesh(
        framePart,
        framePart.group,
        createCylinderBetweenGeometry(
          pPos.clone().addScaledVector(tPort, -0.011),
          pPos.clone().addScaledVector(tPort, 0.011),
          0.005,
          0.005,
          12,
          undefined,
          [1, 0.55, 1]
        ),
        matFrameBlack
      );
    }
    addMesh(
      framePart,
      framePart.group,
      createCylinderBetweenGeometry(
        bbCableExit.clone().add(bv(-0.008, 0, 0.002)),
        bbCableExit.clone().add(bv(0.008, 0, 0.002)),
        0.0045,
        0.0045,
        10,
        undefined,
        [1, 1.8, 0.45]
      ),
      matFrameBlack
    );
  }

  // 1c. Hydroformed Flattened Sloping Top Tube + Glossy White Top Stripe
  const htTtJoin = htTop.clone().addScaledVector(uHt, -0.022);
  const stTtJoin = stTop.clone().addScaledVector(uSt, -0.074);
  const ttPts = catmullRom(
    [
      htTtJoin.clone().add(bv(0.004, 0, 0.001)),
      htTtJoin.clone().add(bv(-0.062, 0, -0.028)),
      bv(0.22, 0, 0.822),
      bv(0.088, 0, 0.752),
      bv(-0.018, 0, 0.692),
      bv(-0.068, 0, 0.664),
      stTtJoin.clone().add(bv(-0.004, 0, -0.002)),
    ],
    6
  );
  const ttGeo = createLoftGeometry(
    ttPts,
    (u) => {
      const flareHT = 0.0045 * (1 - smoothstep(0, 0.16, u));
      const flareST = 0.003 * smoothstep(0.84, 1, u);
      const rLat = 0.0225 - 0.0055 * u + flareHT * 0.4 + flareST * 0.25;
      const rVert = 0.0165 - 0.0048 * u + flareHT * 0.8 + flareST * 0.6;
      return [rLat, rVert];
    },
    { segs: 26, profileFn: squircleXZProfile(0.8, 0.78, -0.18) }
  );
  addMesh(framePart, framePart.group, ttGeo, matFrameBlue);

  // White Top Tube Accent Stripe
  {
    const ttP0 = htTop.clone().addScaledVector(uHt, -0.015);
    const ttP1 = stTop.clone().addScaledVector(uSt, -0.074);
    const uTt = ttP1.clone().sub(ttP0).normalize();
    const ttDecalGeo = createPlanarDecalGeometry(ttGeo, {
      originB: ttP0,
      uAxisB: uTt,
      vAxisB: bv(0, 1, 0),
      uRange: [0.015, ttP1.distanceTo(ttP0) * 0.88],
      vRange: [-0.024, 0.024],
      flipUOnPosY: false,
      sideFilter: (wn) => wn.z > 0.48,
    });
    addMesh(framePart, framePart.group, ttDecalGeo, matTtDecal, {
      castShadow: false,
      receiveShadow: false,
      raycast: false,
    });
  }

  // 1d. Seat Tube + BSA 73mm BB Shell + Smooth-Weld Gussets
  const rSt = GEO_DIMS.stOD * 0.5;
  const stPts = catmullRom(
    [
      bb,
      bb.clone().addScaledVector(uSt, 0.07),
      bb.clone().addScaledVector(uSt, 0.22),
      bb.clone().addScaledVector(uSt, 0.36),
      stTop,
    ],
    5
  );
  addMesh(
    framePart,
    framePart.group,
    createLoftGeometry(
      stPts,
      (u) => {
        const r = rSt + 0.0025 * (1 - smoothstep(0, 0.14, u));
        return [r, r];
      },
      { segs: 24 }
    ),
    matFrameBlue
  );

  const bbHalf = GEO_DIMS.bbShellWidth * 0.5;
  const bbR = GEO_DIMS.bbShellOD * 0.5;
  addMesh(
    framePart,
    framePart.group,
    createLatheGeometry(
      [
        [0.0155, -bbHalf],
        [bbR, -bbHalf],
        [bbR, +bbHalf],
        [0.0155, +bbHalf],
      ],
      { segs: 32, axis: 'Y', centerB: bb, closed: true }
    ),
    matFrameBlue
  );

  // Smooth Welding HT Gusset & ST Junction
  const gussetPts = catmullRom(
    [
      htDtJoin.clone().add(bv(-0.024, 0, -0.012)),
      htBot.clone().addScaledVector(uHt, 0.072).add(bv(-0.014, 0, 0)),
      htTtJoin.clone().add(bv(-0.024, 0, -0.01)),
    ],
    4
  );
  addMesh(
    framePart,
    framePart.group,
    createLoftGeometry(
      gussetPts,
      (u) => [0.021 * (0.94 + 0.08 * Math.sin(u * Math.PI)), 0.022],
      { segs: 18 }
    ),
    matFrameBlue
  );
  addMesh(
    framePart,
    framePart.group,
    createCylinderBetweenGeometry(
      stTtJoin.clone().addScaledVector(uSt, -0.028),
      stTtJoin.clone().addScaledVector(uSt, 0.02),
      0.0198,
      0.0188,
      20
    ),
    matFrameBlue
  );

  // 1e. Dropouts, Derailleur Hanger, Asymmetric Chainstays, Continuous Seatstays, Inboard Rear Brake Mount
  const halfOldR = GEO_DIMS.rearHubOld * 0.5;
  for (const side of [1, -1]) {
    const yDrop = side * (halfOldR + 0.0045);
    const dropoutPoly: [number, number][] = [
      [ra.x - 0.018, ra.z + 0.009],
      [ra.x - 0.009, ra.z + 0.022],
      [ra.x + 0.02, ra.z + 0.028],
      [ra.x + 0.036, ra.z + 0.004],
      [ra.x + 0.028, ra.z - 0.017],
      [ra.x - 0.008, ra.z - 0.018],
      [ra.x - 0.02, ra.z - 0.006],
    ];
    addMesh(
      framePart,
      framePart.group,
      createExtrudedXZGeometry(dropoutPoly, yDrop - 0.0042, yDrop + 0.0042),
      matFrameBlue
    );
  }

  // Replaceable Black Derailleur Hanger (-Y drive side)
  {
    const yh = -(halfOldR + 0.0105);
    const hangerPoly: [number, number][] = [
      [ra.x - 0.008, ra.z + 0.006],
      [ra.x + 0.01, ra.z + 0.006],
      [ra.x + 0.015, ra.z - 0.028],
      [ra.x + 0.01, ra.z - 0.041],
      [ra.x - 0.002, ra.z - 0.041],
      [ra.x - 0.009, ra.z - 0.022],
    ];
    addMesh(
      framePart,
      framePart.group,
      createExtrudedXZGeometry(hangerPoly, yh - 0.0032, yh + 0.0032),
      matFrameBlack
    );
  }

  // Asymmetric Chainstays (drive-side inward yoke clears 30T chainring cleanly!)
  for (const side of [1, -1]) {
    const isDrive = side < 0;
    const csCtrl: BVec3[] = isDrive
      ? [
          [bb.x - 0.006, -0.024, bb.z - 0.008],
          [-0.058, -0.03, bb.z - 0.004],
          [-0.118, -0.044, bb.z + 0.002],
          [-0.215, -0.056, bb.z + 0.014],
          [-0.325, -0.064, bb.z + 0.03],
          [ra.x + 0.026, -(halfOldR + 0.003), ra.z - 0.006],
        ]
      : [
          [bb.x - 0.006, +0.025, bb.z - 0.008],
          [-0.075, +0.044, bb.z - 0.003],
          [-0.185, +0.055, bb.z + 0.01],
          [-0.315, +0.064, bb.z + 0.029],
          [ra.x + 0.026, +(halfOldR + 0.003), ra.z - 0.006],
        ];
    const csPts = catmullRom(csCtrl, 5);
    addMesh(
      framePart,
      framePart.group,
      createLoftGeometry(
        csPts,
        (u) => {
          const dimple = isDrive ? Math.exp(-Math.pow((u - 0.16) / 0.1, 2)) : 0;
          const rLat = Math.max(0.0048, 0.0088 * (1 - 0.22 * u) - 0.0035 * dimple);
          const rVert = Math.max(0.0065, 0.014 * (1 - 0.34 * u) + 0.002 * dimple);
          return [rLat, rVert];
        },
        { segs: 16, profileFn: squircleXZProfile(0.8, 0.8) }
      ),
      matFrameBlue
    );
  }
  addMesh(
    framePart,
    framePart.group,
    createCylinderBetweenGeometry([-0.045, -0.036, bb.z - 0.004], [-0.045, 0.038, bb.z - 0.004], 0.008, 0.008, 12),
    matFrameBlue
  );

  // Continuous-line Sloping Seatstays
  const stSsJoin = stTop.clone().addScaledVector(uSt, -0.09);
  for (const side of [1, -1]) {
    const ssPts = catmullRom(
      [
        [stSsJoin.x, side * 0.014, stSsJoin.z],
        [stSsJoin.x - 0.068, side * 0.046, stSsJoin.z - 0.056],
        [-0.268, side * 0.057, 0.502],
        [-0.365, side * 0.064, 0.422],
        [ra.x + 0.016, side * (halfOldR + 0.004), ra.z + 0.016],
      ],
      5
    );
    addMesh(
      framePart,
      framePart.group,
      createLoftGeometry(
        ssPts,
        (u) => [0.0068 * (1 - 0.16 * u), 0.0092 * (1 - 0.2 * u)],
        { segs: 16, profileFn: squircleXZProfile(0.84, 0.84) }
      ),
      matFrameBlue
    );
  }
  addMesh(
    framePart,
    framePart.group,
    createCylinderBetweenGeometry([-0.185, -0.048, 0.568], [-0.185, 0.048, 0.568], 0.0062, 0.0062, 12),
    matFrameBlue
  );

  // Inboard Chainstay Post-Mount Disc Brake Tabs
  for (const pTop of [rearPmRear, rearPmFront]) {
    const pBot = pTop.clone().add(bv(0, 0.008, -0.02));
    addMesh(framePart, framePart.group, createCylinderBetweenGeometry(pBot, pTop, 0.0065, 0.0058, 14), matFrameBlue);
  }
  addMesh(
    framePart,
    framePart.group,
    createCylinderBetweenGeometry(
      rearPmRear.clone().add(bv(0, 0.005, -0.012)),
      rearPmFront.clone().add(bv(0, 0.005, -0.012)),
      0.0072,
      0.0068,
      12
    ),
    matFrameBlue
  );

  // M5 Stainless Bottle Cage Bolts (2 on DownTube, 2 on SeatTube)
  {
    const idxB = Math.floor(dtPts.length * 0.34);
    const dtP1 = dtPts[idxB];
    const dtT1 = dtPts[idxB + 1].clone().sub(dtPts[idxB - 1]).normalize();
    const dtN1 = bv(-dtT1.z, 0, dtT1.x).normalize();
    for (const sOff of [-0.032, 0.032]) {
      const loc = dtP1.clone().addScaledVector(dtT1, sOff).addScaledVector(dtN1, 0.0235);
      addMesh(framePart, framePart.group, createBoltGeometry(loc, dtN1, 0.0042, 0.004), matFrameSteel);
    }
    const stN = bv(uSt.z, 0, -uSt.x).normalize();
    for (const h of [0.155, 0.219]) {
      const loc = bb.clone().addScaledVector(uSt, h).addScaledVector(stN, rSt + 0.0005);
      addMesh(framePart, framePart.group, createBoltGeometry(loc, stN, 0.0042, 0.004), matFrameSteel);
    }
  }

  // =========================================================================
  // 2. BOTTOM BRACKET — Shimano BSA 73mm External Bearing Cups + Internal Sleeve
  // =========================================================================
  const bbPart = makePart('bottom_bracket', bb);
  const matBBCup = makeStdMat(bbPart, { color: 0x161920, metalness: 0.78, roughness: 0.28 });
  const matBBSleeve = makeStdMat(bbPart, { color: 0x334155, metalness: 0.15, roughness: 0.55 });

  // External Shimano BSA Bearing Cups (R Drive -Y & L Non-Drive +Y)
  for (const side of [-1, 1]) {
    const y0 = side * bbHalf;
    const y1 = side * (bbHalf + 0.011);
    const cupProf: [number, number][] = [
      [0.0122, y0],
      [0.0218, y0],
      [0.0222, y0 + side * 0.0025],
      [0.0222, y1 - side * 0.0018],
      [0.0205, y1],
      [0.0122, y1],
    ];
    addMesh(
      bbPart,
      bbPart.group,
      createLatheGeometry(cupProf, { segs: 28, axis: 'Y', centerB: bb, closed: true }),
      matBBCup
    );
  }
  // Internal Waterproof Center Sleeve (clearly visible in X-Ray & Exploded view!)
  addMesh(
    bbPart,
    bbPart.group,
    createLatheGeometry(
      [
        [0.0125, -bbHalf],
        [0.0155, -bbHalf],
        [0.0155, +bbHalf],
        [0.0125, +bbHalf],
      ],
      { segs: 24, axis: 'Y', centerB: bb, closed: true }
    ),
    matBBSleeve
  );

  // =========================================================================
  // 3. FORK — RockShox Judy TK Coil 100mm (Bright Chrome 30mm Stanchions!)
  // =========================================================================
  const forkPart = makePart('fork', bv(0.55, 0, 0.58));
  const matForkBlack = makeStdMat(forkPart, { color: 0x14171d, metalness: 0.52, roughness: 0.34 });
  const matForkChrome = makeStdMat(forkPart, { color: 0xe6eaf0, metalness: 0.96, roughness: 0.12 });
  const matForkDial = makeStdMat(forkPart, { color: 0x262c36, metalness: 0.72, roughness: 0.3 });
  const matForkRubber = makeStdMat(forkPart, { color: 0x15171b, metalness: 0.0, roughness: 0.8 });
  const matForkDecal = regMat(forkPart, makeDecalMat(textures.forkRockShoxMap, '#FFFFFF', false));

  const dDn = fa.clone().sub(fc).dot(uDn);
  const halfSpan = 0.063;
  const rStanchion = GEO_DIMS.stanchionOD * 0.5;
  const rLower = GEO_DIMS.lowerOD * 0.5;
  const halfOldF = GEO_DIMS.frontHubOld * 0.5;
  const crownDrop = 0.02;
  const crownOffset = 0.028;
  const legTopCenter = fc.clone().addScaledVector(uDn, crownDrop).addScaledVector(uFwd, crownOffset);

  // Tapered Steerer Tube (visible inside Head Tube during X-Ray or Exploded view!)
  const steererTop = htTop.clone().addScaledVector(uHt, 0.068);
  addMesh(
    forkPart,
    forkPart.group,
    createCylinderBetweenGeometry(fc.clone().addScaledVector(uHt, -0.012), steererTop, 0.0195, 0.0143, 20),
    matForkBlack
  );

  // Sculpted Forged Black Fork Crown
  const crownPts = catmullRom(
    [
      legTopCenter.clone().add(bv(0, -halfSpan - 0.01, 0)),
      legTopCenter.clone().add(bv(0, -halfSpan * 0.58, 0)).addScaledVector(uHt, 0.008).addScaledVector(uFwd, -0.008),
      fc.clone().addScaledVector(uDn, 0.007).addScaledVector(uFwd, 0.004),
      legTopCenter.clone().add(bv(0, +halfSpan * 0.58, 0)).addScaledVector(uHt, 0.008).addScaledVector(uFwd, -0.008),
      legTopCenter.clone().add(bv(0, +halfSpan + 0.01, 0)),
    ],
    5
  );
  addMesh(
    forkPart,
    forkPart.group,
    createLoftGeometry(
      crownPts,
      (u) => {
        const cB = 0.005 * Math.exp(-Math.pow((u - 0.5) / 0.16, 2));
        const eB = 0.003 * (Math.exp(-Math.pow(u / 0.14, 2)) + Math.exp(-Math.pow((1 - u) / 0.14, 2)));
        return [0.0175 + cB + eB, 0.0155 + cB * 0.5 + eB * 0.4];
      },
      { segs: 18, profileFn: squircleXZProfile(0.78, 0.78), initUp: uHt }
    ),
    matForkBlack
  );

  // Crown Sockets, TurnKey Lockout Dial + Lever, Twin BRIGHT CHROME Stanchions & Stepped Dust Wipers
  const stanchionExpose = 0.104;
  for (const side of [1, -1]) {
    const pBoss = legTopCenter.clone().add(bv(0, side * halfSpan, 0));
    addMesh(
      forkPart,
      forkPart.group,
      createCylinderBetweenGeometry(
        pBoss.clone().addScaledVector(uDn, 0.008),
        pBoss.clone().addScaledVector(uHt, 0.011),
        0.0198,
        0.0192,
        20
      ),
      matForkBlack
    );
    const capTop = pBoss.clone().addScaledVector(uHt, 0.019);
    addMesh(
      forkPart,
      forkPart.group,
      createCylinderBetweenGeometry(pBoss.clone().addScaledVector(uHt, 0.01), capTop, 0.0145, 0.0138, 18),
      side < 0 ? matForkDial : matForkBlack
    );
    if (side < 0) {
      addMesh(
        forkPart,
        forkPart.group,
        createLoftGeometry(
          [
            capTop.clone().addScaledVector(uHt, -0.003),
            capTop.clone().addScaledVector(uHt, -0.002).addScaledVector(uFwd, 0.018).add(bv(0, -0.006, 0)),
          ],
          (u) => [0.0045 * (1 - 0.35 * u), 0.0026],
          { segs: 10, initUp: uHt }
        ),
        matForkDial
      );
    }

    // Gleaming Bright Chrome 30mm Stanchions
    const pStTop = pBoss.clone().addScaledVector(uDn, 0.007);
    const pStBot = pStTop.clone().addScaledVector(uDn, stanchionExpose + 0.022);
    addMesh(
      forkPart,
      forkPart.group,
      createCylinderBetweenGeometry(pStTop, pStBot, rStanchion, rStanchion, 26),
      matForkChrome
    );

    // Stepped Black Dust Wiper Seal + Bright Silver Retention Spring
    const pSealTop = pStTop.clone().addScaledVector(uDn, stanchionExpose);
    addMesh(
      forkPart,
      forkPart.group,
      createLatheGeometry(
        [
          [rStanchion + 0.0004, 0],
          [rStanchion + 0.0034, 0.0015],
          [rStanchion + 0.0046, 0.0055],
          [rStanchion + 0.0042, 0.0085],
          [rLower + 0.002, 0.0105],
          [rLower + 0.002, 0.016],
          [rStanchion + 0.0004, 0.016],
        ],
        { segs: 24, centerB: pSealTop, alignAxisB: uDn, closed: true }
      ),
      matForkRubber
    );
    addMesh(
      forkPart,
      forkPart.group,
      createLatheGeometry(
        [
          [rStanchion + 0.0036, 0.0022],
          [rStanchion + 0.0046, 0.0032],
          [rStanchion + 0.0036, 0.0042],
        ],
        { segs: 22, centerB: pSealTop, alignAxisB: uDn, closed: true }
      ),
      matForkChrome
    );
  }

  // Tapered Matte-Black Magnesium Lower Legs + Vertical Stealth Gray ROCKSHOX Decal
  const lowerStartD = 0.007 + stanchionExpose + 0.013;
  const lowerEndD = dDn - crownDrop - 0.004;
  const rsOrigin = legTopCenter.clone().addScaledVector(uDn, 0.385);
  for (const side of [1, -1]) {
    const p0 = legTopCenter.clone().add(bv(0, side * halfSpan, 0)).addScaledVector(uDn, lowerStartD);
    const p1 = legTopCenter.clone().add(bv(0, side * halfSpan, 0)).addScaledVector(uDn, lowerEndD);
    const legPts = Array.from({ length: 15 }, (_, i) => p0.clone().lerp(p1, i / 14));
    const legGeo = createLoftGeometry(
      legPts,
      (u) => {
        const collar = 0.0014 * (1 - smoothstep(0, 0.09, u));
        const r = rLower - 0.0032 * u + collar;
        return [r, r * 0.96];
      },
      { segs: 24 }
    );
    addMesh(forkPart, forkPart.group, legGeo, matForkBlack);

    // Stealth Gray ROCKSHOX Decal on outer flank of each fork lower
    const rsDecalGeo = createPlanarDecalGeometry(legGeo, {
      originB: rsOrigin,
      uAxisB: uFwd,
      vAxisB: uHt,
      uRange: [-0.022, 0.022],
      vRange: [0, 0.195],
      flipUOnPosY: true,
      sideFilter: (wn) => wn.y * side > 0.42,
    });
    addMesh(forkPart, forkPart.group, rsDecalGeo, matForkDecal, {
      castShadow: false,
      receiveShadow: false,
      raycast: false,
    });
  }

  // Forward-Swept Horseshoe Fork Brace Arch (20mm clearance above 365mm tire!)
  {
    const pArchR = legTopCenter.clone().add(bv(0, -halfSpan, 0)).addScaledVector(uDn, lowerStartD + 0.022);
    const pArchL = legTopCenter.clone().add(bv(0, +halfSpan, 0)).addScaledVector(uDn, lowerStartD + 0.022);
    const pApex = fa.clone().addScaledVector(uHt, 0.395).addScaledVector(uFwd, 0.018);
    const archPts = catmullRom(
      [
        pArchR,
        pArchR.clone().lerp(pApex, 0.45).add(bv(0, -0.02, 0)).addScaledVector(uHt, 0.012).addScaledVector(uFwd, 0.016),
        pApex,
        pArchL.clone().lerp(pApex, 0.45).add(bv(0, +0.02, 0)).addScaledVector(uHt, 0.012).addScaledVector(uFwd, 0.016),
        pArchL,
      ],
      6
    );
    addMesh(
      forkPart,
      forkPart.group,
      createLoftGeometry(
        archPts,
        (u) => {
          const mid = Math.sin(u * Math.PI);
          return [0.0105 - 0.002 * mid, 0.0072 - 0.0012 * mid];
        },
        { segs: 16, profileFn: squircleXZProfile(0.78, 0.78), initUp: uHt }
      ),
      matForkBlack
    );
  }

  // Forward-Offset Fork Dropouts + Welded Front PM Brake Bosses (+Y leg)
  for (const side of [1, -1]) {
    const pLegBot = legTopCenter.clone().add(bv(0, side * halfSpan, 0)).addScaledVector(uDn, lowerEndD - 0.016);
    const pAxleSide = bv(fa.x, side * (halfOldF + 0.0045), fa.z);
    const doPts = catmullRom([pLegBot, pLegBot.clone().lerp(pAxleSide, 0.5).addScaledVector(uFwd, 0.004), pAxleSide], 4);
    addMesh(
      forkPart,
      forkPart.group,
      createLoftGeometry(doPts, (u) => [0.0065, 0.014 * (1 - 0.14 * u)], {
        segs: 14,
        profileFn: squircleXZProfile(0.78, 0.78),
      }),
      matForkBlack
    );
  }
  {
    const legOriginL = legTopCenter.clone().add(bv(0, halfSpan, 0));
    const roots: THREE.Vector3[] = [];
    for (const pSeat of [frontPmBot, frontPmTop]) {
      const sProj = pSeat.clone().sub(legOriginL).dot(uDn);
      const pLegAxis = legOriginL.clone().addScaledVector(uDn, sProj);
      roots.push(pLegAxis);
      const pedPts = catmullRom([pLegAxis, pLegAxis.clone().lerp(pSeat, 0.55).add(bv(0, 0.004, 0)), pSeat], 4);
      addMesh(
        forkPart,
        forkPart.group,
        createLoftGeometry(pedPts, (u) => [0.0095 * (1 - 0.34 * u), 0.0085 * (1 - 0.26 * u)], {
          segs: 14,
          initUp: uHt,
        }),
        matForkBlack
      );
    }
    addMesh(
      forkPart,
      forkPart.group,
      createCylinderBetweenGeometry(
        roots[0].clone().lerp(frontPmBot, 0.45),
        roots[1].clone().lerp(frontPmTop, 0.45),
        0.0068,
        0.0068,
        12
      ),
      matForkBlack
    );
  }

  // =========================================================================
  // 4. HEADSET & STEM — MERIDA M2345 + MERIDA CC 80mm +6° Stem
  // =========================================================================
  const headsetPart = makePart('headset', htTop.clone().add(bv(0.03, 0, 0.05)));
  const matHsBlack = makeStdMat(headsetPart, { color: 0x161920, metalness: 0.76, roughness: 0.28 });
  const matHsSteel = makeStdMat(headsetPart, { color: 0xd1d5db, metalness: 0.95, roughness: 0.2 });

  // Lower cup
  addMesh(
    headsetPart,
    headsetPart.group,
    createCylinderBetweenGeometry(fc.clone().addScaledVector(uHt, -0.002), htBot.clone().addScaledVector(uHt, 0.007), 0.0295, 0.0308, 28),
    matHsBlack
  );
  // Upper conical bearing cover
  addMesh(
    headsetPart,
    headsetPart.group,
    createLatheGeometry(
      [
        [0.0145, 0],
        [0.0252, 0],
        [0.0248, 0.003],
        [0.0185, 0.013],
        [0.0145, 0.013],
      ],
      { segs: 28, centerB: htTop, alignAxisB: uHt, closed: true }
    ),
    matHsBlack
  );
  // 3× 5mm Spacers
  let zCursor = 0.013;
  for (let i = 0; i < 3; i++) {
    addMesh(
      headsetPart,
      headsetPart.group,
      createCylinderBetweenGeometry(
        htTop.clone().addScaledVector(uHt, zCursor + 0.0003),
        htTop.clone().addScaledVector(uHt, zCursor + 0.0049),
        0.0172,
        0.0172,
        24
      ),
      matHsBlack
    );
    zCursor += 0.005;
  }

  // MERIDA CC 80mm Stem
  const stemH = 0.039;
  const stemSteererC = htTop.clone().addScaledVector(uHt, zCursor + stemH * 0.5);
  const stemDir = stemTarget.clone().sub(stemSteererC).normalize();
  const barCenter = stemSteererC.clone().addScaledVector(stemDir, GEO_DIMS.stemLen);

  addMesh(
    headsetPart,
    headsetPart.group,
    createCylinderBetweenGeometry(
      htTop.clone().addScaledVector(uHt, zCursor),
      htTop.clone().addScaledVector(uHt, zCursor + stemH),
      0.0195,
      0.0195,
      24
    ),
    matHsBlack
  );
  // Top cap + M6 bolt
  const topcapPos = htTop.clone().addScaledVector(uHt, zCursor + stemH);
  addMesh(
    headsetPart,
    headsetPart.group,
    createCylinderBetweenGeometry(topcapPos, topcapPos.clone().addScaledVector(uHt, 0.0055), 0.0165, 0.0155, 24),
    matHsBlack
  );
  addMesh(
    headsetPart,
    headsetPart.group,
    createBoltGeometry(topcapPos.clone().addScaledVector(uHt, 0.0045), uHt, 0.005, 0.0045),
    matHsSteel
  );
  // Rear stem pinch lugs + 2 bolts
  for (const [k, dz] of [
    [0, -0.01],
    [1, +0.01],
  ]) {
    const side = k === 0 ? 1 : -1;
    const pEar = stemSteererC.clone().addScaledVector(uFwd, -0.021).addScaledVector(uHt, dz);
    addMesh(
      headsetPart,
      headsetPart.group,
      createCylinderBetweenGeometry(pEar.clone().add(bv(0, -0.013, 0)), pEar.clone().add(bv(0, 0.013, 0)), 0.0062, 0.0062, 12),
      matHsBlack
    );
    addMesh(
      headsetPart,
      headsetPart.group,
      createBoltGeometry(pEar.clone().add(bv(0, side * 0.012, 0)), bv(0, side, 0), 0.0042, 0.004),
      matHsSteel
    );
  }
  // Stem sculpted beam + faceplate clamp + 4 bolts
  const stemPts = Array.from({ length: 9 }, (_, i) => stemSteererC.clone().lerp(barCenter, i / 8));
  addMesh(
    headsetPart,
    headsetPart.group,
    createLoftGeometry(
      stemPts,
      (u) => {
        const waist = 1 - 0.14 * Math.sin(u * Math.PI);
        return [0.0165 * waist, 0.0175 * waist];
      },
      { segs: 18, profileFn: squircleXZProfile(0.72, 0.72) }
    ),
    matHsBlack
  );
  addMesh(
    headsetPart,
    headsetPart.group,
    createCylinderBetweenGeometry(barCenter.clone().add(bv(0, -0.021, 0)), barCenter.clone().add(bv(0, 0.021, 0)), 0.0212, 0.0212, 24),
    matHsBlack
  );
  const stemPerpZ = bv(-stemDir.z, 0, stemDir.x).normalize();
  for (const sy of [-0.014, 0.014]) {
    for (const sz of [-0.0145, 0.0145]) {
      const loc = barCenter.clone().addScaledVector(stemDir, 0.021).addScaledVector(stemPerpZ, sz).add(bv(0, sy, 0));
      addMesh(headsetPart, headsetPart.group, createBoltGeometry(loc, stemDir, 0.0042, 0.004), matHsSteel);
    }
  }

  // =========================================================================
  // 5. HANDLEBAR & CONTROLS — MERIDA CC 690mm Bar + EC Grips + BL-MT200 + Deore SL-M6100
  // =========================================================================
  const barPart = makePart('handlebar', barCenter.clone().add(bv(0, 0, 0.02)));
  const matBarBlack = makeStdMat(barPart, { color: 0x161920, metalness: 0.75, roughness: 0.3 });
  const matBarDark = makeStdMat(barPart, { color: 0x262b34, metalness: 0.6, roughness: 0.38 });
  const matBarRubber = makeStdMat(barPart, { color: 0x16181c, metalness: 0.0, roughness: 0.82 });
  const matBarSteel = makeStdMat(barPart, { color: 0xd1d5db, metalness: 0.94, roughness: 0.2 });

  const halfBarW = GEO_DIMS.barWidth * 0.5;
  const rBarClamp = GEO_DIMS.barClampOD * 0.5;
  const rBarGrip = GEO_DIMS.barGripOD * 0.5;
  const barPoint = (y: number) => {
    const ay = Math.abs(y);
    const tRise = Math.max(0, Math.min(1, (ay - 0.045) / 0.085));
    const sRise = tRise * tRise * (3 - 2 * tRise);
    const outer = Math.max(0, ay - 0.085);
    const dx = -outer * Math.tan(THREE.MathUtils.degToRad(7));
    const dz = GEO_DIMS.barRise * sRise + outer * Math.tan(THREE.MathUtils.degToRad(4));
    return barCenter.clone().add(bv(dx, y, dz));
  };
  const barPts = Array.from({ length: 37 }, (_, i) => barPoint(-halfBarW + (2 * halfBarW * i) / 36));
  addMesh(
    barPart,
    barPart.group,
    createLoftGeometry(
      barPts,
      (u) => {
        const ay = Math.abs(-halfBarW + 2 * halfBarW * u);
        if (ay <= 0.042) return [rBarClamp, rBarClamp];
        if (ay <= 0.115) {
          const t = (ay - 0.042) / (0.115 - 0.042);
          const s = t * t * (3 - 2 * t);
          const r = rBarClamp * (1 - s) + rBarGrip * s;
          return [r, r];
        }
        return [rBarGrip, rBarGrip];
      },
      { segs: 20, initUp: bv(0, 0, 1) }
    ),
    matBarBlack
  );

  // MERIDA EC Ribbed Rubber Grips
  for (const side of [1, -1]) {
    const yIn = side * (halfBarW - 0.132);
    const yOut = side * (halfBarW + 0.002);
    const gPts = Array.from({ length: 19 }, (_, k) => barPoint(yIn + ((yOut - yIn) * k) / 18));
    addMesh(
      barPart,
      barPart.group,
      createLoftGeometry(
        gPts,
        (u) => {
          const flange = u < 0.06 || u > 0.94 ? 0.0014 : 0;
          const rib = 0.00035 * Math.sin(u * 28 * Math.PI);
          const r = 0.0154 + flange + rib;
          return [r, r];
        },
        { segs: 18, initUp: bv(0, 0, 1) }
      ),
      matBarRubber
    );
  }

  // Shimano BL-MT200 Hydraulic Brake Levers (Left +Y Front, Right -Y Rear)
  for (const side of [1, -1]) {
    const pBar = barPoint(side * 0.195);
    const tOut = barPoint(side * 0.215).sub(barPoint(side * 0.175)).normalize();
    if (side < 0) tOut.negate();
    const tIn = tOut.clone().negate();
    const uLeverFwd = bv(0.88, -side * 0.1, -0.46).normalize();
    const uLeverUp = new THREE.Vector3().crossVectors(tOut, uLeverFwd).normalize();
    if (uLeverUp.z < 0) uLeverUp.negate();

    addMesh(
      barPart,
      barPart.group,
      createCylinderBetweenGeometry(pBar.clone().addScaledVector(tOut, -0.0085), pBar.clone().addScaledVector(tOut, 0.0085), 0.0152, 0.0152, 18),
      matBarBlack
    );
    const pMc0 = pBar.clone().addScaledVector(uLeverFwd, 0.022).addScaledVector(tOut, 0.01);
    const pMc1 = pMc0.clone().addScaledVector(tIn, 0.062).addScaledVector(uLeverFwd, 0.008);
    const mcPts = Array.from({ length: 6 }, (_, k) => pMc0.clone().lerp(pMc1, k / 5));
    addMesh(
      barPart,
      barPart.group,
      createLoftGeometry(mcPts, (u) => [0.0115 * (1 - 0.16 * u), 0.0088 * (1 - 0.12 * u)], {
        segs: 14,
        profileFn: squircleXZProfile(0.62, 0.62),
        initUp: uLeverUp,
      }),
      matBarBlack
    );
    const hoseExit = pMc1.clone().addScaledVector(tIn, 0.01);
    addMesh(barPart, barPart.group, createCylinderBetweenGeometry(pMc1, hoseExit, 0.0046, 0.004, 10), matBarBlack);
    if (side > 0) leverHoseL.copy(hoseExit);
    else leverHoseR.copy(hoseExit);

    const pPiv = pMc0.clone().addScaledVector(uLeverFwd, 0.006).addScaledVector(tOut, 0.004);
    addMesh(
      barPart,
      barPart.group,
      createCylinderBetweenGeometry(pPiv.clone().addScaledVector(uLeverUp, -0.012), pPiv.clone().addScaledVector(uLeverUp, 0.012), 0.0032, 0.0032, 10),
      matBarSteel
    );
    const bladePts = catmullRom(
      [
        pPiv,
        pPiv.clone().addScaledVector(uLeverFwd, 0.018).addScaledVector(tOut, 0.025),
        pPiv.clone().addScaledVector(uLeverFwd, 0.024).addScaledVector(tOut, 0.058),
        pPiv.clone().addScaledVector(uLeverFwd, 0.018).addScaledVector(tOut, 0.086),
        pPiv.clone().addScaledVector(uLeverFwd, 0.026).addScaledVector(tOut, 0.098),
      ],
      4
    );
    addMesh(
      barPart,
      barPart.group,
      createLoftGeometry(
        bladePts,
        (u) => [0.0072 * (0.85 + 0.3 * Math.sin(u * Math.PI)), 0.0028 * (1 + 0.35 * Math.max(0, (u - 0.85) / 0.15))],
        { segs: 10, initUp: uLeverUp }
      ),
      matBarBlack
    );
  }

  // Shimano Deore SL-M6100 12-Speed Right Trigger Shifter (-Y side)
  {
    const pBar = barPoint(-0.162);
    const tOut = barPoint(-0.215).sub(barPoint(-0.175)).normalize();
    if (tOut.y > 0) tOut.negate();
    const tIn = tOut.clone().negate();
    addMesh(
      barPart,
      barPart.group,
      createCylinderBetweenGeometry(pBar.clone().addScaledVector(tOut, -0.0065), pBar.clone().addScaledVector(tOut, 0.0065), 0.0145, 0.0145, 16),
      matBarBlack
    );
    const pPod0 = pBar.clone().add(bv(0.004, 0.004, -0.022));
    const pPod1 = pPod0.clone().addScaledVector(tIn, 0.036).add(bv(0.008, 0, -0.004));
    addMesh(
      barPart,
      barPart.group,
      createLoftGeometry([pPod0, pPod0.clone().lerp(pPod1, 0.5), pPod1], (u) => [0.0145 * (1 - 0.15 * u), 0.0165 * (1 - 0.12 * u)], {
        segs: 14,
        profileFn: squircleXZProfile(0.62, 0.62),
        initUp: bv(0, 0, 1),
      }),
      matBarBlack
    );
    // Thumb upshift paddle & index release trigger
    addMesh(
      barPart,
      barPart.group,
      createLoftGeometry(
        catmullRom([pPod0.clone().add(bv(-0.006, 0, -0.01)), pPod0.clone().add(bv(-0.024, -0.016, -0.018)), pPod0.clone().add(bv(-0.036, -0.03, -0.022))], 3),
        () => [0.0025, 0.0055],
        { segs: 8, initUp: bv(0, 0, 1) }
      ),
      matBarDark
    );
    addMesh(
      barPart,
      barPart.group,
      createLoftGeometry(
        catmullRom([pPod0.clone().add(bv(0.008, -0.004, -0.004)), pPod0.clone().add(bv(0.022, -0.02, -0.01)), pPod0.clone().add(bv(0.03, -0.034, -0.012))], 3),
        () => [0.0022, 0.0048],
        { segs: 8, initUp: bv(0, 0, 1) }
      ),
      matBarBlack
    );
    const pExit = pPod1.clone().addScaledVector(tIn, 0.016).add(bv(0.008, 0, 0.002));
    addMesh(barPart, barPart.group, createCylinderBetweenGeometry(pPod1, pExit, 0.0046, 0.0038, 10), matBarDark);
    shifterCableExit.copy(pExit);
  }

  // =========================================================================
  // 6. SADDLE & SEATPOST — MERIDA CC 30.9mm + COMP QR Clamp + Sport Comfort Saddle
  // =========================================================================
  const railC = saddleRailBase.clone().add(bv(0, 0, 0.012));
  const saddlePart = makePart('saddle_post', railC.clone().add(bv(0, 0, -0.04)));
  const matSpBlack = makeStdMat(saddlePart, { color: 0x15181e, metalness: 0.68, roughness: 0.3 });
  const matSaddle = makeStdMat(saddlePart, { color: 0x1a1c21, metalness: 0.05, roughness: 0.56 });
  const matSpSteel = makeStdMat(saddlePart, { color: 0xd1d5db, metalness: 0.94, roughness: 0.2 });
  const matSpDecal = regMat(saddlePart, makeDecalMat(textures.seatpostDecalMap, '#FFFFFF', false));

  // QR Seatpost Clamp Collar & tucked curved lever
  addMesh(
    saddlePart,
    saddlePart.group,
    createCylinderBetweenGeometry(stTop.clone().addScaledVector(uSt, -0.012), stTop.clone().addScaledVector(uSt, 0.004), 0.0196, 0.0196, 24),
    matSpBlack
  );
  {
    const uBack = bv(-uSt.z, 0, uSt.x).normalize();
    const pQr = stTop.clone().addScaledVector(uSt, -0.004).addScaledVector(uBack, 0.02);
    addMesh(
      saddlePart,
      saddlePart.group,
      createCylinderBetweenGeometry(pQr.clone().add(bv(0, -0.012, 0)), pQr.clone().add(bv(0, 0.012, 0)), 0.0048, 0.0048, 12),
      matSpBlack
    );
    addMesh(
      saddlePart,
      saddlePart.group,
      createLoftGeometry(
        catmullRom([pQr.clone().add(bv(0, 0.012, 0)), pQr.clone().add(bv(0.008, 0.022, 0)), pQr.clone().add(bv(0.026, 0.021, 0))], 3),
        (u) => [0.0042 * (0.75 + 0.3 * u), 0.0022],
        { segs: 8, initUp: bv(0, 0, 1) }
      ),
      matSpBlack
    );
  }

  // MERIDA CC 30.9mm Seatpost + Vertical White MERIDA + Triangle Decal
  const rSp = GEO_DIMS.seatpostOD * 0.5;
  const sPost = (railC.z - 0.01 - stTop.z) / uSt.z;
  const pPostBot = stTop.clone().addScaledVector(uSt, -0.06);
  const pPostTop = stTop.clone().addScaledVector(uSt, sPost);
  const spPts = Array.from({ length: 17 }, (_, i) => pPostBot.clone().lerp(pPostTop, i / 16));
  const spGeo = createLoftGeometry(spPts, () => [rSp, rSp], { segs: 24 });
  addMesh(saddlePart, saddlePart.group, spGeo, matSpBlack);

  {
    const spOrigin = stTop.clone().addScaledVector(uSt, 0.068);
    const vSpHoriz = bv(uSt.z, 0, -uSt.x).normalize();
    const spDecalGeo = createPlanarDecalGeometry(spGeo, {
      originB: spOrigin,
      uAxisB: vSpHoriz,
      vAxisB: uSt,
      uRange: [-0.015, 0.015],
      vRange: [0, 0.105],
      flipUOnPosY: true,
      sideFilter: (wn) => Math.abs(wn.y) > 0.42,
    });
    addMesh(saddlePart, saddlePart.group, spDecalGeo, matSpDecal, {
      castShadow: false,
      receiveShadow: false,
      raycast: false,
    });
  }

  // 15mm Setback Head + Jaws + Twin Bolts
  addMesh(
    saddlePart,
    saddlePart.group,
    createLoftGeometry(
      catmullRom([pPostTop.clone().addScaledVector(uSt, -0.008), pPostTop.clone().addScaledVector(uSt, 0.008).add(bv(-0.008, 0, 0)), railC.clone().add(bv(0, 0, -0.006))], 4),
      (u) => [0.0165 + 0.004 * u, 0.0145 + 0.007 * u],
      { segs: 14 }
    ),
    matSpBlack
  );
  for (const dz of [-0.005, 0.006]) {
    addMesh(
      saddlePart,
      saddlePart.group,
      createCylinderBetweenGeometry(railC.clone().add(bv(-0.018, 0, dz)), railC.clone().add(bv(0.018, 0, dz)), 0.0045, 0.0045, 10, undefined, [1, 5.2, 1]),
      matSpBlack
    );
  }
  addMesh(saddlePart, saddlePart.group, createBoltGeometry(railC.clone().add(bv(0.012, 0, -0.014)), bv(0, 0, -1), 0.0048, 0.0045), matSpSteel);
  addMesh(saddlePart, saddlePart.group, createBoltGeometry(railC.clone().add(bv(-0.012, 0, -0.014)), bv(0, 0, -1), 0.0048, 0.0045), matSpSteel);

  // Ergonomic MERIDA Sport Comfort Saddle Shell (275mm x 145mm with central pressure-relief channel)
  {
    const sLen = GEO_DIMS.saddleLen;
    const sWid = GEO_DIMS.saddleWid;
    const xTail = railC.x - 0.137;
    const xNose = railC.x + 0.138;
    const zRail = railC.z;
    const nU = 22;
    const nV = 20;
    const positions: number[] = [];
    const indices: number[] = [];

    for (let iu = 0; iu < nU; iu++) {
      const u = iu / (nU - 1);
      const x = xTail + u * sLen;
      let hw: number;
      if (u < 0.22) {
        const t = u / 0.22;
        hw = sWid * 0.5 * (0.58 + 0.42 * Math.sin(t * Math.PI * 0.5));
      } else if (u < 0.55) {
        const t = (u - 0.22) / 0.33;
        const s = t * t * (3 - 2 * t);
        hw = sWid * 0.5 * (1 - s) + 0.025 * s;
      } else {
        const t = (u - 0.55) / 0.45;
        hw = 0.025 * (1 - 0.24 * t) * (1 - 0.45 * Math.pow(Math.max(0, (u - 0.9) / 0.1), 1.5));
      }
      const zTop = zRail + 0.044 + 0.01 * Math.pow(1 - Math.min(1, u / 0.32), 1.8) + 0.003 * Math.max(0, (u - 0.65) / 0.35);
      let thick = 0.022 + 0.005 * Math.exp(-Math.pow((u - 0.2) / 0.18, 2)) - 0.004 * Math.max(0, (u - 0.78) / 0.22);
      if (iu === 0 || iu === nU - 1) {
        thick *= 0.42;
        hw *= 0.48;
      }
      const zMid = zTop - thick * 0.5;
      const hz = thick * 0.5;

      for (let iv = 0; iv < nV; iv++) {
        const ang = (2 * Math.PI * iv) / nV;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const py = hw * Math.pow(Math.abs(sa), 0.86) * (sa >= 0 ? 1 : -1);
        let pz = zMid + hz * Math.pow(Math.abs(ca), 0.88) * (ca >= 0 ? 1 : -1);
        if (ca > 0.35 && u > 0.12 && u < 0.78) {
          const ch = Math.exp(-Math.pow(sa / 0.26, 2)) * Math.sin(((u - 0.12) / 0.66) * Math.PI);
          pz -= (0.0042 * ch * (ca - 0.35)) / 0.65;
        }
        if (ca < -0.2) {
          pz += 0.005 * (1 - Math.abs(sa)) * -ca;
        }
        const tv = b2t(x, py, pz);
        positions.push(tv.x, tv.y, tv.z);
      }
    }
    for (let iu = 0; iu < nU - 1; iu++) {
      const r0 = iu * nV;
      const r1 = (iu + 1) * nV;
      for (let iv = 0; iv < nV; iv++) {
        const ivn = (iv + 1) % nV;
        indices.push(r0 + iv, r0 + ivn, r1 + ivn, r0 + iv, r1 + ivn, r1 + iv);
      }
    }
    // Tail & Nose Caps
    const tailC = positions.length / 3;
    const tvTail = b2t(xTail, 0, zRail + 0.044);
    positions.push(tvTail.x, tvTail.y, tvTail.z);
    for (let iv = 0; iv < nV; iv++) indices.push(tailC, (iv + 1) % nV, iv);
    const noseC = positions.length / 3;
    const tvNose = b2t(xNose, 0, zRail + 0.04);
    positions.push(tvNose.x, tvNose.y, tvNose.z);
    const lastR = (nU - 1) * nV;
    for (let iv = 0; iv < nV; iv++) indices.push(noseC, lastR + iv, lastR + ((iv + 1) % nV));

    const saddleGeo = new THREE.BufferGeometry();
    saddleGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    saddleGeo.setIndex(indices);
    addMesh(saddlePart, saddlePart.group, ensureOutwardWinding(saddleGeo), matSaddle);

    // Twin 7mm Steel Saddle Rails
    for (const side of [1, -1]) {
      const railPts = catmullRom(
        [
          [xTail + 0.032, side * 0.036, zRail + 0.028],
          [xTail + 0.068, side * 0.026, zRail + 0.005],
          [railC.x - 0.042, side * 0.022, zRail],
          [railC.x + 0.036, side * 0.022, zRail],
          [xNose - 0.032, side * 0.011, zRail + 0.018],
          [xNose - 0.016, side * 0.006, zRail + 0.024],
        ],
        5
      );
      addMesh(saddlePart, saddlePart.group, createLoftGeometry(railPts, () => [0.0035, 0.0035], { segs: 10, initUp: bv(0, 0, 1) }), matSpBlack);
    }
  }

  // =========================================================================
  // 7 & 8. WHEELSET — Front & Rear MERIDA CC 29" Rims + K1080 29×2.2" Tires + 32× 3X Spokes + 6 o'clock Valves
  // =========================================================================
  const sharedTreadProtoGeo = trackGeo(createTreadClusterGeometry());
  const sharedSpokeProtoGeo = trackGeo(new THREE.CylinderGeometry(0.00095, 0.001, 1.0, 6));
  sharedSpokeProtoGeo.translate(0, 0.5, 0);
  const sharedNippleProtoGeo = trackGeo(new THREE.CylinderGeometry(0.0014, 0.0022, 0.012, 6));
  sharedNippleProtoGeo.translate(0, 0.006, 0);

  const buildWheel = (
    partId: 'front_wheel' | 'rear_wheel',
    axleB: THREE.Vector3,
    oldW: number,
    isRear: boolean,
    yFlPos: number,
    yFlNeg: number,
    rFlange: number
  ): THREE.Group => {
    const wPart = makePart(partId, axleB);
    const matRim = makeStdMat(wPart, { color: 0x161920, metalness: 0.72, roughness: 0.28 });
    const matTire = makeStdMat(wPart, { color: 0x181a1e, metalness: 0.0, roughness: 0.84 });
    const matSpoke = makeStdMat(wPart, { color: 0x14171c, metalness: 0.42, roughness: 0.42 });
    const matSteel = makeStdMat(wPart, { color: 0xd5dbe3, metalness: 0.94, roughness: 0.2 });
    const matSidewallDecal = regMat(wPart, makeDecalMat(textures.tireSidewallDecalMap, '#CBD5E1', false));

    const spinGroup = new THREE.Group();
    spinGroup.position.copy(b2tVec(axleB));
    wPart.group.add(spinGroup);

    // 1. Double-Wall MERIDA CC 29" Alloy Rim
    const rBsd = 0.3125;
    const rLip = 0.318;
    const rBed = 0.3035;
    const wOut = GEO_DIMS.rimOuterW * 0.5;
    const wIn = GEO_DIMS.rimInnerW * 0.5;
    const rimProf: [number, number][] = [
      [rLip, -wOut],
      [rLip, -wIn],
      [rBsd, -wIn],
      [rBsd - 0.003, -wIn * 0.65],
      [rBsd - 0.003, +wIn * 0.65],
      [rBsd, +wIn],
      [rLip, +wIn],
      [rLip, +wOut],
      [rLip - 0.0035, +wOut],
      [rBed + 0.0035, +wOut * 0.72],
      [rBed, +wOut * 0.36],
      [rBed, -wOut * 0.36],
      [rBed + 0.0035, -wOut * 0.72],
      [rLip - 0.0035, -wOut],
    ];
    addMesh(
      wPart,
      spinGroup,
      createLatheGeometry(rimProf, { segs: 56, axis: 'Y', centerB: axleB, pivotB: axleB, closed: true }),
      matRim
    );

    // 2. Smooth 29×2.2" K1080 Tire Carcass + Polar Hollow MERIDA Sidewall Decal
    const rBead = 0.3135;
    const rCrown = GEO_DIMS.tireOuterR - 0.0045;
    const halfTireW = GEO_DIMS.tireW * 0.5;
    const tireProf: [number, number][] = [];
    const nArc = 16;
    for (let i = 0; i <= nArc; i++) {
      const t = i / nArc;
      const ang = -Math.PI * 0.5 + t * Math.PI;
      if (i === 0) tireProf.push([rBead, -0.0095]);
      else if (i === nArc) tireProf.push([rBead, +0.0095]);
      else {
        const s = Math.sin(ang);
        const c = Math.cos(ang);
        const y = halfTireW * Math.pow(Math.abs(s), 0.88) * (s >= 0 ? 1 : -1);
        const r = rBead + (rCrown - rBead) * Math.pow(c, 0.72);
        tireProf.push([r, y]);
      }
    }
    tireProf.push([rBead - 0.001, 0.008], [rBead - 0.001, -0.008]);
    const tireGeo = createLatheGeometry(tireProf, {
      segs: 56,
      axis: 'Y',
      centerB: axleB,
      pivotB: axleB,
      closed: true,
    });
    addMesh(wPart, spinGroup, tireGeo, matTire);

    // Hollow-outlined MERIDA sidewall decal on both sides of the tire
    const swDecalGeo = createTireSidewallDecalGeometry(tireGeo, GEO_DIMS.tireOuterR);
    addMesh(wPart, spinGroup, swDecalGeo, matSidewallDecal, {
      castShadow: false,
      receiveShadow: false,
      raycast: false,
    });

    // 3. InstancedMesh 60-Cluster Ramped K1080 XC Tread Knobs
    const nClusters = 60;
    const treadInst = new THREE.InstancedMesh(sharedTreadProtoGeo, matTire, nClusters);
    treadInst.castShadow = true;
    treadInst.receiveShadow = true;
    treadInst.userData.partId = partId;
    const m4 = new THREE.Matrix4();
    const basis = new THREE.Matrix4();
    for (let i = 0; i < nClusters; i++) {
      const ang = (2 * Math.PI * i) / nClusters;
      // Local wheel space (Three.js): radial = (cos a, sin a, 0), tangent = (-sin a, cos a, 0), lat = (0, 0, 1)
      const rad = new THREE.Vector3(Math.cos(ang), Math.sin(ang), 0);
      const tang = new THREE.Vector3(-Math.sin(ang), Math.cos(ang), 0);
      const lat = new THREE.Vector3(0, 0, 1);
      basis.makeBasis(tang, rad, lat);
      m4.copy(basis).setPosition(rad.x * rCrown, rad.y * rCrown, 0);
      treadInst.setMatrixAt(i, m4);
    }
    treadInst.instanceMatrix.needsUpdate = true;
    treadInst.computeBoundingSphere();
    spinGroup.add(treadInst);
    raycastTargets.push(treadInst);

    // 4. InstancedMesh 32× True 3-Cross (3X) Tangential Spokes + 32 Silver Nipples
    const nSpokes = 32;
    const crossAngle = THREE.MathUtils.degToRad(76);
    const rRimSpoke = 0.304;
    const spokeInst = new THREE.InstancedMesh(sharedSpokeProtoGeo, matSpoke, nSpokes);
    const nippleInst = new THREE.InstancedMesh(sharedNippleProtoGeo, matSteel, nSpokes);
    spokeInst.userData.partId = partId;
    nippleInst.userData.partId = partId;
    const upY = new THREE.Vector3(0, 1, 0);
    const qRot = new THREE.Quaternion();
    const sScale = new THREE.Vector3();

    for (let i = 0; i < nSpokes; i++) {
      const thetaRim = -Math.PI * 0.5 + (i + 0.5) * ((2 * Math.PI) / nSpokes);
      const isLeft = i % 2 === 0;
      const pairIdx = Math.floor(i / 2);
      const leading = pairIdx % 2 === 0;
      const signDir = leading ? 1 : -1;

      const yRimB = isLeft ? 0.0018 : -0.0018;
      const yFlangeB = isLeft ? yFlPos : yFlNeg;
      const yHubB = yFlangeB + (leading ? 0.0014 : -0.0014) * (isLeft ? 1 : -1);
      const thetaHub = thetaRim + signDir * crossAngle;

      // Local Three.js coords relative to axleB: (dx, dz, -dy)
      const pHub = new THREE.Vector3(rFlange * Math.cos(thetaHub), rFlange * Math.sin(thetaHub), -yHubB);
      const pRim = new THREE.Vector3(rRimSpoke * Math.cos(thetaRim), rRimSpoke * Math.sin(thetaRim), -yRimB);
      const vec = pRim.clone().sub(pHub);
      const len = vec.length();

      qRot.setFromUnitVectors(upY, vec.clone().normalize());
      sScale.set(1, len, 1);
      m4.compose(pHub, qRot, sScale);
      spokeInst.setMatrixAt(i, m4);

      qRot.setFromUnitVectors(upY, vec.clone().negate().normalize());
      sScale.set(1, 1, 1);
      m4.compose(pRim, qRot, sScale);
      nippleInst.setMatrixAt(i, m4);
    }
    spokeInst.instanceMatrix.needsUpdate = true;
    nippleInst.instanceMatrix.needsUpdate = true;
    spokeInst.computeBoundingSphere();
    nippleInst.computeBoundingSphere();
    spinGroup.add(spokeInst, nippleInst);

    // 5. Shimano TX505 / MT401 Centerlock Hub Shell
    const halfOld = oldW * 0.5;
    const rShell = 0.0145;
    const rAxle = 0.005;
    const rCl = 0.0195;
    const hubProf: [number, number][] = [
      [0.0025, -halfOld - 0.004],
      [rAxle, -halfOld - 0.004],
      [rAxle, -halfOld],
      [0.011, -halfOld],
      [0.011, -halfOld + 0.006],
    ];
    if (isRear) {
      hubProf.push([0.0168, -halfOld + 0.008], [0.0168, yFlNeg - 0.004], [rShell, yFlNeg - 0.003]);
    } else {
      hubProf.push([0.0135, yFlNeg - 0.004]);
    }
    hubProf.push(
      [rFlange + 0.0025, yFlNeg - 0.002],
      [rFlange + 0.0025, yFlNeg + 0.002],
      [rShell, yFlNeg + 0.0035],
      [rShell - 0.0018, 0.5 * (yFlNeg + yFlPos)],
      [rShell, yFlPos - 0.0035],
      [rFlange + 0.0025, yFlPos - 0.002],
      [rFlange + 0.0025, yFlPos + 0.002],
      [rCl, yFlPos + 0.0035],
      [rCl, halfOld - 0.01],
      [0.0125, halfOld - 0.008],
      [0.0125, halfOld],
      [rAxle, halfOld],
      [rAxle, halfOld + 0.004],
      [0.0025, halfOld + 0.004]
    );
    addMesh(
      wPart,
      spinGroup,
      createLatheGeometry(hubProf, { segs: 32, axis: 'Y', centerB: axleB, pivotB: axleB, closed: true }),
      matRim
    );

    // 6. 6 o'clock Slim Presta Valve Stem + Locknut + Black Cap (spins with wheel!)
    const zRimVal = axleB.z - 0.3035;
    addMesh(
      wPart,
      spinGroup,
      createCylinderBetweenGeometry([axleB.x, 0, zRimVal - 0.002], [axleB.x, 0, zRimVal + 0.036], 0.0024, 0.0022, 10, axleB),
      matSteel
    );
    addMesh(
      wPart,
      spinGroup,
      createCylinderBetweenGeometry([axleB.x, 0, zRimVal], [axleB.x, 0, zRimVal + 0.004], 0.0042, 0.0042, 10, axleB),
      matSteel
    );
    addMesh(
      wPart,
      spinGroup,
      createCylinderBetweenGeometry([axleB.x, 0, zRimVal + 0.033], [axleB.x, 0, zRimVal + 0.045], 0.003, 0.0027, 10, axleB),
      matRim
    );

    // 7. Stationary Quick-Release Skewer Rod, Acorn Nut & Swept Ergonomic Lever
    addMesh(
      wPart,
      wPart.group,
      createCylinderBetweenGeometry([axleB.x, -halfOld - 0.014, axleB.z], [axleB.x, halfOld + 0.014, axleB.z], 0.0025, 0.0025, 10),
      matSteel
    );
    addMesh(
      wPart,
      wPart.group,
      createLatheGeometry(
        [
          [0.0025, -halfOld - 0.004],
          [0.0095, -halfOld - 0.004],
          [0.0095, -halfOld - 0.014],
          [0.0075, -halfOld - 0.019],
          [0.0005, -halfOld - 0.021],
        ],
        { segs: 16, axis: 'Y', centerB: axleB, closed: true }
      ),
      matRim
    );
    addMesh(
      wPart,
      wPart.group,
      createLatheGeometry(
        [
          [0.0025, halfOld + 0.004],
          [0.0105, halfOld + 0.004],
          [0.0105, halfOld + 0.016],
          [0.0075, halfOld + 0.02],
          [0.0005, halfOld + 0.021],
        ],
        { segs: 16, axis: 'Y', centerB: axleB, closed: true }
      ),
      matRim
    );
    const yLev = halfOld + (isRear ? 0.019 : 0.022);
    addMesh(
      wPart,
      wPart.group,
      createLoftGeometry(
        catmullRom(
          [
            [axleB.x, halfOld + 0.015, axleB.z],
            [axleB.x - 0.008, yLev + 0.004, axleB.z + 0.016],
            [axleB.x - 0.018, yLev + 0.006, axleB.z + 0.038],
            [axleB.x - 0.024, yLev + 0.005, axleB.z + 0.054],
          ],
          4
        ),
        (u) => [0.0024, 0.0048 * (0.75 + 0.35 * u)],
        { segs: 10 }
      ),
      matRim
    );

    return spinGroup;
  };

  frontWheelSpinGroup = buildWheel('front_wheel', fa, GEO_DIMS.frontHubOld, false, 0.023, -0.031, 0.0285);
  rearWheelSpinGroup = buildWheel('rear_wheel', ra, GEO_DIMS.rearHubOld, true, 0.033, -0.019, 0.0295);

  // =========================================================================
  // 9 & 10. FRONT & REAR BRAKES — Shimano RT10 160mm Rotor + BR-MT200 Dual-Piston Caliper
  // =========================================================================
  const buildBrakeSystem = (
    partId: 'front_brake' | 'rear_brake',
    axleB: THREE.Vector3,
    rotorY: number,
    pmA: THREE.Vector3,
    pmB: THREE.Vector3,
    hoseOut: THREE.Vector3
  ): THREE.Group => {
    const bPart = makePart(partId, pmA.clone().lerp(pmB, 0.5));
    const matRotor = makeStdMat(bPart, {
      color: 0xd0d6de,
      metalness: 0.94,
      roughness: 0.22,
      bumpMap: textures.metalBrushBump,
      bumpScale: 0.0005,
    });
    const matCalBlack = makeStdMat(bPart, { color: 0x161920, metalness: 0.72, roughness: 0.3 });
    const matSteel = makeStdMat(bPart, { color: 0xd6dce4, metalness: 0.95, roughness: 0.2 });
    const matPad = makeStdMat(bPart, { color: 0x3b3f47, metalness: 0.35, roughness: 0.55 });

    // Spinning RT10 160mm Rotor Group pivoted at axleB
    const rotorSpin = new THREE.Group();
    rotorSpin.position.copy(b2tVec(axleB));
    bPart.group.add(rotorSpin);

    addMesh(bPart, rotorSpin, createRT10RotorTrackGeometry(axleB, rotorY, axleB), matRotor);

    // 5 Swept Stamped Spider Arms + Stainless Rivets
    const halfT = GEO_DIMS.rotorThick * 0.5;
    for (let aIdx = 0; aIdx < 5; aIdx++) {
      const ang0 = (2 * Math.PI * aIdx) / 5;
      const ang1 = ang0 + THREE.MathUtils.degToRad(26);
      const pts: THREE.Vector3[] = [];
      for (let s = 0; s <= 6; s++) {
        const t = s / 6;
        const rCur = 0.022 + t * 0.045;
        const angCur = ang0 + t * (ang1 - ang0) + 0.06 * Math.sin(t * Math.PI);
        pts.push(bv(axleB.x + rCur * Math.cos(angCur), rotorY, axleB.z + rCur * Math.sin(angCur)));
      }
      addMesh(
        bPart,
        rotorSpin,
        createLoftGeometry(pts, (u) => [halfT * 1.05, 0.0052 * (1.18 - 0.36 * u)], {
          segs: 8,
          pivotB: axleB,
        }),
        matRotor
      );
      const rx = axleB.x + 0.066 * Math.cos(ang1);
      const rz = axleB.z + 0.066 * Math.sin(ang1);
      addMesh(
        bPart,
        rotorSpin,
        createCylinderBetweenGeometry([rx, rotorY - 0.0018, rz], [rx, rotorY + 0.0018, rz], 0.0034, 0.0034, 10, axleB),
        matSteel
      );
    }

    // Centerlock Lockring
    addMesh(
      bPart,
      rotorSpin,
      createLatheGeometry(
        [
          [0.0185, rotorY - 0.003],
          [0.0285, rotorY - 0.003],
          [0.0285, rotorY + 0.0025],
          [0.0225, rotorY + 0.003],
          [0.0225, rotorY + 0.0068],
          [0.0155, rotorY + 0.0068],
          [0.0155, rotorY + 0.0035],
          [0.0185, rotorY + 0.0035],
        ],
        { segs: 26, axis: 'Y', centerB: [axleB.x, 0, axleB.z], pivotB: axleB, closed: true }
      ),
      matCalBlack
    );

    // Stationary BR-MT200 Dual-Piston Caliper straddling rotor cleanly
    const ac = bv(axleB.x, rotorY, axleB.z);
    const pmMid = pmA.clone().add(pmB).multiplyScalar(0.5);
    const uTan = pmB.clone().sub(pmA).normalize();
    const uLat = bv(0, 1, 0);
    const uRadOut = new THREE.Vector3().crossVectors(uTan, uLat).normalize();
    if (uRadOut.dot(pmMid.clone().sub(ac)) < 0) uRadOut.negate();

    const dirFromAxle = pmMid.clone().sub(ac).normalize();
    const padCenter = ac.clone().addScaledVector(dirFromAxle, 0.0725);
    const bridgeCenter = ac.clone().addScaledVector(dirFromAxle, 0.0865);
    const toWorldB = (tOff: number, yOff: number, rOff: number) =>
      padCenter.clone().addScaledVector(uTan, tOff).addScaledVector(uLat, yOff).addScaledVector(uRadOut, rOff);

    const calPoly: [number, number][] = [
      [-0.028, -0.009],
      [+0.028, -0.009],
      [+0.032, +0.005],
      [+0.022, +0.016],
      [-0.022, +0.016],
      [-0.032, +0.005],
    ];
    for (const sideY of [1, -1]) {
      const y0 = sideY * 0.0026;
      const y1 = sideY * 0.0172;
      addMesh(bPart, bPart.group, createLocalExtrudedGeometry(calPoly, Math.min(y0, y1), Math.max(y0, y1), toWorldB), matCalBlack);
      addMesh(
        bPart,
        bPart.group,
        createCylinderBetweenGeometry(toWorldB(0, sideY * 0.0155, 0), toWorldB(0, sideY * 0.0195, 0), 0.0105, 0.0095, 16),
        matCalBlack
      );
      // Exposed Resin Brake Pad Backing Tabs
      const padPoly: [number, number][] = [
        [-0.014, -0.007],
        [+0.014, -0.007],
        [+0.012, +0.015],
        [-0.012, +0.015],
      ];
      const yP = sideY * 0.0016;
      addMesh(bPart, bPart.group, createLocalExtrudedGeometry(padPoly, yP - 0.0005, yP + 0.0005, toWorldB), matPad);
    }
    // Outer Bridge Bars + Cotter Pin
    for (const tb of [-0.02, 0.02]) {
      addMesh(
        bPart,
        bPart.group,
        createCylinderBetweenGeometry(
          bridgeCenter.clone().addScaledVector(uTan, tb).addScaledVector(uLat, -0.0155),
          bridgeCenter.clone().addScaledVector(uTan, tb).addScaledVector(uLat, +0.0155),
          0.0055,
          0.0055,
          12
        ),
        matCalBlack
      );
    }
    addMesh(
      bPart,
      bPart.group,
      createCylinderBetweenGeometry(toWorldB(0, -0.018, 0.013), toWorldB(0, +0.018, 0.013), 0.0014, 0.0014, 8),
      matSteel
    );

    // Mounting Ears + M6 Bolts
    [pmA, pmB].forEach((pSeat, idx) => {
      const pEarTop = pSeat.clone().addScaledVector(uRadOut, 0.013);
      addMesh(bPart, bPart.group, createCylinderBetweenGeometry(pSeat, pEarTop, 0.0072, 0.0068, 14), matCalBlack);
      addMesh(
        bPart,
        bPart.group,
        createCylinderBetweenGeometry(pSeat.clone().addScaledVector(uRadOut, 0.007), toWorldB(idx === 1 ? 0.024 : -0.024, 0, 0.013), 0.0065, 0.006, 10),
        matCalBlack
      );
      addMesh(bPart, bPart.group, createBoltGeometry(pEarTop.clone().addScaledVector(uRadOut, 0.001), uRadOut, 0.0052, 0.005), matSteel);
    });

    // Bleed Nipple & Hose Entry Fitting
    const bleedPos = toWorldB(-0.014, 0.014, 0.015);
    addMesh(bPart, bPart.group, createCylinderBetweenGeometry(bleedPos, bleedPos.clone().addScaledVector(uRadOut, 0.01), 0.0034, 0.0028, 10), matSteel);
    const hosePort = toWorldB(0.018, 0.012, 0.014);
    const hoseTip = hosePort.clone().addScaledVector(uTan, 0.014);
    addMesh(bPart, bPart.group, createCylinderBetweenGeometry(hosePort, hoseTip, 0.0044, 0.0038, 10), matSteel);
    hoseOut.copy(hoseTip);

    return rotorSpin;
  };

  frontRotorSpinGroup = buildBrakeSystem('front_brake', fa, GEO_DIMS.frontRotorY, frontPmBot, frontPmTop, caliperHoseFront);
  rearRotorSpinGroup = buildBrakeSystem('rear_brake', ra, GEO_DIMS.rearRotorY, rearPmRear, rearPmFront, caliperHoseRear);

  // =========================================================================
  // 11. CRANKSET & PEDALS — Shimano Deore FC-M6100 175mm + 30T NW + VP VPE-891 Flat Pedals
  // =========================================================================
  const crankPart = makePart('crankset', bb.clone().add(bv(0.08, -0.07, 0)));
  const matCrank = makeStdMat(crankPart, { color: 0x20242c, metalness: 0.78, roughness: 0.26 });
  const matCrankBlack = makeStdMat(crankPart, { color: 0x161920, metalness: 0.68, roughness: 0.34 });
  const matCrankSteel = makeStdMat(crankPart, { color: 0xd4dae2, metalness: 0.94, roughness: 0.2 });
  const matPedalAmber = makeStdMat(crankPart, { color: 0xf59e0b, metalness: 0.1, roughness: 0.18 });
  const matDeoreDecal = regMat(crankPart, makeDecalMat(textures.crankDeoreMap, '#E2E8F0', false));

  crankSpinGroup = new THREE.Group();
  crankSpinGroup.position.copy(b2tVec(bb));
  crankPart.group.add(crankSpinGroup);

  const halfQ = GEO_DIMS.crankQ * 0.5;
  // Hollowtech II 24mm Hollow Steel Spindle
  addMesh(
    crankPart,
    crankSpinGroup,
    createLatheGeometry(
      [
        [0.0085, -halfQ + 0.002],
        [0.012, -halfQ + 0.002],
        [0.012, +halfQ - 0.004],
        [0.0085, +halfQ - 0.004],
      ],
      { segs: 22, axis: 'Y', centerB: bb, pivotB: bb, closed: true }
    ),
    matCrankSteel
  );

  // Sculpted Right (3 o'clock +X) & Left (9 o'clock -X) Deore M6100 Crank Arms
  for (const [side, xDir] of [
    [-1, +1],
    [+1, -1],
  ]) {
    const pts = catmullRom(
      [
        [bb.x - xDir * 0.016, side * 0.068, bb.z],
        [bb.x + xDir * 0.025, side * 0.072, bb.z],
        [bb.x + xDir * 0.095, side * 0.078, bb.z],
        [bb.x + xDir * 0.165, side * 0.081, bb.z],
        [bb.x + xDir * 0.19, side * 0.081, bb.z],
      ],
      5
    );
    const armGeo = createLoftGeometry(
      pts,
      (u) => {
        const endRound =
          1 - 0.35 * (Math.pow(1 - Math.min(1, u / 0.1), 2) + Math.pow(Math.max(0, (u - 0.9) / 0.1), 2));
        return [0.0068 * endRound, (0.0195 - 0.0045 * u) * endRound];
      },
      { segs: 18, profileFn: squircleXZProfile(0.58, 0.55), pivotB: bb }
    );
    addMesh(crankPart, crankSpinGroup, armGeo, matCrank);

    if (side < 0) {
      // Crisp Light-Gray Italic DEORE Decal on Outer Flank of Right Crank Arm
      const deoreDecalGeo = createPlanarDecalGeometry(armGeo, {
        originB: bb.clone().add(bv(0.042, 0, 0)),
        uAxisB: bv(1, 0, 0),
        vAxisB: bv(0, 0, 1),
        uRange: [0, 0.098],
        vRange: [-0.0155, 0.0155],
        flipUOnPosY: false,
        sideFilter: (wn) => wn.y < -0.52,
        pivotB: bb,
      });
      addMesh(crankPart, crankSpinGroup, deoreDecalGeo, matDeoreDecal, {
        castShadow: false,
        receiveShadow: false,
        raycast: false,
      });
      // Right BB Hollow Ring Boss
      addMesh(
        crankPart,
        crankSpinGroup,
        createLatheGeometry(
          [
            [0.0105, -0.0755],
            [0.0185, -0.0755],
            [0.0185, -0.0705],
            [0.012, -0.0705],
            [0.012, -0.0735],
            [0.0105, -0.0735],
          ],
          { segs: 24, axis: 'Y', centerB: bb, pivotB: bb, closed: true }
        ),
        matCrankBlack
      );
    } else {
      // Left Preload Cap + 2 M6 Pinch Bolts
      addMesh(
        crankPart,
        crankSpinGroup,
        createCylinderBetweenGeometry([bb.x, 0.072, bb.z], [bb.x, 0.077, bb.z], 0.0115, 0.0115, 16, bb),
        matCrankBlack
      );
      addMesh(crankPart, crankSpinGroup, createBoltGeometry([bb.x - 0.014, 0.071, bb.z + 0.019], [0, 0, 1], 0.0046, 0.0045, bb), matCrankSteel);
      addMesh(crankPart, crankSpinGroup, createBoltGeometry([bb.x - 0.025, 0.071, bb.z - 0.019], [0, 0, -1], 0.0046, 0.0045, bb), matCrankSteel);
    }
  }

  // 30T Black Narrow-Wide Chainring + 4-Arm Asymmetric Spider
  const { geo: chainringGeo, rPitch: rFrontPitch } = createGearSprocketGeometry({
    centerXZ: [bb.x, bb.z],
    yPos: GEO_DIMS.chainlineY,
    nTeeth: 30,
    thickness: 0.0032,
    boreR: 0.021,
    cutouts: 4,
    cutoutRIn: 0.026,
    cutoutROut: 0.049,
    pivotB: bb,
  });
  addMesh(crankPart, crankSpinGroup, chainringGeo, matCrankBlack);

  for (const deg of [20, 110, 200, 290]) {
    const ang = THREE.MathUtils.degToRad(deg);
    const p0 = bv(bb.x + 0.018 * Math.cos(ang), -0.066, bb.z + 0.018 * Math.sin(ang));
    const p1 = bv(bb.x + 0.036 * Math.cos(ang), -0.058, bb.z + 0.036 * Math.sin(ang));
    const p2 = bv(bb.x + 0.048 * Math.cos(ang), GEO_DIMS.chainlineY - 0.002, bb.z + 0.048 * Math.sin(ang));
    addMesh(
      crankPart,
      crankSpinGroup,
      createLoftGeometry(catmullRom([p0, p1, p2], 3), (u) => [0.0038, 0.0075 * (1.1 - 0.3 * u)], {
        segs: 8,
        pivotB: bb,
      }),
      matCrank
    );
    addMesh(
      crankPart,
      crankSpinGroup,
      createCylinderBetweenGeometry(
        [p2.x, GEO_DIMS.chainlineY - 0.0045, p2.z],
        [p2.x, GEO_DIMS.chainlineY + 0.0035, p2.z],
        0.0042,
        0.0042,
        10,
        bb
      ),
      matCrankSteel
    );
  }

  // VP VPE-891 Flat Pedals (counter-rotating children of crankSpinGroup so platforms stay horizontal!)
  const buildPedal = (side: number, xSign: number): THREE.Group => {
    const pGroup = new THREE.Group();
    const px = xSign * GEO_DIMS.crankLen;
    const pedPivotB = bv(bb.x + px, side * halfQ, bb.z);
    // Local offset inside crankSpinGroup (Three.js: x=dx, y=dz, z=-dy)
    pGroup.position.set(px, 0, -side * halfQ);
    crankSpinGroup.add(pGroup);

    const yOut = side * halfQ;
    const yPedC = side * (halfQ + 0.056);
    addMesh(
      crankPart,
      pGroup,
      createCylinderBetweenGeometry([pedPivotB.x, yOut - side * 0.004, bb.z], [pedPivotB.x, yOut + side * 0.018, bb.z], 0.0058, 0.0052, 12, pedPivotB),
      matCrankSteel
    );
    addMesh(
      crankPart,
      pGroup,
      createCylinderBetweenGeometry([pedPivotB.x, yOut + side * 0.014, bb.z], [pedPivotB.x, yOut + side * 0.102, bb.z], 0.0092, 0.0085, 12, pedPivotB),
      matCrankBlack
    );

    const halfLx = 0.05;
    const halfLy = 0.044;
    const halfHz = 0.0105;
    const pedRelZ = -(yPedC - pedPivotB.y);
    const bars: { pos: [number, number, number]; size: [number, number, number] }[] = [
      { pos: [halfLx - 0.006, 0, pedRelZ], size: [0.012, halfHz * 2, halfLy * 2] },
      { pos: [-halfLx + 0.006, 0, pedRelZ], size: [0.012, halfHz * 2, halfLy * 2] },
      { pos: [0, 0, pedRelZ + side * (halfLy - 0.007)], size: [halfLx * 2, halfHz * 1.7, 0.014] },
      { pos: [0, 0, pedRelZ - side * (halfLy - 0.007)], size: [halfLx * 2, halfHz * 1.7, 0.014] },
      { pos: [0, 0, pedRelZ], size: [halfLx * 1.9, halfHz * 1.5, 0.015] },
    ];
    for (const b of bars) {
      const box = new THREE.BoxGeometry(b.size[0], b.size[1], b.size[2]);
      box.translate(b.pos[0], b.pos[1], b.pos[2]);
      addMesh(crankPart, pGroup, box, matCrankBlack);
    }
    // Front & Rear Amber Pedal Reflectors
    for (const dxR of [-halfLx - 0.001, halfLx + 0.001]) {
      const refBox = new THREE.BoxGeometry(0.003, 0.011, 0.044);
      refBox.translate(dxR, 0, pedRelZ);
      addMesh(crankPart, pGroup, refBox, matPedalAmber);
    }
    return pGroup;
  };
  pedalRightGroup = buildPedal(-1, +1);
  pedalLeftGroup = buildPedal(+1, -1);

  // =========================================================================
  // 12. CASSETTE — Shimano Deore CS-M6100 12-Speed All-Silver 10-51T (Micro Spline)
  // =========================================================================
  const cassettePart = makePart('cassette', ra.clone().add(bv(0, -0.042, 0)));
  const matCassSilver = makeStdMat(cassettePart, {
    color: 0xd8dde4,
    metalness: 0.94,
    roughness: 0.2,
    bumpMap: textures.metalBrushBump,
    bumpScale: 0.0004,
  });
  const matCassDark = makeStdMat(cassettePart, { color: 0x262a32, metalness: 0.72, roughness: 0.34 });

  cassetteSpinGroup = new THREE.Group();
  cassetteSpinGroup.position.copy(b2tVec(ra));
  cassettePart.group.add(cassetteSpinGroup);

  const cogs12s = [51, 45, 39, 33, 28, 24, 21, 18, 16, 14, 12, 10];
  const yStartCass = -0.0235;
  const cogPitch12s = 0.00355;
  const activeCogIdx = 5; // 24T cog
  let activeCogY = yStartCass - activeCogIdx * cogPitch12s;
  let rRearPitch = 0.0485;

  cogs12s.forEach((nT, i) => {
    const yCog = yStartCass - i * cogPitch12s;
    const pitchR = (nT * 0.0127) / (2 * Math.PI);
    let nCut = 0;
    let rIn = 0;
    let rOut = 0;
    if (nT >= 39) {
      nCut = 7;
      rIn = 0.028;
      rOut = pitchR - 0.011;
    } else if (nT >= 24) {
      nCut = 6;
      rIn = 0.024;
      rOut = pitchR - 0.009;
    }
    const bore = nT >= 14 ? 0.0172 : 0.0145;
    const { geo, rPitch } = createGearSprocketGeometry({
      centerXZ: [ra.x, ra.z],
      yPos: yCog,
      nTeeth: nT,
      thickness: 0.0016,
      boreR: bore,
      cutouts: nCut,
      cutoutRIn: rIn,
      cutoutROut: rOut,
      pivotB: ra,
    });
    addMesh(cassettePart, cassetteSpinGroup, geo, matCassSilver);
    if (i < cogs12s.length - 1) {
      addMesh(
        cassettePart,
        cassetteSpinGroup,
        createCylinderBetweenGeometry([ra.x, yCog - 0.0008, ra.z], [ra.x, yCog - cogPitch12s + 0.0008, ra.z], 0.0205, 0.0205, 18, ra),
        matCassDark
      );
    }
    if (i === activeCogIdx) {
      activeCogY = yCog;
      rRearPitch = rPitch;
    }
  });
  // Micro Spline Lockring
  {
    const yLock = yStartCass - (cogs12s.length - 1) * cogPitch12s - 0.0018;
    addMesh(
      cassettePart,
      cassetteSpinGroup,
      createLatheGeometry(
        [
          [0.0115, yLock + 0.001],
          [0.0178, yLock + 0.001],
          [0.0178, yLock - 0.0022],
          [0.014, yLock - 0.0032],
          [0.0115, yLock - 0.0032],
        ],
        { segs: 22, axis: 'Y', centerB: [ra.x, 0, ra.z], pivotB: ra, closed: true }
      ),
      matCassSilver
    );
  }

  // =========================================================================
  // 13. REAR DERAILLEUR — Shimano Deore RD-M6100 SGS Shadow+ with Clutch Lever & Twin 13T Pulleys
  // =========================================================================
  const rPulley = (13 * 0.0127) / (2 * Math.PI);
  const pGuide = bv(ra.x - 0.01, activeCogY, ra.z - rRearPitch - rPulley - 0.011);
  const pTens = bv(ra.x - 0.042, activeCogY, pGuide.z - 0.102);

  const rdPart = makePart('rear_derailleur', pGuide.clone().lerp(pTens, 0.45));
  const matRdBlack = makeStdMat(rdPart, { color: 0x161920, metalness: 0.76, roughness: 0.28 });
  const matRdDark = makeStdMat(rdPart, { color: 0x2d333d, metalness: 0.65, roughness: 0.34 });
  const matRdSteel = makeStdMat(rdPart, { color: 0xd4dae2, metalness: 0.94, roughness: 0.2 });

  // B-Knuckle Mount & Shadow Direct Link
  addMesh(
    rdPart,
    rdPart.group,
    createCylinderBetweenGeometry(rdHangerPos.clone().add(bv(0, 0.005, 0)), rdHangerPos.clone().add(bv(0, -0.01, 0)), 0.0095, 0.009, 16),
    matRdBlack
  );
  addMesh(rdPart, rdPart.group, createBoltGeometry(rdHangerPos.clone().add(bv(0, -0.009, 0)), bv(0, -1, 0), 0.005, 0.0045), matRdSteel);

  const pParaTop = bv(rdHangerPos.x - 0.022, activeCogY - 0.016, rdHangerPos.z - 0.012);
  addMesh(
    rdPart,
    rdPart.group,
    createLoftGeometry(
      catmullRom([rdHangerPos.clone().add(bv(0, -0.004, 0)), rdHangerPos.clone().lerp(pParaTop, 0.5).add(bv(-0.008, -0.005, 0.004)), pParaTop], 3),
      () => [0.0075, 0.005],
      { segs: 12, initUp: bv(0, 0, 1) }
    ),
    matRdBlack
  );

  // Parallelogram Linkage Body
  const pPKnuckle = bv(pGuide.x + 0.002, activeCogY - 0.012, pGuide.z + 0.014);
  for (const offZ of [0.009, -0.009]) {
    addMesh(
      rdPart,
      rdPart.group,
      createLoftGeometry(
        catmullRom(
          [
            pParaTop.clone().add(bv(0, 0, offZ)),
            pParaTop.clone().lerp(pPKnuckle, 0.5).add(bv(0.003, offZ > 0 ? -0.003 : 0.003, offZ)),
            pPKnuckle.clone().add(bv(0, 0, offZ)),
          ],
          3
        ),
        (u) => [0.0042, 0.0085 * (0.9 + 0.2 * Math.sin(u * Math.PI))],
        { segs: 10 }
      ),
      matRdBlack
    );
  }

  // Cable Stop Barrel Adjuster
  rdCablePort.copy(rdHangerPos.clone().add(bv(0.012, -0.008, 0.012)));
  addMesh(rdPart, rdPart.group, createCylinderBetweenGeometry(pParaTop.clone().add(bv(0.01, -0.004, 0.01)), rdCablePort, 0.0045, 0.0036, 10), matRdBlack);

  // Shadow+ Stabilizer Clutch Drum & Switch Lever
  addMesh(
    rdPart,
    rdPart.group,
    createCylinderBetweenGeometry([pPKnuckle.x, activeCogY - 0.025, pPKnuckle.z], [pPKnuckle.x, activeCogY - 0.007, pPKnuckle.z], 0.0135, 0.0135, 18),
    matRdBlack
  );
  addMesh(
    rdPart,
    rdPart.group,
    createLoftGeometry(
      catmullRom(
        [
          [pPKnuckle.x + 0.004, activeCogY - 0.025, pPKnuckle.z + 0.004],
          [pPKnuckle.x + 0.022, activeCogY - 0.029, pPKnuckle.z + 0.018],
          [pPKnuckle.x + 0.032, activeCogY - 0.028, pPKnuckle.z + 0.028],
        ],
        3
      ),
      (u) => [0.0045 * (1 - 0.25 * u), 0.0028],
      { segs: 8, initUp: bv(0, 0, 1) }
    ),
    matRdDark
  );

  // Twin Spinning 13T Jockey Pulleys
  upperPulleySpinGroup = new THREE.Group();
  upperPulleySpinGroup.position.copy(b2tVec(pGuide));
  rdPart.group.add(upperPulleySpinGroup);
  const { geo: upPulleyGeo, rPitch: rPulleyExact } = createGearSprocketGeometry({
    centerXZ: [pGuide.x, pGuide.z],
    yPos: activeCogY,
    nTeeth: 13,
    thickness: 0.0038,
    boreR: 0.006,
    cutouts: 5,
    cutoutRIn: 0.009,
    cutoutROut: 0.018,
    pivotB: pGuide,
  });
  addMesh(rdPart, upperPulleySpinGroup, upPulleyGeo, matRdDark);

  lowerPulleySpinGroup = new THREE.Group();
  lowerPulleySpinGroup.position.copy(b2tVec(pTens));
  rdPart.group.add(lowerPulleySpinGroup);
  const { geo: loPulleyGeo } = createGearSprocketGeometry({
    centerXZ: [pTens.x, pTens.z],
    yPos: activeCogY,
    nTeeth: 13,
    thickness: 0.0038,
    boreR: 0.006,
    cutouts: 5,
    cutoutRIn: 0.009,
    cutoutROut: 0.018,
    pivotB: pTens,
  });
  addMesh(rdPart, lowerPulleySpinGroup, loPulleyGeo, matRdDark);

  // Long SGS Inner & Outer Derailleur Cage Plates + Pulley Bolts
  const cagePoly: [number, number][] = [
    [pGuide.x - 0.017, pGuide.z + 0.016],
    [pGuide.x + 0.017, pGuide.z + 0.014],
    [pGuide.x + 0.013, pGuide.z - 0.03],
    [pTens.x + 0.016, pTens.z + 0.012],
    [pTens.x + 0.015, pTens.z - 0.017],
    [pTens.x - 0.015, pTens.z - 0.017],
    [pTens.x - 0.016, pTens.z + 0.015],
    [pGuide.x - 0.012, pGuide.z - 0.032],
  ];
  for (const sideY of [-1, 1]) {
    const yc = activeCogY + sideY * 0.0075;
    addMesh(rdPart, rdPart.group, createExtrudedXZGeometry(cagePoly, yc - 0.0013, yc + 0.0013), matRdBlack);
  }
  addMesh(rdPart, rdPart.group, createBoltGeometry([pGuide.x, activeCogY - 0.009, pGuide.z], [0, -1, 0], 0.0038, 0.0035), matRdSteel);
  addMesh(rdPart, rdPart.group, createBoltGeometry([pTens.x, activeCogY - 0.009, pTens.z], [0, -1, 0], 0.0038, 0.0035), matRdSteel);

  // =========================================================================
  // 14. CHAIN — Closed Tangent-Wrapped 12-Speed Shimano CN-M6100 Chain (InstancedMesh)
  // =========================================================================
  const chainPart = makePart('chain', bb.clone().lerp(ra, 0.5).add(bv(0, -0.05, 0.01)));
  const matChainOuter = makeStdMat(chainPart, { color: 0xbec5ce, metalness: 0.92, roughness: 0.24 });
  const matChainInner = makeStdMat(chainPart, { color: 0x8d95a0, metalness: 0.9, roughness: 0.28 });

  let updateChainInsts = (_advanceM: number) => {};
  {
    const rf = rFrontPitch - 0.0022;
    const rr = rRearPitch - 0.002;
    const rp = rPulleyExact - 0.0024;
    const c1: [number, number] = [bb.x, bb.z];
    const c2: [number, number] = [ra.x, ra.z];
    const c3: [number, number] = [pGuide.x, pGuide.z];
    const c4: [number, number] = [pTens.x, pTens.z];

    const [a2Top, a1Top] = tangentSegment2D(c2, rr, -1, c1, rf, -1);
    const [a1Bot, a4Bot] = tangentSegment2D(c1, rf, -1, c4, rp, -1);
    const [a4Up, a3Lo] = tangentSegment2D(c4, rp, -1, c3, rp, +1);
    const [a3Hi, a2Lo] = tangentSegment2D(c3, rp, +1, c2, rr, -1);

    const loop2D: [number, number][] = [];
    loop2D.push(...sampleArc2D(c1, rf, a1Top, a1Bot, -1));
    const pushLine = (pA: [number, number], pB: [number, number], steps: number) => {
      for (let k = 0; k < steps; k++) {
        const t = k / steps;
        loop2D.push([pA[0] * (1 - t) + pB[0] * t, pA[1] * (1 - t) + pB[1] * t]);
      }
    };
    pushLine([c1[0] + rf * Math.cos(a1Bot), c1[1] + rf * Math.sin(a1Bot)], [c4[0] + rp * Math.cos(a4Bot), c4[1] + rp * Math.sin(a4Bot)], 28);
    loop2D.push(...sampleArc2D(c4, rp, a4Bot, a4Up, -1));
    pushLine([c4[0] + rp * Math.cos(a4Up), c4[1] + rp * Math.sin(a4Up)], [c3[0] + rp * Math.cos(a3Lo), c3[1] + rp * Math.sin(a3Lo)], 8);
    loop2D.push(...sampleArc2D(c3, rp, a3Lo, a3Hi, +1));
    pushLine([c3[0] + rp * Math.cos(a3Hi), c3[1] + rp * Math.sin(a3Hi)], [c2[0] + rr * Math.cos(a2Lo), c2[1] + rr * Math.sin(a2Lo)], 8);
    loop2D.push(...sampleArc2D(c2, rr, a2Lo, a2Top, -1));
    pushLine([c2[0] + rr * Math.cos(a2Top), c2[1] + rr * Math.sin(a2Top)], [c1[0] + rf * Math.cos(a1Top), c1[1] + rf * Math.sin(a1Top)], 28);

    // Convert loop points to Three.js world coordinates with smooth lateral chainline interpolation
    const loop3D = loop2D.map(([bx, bz]) => {
      const tx = Math.max(0, Math.min(1, (bx - ra.x) / Math.max(1e-6, bb.x - ra.x)));
      const by = activeCogY * (1 - tx) + GEO_DIMS.chainlineY * tx;
      return b2t(bx, by, bz);
    });

    const nV = loop3D.length;
    const cum: number[] = [0];
    for (let i = 0; i < nV; i++) {
      cum.push(cum[cum.length - 1] + loop3D[i].distanceTo(loop3D[(i + 1) % nV]));
    }
    const totalLen = cum[cum.length - 1];
    let nLinks = Math.max(20, Math.round(totalLen / 0.0127));
    if (nLinks % 2 !== 0) nLinks += 1;
    const actualPitch = totalLen / nLinks;
    const scaleX = actualPitch / 0.0127;

    const evalLoop = (sRaw: number, out: THREE.Vector3) => {
      let s = sRaw % totalLen;
      if (s < 0) s += totalLen;
      let lo = 0;
      let hi = nV;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (cum[mid] <= s) lo = mid;
        else hi = mid;
      }
      const segL = Math.max(1e-8, cum[lo + 1] - cum[lo]);
      const t = (s - cum[lo]) / segL;
      out.copy(loop3D[lo]).lerp(loop3D[(lo + 1) % nV], t);
      return out;
    };

    const { outerGeo, innerGeo } = createChainLinkGeometries();
    trackGeo(outerGeo);
    trackGeo(innerGeo);
    const halfLinks = nLinks / 2;
    const outerInst = new THREE.InstancedMesh(outerGeo, matChainOuter, halfLinks);
    const innerInst = new THREE.InstancedMesh(innerGeo, matChainInner, halfLinks);
    outerInst.castShadow = true;
    innerInst.castShadow = true;
    outerInst.userData.partId = 'chain';
    innerInst.userData.partId = 'chain';
    outerInst.frustumCulled = false;
    innerInst.frustumCulled = false;
    chainPart.group.add(outerInst, innerInst);
    raycastTargets.push(outerInst, innerInst);

    const p0 = new THREE.Vector3();
    const p1 = new THREE.Vector3();
    const mid = new THREE.Vector3();
    const dx = new THREE.Vector3();
    const dy = new THREE.Vector3();
    const dz = new THREE.Vector3();
    const latApprox = new THREE.Vector3(0, 0, 1);
    const mat4 = new THREE.Matrix4();
    const scaleM = new THREE.Matrix4().makeScale(scaleX, 1, 1);

    updateChainInsts = (advanceM: number) => {
      let oi = 0;
      let ii = 0;
      for (let i = 0; i < nLinks; i++) {
        evalLoop(i * actualPitch + advanceM, p0);
        evalLoop((i + 1) * actualPitch + advanceM, p1);
        mid.addVectors(p0, p1).multiplyScalar(0.5);
        dx.subVectors(p1, p0).normalize();
        dy.crossVectors(latApprox, dx).normalize();
        dz.crossVectors(dx, dy).normalize();
        mat4.makeBasis(dx, dy, dz).multiply(scaleM).setPosition(mid);
        if (i % 2 === 0) {
          outerInst.setMatrixAt(oi++, mat4);
        } else {
          innerInst.setMatrixAt(ii++, mat4);
        }
      }
      outerInst.instanceMatrix.needsUpdate = true;
      innerInst.instanceMatrix.needsUpdate = true;
    };
    updateChainInsts(0);
  }

  // =========================================================================
  // 15. HYDRAULIC BRAKE HOSES & SHIFT CABLES (Attached to Frame + Internal Routing!)
  // =========================================================================
  {
    // 1. Front Brake Hose (Left Lever -> Front MT200 Caliper)
    addMesh(
      framePart,
      framePart.group,
      createLoftGeometry(
        catmullRom(
          [
            leverHoseL,
            leverHoseL.clone().add(bv(0.048, -0.04, -0.015)),
            bv(htTop.x + 0.115, 0.055, htTop.z - 0.012),
            bv(htBot.x + 0.058, 0.052, htBot.z + 0.025),
            bv(fc.x + 0.042, 0.054, fc.z - 0.08),
            bv(fc.x + 0.092, 0.056, fc.z - 0.205),
            bv(caliperHoseFront.x - 0.012, 0.052, caliperHoseFront.z + 0.09),
            caliperHoseFront.clone().add(bv(-0.004, 0.012, 0.026)),
            caliperHoseFront,
          ],
          5
        ),
        () => [0.0024, 0.0024],
        { segs: 8, initUp: bv(0, 0, 1) }
      ),
      matCable,
      { castShadow: false, raycast: false }
    );

    // 2. Rear Brake Hose (Front arc -> Internal DownTube routing visible in X-Ray -> Rear chainstay -> Rear Caliper)
    addMesh(
      framePart,
      framePart.group,
      createLoftGeometry(
        catmullRom(
          [
            leverHoseR,
            leverHoseR.clone().add(bv(0.05, 0.052, -0.015)),
            bv(htTop.x + 0.125, 0.028, htTop.z - 0.026),
            bv(htBot.x + 0.064, 0.046, htBot.z + 0.022),
            dtPortL.clone().add(bv(0.036, 0.036, 0.02)),
            dtPortL,
            // Internal path running cleanly inside the down tube (revealed in X-Ray mode!)
            bb.clone().add(bv(0.18, 0.006, 0.28)),
            bbCableExit.clone().add(bv(0.006, 0.01, 0.004)),
            bbCableExit.clone().add(bv(-0.032, 0.034, 0.002)),
            bv(-0.145, 0.056, bb.z + 0.004),
            bv(-0.24, 0.062, bb.z + 0.018),
            caliperHoseRear.clone().add(bv(0.042, 0.006, -0.004)),
            caliperHoseRear,
          ],
          5
        ),
        () => [0.0024, 0.0024],
        { segs: 8, initUp: bv(0, 0, 1) }
      ),
      matCable,
      { castShadow: false, raycast: false }
    );

    // 3. Rear 12-Speed Shift Cable Housing (SL-M6100 -> Right DT Port -> Internal -> Drive Chainstay -> RD-M6100)
    addMesh(
      framePart,
      framePart.group,
      createLoftGeometry(
        catmullRom(
          [
            shifterCableExit,
            shifterCableExit.clone().add(bv(0.052, 0.042, -0.015)),
            bv(htTop.x + 0.118, -0.024, htTop.z - 0.036),
            bv(htBot.x + 0.058, -0.044, htBot.z + 0.012),
            dtPortR.clone().add(bv(0.034, -0.036, 0.018)),
            dtPortR,
            // Internal path inside down tube (visible in X-Ray mode!)
            bb.clone().add(bv(0.18, -0.006, 0.28)),
            bbCableExit.clone().add(bv(0.006, -0.01, 0.004)),
            bv(-0.055, -0.032, bb.z - 0.016),
            bv(-0.155, -0.052, bb.z - 0.002),
            bv(-0.285, -0.065, bb.z + 0.018),
            bv(ra.x + 0.06, -0.072, ra.z - 0.016),
            rdCablePort.clone().add(bv(0.018, -0.004, -0.004)),
            rdCablePort,
          ],
          5
        ),
        () => [0.0021, 0.0021],
        { segs: 8, initUp: bv(0, 0, 1) }
      ),
      matCable,
      { castShadow: false, raycast: false }
    );
  }

  // =========================================================================
  // 16. TECHNICAL EXPLODED LEADER LINES (Dashed Emerald Assembly Axes)
  // =========================================================================
  const leaderGroup = new THREE.Group();
  leaderGroup.name = 'ExplodeLeaderLines';
  root.add(leaderGroup);

  const leaderEntries: {
    part: BikePartHandle;
    line: THREE.Line;
    positions: Float32Array;
  }[] = [];

  const leaderMat = trackMat(
    new THREE.LineDashedMaterial({
      color: 0x059669,
      dashSize: 0.03,
      gapSize: 0.02,
      transparent: true,
      opacity: 0.72,
    })
  );

  for (const part of parts.values()) {
    if (part.id === 'frame') continue;
    const positions = new Float32Array(6);
    const lGeo = trackGeo(new THREE.BufferGeometry());
    lGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const line = new THREE.Line(lGeo, leaderMat);
    line.visible = false;
    leaderGroup.add(line);
    leaderEntries.push({ part, line, positions });
  }

  // =========================================================================
  // INTERACTIVE CONTROLS: Colorway Swap, X-Ray Cutaway, Live Drivetrain Spin
  // =========================================================================
  let xrayActive = false;

  const applyColorway = (cfg: FrameColorwayConfig) => {
    for (const m of framePaintMaterials) {
      m.color.set(cfg.baseHex);
      m.metalness = cfg.metalness;
      m.roughness = cfg.roughness;
      m.clearcoat = cfg.clearcoat;
      m.clearcoatRoughness = cfg.clearcoatRoughness;
      m.needsUpdate = true;
    }
    for (const dm of frameDecalMaterials) {
      dm.color.set(cfg.decalTintHex);
      dm.needsUpdate = true;
    }
  };

  const setXRayFrame = (enabled: boolean) => {
    xrayActive = enabled;
    for (const m of framePaintMaterials) {
      m.transparent = enabled;
      m.opacity = enabled ? 0.22 : 1.0;
      m.depthWrite = !enabled;
      m.needsUpdate = true;
    }
    for (const dm of frameDecalMaterials) {
      dm.opacity = enabled ? 0.32 : 1.0;
      dm.needsUpdate = true;
    }
  };

  const setSpinPhase = (crankRad: number) => {
    // Forward pedaling viewed from Drive Side (+Z): Clockwise = negative Z rotation!
    const wheelRad = crankRad * (30 / 24);
    const pulleyRad = crankRad * (30 / 13);

    crankSpinGroup.rotation.z = -crankRad;
    pedalRightGroup.rotation.z = +crankRad;
    pedalLeftGroup.rotation.z = +crankRad;

    frontWheelSpinGroup.rotation.z = -wheelRad;
    frontRotorSpinGroup.rotation.z = -wheelRad;
    rearWheelSpinGroup.rotation.z = -wheelRad;
    rearRotorSpinGroup.rotation.z = -wheelRad;
    cassetteSpinGroup.rotation.z = -wheelRad;

    upperPulleySpinGroup.rotation.z = +pulleyRad;
    lowerPulleySpinGroup.rotation.z = -pulleyRad;

    // Advance chain links seamlessly along closed spline matching 30T pitch radius!
    updateChainInsts(crankRad * rFrontPitch);
  };

  const updateLeaderLines = (visible: boolean) => {
    for (const entry of leaderEntries) {
      const { part, line, positions } = entry;
      const offsetSq = part.group.position.lengthSq();
      if (!visible || offsetSq < 0.0004) {
        line.visible = false;
        continue;
      }
      line.visible = true;
      positions[0] = part.baseAnchor.x;
      positions[1] = part.baseAnchor.y;
      positions[2] = part.baseAnchor.z;
      positions[3] = part.baseAnchor.x + part.group.position.x;
      positions[4] = part.baseAnchor.y + part.group.position.y;
      positions[5] = part.baseAnchor.z + part.group.position.z;
      (line.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      line.computeLineDistances();
    }
  };

  const getPartWorldAnchor = (id: PartId, out: THREE.Vector3): THREE.Vector3 => {
    const h = parts.get(id);
    if (!h) return out.set(0, 0.5, 0);
    out.copy(h.baseAnchor).add(h.group.position).add(root.position);
    return out;
  };

  // Expose xrayActive getter indirectly by respecting it inside BikeViewport3D if frame isn't dimmed
  framePart.group.userData.isXRayTarget = () => xrayActive;

  return {
    root,
    parts,
    raycastTargets,
    applyColorway,
    setXRayFrame,
    setSpinPhase,
    updateLeaderLines,
    getPartWorldAnchor,
    dispose: () => {
      for (const g of disposableGeos) g.dispose();
      for (const m of disposableMats) m.dispose();
    },
  };
}

// Keep unused export check satisfied if needed
export { b2tDir };
