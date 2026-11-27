/** Procedural WebGL mesh builders for terrain, sculpted alpine conifers, grass tufts, lake, runway, and target rings. */
import { createRng } from './prng.js';
import { RUNWAY, WATER_Y } from './world.js';

function pushBoxGeom(positions, normals, colors, cx, cy, cz, sx, sy, sz, color) {
  const hx = sx * 0.5;
  const hy = sy * 0.5;
  const hz = sz * 0.5;
  const x0 = cx - hx;
  const x1 = cx + hx;
  const y0 = cy - hy;
  const y1 = cy + hy;
  const z0 = cz - hz;
  const z1 = cz + hz;
  const faces = [
    { n: [0, 0, 1], v: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]] },
    { n: [0, 0, -1], v: [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]] },
    { n: [1, 0, 0], v: [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]] },
    { n: [-1, 0, 0], v: [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]] },
    { n: [0, 1, 0], v: [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]] },
    { n: [0, -1, 0], v: [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]] },
  ];
  for (const face of faces) {
    const [a, b, c, d] = face.v;
    for (const pt of [a, b, c, a, c, d]) {
      positions.push(pt[0], pt[1], pt[2]);
      normals.push(face.n[0], face.n[1], face.n[2]);
      colors.push(color[0], color[1], color[2]);
    }
  }
}

export function buildTerrainMesh(world) {
  const N = 255;
  const span = 2100;
  const half = span * 0.5;
  const step = span / (N - 1);
  const hEps = 2.5;
  const positions = [];
  const normals = [];
  const colors = [];
  const indices = [];
  for (let gz = 0; gz < N; gz++) {
    for (let gx = 0; gx < N; gx++) {
      const wx = -half + gx * step;
      const wz = -half + gz * step;
      const h = world.getTerrainHeight(wx, wz);
      const hL = world.getTerrainHeight(wx - hEps, wz);
      const hR = world.getTerrainHeight(wx + hEps, wz);
      const hD = world.getTerrainHeight(wx, wz - hEps);
      const hU = world.getTerrainHeight(wx, wz + hEps);
      let nx = hL - hR;
      let ny = 2 * hEps;
      let nz = hD - hU;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl;
      ny /= nl;
      nz /= nl;
      positions.push(wx, h, wz);
      normals.push(nx, ny, nz);
      const slope = 1.0 - ny;
      const nLow = world.noise.fbm(wx * 0.012, wz * 0.012, 3);
      const nDetail = world.noise.fbm(wx * 0.042 + 4.1, wz * 0.042 - 2.9, 2);
      const patch = (nLow - 0.5) * 0.16 + (nDetail - 0.5) * 0.09;
      let r;
      let g;
      let b;
      if (h < 2.8) {
        const t = Math.max(0, (h - 1.4) / 1.4);
        r = 0.74 + (0.14 - 0.74) * t;
        g = 0.66 + (0.28 - 0.66) * t;
        b = 0.46 + (0.10 - 0.46) * t;
      } else if (h < 78) {
        const t = (h - 2.8) / 75.2;
        const warmth = Math.max(0, Math.min(1, nLow * 1.15 - 0.1));
        r = Math.max(0.05, 0.09 + warmth * 0.10 + patch * 0.30 - t * 0.01);
        g = Math.max(0.14, 0.21 + warmth * 0.09 + patch * 0.45 - t * 0.05);
        b = Math.max(0.05, 0.08 + (1 - warmth) * 0.02 + patch * 0.16 - t * 0.01);
      } else if (h < 124) {
        const t = (h - 78) / 46;
        r = 0.24 + t * 0.22 + patch * 0.22;
        g = 0.23 + t * 0.18 + patch * 0.18;
        b = 0.19 + t * 0.18 + patch * 0.16;
      } else {
        const t = Math.min(1, (h - 124) / 34);
        const snowMask = ny > 0.70 ? Math.min(1, (ny - 0.70) / 0.16) * t : 0;
        const rockR = 0.44 + patch * 0.15;
        const rockG = 0.40 + patch * 0.14;
        const rockB = 0.36 + patch * 0.12;
        r = rockR + (0.92 - rockR) * snowMask;
        g = rockG + (0.95 - rockG) * snowMask;
        b = rockB + (0.98 - rockB) * snowMask;
      }
      if (h >= 2.8 && slope > 0.20) {
        const rockMix = Math.min(0.84, (slope - 0.20) * 3.2);
        r += (0.42 + patch * 0.18 - r) * rockMix;
        g += (0.36 + patch * 0.15 - g) * rockMix;
        b += (0.29 + patch * 0.12 - b) * rockMix;
      }
      for (const f of world.fires) {
        const df = Math.hypot(wx - f.x, wz - f.z);
        if (df < 36) {
          const charBlend = Math.min(1, (1 - df / 36) * 1.25);
          r += (0.09 - r) * charBlend;
          g += (0.07 - g) * charBlend;
          b += (0.06 - b) * charBlend;
          if (df < 14 && !f.extinguished) {
            const emberBlend = Math.pow(1 - df / 14, 0.65);
            r += (0.96 - r) * emberBlend;
            g += (0.35 - g) * emberBlend;
            b += (0.05 - b) * emberBlend;
          }
        }
      }
      colors.push(r, g, b);
    }
  }
  for (let gz = 0; gz < N - 1; gz++) {
    for (let gx = 0; gx < N - 1; gx++) {
      const i0 = gz * N + gx;
      const i1 = i0 + 1;
      const i2 = i0 + N;
      const i3 = i2 + 1;
      indices.push(i0, i2, i1, i1, i2, i3);
    }
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    colors: new Float32Array(colors),
    indices: new Uint16Array(indices),
  };
}

export function buildForestMeshes(world) {
  const MAX_CHUNK_VERTS = 60000;
  const chunks = [];
  let positions = [];
  let normals = [];
  let colors = [];
  let indices = [];
  let vertCount = 0;
  const flushChunk = () => {
    if (indices.length === 0) return;
    chunks.push({
      positions: new Float32Array(positions),
      normals: new Float32Array(normals),
      colors: new Float32Array(colors),
      indices: new Uint16Array(indices),
    });
    positions = [];
    normals = [];
    colors = [];
    indices = [];
    vertCount = 0;
  };

  const trunkSegs = 6;
  const rimPts = 14;
  const tierVerts = rimPts + 2;

  const addConiferTier = (cx, yBase, cz, rad, h, rot, droop, seedVal, darkCol, tipCol) => {
    const baseIdx = vertCount;
    const pts = [];
    const accN = [];
    const cols = [];
    for (let i = 0; i < rimPts; i++) {
      const ang = (i / rimPts) * Math.PI * 2 + rot;
      const isTip = i % 2 === 0;
      const jitter = 1.0 + 0.14 * Math.sin(i * 2.3 + seedVal);
      const rr = rad * (isTip ? 1.04 : 0.64) * jitter;
      const px = cx + Math.cos(ang) * rr;
      const pz = cz + Math.sin(ang) * rr;
      const py = yBase + (isTip ? -droop : droop * 0.25);
      pts.push([px, py, pz]);
      accN.push([0, 0, 0]);
      const mix = isTip ? 0.64 : 0.14;
      cols.push([
        darkCol[0] + (tipCol[0] - darkCol[0]) * mix,
        darkCol[1] + (tipCol[1] - darkCol[1]) * mix,
        darkCol[2] + (tipCol[2] - darkCol[2]) * mix,
      ]);
    }
    const apexIdx = rimPts;
    const botIdx = rimPts + 1;
    pts.push([cx, yBase + h, cz]);
    accN.push([0, 0, 0]);
    cols.push([tipCol[0] * 1.12, tipCol[1] * 1.12, tipCol[2] * 1.12]);
    pts.push([cx, yBase + droop * 0.35, cz]);
    accN.push([0, -1, 0]);
    cols.push([darkCol[0] * 0.58, darkCol[1] * 0.58, darkCol[2] * 0.58]);

    for (let i = 0; i < rimPts; i++) {
      const iNext = (i + 1) % rimPts;
      const a = pts[i];
      const b = pts[apexIdx];
      const c = pts[iNext];
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      for (const idx of [i, apexIdx, iNext]) {
        accN[idx][0] += nx;
        accN[idx][1] += ny;
        accN[idx][2] += nz;
      }
      indices.push(baseIdx + i, baseIdx + apexIdx, baseIdx + iNext);
      indices.push(baseIdx + iNext, baseIdx + botIdx, baseIdx + i);
    }
    for (let k = 0; k < tierVerts; k++) {
      positions.push(pts[k][0], pts[k][1], pts[k][2]);
      const n = accN[k];
      const nl = Math.hypot(n[0], n[1], n[2]) || 1;
      normals.push(n[0] / nl, n[1] / nl, n[2] / nl);
      colors.push(cols[k][0], cols[k][1], cols[k][2]);
    }
    vertCount += tierVerts;
  };

  for (let ti = 0; ti < world.trees.length; ti++) {
    const tree = world.trees[ti];
    const s = tree.scale;
    const tx = tree.x;
    const ty = tree.y;
    const tz = tree.z;
    const c = tree.tint;
    const rot = tree.rot || 0;
    const variant = tree.variant || 0;
    let tiers;
    let darkCol;
    let tipCol;
    let trunkH;
    if (variant === 0) {
      trunkH = 3.2 * s;
      darkCol = [0.032 * c, 0.135 * c, 0.068 * c];
      tipCol = [0.098 * c, 0.275 * c, 0.118 * c];
      tiers = [
        [2.4 * s, 2.55 * s, 3.2 * s, 0.42 * s],
        [4.1 * s, 2.15 * s, 3.0 * s, 0.36 * s],
        [5.8 * s, 1.65 * s, 2.8 * s, 0.28 * s],
        [7.4 * s, 1.05 * s, 2.5 * s, 0.18 * s],
      ];
    } else if (variant === 1) {
      trunkH = 2.9 * s;
      darkCol = [0.038 * c, 0.145 * c, 0.102 * c];
      tipCol = [0.095 * c, 0.255 * c, 0.172 * c];
      tiers = [
        [2.2 * s, 2.15 * s, 3.4 * s, 0.46 * s],
        [4.2 * s, 1.78 * s, 3.2 * s, 0.38 * s],
        [6.1 * s, 1.35 * s, 3.0 * s, 0.28 * s],
        [7.9 * s, 0.85 * s, 2.7 * s, 0.16 * s],
      ];
    } else {
      trunkH = 3.1 * s;
      darkCol = [0.065 * c, 0.165 * c, 0.058 * c];
      tipCol = [0.175 * c, 0.310 * c, 0.098 * c];
      tiers = [
        [2.6 * s, 2.70 * s, 2.8 * s, 0.36 * s],
        [4.3 * s, 2.25 * s, 2.7 * s, 0.30 * s],
        [6.0 * s, 1.62 * s, 2.5 * s, 0.22 * s],
        [7.4 * s, 1.02 * s, 2.2 * s, 0.14 * s],
      ];
    }
    if (tree.charred) {
      darkCol = [0.07, 0.05, 0.04];
      tipCol = [0.18, 0.11, 0.07];
    }

    const neededVerts = trunkSegs * 2 + tiers.length * tierVerts;
    if (vertCount + neededVerts > MAX_CHUNK_VERTS) flushChunk();

    const rTrunkBot = 0.52 * s;
    const rTrunkTop = 0.22 * s;
    const tBaseIdx = vertCount;
    for (let ring = 0; ring < 2; ring++) {
      const py = ring === 0 ? ty - 0.6 : ty + trunkH * 2.1;
      const rad = ring === 0 ? rTrunkBot : rTrunkTop;
      const tcol = tree.charred ? [0.08, 0.06, 0.05] : ring === 0 ? [0.22 * c, 0.13 * c, 0.07 * c] : [0.29 * c, 0.18 * c, 0.10 * c];
      for (let i = 0; i < trunkSegs; i++) {
        const th = (i / trunkSegs) * Math.PI * 2 + rot;
        const cz = Math.cos(th);
        const sx = Math.sin(th);
        positions.push(tx + sx * rad, py, tz + cz * rad);
        normals.push(sx, 0.06, cz);
        colors.push(tcol[0], tcol[1], tcol[2]);
      }
    }
    for (let i = 0; i < trunkSegs; i++) {
      const iNext = (i + 1) % trunkSegs;
      indices.push(tBaseIdx + i, tBaseIdx + iNext, tBaseIdx + trunkSegs + iNext, tBaseIdx + i, tBaseIdx + trunkSegs + iNext, tBaseIdx + trunkSegs + i);
    }
    vertCount += trunkSegs * 2;

    const leanX = Math.sin(rot * 1.7 + ti) * 0.22 * s;
    const leanZ = Math.cos(rot * 1.3 - ti) * 0.22 * s;
    for (let k = 0; k < tiers.length; k++) {
      const [oy, rad, h, droop] = tiers[k];
      const frac = k / (tiers.length - 1);
      addConiferTier(tx + leanX * frac, ty + oy, tz + leanZ * frac, rad, h, rot + k * 0.44, droop, ti * 0.31 + k * 1.7, darkCol, tipCol);
    }
  }
  flushChunk();
  return chunks;
}

export function buildGrassMeshes(world) {
  const rng = createRng(world.seed + 1337);
  const MAX_CHUNK_VERTS = 60000;
  const chunks = [];
  let positions = [];
  let normals = [];
  let colors = [];
  let indices = [];
  let vertCount = 0;

  const flushChunk = () => {
    if (indices.length === 0) return;
    chunks.push({
      positions: new Float32Array(positions),
      normals: new Float32Array(normals),
      colors: new Float32Array(colors),
      indices: new Uint16Array(indices),
    });
    positions = [];
    normals = [];
    colors = [];
    indices = [];
    vertCount = 0;
  };

  const tryPlaceTuft = (gx, gz, minH, maxH, minW, maxW) => {
    if (world.isOverLake(gx, gz)) return false;
    if (Math.abs(gx - RUNWAY.x) < RUNWAY.width * 0.5 + 1.8 && gz > RUNWAY.zStart - 3 && gz < RUNWAY.zEnd + 3) return false;
    if (Math.abs(gx - (RUNWAY.x + 28)) < 11.5 && Math.abs(gz - (RUNWAY.zStart + 55)) < 14.5) return false;
    for (const f of world.fires) {
      const dx = gx - f.x;
      const dz = gz - f.z;
      if (dx * dx + dz * dz < 289) return false;
    }
    const y = world.getTerrainHeight(gx, gz);
    if (y < 1.85 || y > 82) return false;
    const hX = world.getTerrainHeight(gx + 1.6, gz);
    const hZ = world.getTerrainHeight(gx, gz + 1.6);
    if (Math.hypot(hX - y, hZ - y) > 1.12) return false;

    if (vertCount + 12 > MAX_CHUNK_VERTS) flushChunk();
    const bh = rng.range(minH, maxH);
    const bw = rng.range(minW, maxW);
    const m = world.noise.fbm(gx * 0.015, gz * 0.015, 2);
    const tint = rng.range(0.84, 1.12);
    const rootR = 0.05 + m * 0.04;
    const rootG = 0.12 + m * 0.05;
    const rootB = 0.04;
    const tipR = (0.14 + m * 0.16) * tint;
    const tipG = (0.24 + m * 0.11) * tint;
    const tipB = (0.07 + m * 0.04) * tint;

    const rot = rng.range(0, Math.PI);
    for (let k = 0; k < 4; k++) {
      const ang = rot + (k * Math.PI) / 4;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const lean = bh * rng.range(0.20, 0.42);
      const lAng = ang + Math.PI * 0.5 * (k % 2 === 0 ? 1 : -1);
      const bH = bh * rng.range(0.78, 1.15);
      const base = vertCount;

      positions.push(gx - ca * bw, y - 0.10, gz - sa * bw);
      normals.push(-sa * 0.35, 0.92, ca * 0.35);
      colors.push(rootR, rootG, rootB);

      positions.push(gx + ca * bw, y - 0.10, gz + sa * bw);
      normals.push(sa * 0.35, 0.92, -ca * 0.35);
      colors.push(rootR, rootG, rootB);

      positions.push(gx + Math.cos(lAng) * lean, y + bH, gz + Math.sin(lAng) * lean);
      normals.push(0, 1, 0);
      colors.push(tipR, tipG, tipB);

      indices.push(base, base + 1, base + 2);
      vertCount += 3;
    }
    return true;
  };

  const placeCluster = (cx, cz, count, spread, minH, maxH, minW, maxW) => {
    if (!tryPlaceTuft(cx, cz, minH, maxH, minW, maxW)) return;
    for (let i = 1; i < count; i++) {
      const a = rng.range(0, Math.PI * 2);
      const r = rng.range(0.5, spread);
      tryPlaceTuft(cx + Math.cos(a) * r, cz + Math.sin(a) * r, minH, maxH, minW, maxW);
    }
  };

  for (let i = 0; i < 420; i++) {
    const gx = RUNWAY.x + rng.range(-105, 105);
    const gz = rng.range(RUNWAY.zStart - 25, RUNWAY.zEnd + 185);
    if (Math.abs(gx - RUNWAY.x) < 28) placeCluster(gx, gz, 5, 3.2, 0.50, 0.95, 0.16, 0.30);
    else placeCluster(gx, gz, 5, 4.2, 0.72, 1.40, 0.18, 0.36);
  }
  for (const f of world.fires) {
    for (let i = 0; i < 55; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(18, 145);
      placeCluster(f.x + Math.cos(a) * d, f.z + Math.sin(a) * d, 3, 3.6, 0.80, 1.50, 0.20, 0.38);
    }
  }
  for (let i = 0; i < 720; i++) {
    placeCluster(rng.range(-520, 520), rng.range(-460, 460), 3, 3.8, 0.80, 1.50, 0.20, 0.38);
  }

  flushChunk();
  return chunks;
}

export function buildLakeMesh(world) {
  const NX = 64;
  const NZ = 96;
  const xMin = -210;
  const xMax = 115;
  const zMin = -390;
  const zMax = 440;
  const positions = [];
  const normals = [];
  const colors = [];
  const indices = [];
  for (let gz = 0; gz < NZ; gz++) {
    const wz = zMin + (zMax - zMin) * (gz / (NZ - 1));
    for (let gx = 0; gx < NX; gx++) {
      const wx = xMin + (xMax - xMin) * (gx / (NX - 1));
      const depth = WATER_Y - world.getTerrainHeight(wx, wz);
      let r;
      let g;
      let b;
      if (depth <= 0.45) {
        const t = Math.max(0, depth) / 0.45;
        r = 0.84 + (0.06 - 0.84) * t;
        g = 0.92 + (0.46 - 0.92) * t;
        b = 0.94 + (0.58 - 0.94) * t;
      } else if (depth < 4.5) {
        const t = (depth - 0.45) / 4.05;
        r = 0.06 + (0.02 - 0.06) * t;
        g = 0.46 + (0.16 - 0.46) * t;
        b = 0.58 + (0.36 - 0.58) * t;
      } else {
        r = 0.02;
        g = 0.16;
        b = 0.36;
      }
      positions.push(wx, WATER_Y, wz);
      normals.push(0, 1, 0);
      colors.push(r, g, b);
    }
  }
  for (let gz = 0; gz < NZ - 1; gz++) {
    for (let gx = 0; gx < NX - 1; gx++) {
      const i0 = gz * NX + gx;
      const i1 = i0 + 1;
      const i2 = i0 + NX;
      const i3 = i2 + 1;
      indices.push(i0, i2, i1, i1, i2, i3);
    }
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    colors: new Float32Array(colors),
    indices: new Uint16Array(indices),
  };
}

export function buildRunwayMesh() {
  const positions = [];
  const normals = [];
  const colors = [];
  const pushQuad = (a, b, c, d, col) => {
    for (const p of [a, b, c, a, c, d]) {
      positions.push(p[0], p[1], p[2]);
      normals.push(0, 1, 0);
      colors.push(col[0], col[1], col[2]);
    }
  };
  const ry = RUNWAY.y + 0.12;
  const rx0 = RUNWAY.x - RUNWAY.width * 0.5;
  const rx1 = RUNWAY.x + RUNWAY.width * 0.5;
  pushQuad([rx0, ry, RUNWAY.zEnd], [rx1, ry, RUNWAY.zEnd], [rx1, ry, RUNWAY.zStart], [rx0, ry, RUNWAY.zStart], [0.16, 0.18, 0.22]);
  const ly = ry + 0.08;
  for (let z = RUNWAY.zStart + 22; z < RUNWAY.zEnd - 22; z += 24) {
    pushQuad([RUNWAY.x - 0.7, ly, z + 11], [RUNWAY.x + 0.7, ly, z + 11], [RUNWAY.x + 0.7, ly, z], [RUNWAY.x - 0.7, ly, z], [0.96, 0.97, 0.99]);
  }
  for (const zThresh of [RUNWAY.zStart + 8, RUNWAY.zEnd - 16]) {
    for (let k = -3; k <= 3; k++) {
      if (k === 0) continue;
      const sx = RUNWAY.x + k * 3.1;
      pushQuad([sx - 0.95, ly, zThresh + 9], [sx + 0.95, ly, zThresh + 9], [sx + 0.95, ly, zThresh], [sx - 0.95, ly, zThresh], [0.96, 0.97, 0.99]);
    }
  }
  const hx = RUNWAY.x + 28;
  const hz = RUNWAY.zStart + 55;
  pushBoxGeom(positions, normals, colors, hx, RUNWAY.y + 2.8, hz, 16, 6.2, 22, [0.88, 0.88, 0.86]);
  pushBoxGeom(positions, normals, colors, hx - 7.9, RUNWAY.y + 2.6, hz, 0.4, 5.2, 14, [0.14, 0.18, 0.24]);
  const archSegs = 12;
  const archR = 8.4;
  const archY = RUNWAY.y + 5.8;
  const hz0 = hz - 11.4;
  const hz1 = hz + 11.4;
  const roofCol = [0.84, 0.18, 0.14];
  for (let i = 0; i < archSegs; i++) {
    const a0 = (i / archSegs) * Math.PI;
    const a1 = ((i + 1) / archSegs) * Math.PI;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);
    const p00 = [hx + c0 * archR, archY + s0 * 3.2, hz0];
    const p01 = [hx + c1 * archR, archY + s1 * 3.2, hz0];
    const p11 = [hx + c1 * archR, archY + s1 * 3.2, hz1];
    const p10 = [hx + c0 * archR, archY + s0 * 3.2, hz1];
    const nl0 = Math.hypot(c0, s0 * 2.6) || 1;
    const nl1 = Math.hypot(c1, s1 * 2.6) || 1;
    const u0 = [c0 / nl0, (s0 * 2.6) / nl0, 0];
    const u1 = [c1 / nl1, (s1 * 2.6) / nl1, 0];
    for (const [pt, nm] of [[p00, u0], [p01, u1], [p11, u1], [p00, u0], [p11, u1], [p10, u0]]) {
      positions.push(pt[0], pt[1], pt[2]);
      normals.push(nm[0], nm[1], nm[2]);
      colors.push(roofCol[0], roofCol[1], roofCol[2]);
    }
    for (const [ga, gb, gc, nz] of [[[hx, archY, hz0], p01, p00, -1], [[hx, archY, hz1], p10, p11, 1]]) {
      for (const pt of [ga, gb, gc]) {
        positions.push(pt[0], pt[1], pt[2]);
        normals.push(0, 0, nz);
        colors.push(roofCol[0], roofCol[1], roofCol[2]);
      }
    }
  }
  const tx = hx - 2;
  const tz = hz + 17;
  pushBoxGeom(positions, normals, colors, tx, RUNWAY.y + 6.5, tz, 5.2, 15, 5.2, [0.92, 0.90, 0.84]);
  pushBoxGeom(positions, normals, colors, tx, RUNWAY.y + 15.2, tz, 6.8, 3.0, 6.8, [0.16, 0.42, 0.64]);
  pushBoxGeom(positions, normals, colors, tx, RUNWAY.y + 17.1, tz, 7.4, 0.9, 7.4, [0.88, 0.20, 0.14]);
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    colors: new Float32Array(colors),
    vertexCount: positions.length / 3,
  };
}

export function buildRunwayLightsData(world) {
  const positions = [];
  const normals = [];
  const colors = [];
  const halos = [];
  const rx0 = RUNWAY.x - RUNWAY.width * 0.5;
  const rx1 = RUNWAY.x + RUNWAY.width * 0.5;
  const POST = [0.16, 0.18, 0.20];
  const AMBER = [1.0, 0.78, 0.22];
  const GREEN = [0.18, 1.0, 0.56];
  const WHITE = [0.95, 0.98, 1.0];
  const addBeacon = (x, baseY, z, headCol, haloSize) => {
    const hPost = 1.05;
    pushBoxGeom(positions, normals, colors, x, baseY + hPost * 0.5 - 0.45, z, 0.22, hPost, 0.22, POST);
    const hy = baseY + hPost - 0.32;
    pushBoxGeom(positions, normals, colors, x, hy, z, 0.50, 0.34, 0.50, headCol);
    halos.push({ x, y: hy + 0.06, z, r: headCol[0], g: headCol[1], b: headCol[2], size: haloSize });
  };
  for (let z = RUNWAY.zStart + 5; z <= RUNWAY.zEnd - 5; z += 22) {
    for (const sx of [rx0 - 0.9, rx1 + 0.9]) addBeacon(sx, RUNWAY.y, z, AMBER, 1.85);
  }
  for (const zT of [RUNWAY.zStart + 2, RUNWAY.zEnd - 2]) {
    for (let k = -3; k <= 3; k++) addBeacon(RUNWAY.x + k * 3.8, RUNWAY.y, zT, GREEN, 1.95);
  }
  for (let bar = 0; bar < 5; bar++) {
    const lz = RUNWAY.zEnd + 15 + bar * 20;
    for (let k = -1; k <= 1; k++) {
      const lx = RUNWAY.x + k * 4.5;
      const ly = Math.max(RUNWAY.y - 0.1, world.getTerrainHeight(lx, lz));
      addBeacon(lx, ly, lz, k === 0 ? GREEN : WHITE, 2.0);
    }
  }
  const papiLights = [];
  const papiZ = RUNWAY.zEnd - 14;
  for (let k = 0; k < 4; k++) {
    const px = rx0 - 4.2 - k * 2.8;
    pushBoxGeom(positions, normals, colors, px, RUNWAY.y + 0.42, papiZ, 1.4, 0.72, 1.1, POST);
    papiLights.push({ x: px, y: RUNWAY.y + 0.72, z: papiZ + 0.45, thresholdDeg: 5.6 + k * 0.8 });
  }
  return {
    meshData: {
      positions: new Float32Array(positions),
      normals: new Float32Array(normals),
      colors: new Float32Array(colors),
      vertexCount: positions.length / 3,
    },
    halos,
    papiLights,
  };
}

export function buildRingMesh(radius = 21, tube = 0.52, color = [1.0, 0.72, 0.12]) {
  const positions = [];
  const normals = [];
  const colors = [];
  const indices = [];
  const majorSegs = 48;
  const minorSegs = 14;
  for (let i = 0; i < majorSegs; i++) {
    const u = (i / majorSegs) * Math.PI * 2;
    const cu = Math.cos(u);
    const su = Math.sin(u);
    for (let j = 0; j < minorSegs; j++) {
      const v = (j / minorSegs) * Math.PI * 2;
      const cv = Math.cos(v);
      const sv = Math.sin(v);
      const rRing = radius + tube * cv;
      positions.push(rRing * cu, rRing * su, tube * sv);
      normals.push(cv * cu, cv * su, sv);
      colors.push(color[0], color[1], color[2]);
    }
  }
  for (let i = 0; i < majorSegs; i++) {
    const iNext = (i + 1) % majorSegs;
    for (let j = 0; j < minorSegs; j++) {
      const jNext = (j + 1) % minorSegs;
      const ia = i * minorSegs + j;
      const ib = iNext * minorSegs + j;
      const ic = iNext * minorSegs + jNext;
      const id = i * minorSegs + jNext;
      indices.push(ia, ib, ic, ia, ic, id);
    }
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    colors: new Float32Array(colors),
    indices: new Uint16Array(indices),
  };
}
