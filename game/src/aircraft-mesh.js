/**
 * Procedural 3D mesh generator for the smooth stylized amphibious water bomber.
 * Local coordinates: nose faces -Z, tail at +Z, +X right wing, +Y up.
 * All components use lofted parametric cross-sections and welded smooth vertex normals.
 */

function pushTri(positions, normals, colors, a, b, c, na, nb, nc, ca, cb, cc) {
  positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  normals.push(na[0], na[1], na[2], nb[0], nb[1], nb[2], nc[0], nc[1], nc[2]);
  colors.push(ca[0], ca[1], ca[2], cb[0], cb[1], cb[2], cc[0], cc[1], cc[2]);
}

function posKey(p) {
  return `${Math.round(p[0] * 500)},${Math.round(p[1] * 500)},${Math.round(p[2] * 500)}`;
}

/**
 * Lofts an array of cross-section rings into triangles with welded averaged vertex normals.
 * Winding assumes right-handed orientation: (ring tangent i->i+1) x (loft tangent s->s+1) faces outward.
 */
function addLoftedMesh(rings, closedRing, positions, normals, colors) {
  const numStations = rings.length;
  if (numStations < 2) return;
  const ringLen = rings[0].length;
  const vertCount = numStations * ringLen;

  const flatPos = new Array(vertCount);
  const flatCol = new Array(vertCount);
  const accNorm = new Array(vertCount);

  for (let s = 0; s < numStations; s++) {
    for (let i = 0; i < ringLen; i++) {
      const idx = s * ringLen + i;
      flatPos[idx] = rings[s][i].pos;
      flatCol[idx] = rings[s][i].col;
      accNorm[idx] = [0, 0, 0];
    }
  }

  const quadMaxI = closedRing ? ringLen : ringLen - 1;
  const triList = [];

  for (let s = 0; s < numStations - 1; s++) {
    for (let i = 0; i < quadMaxI; i++) {
      const iNext = (i + 1) % ringLen;
      const ia = s * ringLen + i;
      const ib = s * ringLen + iNext;
      const ic = (s + 1) * ringLen + iNext;
      const id = (s + 1) * ringLen + i;

      for (const [t0, t1, t2] of [
        [ia, ib, ic],
        [ia, ic, id],
      ]) {
        const a = flatPos[t0];
        const b = flatPos[t1];
        const c = flatPos[t2];
        const ux = b[0] - a[0];
        const uy = b[1] - a[1];
        const uz = b[2] - a[2];
        const vx = c[0] - a[0];
        const vy = c[1] - a[1];
        const vz = c[2] - a[2];
        const nx = uy * vz - uz * vy;
        const ny = uz * vx - ux * vz;
        const nz = ux * vy - uy * vx;
        const areaSq = nx * nx + ny * ny + nz * nz;
        if (areaSq > 1e-12) {
          accNorm[t0][0] += nx;
          accNorm[t0][1] += ny;
          accNorm[t0][2] += nz;
          accNorm[t1][0] += nx;
          accNorm[t1][1] += ny;
          accNorm[t1][2] += nz;
          accNorm[t2][0] += nx;
          accNorm[t2][1] += ny;
          accNorm[t2][2] += nz;
          triList.push([t0, t1, t2]);
        }
      }
    }
  }

  // Weld normals across shared positions (caps, closed seam, and crisp color-split rings)
  const welded = new Map();
  for (let idx = 0; idx < vertCount; idx++) {
    const key = posKey(flatPos[idx]);
    const n = accNorm[idx];
    const prev = welded.get(key);
    if (prev) {
      prev[0] += n[0];
      prev[1] += n[1];
      prev[2] += n[2];
    } else {
      welded.set(key, [n[0], n[1], n[2]]);
    }
  }

  const finalNorm = new Array(vertCount);
  for (let idx = 0; idx < vertCount; idx++) {
    const w = welded.get(posKey(flatPos[idx]));
    const len = Math.hypot(w[0], w[1], w[2]) || 1;
    finalNorm[idx] = [w[0] / len, w[1] / len, w[2] / len];
  }

  for (const [t0, t1, t2] of triList) {
    pushTri(
      positions,
      normals,
      colors,
      flatPos[t0],
      flatPos[t1],
      flatPos[t2],
      finalNorm[t0],
      finalNorm[t1],
      finalNorm[t2],
      flatCol[t0],
      flatCol[t1],
      flatCol[t2]
    );
  }
}

function addEllipsoid(positions, normals, colors, cx, cy, cz, rx, ry, rz, uSegs, vSegs, colFn) {
  const rings = [];
  for (let iv = 0; iv <= vSegs; iv++) {
    const phi = -Math.PI * 0.5 + (iv / vSegs) * Math.PI;
    const cp = Math.cos(phi);
    const sp = Math.sin(phi);
    const ring = [];
    for (let iu = 0; iu < uSegs; iu++) {
      const th = (iu / uSegs) * Math.PI * 2;
      const x = cx + rx * cp * Math.cos(th);
      const y = cy + ry * cp * Math.sin(th);
      const z = cz + rz * sp;
      ring.push({ pos: [x, y, z], col: colFn(x, y, z, sp) });
    }
    rings.push(ring);
  }
  addLoftedMesh(rings, true, positions, normals, colors);
}

export function buildAircraftMeshData() {
  const positions = [];
  const normals = [];
  const colors = [];

  const YELLOW = [1.0, 0.78, 0.04];
  const RED = [0.88, 0.09, 0.09];
  const DARK_HULL = [0.10, 0.14, 0.21];
  const GLASS = [0.08, 0.28, 0.50];
  const ENGINE = [0.20, 0.23, 0.28];
  const STRIPE = [0.99, 0.97, 0.93];
  const STRUT_COL = [0.15, 0.18, 0.24];

  // 1. Fuselage & Chined Boat-Hull Belly (lofted along +Z from nose tip -5.10 to tail +6.90)
  {
    const hullPoint = (cy, rx, ryTop, ryBot, th) => {
      const c = Math.cos(th);
      const s = Math.sin(th);
      const x = rx * c;
      if (s >= 0) {
        return [x, cy + ryTop * Math.pow(s, 0.84)];
      }
      const sAbs = -s;
      return [x, cy - ryBot * (0.34 * sAbs + 0.66 * Math.pow(sAbs, 1.32))];
    };

    const fuselageStops = [
      { z: -5.10, cy: -0.06, rx: 0.0, ryTop: 0.0, ryBot: 0.0, tailRed: false },
      { z: -4.96, cy: -0.05, rx: 0.36, ryTop: 0.30, ryBot: 0.28, tailRed: false },
      { z: -4.70, cy: -0.02, rx: 0.60, ryTop: 0.50, ryBot: 0.44, tailRed: false },
      { z: -4.22, cy: 0.03, rx: 0.78, ryTop: 0.64, ryBot: 0.58, tailRed: false },
      { z: -3.55, cy: 0.08, rx: 0.89, ryTop: 0.74, ryBot: 0.70, tailRed: false },
      { z: -2.40, cy: 0.12, rx: 0.96, ryTop: 0.82, ryBot: 0.82, tailRed: false },
      { z: -1.10, cy: 0.14, rx: 0.98, ryTop: 0.84, ryBot: 0.86, tailRed: false },
      { z: 0.20, cy: 0.15, rx: 0.98, ryTop: 0.84, ryBot: 0.84, tailRed: false },
      { z: 1.45, cy: 0.19, rx: 0.92, ryTop: 0.79, ryBot: 0.74, tailRed: false },
      { z: 2.75, cy: 0.28, rx: 0.78, ryTop: 0.70, ryBot: 0.62, tailRed: false },
      { z: 3.95, cy: 0.40, rx: 0.62, ryTop: 0.60, ryBot: 0.50, tailRed: false },
      { z: 5.05, cy: 0.51, rx: 0.46, ryTop: 0.48, ryBot: 0.40, tailRed: false },
      { z: 5.75, cy: 0.58, rx: 0.34, ryTop: 0.40, ryBot: 0.33, tailRed: false },
      { z: 5.75, cy: 0.58, rx: 0.34, ryTop: 0.40, ryBot: 0.33, tailRed: true },
      { z: 6.38, cy: 0.64, rx: 0.22, ryTop: 0.29, ryBot: 0.24, tailRed: true },
      { z: 6.76, cy: 0.67, rx: 0.11, ryTop: 0.16, ryBot: 0.13, tailRed: true },
      { z: 6.90, cy: 0.68, rx: 0.0, ryTop: 0.0, ryBot: 0.0, tailRed: true },
    ];

    // Circumferential profile with sharp duplicated splits for livery bands
    const angleSpecs = [
      { th: -Math.PI * 0.5, zone: 'HULL' },
      { th: -1.16, zone: 'HULL' },
      { th: -0.78, zone: 'HULL' },
      { th: -0.44, zone: 'HULL' },
      { th: -0.44, zone: 'CHINE' },
      { th: -0.14, zone: 'CHINE' },
      { th: -0.14, zone: 'STRIPE' },
      { th: 0.04, zone: 'STRIPE' },
      { th: 0.04, zone: 'UPPER' },
      { th: 0.36, zone: 'UPPER' },
      { th: 0.74, zone: 'UPPER' },
      { th: 1.14, zone: 'UPPER' },
      { th: Math.PI * 0.5, zone: 'UPPER' },
      { th: Math.PI - 1.14, zone: 'UPPER' },
      { th: Math.PI - 0.74, zone: 'UPPER' },
      { th: Math.PI - 0.36, zone: 'UPPER' },
      { th: Math.PI - 0.04, zone: 'UPPER' },
      { th: Math.PI - 0.04, zone: 'STRIPE' },
      { th: Math.PI + 0.14, zone: 'STRIPE' },
      { th: Math.PI + 0.14, zone: 'CHINE' },
      { th: Math.PI + 0.44, zone: 'CHINE' },
      { th: Math.PI + 0.44, zone: 'HULL' },
      { th: Math.PI + 0.78, zone: 'HULL' },
      { th: Math.PI + 1.16, zone: 'HULL' },
    ];

    const rings = fuselageStops.map((st) =>
      angleSpecs.map((sp) => {
        const [px, py] = hullPoint(st.cy, st.rx, st.ryTop, st.ryBot, sp.th);
        let col = YELLOW;
        if (st.tailRed) {
          col = sp.zone === 'HULL' ? DARK_HULL : RED;
        } else if (sp.zone === 'HULL') {
          col = DARK_HULL;
        } else if (sp.zone === 'CHINE') {
          col = RED;
        } else if (sp.zone === 'STRIPE') {
          col = STRIPE;
        }
        return { pos: [px, py, st.z], col };
      })
    );

    addLoftedMesh(rings, true, positions, normals, colors);
  }

  // 2. Curved Glossy Canopy Dome + Aerodynamic Aft Fairing (lofted along +Z)
  {
    const canopyStops = [
      { z: -3.72, cy: 0.62, rx: 0.0, ryTop: 0.0, isGlass: true },
      { z: -3.56, cy: 0.63, rx: 0.48, ryTop: 0.30, isGlass: true },
      { z: -3.22, cy: 0.66, rx: 0.69, ryTop: 0.46, isGlass: true },
      { z: -2.68, cy: 0.70, rx: 0.78, ryTop: 0.56, isGlass: true },
      { z: -2.05, cy: 0.72, rx: 0.79, ryTop: 0.58, isGlass: true },
      { z: -1.78, cy: 0.73, rx: 0.77, ryTop: 0.56, isGlass: true },
      { z: -1.78, cy: 0.73, rx: 0.77, ryTop: 0.56, isGlass: false },
      { z: -1.25, cy: 0.76, rx: 0.72, ryTop: 0.55, isGlass: false },
      { z: -0.35, cy: 0.78, rx: 0.66, ryTop: 0.56, isGlass: false },
      { z: 0.55, cy: 0.76, rx: 0.54, ryTop: 0.42, isGlass: false },
      { z: 1.35, cy: 0.70, rx: 0.28, ryTop: 0.20, isGlass: false },
      { z: 1.85, cy: 0.66, rx: 0.0, ryTop: 0.0, isGlass: false },
    ];

    const segs = 16;
    const rings = canopyStops.map((st) => {
      const ring = [];
      for (let i = 0; i < segs; i++) {
        const th = (i / segs) * Math.PI * 2;
        const c = Math.cos(th);
        const s = Math.sin(th);
        const x = st.rx * c;
        const y = s >= 0 ? st.cy + st.ryTop * Math.pow(s, 0.90) : st.cy + s * 0.26;
        ring.push({ pos: [x, y, st.z], col: st.isGlass ? GLASS : YELLOW });
      }
      return ring;
    });

    addLoftedMesh(rings, true, positions, normals, colors);
  }

  // 3. Smooth Airfoil High Parasol Wing (lofted along +X from -7.95 to +7.95)
  {
    const wingStops = [
      { x: -7.95, chord: 0.0, thick: 0.0, dy: 0.08, band: 'RED' },
      { x: -7.86, chord: 1.10, thick: 0.14, dy: 0.06, band: 'RED' },
      { x: -7.56, chord: 1.65, thick: 0.20, dy: 0.04, band: 'RED' },
      { x: -6.95, chord: 2.02, thick: 0.24, dy: 0.02, band: 'RED' },
      { x: -6.10, chord: 2.24, thick: 0.26, dy: 0.0, band: 'RED' },
      { x: -5.25, chord: 2.34, thick: 0.28, dy: 0.0, band: 'RED' },
      { x: -5.25, chord: 2.34, thick: 0.28, dy: 0.0, band: 'YELLOW' },
      { x: -3.90, chord: 2.42, thick: 0.30, dy: 0.0, band: 'YELLOW' },
      { x: -2.55, chord: 2.46, thick: 0.31, dy: 0.0, band: 'YELLOW' },
      { x: -2.10, chord: 2.48, thick: 0.32, dy: 0.0, band: 'YELLOW' },
      { x: -2.10, chord: 2.48, thick: 0.32, dy: 0.0, band: 'STRIPE' },
      { x: -1.65, chord: 2.49, thick: 0.32, dy: 0.0, band: 'STRIPE' },
      { x: -1.65, chord: 2.49, thick: 0.32, dy: 0.0, band: 'YELLOW' },
      { x: 0.0, chord: 2.50, thick: 0.33, dy: 0.0, band: 'YELLOW' },
      { x: 1.65, chord: 2.49, thick: 0.32, dy: 0.0, band: 'YELLOW' },
      { x: 1.65, chord: 2.49, thick: 0.32, dy: 0.0, band: 'STRIPE' },
      { x: 2.10, chord: 2.48, thick: 0.32, dy: 0.0, band: 'STRIPE' },
      { x: 2.10, chord: 2.48, thick: 0.32, dy: 0.0, band: 'YELLOW' },
      { x: 2.55, chord: 2.46, thick: 0.31, dy: 0.0, band: 'YELLOW' },
      { x: 3.90, chord: 2.42, thick: 0.30, dy: 0.0, band: 'YELLOW' },
      { x: 5.25, chord: 2.34, thick: 0.28, dy: 0.0, band: 'YELLOW' },
      { x: 5.25, chord: 2.34, thick: 0.28, dy: 0.0, band: 'RED' },
      { x: 6.10, chord: 2.24, thick: 0.26, dy: 0.0, band: 'RED' },
      { x: 6.95, chord: 2.02, thick: 0.24, dy: 0.02, band: 'RED' },
      { x: 7.56, chord: 1.65, thick: 0.20, dy: 0.04, band: 'RED' },
      { x: 7.86, chord: 1.10, thick: 0.14, dy: 0.06, band: 'RED' },
      { x: 7.95, chord: 0.0, thick: 0.0, dy: 0.08, band: 'RED' },
    ];

    const profSegs = 20;
    const rings = wingStops.map((st) => {
      const col = st.band === 'RED' ? RED : st.band === 'STRIPE' ? STRIPE : YELLOW;
      const ring = [];
      for (let i = 0; i < profSegs; i++) {
        // Cyclic order for +X loft: (y = cos th, z = sin th)
        const th = (i / profSegs) * Math.PI * 2;
        const c = Math.cos(th);
        const s = Math.sin(th);
        const xc = 0.5 * (1 + s); // 0 at leading edge, 1 at trailing edge
        const ytNorm =
          5 *
          (0.2969 * Math.sqrt(Math.max(0, xc)) -
            0.126 * xc -
            0.3516 * xc * xc +
            0.2843 * xc * xc * xc -
            0.1015 * Math.pow(xc, 4));
        const halfT = st.thick * (ytNorm + 0.045);
        const camber = st.chord > 0 ? 0.045 * st.chord * 4 * xc * (1 - xc) : 0;
        const py = 1.24 + st.dy + camber + Math.sign(c) * Math.pow(Math.abs(c), 0.72) * halfT;
        const pz = -0.55 + (xc - 0.5) * st.chord;
        ring.push({ pos: [st.x, py, pz], col });
      }
      return ring;
    });

    addLoftedMesh(rings, true, positions, normals, colors);
  }

  // 4. Twin Streamlined Engine Nacelles & Red Cowlings (x = ±2.55, y = 1.26)
  for (const side of [-1, 1]) {
    const ex = side * 2.55;
    const ey = 1.26;
    const nacelleStops = [
      { z: -2.76, rx: 0.0, ry: 0.0, col: RED },
      { z: -2.64, rx: 0.26, ry: 0.26, col: RED },
      { z: -2.44, rx: 0.39, ry: 0.37, col: RED },
      { z: -2.28, rx: 0.45, ry: 0.42, col: RED },
      { z: -2.28, rx: 0.45, ry: 0.42, col: ENGINE },
      { z: -1.85, rx: 0.48, ry: 0.45, col: ENGINE },
      { z: -1.20, rx: 0.47, ry: 0.44, col: ENGINE },
      { z: -0.55, rx: 0.41, ry: 0.37, col: ENGINE },
      { z: 0.08, rx: 0.22, ry: 0.20, col: ENGINE },
      { z: 0.42, rx: 0.0, ry: 0.0, col: ENGINE },
    ];
    const segs = 18;
    const rings = nacelleStops.map((st) => {
      const ring = [];
      for (let i = 0; i < segs; i++) {
        const th = (i / segs) * Math.PI * 2;
        ring.push({
          pos: [ex + st.rx * Math.cos(th), ey + st.ry * Math.sin(th), st.z],
          col: st.col,
        });
      }
      return ring;
    });
    addLoftedMesh(rings, true, positions, normals, colors);
  }

  // 5. Streamlined Wingtip Pontoon Floats & Airfoil Struts (x = ±6.4, y = 0.12)
  for (const side of [-1, 1]) {
    const fx = side * 6.4;
    const fy = 0.12;
    const floatStops = [
      { z: -1.78, rx: 0.0, ryTop: 0.0, ryBot: 0.0 },
      { z: -1.60, rx: 0.18, ryTop: 0.14, ryBot: 0.14 },
      { z: -1.25, rx: 0.31, ryTop: 0.24, ryBot: 0.23 },
      { z: -0.65, rx: 0.36, ryTop: 0.28, ryBot: 0.27 },
      { z: 0.05, rx: 0.33, ryTop: 0.26, ryBot: 0.24 },
      { z: 0.62, rx: 0.20, ryTop: 0.17, ryBot: 0.15 },
      { z: 0.88, rx: 0.0, ryTop: 0.0, ryBot: 0.0 },
    ];
    const segs = 16;
    const rings = floatStops.map((st) => {
      const ring = [];
      for (let i = 0; i < segs; i++) {
        const th = (i / segs) * Math.PI * 2;
        const c = Math.cos(th);
        const s = Math.sin(th);
        const py = s >= 0 ? fy + st.ryTop * s : fy + st.ryBot * (0.4 * s - 0.6 * Math.pow(-s, 1.3));
        ring.push({
          pos: [fx + st.rx * c, py, st.z],
          col: s >= -0.2 ? RED : DARK_HULL,
        });
      }
      return ring;
    });
    addLoftedMesh(rings, true, positions, normals, colors);

    // Fore and aft streamlined airfoil pylon struts connecting float to wing
    for (const sz of [-0.82, -0.18]) {
      const strutSegs = 10;
      const strutStops = [0.22, 0.72, 1.24];
      const strutRings = strutStops.map((sy) => {
        const ring = [];
        for (let i = 0; i < strutSegs; i++) {
          // Cyclic +Y loft: (z = cos th, x = sin th)
          const th = (i / strutSegs) * Math.PI * 2;
          ring.push({
            pos: [fx + 0.075 * Math.sin(th), sy, sz + 0.16 * Math.cos(th)],
            col: STRUT_COL,
          });
        }
        return ring;
      });
      addLoftedMesh(strutRings, true, positions, normals, colors);
    }
  }

  // 6. Swept Vertical Tail Fin (lofted along +Y from y = 0.66 up to y = 3.58)
  {
    const finStops = [
      { y: 0.66, zMid: 5.55, chord: 2.35, thick: 0.16, col: RED },
      { y: 1.35, zMid: 5.75, chord: 2.02, thick: 0.15, col: RED },
      { y: 2.15, zMid: 5.98, chord: 1.72, thick: 0.13, col: RED },
      { y: 2.68, zMid: 6.12, chord: 1.50, thick: 0.11, col: RED },
      { y: 2.68, zMid: 6.12, chord: 1.50, thick: 0.11, col: YELLOW },
      { y: 3.18, zMid: 6.26, chord: 1.24, thick: 0.09, col: YELLOW },
      { y: 3.48, zMid: 6.36, chord: 0.92, thick: 0.06, col: YELLOW },
      { y: 3.58, zMid: 6.42, chord: 0.0, thick: 0.0, col: YELLOW },
    ];
    const segs = 16;
    const rings = finStops.map((st) => {
      const ring = [];
      for (let i = 0; i < segs; i++) {
        // Cyclic +Y loft: (z = cos th, x = sin th)
        const th = (i / segs) * Math.PI * 2;
        const c = Math.cos(th);
        const s = Math.sin(th);
        const xc = 0.5 * (1 + c); // 0 at leading edge, 1 at trailing edge
        const yt =
          5 *
          (0.2969 * Math.sqrt(Math.max(0, xc)) -
            0.126 * xc -
            0.3516 * xc * xc +
            0.2843 * xc * xc * xc -
            0.1015 * Math.pow(xc, 4));
        const px = Math.sign(s) * Math.pow(Math.abs(s), 0.72) * st.thick * (yt + 0.05);
        const pz = st.zMid + (xc - 0.5) * st.chord;
        ring.push({ pos: [px, st.y, pz], col: st.col });
      }
      return ring;
    });
    addLoftedMesh(rings, true, positions, normals, colors);
  }

  // 7. Curved Airfoil Horizontal Stabilizer (lofted along +X from -2.85 to +2.85)
  {
    const stabStops = [
      { x: -2.85, chord: 0.0, thick: 0.0, col: RED },
      { x: -2.76, chord: 0.65, thick: 0.07, col: RED },
      { x: -2.35, chord: 0.96, thick: 0.11, col: RED },
      { x: -1.85, chord: 1.08, thick: 0.13, col: RED },
      { x: -1.85, chord: 1.08, thick: 0.13, col: YELLOW },
      { x: -0.95, chord: 1.20, thick: 0.15, col: YELLOW },
      { x: 0.0, chord: 1.28, thick: 0.16, col: YELLOW },
      { x: 0.95, chord: 1.20, thick: 0.15, col: YELLOW },
      { x: 1.85, chord: 1.08, thick: 0.13, col: YELLOW },
      { x: 1.85, chord: 1.08, thick: 0.13, col: RED },
      { x: 2.35, chord: 0.96, thick: 0.11, col: RED },
      { x: 2.76, chord: 0.65, thick: 0.07, col: RED },
      { x: 2.85, chord: 0.0, thick: 0.0, col: RED },
    ];
    const segs = 14;
    const rings = stabStops.map((st) => {
      const ring = [];
      for (let i = 0; i < segs; i++) {
        // Cyclic +X loft: (y = cos th, z = sin th)
        const th = (i / segs) * Math.PI * 2;
        const c = Math.cos(th);
        const s = Math.sin(th);
        const xc = 0.5 * (1 + s);
        const yt =
          5 *
          (0.2969 * Math.sqrt(Math.max(0, xc)) -
            0.126 * xc -
            0.3516 * xc * xc +
            0.2843 * xc * xc * xc -
            0.1015 * Math.pow(xc, 4));
        const py = 2.18 + Math.sign(c) * Math.pow(Math.abs(c), 0.72) * st.thick * (yt + 0.05);
        const pz = 6.14 + (xc - 0.5) * st.chord + Math.abs(st.x) * 0.06;
        ring.push({ pos: [st.x, py, pz], col: st.col });
      }
      return ring;
    });
    addLoftedMesh(rings, true, positions, normals, colors);
  }

  // 8. Smooth 4-Blade Tapered Propellers & Hub (centered at origin)
  const propPositions = [];
  const propNormals = [];
  const propColors = [];
  const PROP_BLADE = [0.14, 0.16, 0.21];
  const PROP_TIP = [1.0, 0.82, 0.10];

  addEllipsoid(propPositions, propNormals, propColors, 0, 0, -0.04, 0.16, 0.16, 0.22, 12, 8, () => RED);

  for (let b = 0; b < 4; b++) {
    const ang = (b * Math.PI) / 2;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    // Tapered smooth blade extending horizontally along local axis, rotated by ang in XY
    const rStops = [
      { r: 0.10, w: 0.05, t: 0.03, col: PROP_BLADE },
      { r: 0.45, w: 0.085, t: 0.025, col: PROP_BLADE },
      { r: 0.96, w: 0.075, t: 0.018, col: PROP_BLADE },
      { r: 0.96, w: 0.075, t: 0.018, col: PROP_TIP },
      { r: 1.15, w: 0.055, t: 0.014, col: PROP_TIP },
      { r: 1.22, w: 0.0, t: 0.0, col: PROP_TIP },
    ];
    const bSegs = 8;
    const rings = rStops.map((st) => {
      const ring = [];
      for (let i = 0; i < bSegs; i++) {
        // Cross section in tangent/Z plane lofted radially outward (+r)
        const th = (i / bSegs) * Math.PI * 2;
        const u = Math.cos(th) * st.w;
        const z = Math.sin(th) * st.t;
        const lx = st.r * ca - u * sa;
        const ly = st.r * sa + u * ca;
        ring.push({ pos: [lx, ly, z], col: st.col });
      }
      return ring;
    });
    addLoftedMesh(rings, true, propPositions, propNormals, propColors);
  }

  // 9. Smooth 32-segment Semi-Transparent Motion-Blur Propeller Disc
  const discPositions = [];
  const discNormals = [];
  const discColors = [];
  const segs = 32;
  const rInner = 1.10;
  const rOuter = 1.23;
  const DISC_DARK = [0.22, 0.25, 0.30];
  const DISC_LIGHT = [0.36, 0.40, 0.46];
  const DISC_TIP = [0.98, 0.82, 0.14];

  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const c0 = Math.cos(a0);
    const s0 = Math.sin(a0);
    const c1 = Math.cos(a1);
    const s1 = Math.sin(a1);
    const wedgeCol = i % 2 === 0 ? DISC_DARK : DISC_LIGHT;

    const pCenter = [0, 0, 0];
    const pIn0 = [c0 * rInner, s0 * rInner, 0];
    const pIn1 = [c1 * rInner, s1 * rInner, 0];
    for (const pt of [pCenter, pIn1, pIn0]) {
      discPositions.push(pt[0], pt[1], pt[2]);
      discNormals.push(0, 0, -1);
      discColors.push(wedgeCol[0], wedgeCol[1], wedgeCol[2]);
    }

    const pOut0 = [c0 * rOuter, s0 * rOuter, 0];
    const pOut1 = [c1 * rOuter, s1 * rOuter, 0];
    for (const pt of [pIn0, pIn1, pOut1, pIn0, pOut1, pOut0]) {
      discPositions.push(pt[0], pt[1], pt[2]);
      discNormals.push(0, 0, -1);
      discColors.push(DISC_TIP[0], DISC_TIP[1], DISC_TIP[2]);
    }
  }

  return {
    body: {
      positions: new Float32Array(positions),
      normals: new Float32Array(normals),
      colors: new Float32Array(colors),
      vertexCount: positions.length / 3,
    },
    prop: {
      positions: new Float32Array(propPositions),
      normals: new Float32Array(propNormals),
      colors: new Float32Array(propColors),
      vertexCount: propPositions.length / 3,
    },
    propDisc: {
      positions: new Float32Array(discPositions),
      normals: new Float32Array(discNormals),
      colors: new Float32Array(discColors),
      vertexCount: discPositions.length / 3,
    },
  };
}
