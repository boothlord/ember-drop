import { updateFlight } from './flight.js';
import { RUNWAY, updateWorld, WATER_Y } from './world.js';

const DT = 1 / 60;
const PRESETS = {
  cover: [{ sunDir: [0.80, 0.32, 0.50], horizonColor: [0.96, 0.66, 0.40], zenithColor: [0.07, 0.22, 0.56], fogColor: [0.78, 0.68, 0.58], fogDensity: 0.00024 }, { dist: 14.4, height: 3.1, lateral: -2.0, fovDeg: 49, lookAhead: 42, lookYOffset: -1.8 }],
  scoop: [{ sunDir: [-0.14, 0.19, -0.97], horizonColor: [0.97, 0.74, 0.48], zenithColor: [0.06, 0.23, 0.60], fogColor: [0.74, 0.76, 0.80], fogDensity: 0.00022 }, { dist: 15.0, height: 2.9, lateral: 0, fovDeg: 50, lookAhead: 44, lookYOffset: -1.8 }],
  approach: [{ sunDir: [-0.68, 0.38, 0.52], horizonColor: [0.94, 0.74, 0.48], zenithColor: [0.06, 0.21, 0.54], fogColor: [0.68, 0.74, 0.78], fogDensity: 0.00023 }, { dist: 14.8, height: 3.6, lateral: 3.2, fovDeg: 49, lookAhead: 56, lookYOffset: -3.2 }],
  landing: [{ sunDir: [-0.45, 0.16, -0.88], horizonColor: [0.98, 0.52, 0.24], zenithColor: [0.06, 0.14, 0.42], fogColor: [0.76, 0.54, 0.44], fogDensity: 0.00022 }, { dist: 13.8, height: 3.3, lateral: -2.8, fovDeg: 48, lookAhead: 46, lookYOffset: -1.8 }],
};

export function applyShotScene(shot, world, ac, renderer) {
  const f0 = world.fires[0], inp = { pitch: 0, roll: 0, throttleUp: false, throttleDown: false, drop: false };
  const p = PRESETS[shot];
  if (p) { renderer.setSceneLighting(p[0]); renderer.setCameraOverride(p[1]); }
  if (shot === 'landing') renderer.clearParticles();
  else {
    if (shot === 'cover') f0.intensity = 1.80;
    if (shot === 'approach') f0.intensity = 1.65;
    for (let i = 0; i < (shot === 'approach' ? 155 : 135); i++) renderer.stepParticles(world, DT);
  }
  let steps = 20;
  if (shot === 'cover') {
    const b = Math.atan2(f0.x + 265, -(f0.z + 285));
    Object.assign(ac, { x: f0.x - Math.sin(b) * 82, z: f0.z + Math.cos(b) * 82, y: f0.ringY + 7.2, yaw: b, pitch: -0.10, roll: -0.22, speed: 54, throttle: 0.74, water: 94 });
    for (let i = 0; i < 36; i++) { inp.drop = i >= 14 && i <= 34; updateFlight(ac, world, inp, DT); updateWorld(world, DT); renderer.stepParticles(world, DT); }
    Object.assign(ac, { fuel: 86, hull: 96, heat: 0.42, isDropping: true });
    return;
  }
  if (shot === 'scoop') { Object.assign(ac, { x: -42, z: 135, y: WATER_Y + 2.3, yaw: -0.08, pitch: 0.02, roll: 0.03, speed: 46, throttle: 0.65, water: 46 }); steps = 52; }
  else if (shot === 'approach') {
    const b = Math.atan2(f0.x + 85, -(f0.z - 55));
    Object.assign(ac, { x: f0.x - Math.sin(b) * 195, z: f0.z + Math.cos(b) * 195, y: f0.ringY + 26, yaw: b - 0.28, pitch: -0.08, roll: 0.18, speed: 56, throttle: 0.85, water: 100 }); steps = 22;
  } else if (shot === 'landing') {
    for (const f of world.fires) { f.extinguished = true; f.intensity = 0; }
    Object.assign(ac, { firesPutOut: world.fires.length, score: 4850, x: RUNWAY.x + 8, z: RUNWAY.zEnd + 74, y: RUNWAY.y + 10.2, yaw: -0.06, pitch: -0.06, roll: -0.08, speed: 38, throttle: 0.34, water: 0 });
    steps = 12;
  }
  for (let i = 0; i < steps; i++) { updateFlight(ac, world, inp, DT); updateWorld(world, DT); renderer.stepParticles(world, DT); }
  if (shot === 'scoop') Object.assign(ac, { fuel: 91, hull: 100 });
  else if (shot === 'approach') Object.assign(ac, { fuel: 79, hull: 94, heat: 0.35 });
  else if (shot === 'landing') Object.assign(ac, { fuel: 42, hull: 92, flareCue: true });
}
