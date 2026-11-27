import { applyWaterToFires, countActiveFires, RUNWAY, WATER_Y } from './world.js';

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function createAircraft(mission) {
  return {
    x: -45,
    y: 34,
    z: 270,
    yaw: 0,
    pitch: -0.02,
    roll: 0,
    speed: 48,
    throttle: 0.65,
    water: 0,
    maxWater: 100,
    fuel: mission?.startFuel ?? 100,
    maxFuel: 100,
    hull: 100,
    maxHull: 100,
    heat: 0,
    propAngle: 0,
    isScooping: false,
    isDropping: false,
    onRunway: false,
    prevOnRunway: false,
    stallWarning: false,
    flareCue: false,
    crashed: false,
    crashReason: '',
    landed: false,
    agl: 34,
    score: 0,
    firesPutOut: 0,
    dropAccuracySum: 0,
    dropHits: 0,
    scoopProgressTimer: 0,
    dropParticles: [],
    sprayParticles: [],
    touchdownSmoke: [],
  };
}

export function getForwardVector(aircraft) {
  const cosP = Math.cos(aircraft.pitch);
  return {
    x: Math.sin(aircraft.yaw) * cosP,
    y: Math.sin(aircraft.pitch),
    z: -Math.cos(aircraft.yaw) * cosP,
  };
}

export function updateFlight(aircraft, world, input, dt) {
  if (aircraft.crashed || aircraft.landed) return;

  // Throttle control
  if (input.throttleUp) aircraft.throttle = clamp(aircraft.throttle + 0.55 * dt, 0.15, 1.0);
  if (input.throttleDown) aircraft.throttle = clamp(aircraft.throttle - 0.55 * dt, 0.15, 1.0);

  // Pitch & Roll response
  const targetPitchRate = input.pitch * 1.15;
  const targetRollRate = input.roll * 1.95;

  aircraft.pitch = clamp(aircraft.pitch + targetPitchRate * dt, -0.68, 0.68);
  aircraft.roll = clamp(aircraft.roll + targetRollRate * dt, -0.95, 0.95);

  // Gentle auto-leveling when controls are released
  if (Math.abs(input.roll) < 0.05) {
    aircraft.roll = lerp(aircraft.roll, 0, 1.8 * dt);
  }
  if (Math.abs(input.pitch) < 0.05) {
    aircraft.pitch = lerp(aircraft.pitch, 0, 0.85 * dt);
  }

  // Banked turn physics
  aircraft.yaw += Math.sin(aircraft.roll) * 0.85 * dt;

  // Airspeed model: throttle + gravity effect on climb/dive
  const minSpeed = 24;
  const maxSpeed = 88;
  const cruiseTarget = 28 + aircraft.throttle * 54;
  const gravityAccel = -Math.sin(aircraft.pitch) * 26;
  const dragAdjust = (cruiseTarget - aircraft.speed) * 1.35;
  aircraft.speed = clamp(aircraft.speed + (dragAdjust + gravityAccel) * dt, minSpeed, maxSpeed);

  // Propeller rotation
  aircraft.propAngle += (20 + aircraft.throttle * 34) * dt;

  // Fuel burn, wildfire heat, and proximity hull stress
  aircraft.fuel = Math.max(0, aircraft.fuel - (0.14 + aircraft.throttle * 0.34) * dt);
  if (aircraft.fuel <= 0) {
    aircraft.crashed = true;
    aircraft.crashReason = 'FUEL EXHAUSTED';
    return;
  }
  let minFire = Infinity;
  for (const f of world.fires) {
    if (!f.extinguished) minFire = Math.min(minFire, Math.hypot(aircraft.x - f.x, aircraft.y - (f.y + 8), aircraft.z - f.z));
  }
  const tgtHeat = minFire < 72 ? clamp(1 - minFire / 72, 0, 1) : 0;
  aircraft.heat = lerp(aircraft.heat, tgtHeat, (tgtHeat > aircraft.heat ? 3.2 : 1.4) * dt);
  if (minFire < 36) aircraft.hull = Math.max(25, aircraft.hull - (1 - minFire / 36) * 7.5 * dt);

  // Position integration with mission crosswind drift
  const fwd = getForwardVector(aircraft);
  const windX = (world.mission.crosswind || 0) * (0.85 + 0.3 * Math.sin(world.missionTime * 0.7));
  const prevY = aircraft.y;
  aircraft.x += (fwd.x * aircraft.speed + (aircraft.onRunway ? 0 : windX)) * dt;
  aircraft.y += fwd.y * aircraft.speed * dt;
  aircraft.z += fwd.z * aircraft.speed * dt;

  // Soft boundary turnback near map edges
  if (Math.abs(aircraft.x) > 960 || Math.abs(aircraft.z) > 960) {
    const toCenterYaw = Math.atan2(-aircraft.x, aircraft.z);
    let diff = toCenterYaw - aircraft.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    aircraft.yaw += clamp(diff, -1.2 * dt, 1.2 * dt);
  }

  // Surface elevation check
  const terrainY = world.getTerrainHeight(aircraft.x, aircraft.z);
  const overLake = world.isOverLake(aircraft.x, aircraft.z);
  const onRunway = world.isOnRunway(aircraft.x, aircraft.z);
  const surfaceY = overLake ? WATER_Y : terrainY;
  aircraft.agl = Math.max(0, aircraft.y - surfaceY);
  aircraft.onRunway = false;

  // Lake water scooping
  const perpX = Math.cos(aircraft.yaw);
  const perpZ = Math.sin(aircraft.yaw);
  aircraft.isScooping = false;
  if (overLake && aircraft.y <= WATER_Y + 5.8 && aircraft.y >= WATER_Y - 1.2) {
    const gentleAngle = Math.abs(aircraft.roll) < 0.38 && aircraft.pitch > -0.28 && aircraft.pitch < 0.30;
    const safeSpeed = aircraft.speed >= 26 && aircraft.speed <= 78;
    if (gentleAngle && safeSpeed) {
      aircraft.y = Math.max(aircraft.y, WATER_Y + 1.9);
      if (aircraft.pitch < -0.02) aircraft.pitch = lerp(aircraft.pitch, 0.01, 6 * dt);
      aircraft.isScooping = true;
      if (aircraft.water < aircraft.maxWater) {
        aircraft.water = Math.min(aircraft.maxWater, aircraft.water + 42 * dt);
      }
      for (const side of [-1, 1]) {
        aircraft.sprayParticles.push({
          x: aircraft.x + perpX * side * 3.8 - fwd.x * 1.5,
          y: WATER_Y + 0.5,
          z: aircraft.z + perpZ * side * 3.8 - fwd.z * 1.5,
          vx: -fwd.x * 7 + perpX * side * 5.2,
          vy: 4.8,
          vz: -fwd.z * 7 + perpZ * side * 5.2,
          life: 0.6,
        });
      }
      aircraft.sprayParticles.push({
        x: aircraft.x - fwd.x * 2.4,
        y: WATER_Y + 0.7,
        z: aircraft.z - fwd.z * 2.4,
        vx: -fwd.x * 9,
        vy: 6.2,
        vz: -fwd.z * 9,
        life: 0.55,
      });
    } else if (aircraft.y <= WATER_Y + 1.2) {
      aircraft.crashed = true;
      aircraft.crashReason = 'HARD WATER IMPACT';
      return;
    }
  } else if (overLake && aircraft.y < WATER_Y - 1.2) {
    aircraft.crashed = true;
    aircraft.crashReason = 'WATER COLLISION';
    return;
  }

  // Runway landing check
  if (onRunway && aircraft.y <= RUNWAY.y + 1.8) {
    const gentleTouchdown = Math.abs(aircraft.roll) < 0.25 && Math.abs(aircraft.pitch) < 0.26;
    const verticalRate = (aircraft.y - prevY) / dt;
    if (gentleTouchdown && verticalRate > -16) {
      if (!aircraft.prevOnRunway) {
        if (verticalRate < -5) aircraft.hull = Math.max(25, aircraft.hull - Math.min(14, (-verticalRate - 5) * 1.4));
        for (let k = 0; k < 10; k++) {
          const s = (k % 2 === 0 ? -1 : 1) * 1.4;
          aircraft.touchdownSmoke.push({ x: aircraft.x + perpX * s - fwd.x * (1.2 + k * 0.25), y: RUNWAY.y + 0.45, z: aircraft.z + perpZ * s - fwd.z * (1.2 + k * 0.25), vx: -fwd.x * 5 + perpX * s * 1.5, vy: 1.8 + (k % 3) * 0.6, vz: -fwd.z * 5 + perpZ * s * 1.5, life: 0.95, maxLife: 0.95 });
        }
      }
      aircraft.y = RUNWAY.y + 1.1;
      aircraft.pitch = lerp(aircraft.pitch, 0.02, 8 * dt);
      aircraft.roll = lerp(aircraft.roll, 0, 10 * dt);
      aircraft.onRunway = true;
      aircraft.prevOnRunway = true;
      aircraft.stallWarning = false;
      aircraft.flareCue = false;
      aircraft.throttle = 0.15;
      aircraft.speed = Math.max(0, aircraft.speed - 22 * dt);

      if (countActiveFires(world) === 0 && aircraft.speed <= 32) {
        aircraft.landed = true;
        aircraft.score += 500 + Math.round(world.missionTime * 25);
        return;
      }
    } else {
      aircraft.crashed = true;
      aircraft.crashReason = 'HARD RUNWAY LANDING';
      return;
    }
  } else if (!overLake && aircraft.y < terrainY + 1.2) {
    aircraft.crashed = true;
    aircraft.crashReason = 'TERRAIN COLLISION';
    return;
  }

  aircraft.prevOnRunway = aircraft.onRunway;
  aircraft.stallWarning = !aircraft.onRunway && !aircraft.isScooping && (aircraft.speed < 31 || aircraft.pitch > 0.42);
  aircraft.flareCue =
    !aircraft.onRunway &&
    countActiveFires(world) === 0 &&
    Math.hypot(aircraft.x - RUNWAY.x, aircraft.z - RUNWAY.zEnd) < 220 &&
    aircraft.agl < 38;

  // Water drop mechanic
  aircraft.isDropping = false;
  if (input.drop && aircraft.water > 0.5 && !aircraft.isScooping) {
    aircraft.isDropping = true;
    const drain = Math.min(aircraft.water, 46 * dt);
    aircraft.water -= drain;

    for (let i = 0; i < 3; i++) {
      const spread = (i - 1) * 1.3;
      aircraft.dropParticles.push({
        x: aircraft.x + perpX * spread + fwd.x * 1.8,
        y: aircraft.y - 1.1,
        z: aircraft.z + perpZ * spread + fwd.z * 1.8,
        vx: fwd.x * aircraft.speed * 0.90,
        vy: -17,
        vz: fwd.z * aircraft.speed * 0.90,
        amount: drain / 3,
        life: 2.2,
      });
    }
  }

  // Update falling water drops and check wildfire impact
  const remainingDrops = [];
  for (const p of aircraft.dropParticles) {
    p.life -= dt;
    p.vy -= 34 * dt;
    p.x += (p.vx + windX * 0.75) * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    const groundY = world.getTerrainHeight(p.x, p.z);
    if (p.y <= groundY + 1.5) {
      const res = applyWaterToFires(world, p.x, p.z, p.amount * 0.068);
      if (res.hit) {
        aircraft.dropHits++;
        aircraft.dropAccuracySum += res.bestAccuracy;
      }
      if (res.extinguishedNow > 0) {
        aircraft.firesPutOut += res.extinguishedNow;
        aircraft.score += res.extinguishedNow * 1000 + Math.round(res.bestAccuracy * 500);
      }
    } else if (p.life > 0) {
      remainingDrops.push(p);
    }
  }
  aircraft.dropParticles = remainingDrops;

  // Update lake spray and touchdown smoke particles
  const remainingSpray = [];
  for (const s of aircraft.sprayParticles) {
    s.life -= dt;
    s.vy -= 14 * dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.z += s.vz * dt;
    if (s.life > 0) remainingSpray.push(s);
  }
  aircraft.sprayParticles = remainingSpray;

  aircraft.touchdownSmoke = aircraft.touchdownSmoke.filter((t) => {
    t.life -= dt;
    t.x += t.vx * dt;
    t.y += t.vy * dt;
    t.z += t.vz * dt;
    return t.life > 0;
  });
}
