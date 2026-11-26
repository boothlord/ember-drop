import { createNoise2D, createRng } from './prng.js';

export const WATER_Y = 0;

export const RUNWAY = {
  x: 138,
  zStart: 35,
  zEnd: 295,
  width: 28,
  y: 6.5,
};

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Signed distance helper for the elongated central lake.
 * Negative inside the lake basin, positive outside.
 */
function lakeSignedDistance(x, z, noise) {
  const bend = Math.sin(z * 0.0065) * 24 + (noise.fbm(x * 0.004, z * 0.004, 2) - 0.5) * 28;
  const cx = -45 + bend;
  const cz = 25;
  const rx = 78 + (noise.fbm(z * 0.009, 1.7, 2) - 0.5) * 26;
  const rz = 305;

  const dx = (x - cx) / rx;
  const dz = (z - cz) / rz;
  const radial = Math.sqrt(dx * dx + dz * dz) - 1;
  return radial * 120;
}

/**
 * Signed distance to the lakeside runway rectangle.
 */
function runwayDistance(x, z) {
  const halfW = RUNWAY.width * 0.5;
  const dx = Math.max(0, Math.abs(x - RUNWAY.x) - halfW);
  const zMid = (RUNWAY.zStart + RUNWAY.zEnd) * 0.5;
  const halfL = (RUNWAY.zEnd - RUNWAY.zStart) * 0.5;
  const dz = Math.max(0, Math.abs(z - zMid) - halfL);
  return Math.sqrt(dx * dx + dz * dz);
}

export function createWorld(seed = 4242) {
  const rng = createRng(seed);
  const noise = createNoise2D(seed + 101);

  function getTerrainHeight(x, z) {
    const rolling =
      noise.fbm(x * 0.0028, z * 0.0028, 4) * 58 +
      noise.fbm(x * 0.0085 + 11.3, z * 0.0085 - 7.1, 3) * 18;

    const distFromCenter = Math.sqrt(x * x + z * z);
    const valleyWall = smoothstep(320, 980, distFromCenter) * 145;
    const ridgeNoise = noise.fbm(x * 0.0018 - 5.2, z * 0.0018 + 3.4, 3);
    const mountainHeight = valleyWall * (0.55 + ridgeNoise * 0.85);

    let h = 5 + rolling * 0.72 + mountainHeight;

    // Carve elongated lake basin
    const lakeDist = lakeSignedDistance(x, z, noise);
    if (lakeDist < 48) {
      const lakeBlend = smoothstep(-16, 48, lakeDist);
      h = lerp(-8.5, h, lakeBlend);
    }

    // Flatten lakeside runway plateau and clearing
    const rDist = runwayDistance(x, z);
    if (rDist < 55) {
      const rBlend = smoothstep(4, 55, rDist);
      h = lerp(RUNWAY.y, h, rBlend);
    }

    // Grade unobstructed southern approach corridor for landing & approach lights
    if (z > RUNWAY.zEnd && z < RUNWAY.zEnd + 230) {
      const dxApp = Math.abs(x - RUNWAY.x);
      if (dxApp < 62) {
        const lateralBlend = smoothstep(22, 62, dxApp);
        const alongBlend = smoothstep(50, 230, z - RUNWAY.zEnd);
        h = lerp(RUNWAY.y, h, Math.max(lateralBlend, alongBlend));
      }
    }

    return h;
  }

  function isOverLake(x, z) {
    return lakeSignedDistance(x, z, noise) < -2;
  }

  function isOnRunway(x, z) {
    return (
      Math.abs(x - RUNWAY.x) <= RUNWAY.width * 0.55 &&
      z >= RUNWAY.zStart - 4 &&
      z <= RUNWAY.zEnd + 4
    );
  }

  const fireSpots = [
    { x: -195, z: -210, label: 'NORTHWEST RIDGE' },
    { x: 245, z: -175, label: 'EAST TIMBERLINE' },
    { x: -265, z: 110, label: 'WEST PINE BASIN' },
    { x: -15, z: -420, label: 'NORTH SADDLE' },
  ];

  const fires = fireSpots.map((spot, idx) => {
    const jx = spot.x + rng.range(-12, 12);
    const jz = spot.z + rng.range(-12, 12);
    const gy = getTerrainHeight(jx, jz);
    return {
      id: idx,
      label: spot.label,
      x: jx,
      y: gy,
      z: jz,
      ringY: gy + 25,
      ringRadius: 15.5,
      intensity: 1.0,
      maxIntensity: 2.0,
      extinguished: false,
      smokeCooldown: 0,
      flameCooldown: 0,
    };
  });

  // Deterministic dense forest placements + dedicated wildfire perimeter trees
  const trees = [];
  const treeRng = createRng(seed + 777);

  const tryPlaceTree = (tx, tz, rngSource = treeRng) => {
    const lakeD = lakeSignedDistance(tx, tz, noise);
    if (lakeD < 12) return false;
    if (runwayDistance(tx, tz) < 22) return false;
    // Keep southern runway approach corridor completely clear for final landing
    if (Math.abs(tx - RUNWAY.x) < 34 && tz > RUNWAY.zEnd - 10 && tz < RUNWAY.zEnd + 240) {
      return false;
    }

    let minFireDistSq = Infinity;
    for (const f of fires) {
      const dx = tx - f.x;
      const dz = tz - f.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < 15 * 15) return false;
      if (d2 < minFireDistSq) minFireDistSq = d2;
    }

    const ty = getTerrainHeight(tx, tz);
    if (ty < 2.5 || ty > 116) return false;

    const scale = rngSource.range(0.84, 1.86);
    const tint = rngSource.range(0.84, 1.16);
    const variant = Math.min(2, Math.floor(rngSource.next() * 3));
    const rot = rngSource.range(0, Math.PI * 2);
    trees.push({
      x: tx,
      y: ty,
      z: tz,
      scale,
      tint,
      variant,
      rot,
      charred: minFireDistSq < 30 * 30,
    });
    return true;
  };

  for (let i = 0; i < 8000 && trees.length < 2100; i++) {
    const tx = treeRng.range(-780, 780);
    const tz = treeRng.range(-780, 780);
    tryPlaceTree(tx, tz, treeRng);
  }

  // Dedicated perimeter trees framing every wildfire zone
  const ringTreeRng = createRng(seed + 888);
  for (const f of fires) {
    let placed = 0;
    for (let attempt = 0; attempt < 380 && placed < 90; attempt++) {
      const ang = ringTreeRng.range(0, Math.PI * 2);
      const rad = ringTreeRng.range(14, 135);
      const tx = f.x + Math.cos(ang) * rad;
      const tz = f.z + Math.sin(ang) * rad;
      if (tryPlaceTree(tx, tz, ringTreeRng)) placed++;
    }
  }

  // Lakeside & runway-flank pine pass while keeping southern approach clear
  const shoreRng = createRng(seed + 999);
  let shorePlaced = 0;
  for (let attempt = 0; attempt < 950 && shorePlaced < 240; attempt++) {
    const tx = shoreRng.range(-240, 240);
    const tz = shoreRng.range(-280, 420);
    if (Math.abs(tx - RUNWAY.x) < 36 && tz > RUNWAY.zEnd - 10) continue;
    if (tryPlaceTree(tx, tz, shoreRng)) shorePlaced++;
  }

  return {
    seed,
    noise,
    fires,
    trees,
    missionTime: 180,
    maxMissionTime: 180,
    overrun: false,
    getTerrainHeight,
    isOverLake,
    isOnRunway,
  };
}

export function countActiveFires(world) {
  let count = 0;
  for (const f of world.fires) {
    if (!f.extinguished) count++;
  }
  return count;
}

export function getNearestActiveFire(world, x, z) {
  let best = null;
  let bestDistSq = Infinity;
  for (const f of world.fires) {
    if (f.extinguished) continue;
    const dx = f.x - x;
    const dz = f.z - z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      best = f;
    }
  }
  return best;
}

export function updateWorld(world, dt) {
  world.missionTime = Math.max(0, world.missionTime - dt);

  let activeCount = 0;
  let maxFire = 0;
  let fireLimit = 2.0;
  for (const f of world.fires) {
    if (f.extinguished) continue;
    activeCount++;
    f.intensity = Math.min(f.maxIntensity, f.intensity + 0.0045 * dt);
    if (f.intensity > maxFire) {
      maxFire = f.intensity;
      fireLimit = f.maxIntensity;
    }
  }

  if (activeCount > 0 && maxFire >= fireLimit) {
    world.overrun = true;
  }
}

export function applyWaterToFires(world, dropX, dropZ, amount) {
  let hit = false;
  let extinguishedNow = 0;
  let bestAccuracy = 0;

  for (const f of world.fires) {
    if (f.extinguished) continue;
    const dx = dropX - f.x;
    const dz = dropZ - f.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    const hitRadius = 42;
    if (dist <= hitRadius) {
      hit = true;
      const accuracy = 1 - dist / hitRadius;
      if (accuracy > bestAccuracy) bestAccuracy = accuracy;
      const power = amount * (0.5 + accuracy * 0.95);
      f.intensity -= power;
      if (f.intensity <= 0.06) {
        f.intensity = 0;
        f.extinguished = true;
        extinguishedNow++;
      }
    }
  }

  return { hit, extinguishedNow, bestAccuracy };
}
