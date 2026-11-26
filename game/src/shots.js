import { updateFlight } from './flight.js';
import { RUNWAY, updateWorld, WATER_Y } from './world.js';

const FIXED_DT = 1 / 60;

/**
 * Configures deterministic ?shot=<scene>&seed=<n> presets and steps fixed ticks
 * so each screenshot captures a locked, repeatable composition.
 */
export function applyShotScene(shotName, world, aircraft, renderer) {
  const f0 = world.fires[0];
  let steps = 40;
  let simInput = { pitch: 0, roll: 0, throttleUp: false, throttleDown: false, drop: false };

  // Configure distinct afternoon lighting and atmosphere story per scene
  if (shotName === 'cover') {
    renderer.setSceneLighting({
      sunDir: [0.80, 0.32, 0.50],
      horizonColor: [0.96, 0.66, 0.40],
      zenithColor: [0.07, 0.22, 0.56],
      fogColor: [0.78, 0.68, 0.58],
      fogDensity: 0.00025,
    });
  } else if (shotName === 'scoop') {
    renderer.setSceneLighting({
      sunDir: [-0.14, 0.19, -0.97],
      horizonColor: [0.97, 0.74, 0.48],
      zenithColor: [0.06, 0.23, 0.60],
      fogColor: [0.74, 0.76, 0.80],
      fogDensity: 0.00022,
    });
  } else if (shotName === 'approach') {
    renderer.setSceneLighting({
      sunDir: [-0.72, 0.38, 0.45],
      horizonColor: [0.93, 0.72, 0.48],
      zenithColor: [0.06, 0.21, 0.54],
      fogColor: [0.68, 0.74, 0.78],
      fogDensity: 0.00023,
    });
  } else if (shotName === 'landing') {
    renderer.setSceneLighting({
      sunDir: [-0.42, 0.19, -0.88],
      horizonColor: [0.98, 0.62, 0.34],
      zenithColor: [0.08, 0.21, 0.52],
      fogColor: [0.84, 0.66, 0.52],
      fogDensity: 0.00022,
    });
  }

  // Pre-warm ambient fire flames & dark smoke columns, or clear on all-fires-out landing
  if (shotName === 'landing') {
    renderer.clearParticles();
  } else {
    if (shotName === 'cover') f0.intensity = 1.75;
    if (shotName === 'approach') f0.intensity = 1.55;
    const warmTicks = shotName === 'approach' ? 155 : 130;
    for (let i = 0; i < warmTicks; i++) {
      renderer.stepParticles(world, FIXED_DT);
    }
  }

  if (shotName === 'cover') {
    // Frame aircraft banking into fire valley while dropping a crisp translucent water curtain above flames
    const bearing = Math.atan2(f0.x - -265, -(f0.z - -285));
    aircraft.x = f0.x - Math.sin(bearing) * 84;
    aircraft.z = f0.z + Math.cos(bearing) * 84;
    aircraft.y = f0.ringY + 7.5;
    aircraft.yaw = bearing;
    aircraft.pitch = -0.11;
    aircraft.roll = -0.22;
    aircraft.speed = 54;
    aircraft.throttle = 0.72;
    aircraft.water = 92;
    steps = 38;
    for (let i = 0; i < steps; i++) {
      simInput.drop = i >= 18 && i <= 36;
      updateFlight(aircraft, world, simInput, FIXED_DT);
      updateWorld(world, FIXED_DT);
      renderer.stepParticles(world, FIXED_DT);
    }
    aircraft.isDropping = true;
    return;
  } else if (shotName === 'scoop') {
    // Low skimming pass over the blue lake scooping water with twin-pontoon wake & specular sun shimmer
    aircraft.x = -42;
    aircraft.z = 135;
    aircraft.y = WATER_Y + 2.3;
    aircraft.yaw = -0.08;
    aircraft.pitch = 0.02;
    aircraft.roll = 0.03;
    aircraft.speed = 46;
    aircraft.throttle = 0.65;
    aircraft.water = 40;
    steps = 50;
  } else if (shotName === 'approach') {
    // Banking approach across sunlit pine valley with towering smoke & golden ring framed cleanly ahead
    const bearing = Math.atan2(f0.x - -90, -(f0.z - -35));
    aircraft.x = f0.x - Math.sin(bearing) * 130;
    aircraft.z = f0.z + Math.cos(bearing) * 130;
    aircraft.y = f0.ringY + 13.5;
    aircraft.yaw = bearing + 0.15;
    aircraft.pitch = -0.07;
    aircraft.roll = 0.14;
    aircraft.speed = 56;
    aircraft.throttle = 0.85;
    aircraft.water = 100;
    steps = 28;
  } else if (shotName === 'landing') {
    // Warm golden late-afternoon final approach showing runway strip, beacons, hangar, tower, and lake
    for (const f of world.fires) {
      f.extinguished = true;
      f.intensity = 0;
    }
    aircraft.firesPutOut = world.fires.length;
    aircraft.score = 4850;
    aircraft.x = RUNWAY.x - 5;
    aircraft.z = RUNWAY.zEnd + 132;
    aircraft.y = RUNWAY.y + 29;
    aircraft.yaw = -0.03;
    aircraft.pitch = -0.10;
    aircraft.roll = 0.07;
    aircraft.speed = 40;
    aircraft.throttle = 0.35;
    aircraft.water = 0;
    steps = 24;
  }

  for (let i = 0; i < steps; i++) {
    updateFlight(aircraft, world, simInput, FIXED_DT);
    updateWorld(world, FIXED_DT);
    renderer.stepParticles(world, FIXED_DT);
  }
}
