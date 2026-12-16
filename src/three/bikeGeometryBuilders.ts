import * as THREE from 'three';

/**
 * Blender reference coordinate system -> Three.js right-handed coordinate system:
 *   Blender: +X forward, +Z up, -Y drive side (right), +Y non-drive/disc side (left)
 *   Three.js: +X forward, +Y up, +Z drive side (right), -Z non-drive/disc side (left)
 *   Centered around wheelbase midpoint X_MID = 0.1091 m so rear axle = -0.545, front axle = +0.545.
 */
export const X_MID = 0.1091;

export type BVec3 = [number, number, number];

export function bv(x: number, y: number, z: number): THREE.Vector3 {
  return new THREE.Vector3(x, y, z);
}

export function b2t(bx: number, by: number, bz: number): THREE.Vector3 {
  return new THREE.Vector3(bx - X_MID, bz, -by);
}

export function b2tVec(v: THREE.Vector3): THREE.Vector3 {
  return new THREE.Vector3(v.x - X_MID, v.z, -v.y);
}

export function b2tDir(v: THREE.Vector3): THREE.Vector3 {
  return new THREE.Vector3(v.x, v.z, -v.y);
}

export function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

export function catmullRom(ptsIn: (THREE.Vector3 | BVec3)[], samplesPerSeg = 6): THREE.Vector3[] {
  const pts = ptsIn.map((p) => (Array.isArray(p) ? new THREE.Vector3(p[0], p[1], p[2]) : p.clone()));
  if (pts.length < 2) return pts;
  const firstExt = pts[0].clone().add(pts[0].clone().sub(pts[1]));
  const lastExt = pts[pts.length - 1].clone().add(pts[pts.length - 1].clone().sub(pts[pts.length - 2]));
  const ext = [firstExt, ...pts, lastExt];
  const out: THREE.Vector3[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = ext[i];
    const p1 = ext[i + 1];
    const p2 = ext[i + 2];
    const p3 = ext[i + 3];
    for (let s = 0; s < samplesPerSeg; s++) {
      const t = s / samplesPerSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      const z =
        0.5 *
        (2 * p1.z +
          (-p0.z + p2.z) * t +
          (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 +
          (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3);
      out.push(new THREE.Vector3(x, y, z));
    }
  }
  out.push(pts[pts.length - 1].clone());
  return out;
}

export type LoftProfileFn = (u: number, ang: number, cn: number, sb: number) => [number, number];

export function squircleXZProfile(expLat = 0.8, expVert = 0.82, topFlat = 0): LoftProfileFn {
  return (_u, _ang, cn, sb) => {
    const cS = Math.pow(Math.abs(cn), expLat) * (cn >= 0 ? 1 : -1);
    let sS = Math.pow(Math.abs(sb), expVert) * (sb >= 0 ? 1 : -1);
    if (topFlat !== 0) {
      const sgn = topFlat > 0 ? 1 : -1;
      if (sS * sgn > 0.35) {
        sS -= sgn * Math.abs(topFlat) * (Math.abs(sS) - 0.35);
      }
    }
    return [cS, sS];
  };
}

function parallelTransportFrames(
  points: THREE.Vector3[],
  initUp: THREE.Vector3
): { t: THREE.Vector3; n: THREE.Vector3; b: THREE.Vector3 }[] {
  const nPts = points.length;
  const tangents: THREE.Vector3[] = [];
  for (let i = 0; i < nPts; i++) {
    const t =
      i === 0
        ? points[1].clone().sub(points[0])
        : i === nPts - 1
          ? points[nPts - 1].clone().sub(points[nPts - 2])
          : points[i + 1].clone().sub(points[i - 1]);
    if (t.lengthSq() < 1e-12) t.set(1, 0, 0);
    else t.normalize();
    tangents.push(t);
  }

  let up = initUp.clone().normalize();
  if (Math.abs(tangents[0].dot(up)) > 0.94) {
    up = Math.abs(tangents[0].z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
  }
  const b0 = new THREE.Vector3().crossVectors(tangents[0], up).normalize();
  const n0 = new THREE.Vector3().crossVectors(b0, tangents[0]).normalize();

  const frames = [{ t: tangents[0], n: n0, b: b0 }];
  let prevT = tangents[0];
  let prevN = n0;
  const q = new THREE.Quaternion();
  const axis = new THREE.Vector3();

  for (let i = 1; i < nPts; i++) {
    const t = tangents[i];
    axis.crossVectors(prevT, t);
    let currN: THREE.Vector3;
    if (axis.length() > 1e-6) {
      const angle = Math.acos(Math.max(-1, Math.min(1, prevT.dot(t))));
      q.setFromAxisAngle(axis.normalize(), angle);
      currN = prevN.clone().applyQuaternion(q).normalize();
    } else {
      currN = prevN.clone();
    }
    const currB = new THREE.Vector3().crossVectors(t, currN).normalize();
    currN = new THREE.Vector3().crossVectors(currB, t).normalize();
    frames.push({ t, n: currN, b: currB });
    prevT = t;
    prevN = currN;
  }
  return frames;
}

/**
 * Guarantee outward-facing triangle winding for any closed indexed BufferGeometry using signed volume.
 */
export function ensureOutwardWinding(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const idx = geo.getIndex();
  if (!pos || !idx) {
    geo.computeVertexNormals();
    return geo;
  }
  const arr = idx.array;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const cb = new THREE.Vector3();
  let vol6 = 0;
  for (let i = 0; i < arr.length; i += 3) {
    a.fromBufferAttribute(pos, arr[i]);
    b.fromBufferAttribute(pos, arr[i + 1]);
    c.fromBufferAttribute(pos, arr[i + 2]);
    cb.crossVectors(b, c);
    vol6 += a.dot(cb);
  }
  if (vol6 < 0) {
    for (let i = 0; i < arr.length; i += 3) {
      const tmp = arr[i + 1];
      (arr as Uint32Array | Uint16Array)[i + 1] = arr[i + 2];
      (arr as Uint32Array | Uint16Array)[i + 2] = tmp;
    }
    idx.needsUpdate = true;
  }
  geo.computeVertexNormals();
  return geo;
}

function writeThreePos(
  out: number[],
  bx: number,
  by: number,
  bz: number,
  pivotB?: THREE.Vector3
) {
  if (pivotB) {
    out.push(bx - pivotB.x, bz - pivotB.z, -(by - pivotB.y));
  } else {
    out.push(bx - X_MID, bz, -by);
  }
}

export interface LoftOptions {
  segs?: number;
  profileFn?: LoftProfileFn;
  capStart?: boolean;
  capEnd?: boolean;
  initUp?: THREE.Vector3;
  pivotB?: THREE.Vector3;
}

export function createLoftGeometry(
  pointsIn: (THREE.Vector3 | BVec3)[],
  radiiFn: (u: number) => [number, number] | number,
  opts: LoftOptions = {}
): THREE.BufferGeometry {
  const {
    segs = 20,
    profileFn,
    capStart = true,
    capEnd = true,
    initUp = new THREE.Vector3(0, 1, 0),
    pivotB,
  } = opts;
  const points = pointsIn.map((p) => (Array.isArray(p) ? new THREE.Vector3(p[0], p[1], p[2]) : p));
  const frames = parallelTransportFrames(points, initUp);
  const nPts = points.length;

  const arc = [0];
  for (let i = 1; i < nPts; i++) {
    arc.push(arc[i - 1] + points[i].distanceTo(points[i - 1]));
  }
  const totalLen = Math.max(1e-6, arc[nPts - 1]);

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < nPts; i++) {
    const u = arc[i] / totalLen;
    const { n, b } = frames[i];
    const rVal = radiiFn(u);
    const rn = Array.isArray(rVal) ? rVal[0] : rVal;
    const rb = Array.isArray(rVal) ? rVal[1] : rVal;
    const p = points[i];

    for (let j = 0; j < segs; j++) {
      const ang = (2 * Math.PI * j) / segs;
      let cn = Math.cos(ang);
      let sb = Math.sin(ang);
      if (profileFn) {
        [cn, sb] = profileFn(u, ang, cn, sb);
      }
      const bx = p.x + n.x * (rn * cn) + b.x * (rb * sb);
      const by = p.y + n.y * (rn * cn) + b.y * (rb * sb);
      const bz = p.z + n.z * (rn * cn) + b.z * (rb * sb);
      writeThreePos(positions, bx, by, bz, pivotB);
      uvs.push(u, j / segs);
    }
  }

  for (let i = 0; i < nPts - 1; i++) {
    const r0 = i * segs;
    const r1 = (i + 1) * segs;
    for (let j = 0; j < segs; j++) {
      const jn = (j + 1) % segs;
      indices.push(r0 + j, r0 + jn, r1 + jn);
      indices.push(r0 + j, r1 + jn, r1 + j);
    }
  }

  if (capStart && nPts > 0) {
    const centerIdx = positions.length / 3;
    const p0 = points[0];
    writeThreePos(positions, p0.x, p0.y, p0.z, pivotB);
    uvs.push(0, 0);
    for (let j = 0; j < segs; j++) {
      const jn = (j + 1) % segs;
      indices.push(centerIdx, jn, j);
    }
  }

  if (capEnd && nPts > 0) {
    const centerIdx = positions.length / 3;
    const pLast = points[nPts - 1];
    writeThreePos(positions, pLast.x, pLast.y, pLast.z, pivotB);
    uvs.push(1, 0);
    const base = (nPts - 1) * segs;
    for (let j = 0; j < segs; j++) {
      const jn = (j + 1) % segs;
      indices.push(centerIdx, base + j, base + jn);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return ensureOutwardWinding(geo);
}

/**
 * Revolve a 2D (radius, axialCoord) profile around axis 'X', 'Y', or 'Z' in Blender space.
 */
export function createLatheGeometry(
  profileRA: [number, number][],
  opts: {
    segs?: number;
    axis?: 'X' | 'Y' | 'Z';
    centerB?: THREE.Vector3 | BVec3;
    closed?: boolean;
    pivotB?: THREE.Vector3;
    alignAxisB?: THREE.Vector3;
  } = {}
): THREE.BufferGeometry {
  const {
    segs = 48,
    axis = 'Y',
    centerB = [0, 0, 0],
    closed = true,
    pivotB,
    alignAxisB,
  } = opts;
  const c = Array.isArray(centerB) ? new THREE.Vector3(centerB[0], centerB[1], centerB[2]) : centerB;
  const nP = profileRA.length;

  // Optional custom local Z axis orientation in Blender space
  let basisX: THREE.Vector3 | null = null;
  let basisY: THREE.Vector3 | null = null;
  let basisZ: THREE.Vector3 | null = null;
  if (alignAxisB) {
    basisZ = alignAxisB.clone().normalize();
    const refUp = Math.abs(basisZ.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    basisX = new THREE.Vector3().crossVectors(refUp, basisZ).normalize();
    basisY = new THREE.Vector3().crossVectors(basisZ, basisX).normalize();
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let k = 0; k < segs; k++) {
    const ang = (2 * Math.PI * k) / segs;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    for (let i = 0; i < nP; i++) {
      const [r, a] = profileRA[i];
      let bx = 0;
      let by = 0;
      let bz = 0;
      if (basisX && basisY && basisZ) {
        bx = c.x + basisX.x * (r * ca) + basisY.x * (r * sa) + basisZ.x * a;
        by = c.y + basisX.y * (r * ca) + basisY.y * (r * sa) + basisZ.y * a;
        bz = c.z + basisX.z * (r * ca) + basisY.z * (r * sa) + basisZ.z * a;
      } else if (axis === 'Y') {
        bx = c.x + r * ca;
        by = c.y + a;
        bz = c.z + r * sa;
      } else if (axis === 'Z') {
        bx = c.x + r * ca;
        by = c.y + r * sa;
        bz = c.z + a;
      } else {
        bx = c.x + a;
        by = c.y + r * ca;
        bz = c.z + r * sa;
      }
      writeThreePos(positions, bx, by, bz, pivotB);
      uvs.push(k / segs, i / Math.max(1, nP - 1));
    }
  }

  const lim = closed ? nP : nP - 1;
  for (let k = 0; k < segs; k++) {
    const kn = (k + 1) % segs;
    const r0 = k * nP;
    const r1 = kn * nP;
    for (let i = 0; i < lim; i++) {
      const inxt = (i + 1) % nP;
      indices.push(r0 + i, r1 + i, r1 + inxt);
      indices.push(r0 + i, r1 + inxt, r0 + inxt);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  if (closed) {
    return ensureOutwardWinding(geo);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Create a closed cylinder/frustum between two Blender points p0 -> p1.
 */
export function createCylinderBetweenGeometry(
  p0In: THREE.Vector3 | BVec3,
  p1In: THREE.Vector3 | BVec3,
  r0: number,
  r1: number,
  segs = 18,
  pivotB?: THREE.Vector3,
  scaleLocal?: [number, number, number]
): THREE.BufferGeometry {
  const p0 = Array.isArray(p0In) ? new THREE.Vector3(p0In[0], p0In[1], p0In[2]) : p0In;
  const p1 = Array.isArray(p1In) ? new THREE.Vector3(p1In[0], p1In[1], p1In[2]) : p1In;
  const geo = createLoftGeometry([p0, p1], (u) => r0 * (1 - u) + r1 * u, {
    segs,
    capStart: true,
    capEnd: true,
    pivotB,
  });
  if (scaleLocal) {
    const mid = p0.clone().add(p1).multiplyScalar(0.5);
    const mt = pivotB
      ? new THREE.Vector3(mid.x - pivotB.x, mid.z - pivotB.z, -(mid.y - pivotB.y))
      : b2tVec(mid);
    geo.translate(-mt.x, -mt.y, -mt.z);
    // Blender scale (sx, sy, sz) maps to Three.js scale (sx, sz, sy)
    geo.scale(scaleLocal[0], scaleLocal[2], scaleLocal[1]);
    geo.translate(mt.x, mt.y, mt.z);
    geo.computeVertexNormals();
  }
  return geo;
}

/**
 * Extrude a 2D polygon in Blender XZ plane across [yMin, yMax].
 */
export function createExtrudedXZGeometry(
  polyXZ: [number, number][],
  yMin: number,
  yMax: number,
  pivotB?: THREE.Vector3
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  polyXZ.forEach(([x, z], idx) => {
    if (idx === 0) shape.moveTo(x, z);
    else shape.lineTo(x, z);
  });
  shape.closePath();

  const extrude = new THREE.ExtrudeGeometry(shape, {
    depth: Math.abs(yMax - yMin),
    bevelEnabled: false,
    curveSegments: 1,
  });

  // ExtrudeGeometry sits in local (x, y_local=z_blender, z_local in [0..depth]).
  // Map (lx, ly, lz) -> Blender (lx, yMin + lz, ly) -> Three.js!
  const y0 = Math.min(yMin, yMax);
  const pos = extrude.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const bx = pos.getX(i);
    const bz = pos.getY(i);
    const by = y0 + pos.getZ(i);
    if (pivotB) {
      pos.setXYZ(i, bx - pivotB.x, bz - pivotB.z, -(by - pivotB.y));
    } else {
      pos.setXYZ(i, bx - X_MID, bz, -by);
    }
  }
  pos.needsUpdate = true;

  // Non-indexed ExtrudeGeometry: flip triangle winding because z -> -y flips handedness of local extrude
  const count = pos.count;
  const pArr = pos.array as Float32Array;
  for (let i = 0; i < count; i += 3) {
    const i1 = (i + 1) * 3;
    const i2 = (i + 2) * 3;
    for (let k = 0; k < 3; k++) {
      const tmp = pArr[i1 + k];
      pArr[i1 + k] = pArr[i2 + k];
      pArr[i2 + k] = tmp;
    }
  }
  extrude.computeVertexNormals();
  return extrude;
}

/**
 * Extrude a 2D polygon in an arbitrary local (t, r) plane centered at originB along uTanB, uRadB, across [y0, y1] along uLatB.
 */
export function createLocalExtrudedGeometry(
  polyTR: [number, number][],
  y0: number,
  y1: number,
  toWorldB: (t: number, y: number, r: number) => THREE.Vector3,
  pivotB?: THREE.Vector3
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  polyTR.forEach(([t, r], idx) => {
    if (idx === 0) shape.moveTo(t, r);
    else shape.lineTo(t, r);
  });
  shape.closePath();

  const extrude = new THREE.ExtrudeGeometry(shape, {
    depth: Math.abs(y1 - y0),
    bevelEnabled: false,
    curveSegments: 1,
  });

  const yMin = Math.min(y0, y1);
  const pos = extrude.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const lt = pos.getX(i);
    const lr = pos.getY(i);
    const ly = yMin + pos.getZ(i);
    const wb = toWorldB(lt, ly, lr);
    if (pivotB) {
      pos.setXYZ(i, wb.x - pivotB.x, wb.z - pivotB.z, -(wb.y - pivotB.y));
    } else {
      pos.setXYZ(i, wb.x - X_MID, wb.z, -wb.y);
    }
  }
  pos.needsUpdate = true;

  // Check signed volume of non-indexed closed mesh to guarantee outward normals
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const cb = new THREE.Vector3();
  let vol6 = 0;
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    cb.crossVectors(b, c);
    vol6 += a.dot(cb);
  }
  if (vol6 < 0) {
    const pArr = pos.array as Float32Array;
    for (let i = 0; i < pos.count; i += 3) {
      const i1 = (i + 1) * 3;
      const i2 = (i + 2) * 3;
      for (let k = 0; k < 3; k++) {
        const tmp = pArr[i1 + k];
        pArr[i1 + k] = pArr[i2 + k];
        pArr[i2 + k] = tmp;
      }
    }
  }
  extrude.computeVertexNormals();
  return extrude;
}

/**
 * Create a precision machined bicycle sprocket / chainring / cassette cog with exact 12.7mm tooth pitch
 * and optional weight-saving radial spider cutouts.
 */
export function createGearSprocketGeometry(opts: {
  centerXZ: [number, number];
  yPos: number;
  nTeeth: number;
  thickness: number;
  boreR: number;
  cutouts?: number;
  cutoutRIn?: number;
  cutoutROut?: number;
  pivotB?: THREE.Vector3;
}): { geo: THREE.BufferGeometry; rPitch: number } {
  const {
    centerXZ,
    yPos,
    nTeeth,
    thickness,
    boreR,
    cutouts = 0,
    cutoutRIn = 0,
    cutoutROut = 0,
    pivotB,
  } = opts;
  const pitch = 0.0127;
  const rPitch = (nTeeth * pitch) / (2 * Math.PI);
  const rTip = rPitch + 0.0031;
  const rRoot = Math.max(boreR + 0.0028, rPitch - 0.0035);
  const [cx, cz] = centerXZ;
  const halfT = thickness * 0.5;

  const shape = new THREE.Shape();
  for (let t = 0; t < nTeeth; t++) {
    const a0 = (2 * Math.PI * t) / nTeeth;
    const da = (2 * Math.PI) / nTeeth;
    const pts: [number, number][] = [
      [a0 + 0.0 * da, rRoot],
      [a0 + 0.24 * da, rTip],
      [a0 + 0.44 * da, rTip],
      [a0 + 0.68 * da, rRoot],
    ];
    for (let k = 0; k < pts.length; k++) {
      const [ang, r] = pts[k];
      const px = cx + r * Math.cos(ang);
      const pz = cz + r * Math.sin(ang);
      if (t === 0 && k === 0) shape.moveTo(px, pz);
      else shape.lineTo(px, pz);
    }
  }
  shape.closePath();

  // Center bore hole
  const boreHole = new THREE.Path();
  const boreSegs = 20;
  for (let i = 0; i <= boreSegs; i++) {
    const a = -(2 * Math.PI * i) / boreSegs;
    const px = cx + boreR * Math.cos(a);
    const pz = cz + boreR * Math.sin(a);
    if (i === 0) boreHole.moveTo(px, pz);
    else boreHole.lineTo(px, pz);
  }
  shape.holes.push(boreHole);

  // Optional spider weight-saving window cutouts
  if (cutouts > 0 && cutoutROut > cutoutRIn + 0.004 && rRoot > cutoutROut + 0.003) {
    const sector = (2 * Math.PI) / cutouts;
    for (let cIdx = 0; cIdx < cutouts; cIdx++) {
      const aStart = cIdx * sector + sector * 0.16;
      const aEnd = (cIdx + 1) * sector - sector * 0.16;
      const hole = new THREE.Path();
      const arcSteps = 5;
      for (let s = 0; s <= arcSteps; s++) {
        const a = aStart + ((aEnd - aStart) * s) / arcSteps;
        const px = cx + cutoutROut * Math.cos(a);
        const pz = cz + cutoutROut * Math.sin(a);
        if (s === 0) hole.moveTo(px, pz);
        else hole.lineTo(px, pz);
      }
      for (let s = arcSteps; s >= 0; s--) {
        const a = aStart + ((aEnd - aStart) * s) / arcSteps;
        hole.lineTo(cx + cutoutRIn * Math.cos(a), cz + cutoutRIn * Math.sin(a));
      }
      hole.closePath();
      shape.holes.push(hole);
    }
  }

  const extrude = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
    curveSegments: 1,
  });

  const pos = extrude.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const bx = pos.getX(i);
    const bz = pos.getY(i);
    const by = yPos - halfT + pos.getZ(i);
    if (pivotB) {
      pos.setXYZ(i, bx - pivotB.x, bz - pivotB.z, -(by - pivotB.y));
    } else {
      pos.setXYZ(i, bx - X_MID, bz, -by);
    }
  }
  pos.needsUpdate = true;

  // Flip triangle winding after z -> -y reflection
  const pArr = pos.array as Float32Array;
  for (let i = 0; i < pos.count; i += 3) {
    const i1 = (i + 1) * 3;
    const i2 = (i + 2) * 3;
    for (let k = 0; k < 3; k++) {
      const tmp = pArr[i1 + k];
      pArr[i1 + k] = pArr[i2 + k];
      pArr[i2 + k] = tmp;
    }
  }
  extrude.computeVertexNormals();
  return { geo: extrude, rPitch };
}

/**
 * Create a distortion-free planar-projected decal overlay BufferGeometry from an existing base mesh.
 * Matches Blender's `project_planar_uv` CLIP projection with a tiny 0.38mm normal offset to prevent Z-fighting.
 */
export function createPlanarDecalGeometry(
  baseGeo: THREE.BufferGeometry,
  opts: {
    originB: THREE.Vector3;
    uAxisB: THREE.Vector3;
    vAxisB: THREE.Vector3;
    uRange: [number, number];
    vRange: [number, number];
    flipUOnPosY?: boolean;
    sideFilter: (blenderNormal: THREE.Vector3) => boolean;
    pivotB?: THREE.Vector3;
    normalOffset?: number;
  }
): THREE.BufferGeometry {
  const {
    originB,
    uAxisB,
    vAxisB,
    uRange,
    vRange,
    flipUOnPosY = false,
    sideFilter,
    pivotB,
    normalOffset = 0.00038,
  } = opts;

  const ua = uAxisB.clone().normalize();
  const va = vAxisB.clone().normalize();
  const [u0, u1] = uRange;
  const [v0, v1] = vRange;
  const du = Math.max(1e-6, u1 - u0);
  const dv = Math.max(1e-6, v1 - v0);

  const posAttr = baseGeo.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = baseGeo.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const idx = baseGeo.getIndex();
  const triCount = idx ? idx.count / 3 : posAttr.count / 3;

  const outPos: number[] = [];
  const outNorm: number[] = [];
  const outUv: number[] = [];

  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  const pC = new THREE.Vector3();
  const nA = new THREE.Vector3();
  const nB = new THREE.Vector3();
  const nC = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const faceNormT = new THREE.Vector3();
  const faceNormB = new THREE.Vector3();
  const rel = new THREE.Vector3();

  const toBlenderWorld = (tp: THREE.Vector3, out: THREE.Vector3) => {
    if (pivotB) {
      out.set(tp.x + pivotB.x, pivotB.y - tp.z, tp.y + pivotB.z);
    } else {
      out.set(tp.x + X_MID, -tp.z, tp.y);
    }
    return out;
  };

  const bA = new THREE.Vector3();
  const bB = new THREE.Vector3();
  const bC = new THREE.Vector3();

  for (let t = 0; t < triCount; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3;
    const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;

    pA.fromBufferAttribute(posAttr, i0);
    pB.fromBufferAttribute(posAttr, i1);
    pC.fromBufferAttribute(posAttr, i2);

    e1.subVectors(pB, pA);
    e2.subVectors(pC, pA);
    faceNormT.crossVectors(e1, e2);
    if (faceNormT.lengthSq() < 1e-14) continue;
    faceNormT.normalize();
    // Three.js normal (nx, ny, nz) -> Blender normal (nx, -nz, ny)
    faceNormB.set(faceNormT.x, -faceNormT.z, faceNormT.y);
    if (!sideFilter(faceNormB)) continue;

    toBlenderWorld(pA, bA);
    toBlenderWorld(pB, bB);
    toBlenderWorld(pC, bC);

    const flipU = flipUOnPosY && faceNormB.y > 0;
    const triVertsB = [bA, bB, bC];
    const triUvs: [number, number][] = [];
    let minU = Infinity;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;

    for (let k = 0; k < 3; k++) {
      rel.subVectors(triVertsB[k], originB);
      let u = (rel.dot(ua) - u0) / du;
      const v = (rel.dot(va) - v0) / dv;
      if (flipU) u = 1 - u;
      triUvs.push([u, v]);
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }

    // Clip triangles strictly outside the [0, 1] decal rectangle
    if (maxU < -0.02 || minU > 1.02 || maxV < -0.02 || minV > 1.02) continue;

    if (normAttr) {
      nA.fromBufferAttribute(normAttr, i0).normalize();
      nB.fromBufferAttribute(normAttr, i1).normalize();
      nC.fromBufferAttribute(normAttr, i2).normalize();
    } else {
      nA.copy(faceNormT);
      nB.copy(faceNormT);
      nC.copy(faceNormT);
    }

    const triPosT = [pA, pB, pC];
    const triNormT = [nA, nB, nC];
    for (let k = 0; k < 3; k++) {
      const tp = triPosT[k];
      const tn = triNormT[k];
      outPos.push(tp.x + tn.x * normalOffset, tp.y + tn.y * normalOffset, tp.z + tn.z * normalOffset);
      outNorm.push(tn.x, tn.y, tn.z);
      outUv.push(triUvs[k][0], triUvs[k][1]);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(outNorm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
  return geo;
}

/**
 * Create a polar sidewall decal overlay for the 29" tire carcass (hollow MERIDA lettering on both sidewalls).
 */
export function createTireSidewallDecalGeometry(
  tireGeo: THREE.BufferGeometry,
  tireOuterR: number,
  normalOffset = 0.00035
): THREE.BufferGeometry {
  const posAttr = tireGeo.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = tireGeo.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const idx = tireGeo.getIndex();
  const triCount = idx ? idx.count / 3 : posAttr.count / 3;

  const outPos: number[] = [];
  const outNorm: number[] = [];
  const outUv: number[] = [];

  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  const pC = new THREE.Vector3();
  const nA = new THREE.Vector3();
  const nB = new THREE.Vector3();
  const nC = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const faceNorm = new THREE.Vector3();

  for (let t = 0; t < triCount; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3;
    const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;

    pA.fromBufferAttribute(posAttr, i0);
    pB.fromBufferAttribute(posAttr, i1);
    pC.fromBufferAttribute(posAttr, i2);

    e1.subVectors(pB, pA);
    e2.subVectors(pC, pA);
    faceNorm.crossVectors(e1, e2);
    if (faceNorm.lengthSq() < 1e-14) continue;
    faceNorm.normalize();
    // Sidewall faces point mostly along ±Z (in Three.js local wheel space!)
    if (Math.abs(faceNorm.z) < 0.62) continue;

    if (normAttr) {
      nA.fromBufferAttribute(normAttr, i0).normalize();
      nB.fromBufferAttribute(normAttr, i1).normalize();
      nC.fromBufferAttribute(normAttr, i2).normalize();
    } else {
      nA.copy(faceNorm);
      nB.copy(faceNorm);
      nC.copy(faceNorm);
    }

    const triP = [pA, pB, pC];
    const triN = [nA, nB, nC];
    const flipX = faceNorm.z < 0;
    for (let k = 0; k < 3; k++) {
      const tp = triP[k];
      const tn = triN[k];
      outPos.push(tp.x + tn.x * normalOffset, tp.y + tn.y * normalOffset, tp.z + tn.z * normalOffset);
      outNorm.push(tn.x, tn.y, tn.z);
      const u = 0.5 + ((flipX ? -tp.x : tp.x) / (2 * tireOuterR));
      const v = 0.5 + tp.y / (2 * tireOuterR);
      outUv.push(u, v);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(outNorm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
  return geo;
}

/**
 * Helper to create a clean M5 / M6 socket-head cap bolt geometry at a Blender position & normal.
 */
export function createBoltGeometry(
  posB: THREE.Vector3 | BVec3,
  normalB: THREE.Vector3 | BVec3,
  headR: number,
  headH: number,
  pivotB?: THREE.Vector3
): THREE.BufferGeometry {
  const p = Array.isArray(posB) ? new THREE.Vector3(posB[0], posB[1], posB[2]) : posB;
  const n = (Array.isArray(normalB) ? new THREE.Vector3(normalB[0], normalB[1], normalB[2]) : normalB)
    .clone()
    .normalize();
  const pStart = p.clone().addScaledVector(n, -headH * 0.25);
  const pEnd = p.clone().addScaledVector(n, headH);
  return createCylinderBetweenGeometry(pStart, pEnd, headR, headR * 0.94, 12, pivotB);
}
