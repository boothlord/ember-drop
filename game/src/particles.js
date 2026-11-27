/** Particle simulation and billboard batch builder for fire, smoke, water drops, lake spray, and aviation lights. */
import { RUNWAY } from './world.js';

export function stepAmbientParticles(ambientParticles, world, particleRng, dt) {
  for (const f of world.fires) {
    if (f.extinguished) continue;
    f.flameCooldown -= dt;
    f.smokeCooldown -= dt;
    if (f.flameCooldown <= 0) {
      f.flameCooldown = 0.024;
      const spread = 13.5 * f.intensity;
      const sRoot = Math.sqrt(f.intensity);
      ambientParticles.push({
        kind: 'flameBase',
        x: f.x + particleRng.range(-spread, spread),
        y: f.y + particleRng.range(0.8, 3.8),
        z: f.z + particleRng.range(-spread, spread),
        vx: particleRng.range(-2.4, 3.0),
        vy: particleRng.range(12, 20) * sRoot,
        vz: particleRng.range(-2.4, 2.4),
        size: particleRng.range(8.5, 14.5) * sRoot,
        life: particleRng.range(0.60, 0.95),
        maxLife: 0.95,
      });
      ambientParticles.push({
        kind: 'flameMid',
        x: f.x + particleRng.range(-spread * 0.72, spread * 0.72),
        y: f.y + particleRng.range(1.6, 5.2),
        z: f.z + particleRng.range(-spread * 0.72, spread * 0.72),
        vx: particleRng.range(-2.2, 2.8),
        vy: particleRng.range(16, 26) * sRoot,
        vz: particleRng.range(-2.2, 2.2),
        size: particleRng.range(4.8, 8.5) * sRoot,
        life: particleRng.range(0.50, 0.85),
        maxLife: 0.85,
      });
      if (particleRng.next() > 0.25) {
        ambientParticles.push({
          kind: 'flameCore',
          x: f.x + particleRng.range(-spread * 0.45, spread * 0.45),
          y: f.y + particleRng.range(1.2, 4.0),
          z: f.z + particleRng.range(-spread * 0.45, spread * 0.45),
          vx: particleRng.range(-1.8, 2.2),
          vy: particleRng.range(18, 30) * sRoot,
          vz: particleRng.range(-1.8, 1.8),
          size: particleRng.range(2.5, 4.8) * sRoot,
          life: particleRng.range(0.36, 0.65),
          maxLife: 0.65,
        });
      }
      if (particleRng.next() > 0.28) {
        ambientParticles.push({
          kind: 'ember',
          x: f.x + particleRng.range(-spread * 0.9, spread * 0.9),
          y: f.y + particleRng.range(3.0, 8.0),
          z: f.z + particleRng.range(-spread * 0.9, spread * 0.9),
          vx: particleRng.range(2.0, 12.0),
          vy: particleRng.range(22, 38) * sRoot,
          vz: particleRng.range(-6.0, 6.0),
          size: particleRng.range(0.75, 1.55),
          life: particleRng.range(1.1, 2.1),
          maxLife: 2.1,
        });
      }
    }
    if (f.smokeCooldown <= 0) {
      f.smokeCooldown = 0.042;
      const spread = 9.5 * f.intensity;
      const maxLife = particleRng.range(3.4, 5.2);
      ambientParticles.push({
        kind: 'smoke',
        x: f.x + particleRng.range(-spread, spread),
        y: f.y + particleRng.range(10, 15),
        z: f.z + particleRng.range(-spread, spread),
        vx: particleRng.range(10.5, 17.5),
        vy: particleRng.range(18, 28),
        vz: particleRng.range(-4.5, 2.5),
        size: particleRng.range(8.5, 15.0) * Math.sqrt(f.intensity),
        life: maxLife,
        maxLife,
        alphaScale: particleRng.range(0.55, 1.05),
        shadeVar: particleRng.range(0.07, 0.21),
      });
    }
  }
  const next = [];
  for (const p of ambientParticles) {
    p.life -= dt;
    if (p.life <= 0) continue;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    if (p.kind === 'smoke') {
      p.size += 4.8 * dt;
    } else if (p.kind === 'ember') {
      p.vx += Math.sin(p.y * 0.14) * 3.5 * dt;
      p.vz += Math.cos(p.y * 0.11) * 3.5 * dt;
    }
    next.push(p);
  }
  return next.slice(-1800);
}

export function collectRenderParticles(world, aircraft, airModel, ambientParticles, runwayLightHalos, papiLights, camPos, elapsed) {
  const smokeParts = [];
  const additiveParts = [];
  const lightParts = [];
  const waterParts = [];

  for (const f of world.fires) {
    if (f.extinguished) continue;
    const sRoot = Math.max(1.0, Math.sqrt(f.intensity));
    additiveParts.push({ x: f.x, y: f.y + 6.5, z: f.z, size: 31 * sRoot, r: 1.0, g: 0.24, b: 0.02, a: 0.12 });
    additiveParts.push({ x: f.x, y: f.y + 5.2, z: f.z, size: 22.5 * sRoot, r: 1.0, g: 0.46, b: 0.06, a: 0.16 });
  }

  for (const h of runwayLightHalos) {
    lightParts.push({ x: h.x, y: h.y, z: h.z, size: h.size * 0.72, r: h.r, g: h.g, b: h.b, a: 0.62 });
  }
  const glideDeg = (Math.atan2(Math.max(0, aircraft.y - RUNWAY.y), Math.max(12, Math.abs(aircraft.z - (RUNWAY.zEnd - 14)))) * 180) / Math.PI;
  for (const p of papiLights) {
    const w = glideDeg >= p.thresholdDeg;
    lightParts.push({ x: p.x, y: p.y, z: p.z, size: 2.2, r: 1.0, g: w ? 0.96 : 0.12, b: w ? 0.88 : 0.06, a: 0.90 });
  }

  // Crisp realistic wingtip nav lights & subtle anti-collision tail beacon
  for (const [lx, ly, lz, r, g, b, size, a] of [
    [-7.95, 1.33, -0.55, 1.0, 0.14, 0.10, 0.42, 0.74],
    [7.95, 1.33, -0.55, 0.12, 1.0, 0.42, 0.42, 0.74],
    [0, 3.55, 6.42, 1.0, 0.96, 0.88, 0.36, Math.sin(elapsed * 8.0) > -0.25 ? 0.72 : 0.28],
  ]) {
    lightParts.push({
      x: airModel[0] * lx + airModel[4] * ly + airModel[8] * lz + airModel[12],
      y: airModel[1] * lx + airModel[5] * ly + airModel[9] * lz + airModel[13],
      z: airModel[2] * lx + airModel[6] * ly + airModel[10] * lz + airModel[14],
      size, r, g, b, a,
    });
  }

  for (const p of ambientParticles) {
    const t = Math.max(0, Math.min(1, p.life / p.maxLife));
    if (p.kind === 'flameBase') {
      additiveParts.push({ x: p.x, y: p.y, z: p.z, size: p.size, r: 1.0, g: 0.18 + t * 0.22, b: 0.02 + t * 0.04, a: Math.min(0.40, t * 0.76) });
    } else if (p.kind === 'flameMid') {
      additiveParts.push({ x: p.x, y: p.y, z: p.z, size: p.size, r: 1.0, g: 0.40 + t * 0.30, b: 0.04 + t * 0.12, a: Math.min(0.48, t * 0.84) });
    } else if (p.kind === 'flameCore') {
      additiveParts.push({ x: p.x, y: p.y, z: p.z, size: p.size, r: 1.0, g: 0.72 + t * 0.20, b: 0.24 + t * 0.42, a: Math.min(0.56, t * 0.92) });
    } else if (p.kind === 'ember') {
      additiveParts.push({ x: p.x, y: p.y, z: p.z, size: p.size, r: 1.0, g: 0.56 + t * 0.34, b: 0.10, a: Math.min(0.95, t * 1.4) });
    } else {
      const heatTint = Math.max(0, (t - 0.55) / 0.45) * 0.14;
      const shade = (p.shadeVar || 0.14) + (1 - t) * 0.14;
      smokeParts.push({ x: p.x, y: p.y, z: p.z, size: p.size, r: shade + 0.04 + heatTint, g: shade + 0.01 + heatTint * 0.35, b: shade + 0.02, a: Math.min(0.76, t * 0.88 * (p.alphaScale || 1.0)) });
    }
  }

  for (let di = 0; di < aircraft.dropParticles.length; di++) {
    const d = aircraft.dropParticles[di];
    const age = 1 - Math.max(0, Math.min(1, d.life / 2.2));
    const mist = Math.min(1, age * 1.15);
    const h1 = Math.sin(di * 17.31 + age * 6.5);
    const h2 = Math.cos(di * 29.17 - age * 5.2);
    const spreadAmp = 0.55 + mist * 1.95;
    waterParts.push({
      x: d.x + h1 * spreadAmp,
      y: d.y + Math.sin(di * 7.13) * (0.40 + mist * 0.85),
      z: d.z + h2 * spreadAmp,
      size: 2.2 + mist * 2.1 + Math.abs(h1) * 0.72,
      r: 0.62 + mist * 0.34,
      g: 0.91 + mist * 0.08,
      b: 1.0,
      a: 0.80 - mist * 0.16,
    });
    if (di % 2 === 0) {
      waterParts.push({
        x: d.x - h2 * spreadAmp * 0.7,
        y: d.y + 0.6 + mist * 1.6,
        z: d.z + h1 * spreadAmp * 0.7,
        size: 1.8 + mist * 2.5,
        r: 0.90,
        g: 0.97,
        b: 1.0,
        a: 0.44 - mist * 0.14,
      });
    }
  }

  for (const t of aircraft.touchdownSmoke || []) {
    const ratio = Math.max(0, Math.min(1, t.life / t.maxLife));
    smokeParts.push({ x: t.x, y: t.y, z: t.z, size: 1.8 + (1 - ratio) * 2.8, r: 0.88, g: 0.90, b: 0.92, a: ratio * 0.58 });
  }

  for (let si = 0; si < aircraft.sprayParticles.length; si++) {
    const s = aircraft.sprayParticles[si];
    const t = Math.max(0, Math.min(1, s.life / 0.6));
    const h1 = Math.sin(si * 13.7 + t * 9.0);
    const h2 = Math.cos(si * 23.1 - t * 7.5);
    waterParts.push({ x: s.x + h1 * 0.55, y: s.y + Math.abs(h2) * 0.28, z: s.z + h2 * 0.55, size: 1.45 + (1 - t) * 1.6 + Math.abs(h1) * 0.5, r: 0.90, g: 0.96, b: 1.0, a: Math.min(0.74, s.life * 1.25) });
  }

  const byDepthDesc = (a, b) => Math.hypot(b.x - camPos[0], b.y - camPos[1], b.z - camPos[2]) - Math.hypot(a.x - camPos[0], a.y - camPos[1], a.z - camPos[2]);
  smokeParts.sort(byDepthDesc);
  waterParts.sort(byDepthDesc);
  return { smokeParts, additiveParts, lightParts, waterParts };
}
