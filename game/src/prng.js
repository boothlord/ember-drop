/**
 * Deterministic PRNG (Mulberry32) and seeded 2D value noise / fBM.
 */

export function createRng(seed) {
  let state = (seed >>> 0) || 1;
  return {
    next() {
      state = (state + 0x6d2b79f5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    range(min, max) {
      return min + (max - min) * this.next();
    },
    int(min, max) {
      return Math.floor(min + (max - min + 1) * this.next());
    },
  };
}

function hash2D(ix, iz, seed) {
  let h = Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  h = (h ^ (h >>> 13)) | 0;
  h = Math.imul(h, 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967295;
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function createNoise2D(seed) {
  const s = (seed >>> 0) || 1;

  function valueNoise(x, z) {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = smoothstep(x - ix);
    const fz = smoothstep(z - iz);

    const n00 = hash2D(ix, iz, s);
    const n10 = hash2D(ix + 1, iz, s);
    const n01 = hash2D(ix, iz + 1, s);
    const n11 = hash2D(ix + 1, iz + 1, s);

    const nx0 = lerp(n00, n10, fx);
    const nx1 = lerp(n01, n11, fx);
    return lerp(nx0, nx1, fz);
  }

  function fbm(x, z, octaves = 4) {
    let total = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      total += valueNoise(x * freq, z * freq) * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2.02;
    }
    return total / norm;
  }

  return { valueNoise, fbm };
}
