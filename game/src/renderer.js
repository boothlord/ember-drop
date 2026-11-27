import { buildAircraftMeshData } from './aircraft-mesh.js';
import { getForwardVector } from './flight.js';
import { createRng } from './prng.js';
import { countActiveFires, getNearestActiveFire, RUNWAY, WATER_Y } from './world.js';
function mat4Identity() {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}
function mat4Multiply(a, b) {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    const b0 = b[col * 4];
    const b1 = b[col * 4 + 1];
    const b2 = b[col * 4 + 2];
    const b3 = b[col * 4 + 3];
    out[col * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}
function mat4Perspective(fovRad, aspect, near, far) {
  const f = 1 / Math.tan(fovRad * 0.5);
  const nf = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ]);
}
function mat4LookAt(eye, target, up) {
  let zx = eye[0] - target[0];
  let zy = eye[1] - target[1];
  let zz = eye[2] - target[2];
  let len = Math.hypot(zx, zy, zz) || 1;
  zx /= len;
  zy /= len;
  zz /= len;
  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  len = Math.hypot(xx, xy, xz) || 1;
  xx /= len;
  xy /= len;
  xz /= len;
  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;
  return new Float32Array([
    xx, yx, zx, 0,
    xy, yy, zy, 0,
    xz, yz, zz, 0,
    -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
    -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
    -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
    1,
  ]);
}
function mat4Translate(x, y, z) {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
}
function mat4Scale(sx, sy, sz) {
  return new Float32Array([sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, 0, 0, 0, 1]);
}
function mat4RotateX(a) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]);
}
function mat4RotateY(a) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
}
function mat4RotateZ(a) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}
function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader compile failed: ${log}`);
  }
  return shader;
}
function createProgram(gl, vsSource, fsSource) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSource);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSource);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error(`Program link failed: ${gl.getProgramInfoLog(prog)}`);
  }
  return prog;
}
const SOLID_VS = `
  attribute vec3 aPos;
  attribute vec3 aNormal;
  attribute vec3 aColor;
  uniform mat4 uProj;
  uniform mat4 uView;
  uniform mat4 uModel;
  varying vec3 vNormal;
  varying vec3 vColor;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;
  void main() {
    vec4 wp = uModel * vec4(aPos, 1.0);
    vWorldPos = wp.xyz;
    vLocalPos = aPos;
    vNormal = mat3(uModel) * aNormal;
    vColor = aColor;
    gl_Position = uProj * uView * wp;
  }
`;
const SOLID_FS = `
  precision mediump float;
  varying vec3 vNormal;
  varying vec3 vColor;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;
  uniform vec3 uSunDir;
  uniform vec3 uCamPos;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uUnlit;
  uniform float uMaterialType;
  uniform float uAlpha;
  uniform float uTime;
  uniform vec4 uFires[4];
  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  float fbm3(vec2 p) {
    float v = vnoise(p) * 0.56;
    v += vnoise(p * 2.13 + vec2(17.1, 31.4)) * 0.29;
    v += vnoise(p * 4.47 - vec2(9.3, 12.8)) * 0.15;
    return v;
  }
  float waterWave(vec2 p, float t) {
    mat2 m1 = mat2(0.80, -0.60, 0.60, 0.80);
    mat2 m2 = mat2(0.36, 0.93, -0.93, 0.36);
    float w = vnoise(p * 0.11 + vec2(t * 0.20, -t * 0.14)) * 0.48;
    w += vnoise((m1 * p) * 0.26 + vec2(-t * 0.28, t * 0.18)) * 0.30;
    w += vnoise((m2 * p) * 0.62 + vec2(t * 0.42, -t * 0.36)) * 0.15;
    w += vnoise(p * 1.45 - vec2(t * 0.58, t * 0.48)) * 0.07;
    return w;
  }
  float seamLine(float coord, float target, float halfW) {
    return 1.0 - smoothstep(halfW * 0.45, halfW, abs(coord - target));
  }
  void main() {
    vec3 n = normalize(vNormal);
    vec3 sun = normalize(uSunDir);
    vec3 viewDir = normalize(uCamPos - vWorldPos);
    vec3 baseAlbedo = vColor;
    float outAlpha = uAlpha;
    if (uMaterialType > 0.5 && uMaterialType < 1.5) {
      float eps = 0.45;
      float h0 = waterWave(vWorldPos.xz, uTime);
      float hx = waterWave(vWorldPos.xz + vec2(eps, 0.0), uTime);
      float hz = waterWave(vWorldPos.xz + vec2(0.0, eps), uTime);
      n = normalize(vec3((h0 - hx) * 1.35, 1.0, (h0 - hz) * 1.35));
    }
    if (uMaterialType < 0.5 && uUnlit < 0.1) {
      vec2 wp = vWorldPos.xz;
      float nMacro = fbm3(wp * 0.013);
      float nMid = fbm3(wp * 0.062 + vec2(11.3, 5.7));
      float nFine = vnoise(wp * 0.36 - vec2(4.1, 8.9));
      float nMicro = vnoise(wp * 1.35 + vec2(2.7, 14.3));
      float rawSlope = 1.0 - max(n.y, 0.0);
      float nRel0 = fbm3(wp * 0.11 + vec2(5.2, 8.1));
      float nRelX = fbm3((wp + vec2(0.85, 0.0)) * 0.11 + vec2(5.2, 8.1));
      float nRelZ = fbm3((wp + vec2(0.0, 0.85)) * 0.11 + vec2(5.2, 8.1));
      float bumpAmp = 0.34 + smoothstep(0.10, 0.32, rawSlope) * 0.55;
      float detailX = (nRel0 - nRelX) * bumpAmp + (nFine - 0.5) * 0.14 + (nMicro - 0.5) * 0.09;
      float detailZ = (nRel0 - nRelZ) * bumpAmp + (nMicro - 0.5) * 0.11 - (nFine - 0.5) * 0.10;
      n = normalize(vec3(n.x + detailX, n.y, n.z + detailZ));
      float slope = 1.0 - max(n.y, 0.0);
      vec3 pineMoss = vec3(0.08, 0.18, 0.07);
      vec3 sageMeadow = vec3(0.18, 0.29, 0.11);
      vec3 dryGrass = vec3(0.29, 0.31, 0.14);
      vec3 meadowRich = mix(pineMoss, sageMeadow, smoothstep(0.28, 0.74, nMacro));
      vec3 grassPatch = mix(meadowRich, dryGrass, smoothstep(0.45, 0.84, nMid) * 0.68);
      vec3 soilTone = vec3(0.24, 0.18, 0.12) * (0.84 + 0.32 * nFine);
      float soilMask = smoothstep(0.32, 0.11, nMid) * 0.52 + smoothstep(0.07, 0.22, slope) * 0.42;
      vec3 groundCol = mix(grassPatch, soilTone, clamp(soilMask, 0.0, 0.78));
      groundCol *= 0.82 + 0.36 * (nFine * 0.62 + nMicro * 0.38);
      float forestBlend = 1.0 - smoothstep(46.0, 108.0, vWorldPos.y);
      baseAlbedo = mix(baseAlbedo, mix(baseAlbedo, groundCol, 0.82), forestBlend);
      float strata = vnoise(vec2(wp.x * 0.032 + wp.y * 0.028, vWorldPos.y * 0.42 + nMid * 3.4));
      vec3 rockCol = mix(vec3(0.28, 0.25, 0.23), vec3(0.48, 0.43, 0.38), strata);
      rockCol *= 0.78 + 0.42 * (nFine * 0.7 + nMicro * 0.3);
      float rockMask = smoothstep(0.12, 0.32, slope) * smoothstep(1.5, 11.0, vWorldPos.y);
      rockMask = max(rockMask, smoothstep(64.0, 104.0, vWorldPos.y) * (0.58 + 0.42 * nMid));
      baseAlbedo = mix(baseAlbedo, rockCol, clamp(rockMask, 0.0, 0.92));
      float snowThresh = 115.0 + (nMacro - 0.5) * 18.0 + (nMid - 0.5) * 9.0;
      float snowMask = smoothstep(snowThresh, snowThresh + 19.0, vWorldPos.y) * smoothstep(0.64, 0.84, n.y);
      vec3 snowShade = mix(vec3(0.80, 0.86, 0.94), vec3(0.94, 0.96, 1.0), 0.55 + 0.45 * nFine);
      baseAlbedo = mix(baseAlbedo, snowShade, snowMask);
      if (vWorldPos.y > -0.35 && vWorldPos.y < 3.40 && abs(vWorldPos.x + 45.0) < 178.0 && abs(vWorldPos.z - 25.0) < 375.0) {
        float edgeH = 1.30 + (nMid - 0.5) * 1.15;
        float sandMask = 1.0 - smoothstep(0.05, edgeH, vWorldPos.y);
        vec3 drySand = vec3(0.76, 0.67, 0.47) * (0.88 + 0.24 * nFine);
        vec3 wetSand = vec3(0.46, 0.39, 0.27);
        vec3 sandCol = mix(wetSand, drySand, smoothstep(-0.05, 0.45, vWorldPos.y));
        baseAlbedo = mix(baseAlbedo, sandCol, sandMask * 0.88);
        float foamLine = exp(-pow((vWorldPos.y - 0.04) * 6.8, 2.0));
        baseAlbedo = mix(baseAlbedo, vec3(0.94, 0.98, 1.0), foamLine * 0.78);
      }
      for (int i = 0; i < 4; i++) {
        if (uFires[i].w > 0.01) {
          float dChar = length(vWorldPos.xz - uFires[i].xz) + (nMid - 0.5) * 13.0 + (nFine - 0.5) * 5.0;
          float charMask = 1.0 - smoothstep(14.0, 36.0, dChar);
          vec3 sootCol = mix(vec3(0.05, 0.04, 0.04), vec3(0.15, 0.10, 0.07), nFine);
          baseAlbedo = mix(baseAlbedo, sootCol, charMask * 0.92);
          float crackMask = (1.0 - smoothstep(3.5, 13.5, dChar)) * smoothstep(0.46, 0.74, nMid);
          baseAlbedo = mix(baseAlbedo, vec3(1.0, 0.38, 0.04), crackMask * 0.86);
        }
      }
    } else if (uMaterialType > 1.8 && uMaterialType < 2.1) {
      float isGlass = step(vColor.r * 1.35, vColor.b) * step(0.30, vColor.b);
      float seam = 0.0;
      if (isGlass > 0.5) {
        seam = max(seam, seamLine(vLocalPos.x, 0.0, 0.032));
        seam = max(seam, seamLine(vLocalPos.z, -2.55, 0.032));
        seam = max(seam, seamLine(abs(vLocalPos.x), 0.58, 0.030));
      } else {
        if (vLocalPos.y > 0.85 && abs(vLocalPos.x) > 1.05 && abs(vLocalPos.x) < 7.45) {
          seam = max(seam, seamLine(vLocalPos.z, 0.28, 0.022));
          seam = max(seam, seamLine(abs(vLocalPos.x), 3.60, 0.018));
          seam = max(seam, seamLine(abs(vLocalPos.x), 5.25, 0.018));
        }
        if (vLocalPos.y < 0.88 && abs(vLocalPos.x) < 1.05 && vLocalPos.z > -4.6 && vLocalPos.z < 5.6) {
          seam = max(seam, seamLine(vLocalPos.z, -3.55, 0.020));
          seam = max(seam, seamLine(vLocalPos.z, -1.60, 0.020));
          seam = max(seam, seamLine(vLocalPos.z, 0.35, 0.020));
          seam = max(seam, seamLine(vLocalPos.z, 2.35, 0.020));
          seam = max(seam, seamLine(vLocalPos.z, 4.15, 0.020));
        }
        if (vLocalPos.y < -0.48 && vLocalPos.z > -2.0 && vLocalPos.z < 1.0 && abs(vLocalPos.x) < 0.58) {
          seam = max(seam, seamLine(vLocalPos.x, 0.0, 0.022));
          seam = max(seam, seamLine(vLocalPos.z, -1.85, 0.022));
          seam = max(seam, seamLine(vLocalPos.z, 0.88, 0.022));
        }
        if (vLocalPos.y > 1.35 && vLocalPos.z > 5.0) {
          seam = max(seam, seamLine(vLocalPos.z, 6.26, 0.020));
          if (abs(vLocalPos.x) > 0.26) {
            seam = max(seam, seamLine(vLocalPos.z, 6.42, 0.020));
          }
        }
      }
      baseAlbedo *= mix(1.0, 0.30, seam * 0.88);
    } else if (uMaterialType > 3.5 && uMaterialType < 4.5) {
      float isBark = step(vColor.g * 1.15, vColor.r);
      if (isBark > 0.5) {
        float barkGrain = vnoise(vec2((vWorldPos.x + vWorldPos.z) * 3.8, vWorldPos.y * 0.55));
        baseAlbedo *= 0.72 + barkGrain * 0.52;
      } else {
        float leafMacro = fbm3(vWorldPos.xz * 0.55 + vec2(vWorldPos.y * 0.41, -vWorldPos.y * 0.33));
        float leafMicro = vnoise(vWorldPos.xz * 2.45 + vec2(-vWorldPos.y * 1.95, vWorldPos.y * 1.45));
        float leafBumpX = (leafMacro - 0.5) * 0.42 + (leafMicro - 0.5) * 0.28;
        float leafBumpZ = (leafMicro - 0.5) * 0.42 - (leafMacro - 0.5) * 0.24;
        n = normalize(n + vec3(leafBumpX, (leafMicro - 0.5) * 0.22, leafBumpZ));
        baseAlbedo *= 0.78 + leafMacro * 0.34 + leafMicro * 0.16;
      }
    } else if (uMaterialType > 4.5 && uMaterialType < 5.5) {
      if (vColor.r < 0.28 && vColor.b < 0.30 && n.y > 0.8 && abs(vWorldPos.x - 138.0) < 14.5 && vWorldPos.z > 34.0 && vWorldPos.z < 296.0) {
        float grit = vnoise(vWorldPos.xz * 2.4);
        baseAlbedo *= 0.84 + grit * 0.32;
        float skidBand = exp(-pow(abs(vWorldPos.x - 138.0) - 3.0, 2.0) * 0.42);
        float zTouch = smoothstep(25.0, 42.0, vWorldPos.z - 35.0) * (1.0 - smoothstep(55.0, 82.0, vWorldPos.z - 35.0));
        float zTouchFar = smoothstep(25.0, 42.0, 295.0 - vWorldPos.z) * (1.0 - smoothstep(55.0, 82.0, 295.0 - vWorldPos.z));
        float rubber = max(zTouch, zTouchFar) * skidBand * (0.45 + 0.55 * vnoise(vec2(vWorldPos.x * 1.5, vWorldPos.z * 0.15)));
        baseAlbedo = mix(baseAlbedo, vec3(0.06, 0.06, 0.07), rubber * 0.55);
      }
    }
    float diff = max(dot(n, sun), 0.0);
    if (uMaterialType > 3.5 && uMaterialType < 4.5) {
      diff = max((dot(n, sun) + 0.36) / 1.36, 0.0);
    }
    vec3 skyFill = vec3(0.42, 0.48, 0.56) * (0.70 + 0.32 * n.y);
    vec3 sunKey = vec3(1.06, 0.95, 0.82) * diff * 0.90;
    vec3 lit = baseAlbedo * (skyFill + sunKey);
    vec3 fireGlow = vec3(0.0);
    for (int i = 0; i < 4; i++) {
      if (uFires[i].w > 0.01) {
        vec3 toFire = uFires[i].xyz + vec3(0.0, 5.0, 0.0) - vWorldPos;
        float d = length(toFire);
        float radius = 64.0 + uFires[i].w * 28.0;
        if (d < radius) {
          float falloff = pow(1.0 - d / radius, 1.85);
          float nDotF = max(dot(n, normalize(toFire)), 0.16);
          fireGlow += vec3(1.0, 0.38, 0.05) * falloff * nDotF * (0.86 * uFires[i].w);
        }
      }
    }
    lit += mix(vec3(0.38), baseAlbedo, 0.62) * fireGlow * 1.32;
    if (uMaterialType > 0.5 && uMaterialType < 1.5) {
      vec3 halfVec = normalize(sun + viewDir);
      vec3 reflDir = reflect(-viewDir, n);
      float ndh = max(dot(n, halfVec), 0.0);
      float ndv = max(dot(n, viewDir), 0.0);
      float fresnel = 0.04 + 0.96 * pow(1.0 - ndv, 4.0);
      vec3 reflSky = mix(vec3(0.96, 0.72, 0.48), vec3(0.14, 0.36, 0.68), clamp(reflDir.y * 1.4, 0.0, 1.0));
      float mtnShade = smoothstep(0.14, 0.02, reflDir.y);
      reflSky = mix(reflSky, vec3(0.09, 0.14, 0.16), mtnShade * 0.45);
      lit = mix(lit, reflSky, clamp(fresnel * 0.74, 0.0, 0.78));
      float broadSpec = pow(ndh, 34.0) * 0.56;
      float glintSpec = pow(ndh, 210.0) * 2.35;
      lit += vec3(1.0, 0.85, 0.58) * broadSpec + vec3(1.0, 0.96, 0.84) * glintSpec;
    } else if (uMaterialType > 1.5 && uMaterialType < 2.5) {
      vec3 halfVec = normalize(sun + viewDir);
      float ndh = max(dot(n, halfVec), 0.0);
      float ndv = max(dot(n, viewDir), 0.0);
      float isGlass = step(vColor.r * 1.35, vColor.b) * step(0.30, vColor.b);
      float metalSpec = pow(ndh, 42.0) * 0.56;
      float glassSpec = pow(ndh, 96.0) * 1.32;
      float fres = pow(1.0 - ndv, 3.0);
      vec3 warmBounce = vec3(0.28, 0.24, 0.18) * max(-n.y, 0.0) * 0.24;
      float cg = isGlass * smoothstep(1.18, 0.74, vLocalPos.y) * smoothstep(-1.75, -2.95, vLocalPos.z);
      vec3 pl = mix(vec3(0.16, 0.92, 0.86), vec3(1.0, 0.70, 0.16), smoothstep(0.2, 0.6, abs(vLocalPos.x)));
      lit += mix(vec3(1.0, 0.94, 0.82) * metalSpec + vec3(0.45, 0.68, 0.95) * fres * 0.18, vec3(0.95, 0.98, 1.0) * (glassSpec + fres * 0.48) + pl * (0.34 + cg * 0.72), isGlass);
      lit += vec3(1.0, 0.86, 0.66) * pow(1.0 - ndv, 2.8) * 0.20 + warmBounce;
    } else if (uMaterialType > 2.5 && uMaterialType < 3.5) {
      lit = baseAlbedo * (0.76 + diff * 0.42);
    } else if (uMaterialType > 3.5 && uMaterialType < 4.5) {
      float isBark = step(vColor.g * 1.15, vColor.r);
      if (isBark < 0.5) {
        float ndv = max(dot(n, viewDir), 0.0);
        float sss = pow(max(dot(-sun, viewDir), 0.0), 3.0) * 0.26;
        float canopyRim = pow(1.0 - ndv, 2.4) * max(0.25, n.y) * 0.22;
        lit += vec3(0.54, 0.68, 0.24) * sss + vec3(0.58, 0.72, 0.30) * canopyRim;
      }
    }
    vec3 finalCol = mix(lit, baseAlbedo * 1.18, uUnlit);
    if (uMaterialType > 5.5) {
      float ringAng = atan(vLocalPos.y, vLocalPos.x + 1e-5);
      float seg = smoothstep(-0.18, 0.18, sin(ringAng * 12.0 + uTime * 2.0));
      float rim = pow(1.0 - abs(dot(n, viewDir)), 1.75);
      finalCol = baseAlbedo * (0.88 + 0.62 * rim + 0.26 * seg);
      outAlpha = uAlpha * (0.50 + 0.34 * rim + 0.16 * seg);
    }
    finalCol = finalCol / (vec3(1.0) + max(finalCol - vec3(0.84), vec3(0.0)) * 0.46);
    vec3 rayVec = vWorldPos - uCamPos;
    float dist = length(rayVec);
    vec3 rayDir = rayVec / max(dist, 0.001);
    float sunScatter = pow(max(dot(rayDir, sun), 0.0), 4.0);
    vec3 scatterFog = mix(uFogColor, vec3(1.0, 0.78, 0.52), sunScatter * 0.45);
    float heightAtten = exp(-max(vWorldPos.y, 0.0) * 0.0038);
    float fog = 1.0 - exp(-pow(max(dist * uFogDensity * (0.68 + 0.32 * heightAtten), 0.0001), 1.48));
    float fogAmt = clamp(fog, 0.0, 0.58);
    if (uMaterialType > 1.5 && uMaterialType < 3.5) fogAmt *= 0.22;
    if (uMaterialType > 5.5) fogAmt *= 0.35;
    gl_FragColor = vec4(mix(finalCol, scatterFog, fogAmt), outAlpha);
  }
`;
const SKY_VS = `
  attribute vec2 aQuad;
  varying vec2 vScreenPos;
  void main() {
    vScreenPos = aQuad;
    gl_Position = vec4(aQuad, 0.999, 1.0);
  }
`;
const SKY_FS = `
  precision mediump float;
  varying vec2 vScreenPos;
  uniform vec3 uCamFwd;
  uniform vec3 uCamRight;
  uniform vec3 uCamUp;
  uniform float uTanHalfFov;
  uniform float uAspect;
  uniform vec3 uSunDir;
  uniform vec3 uHorizonColor;
  uniform vec3 uZenithColor;
  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  float cloudFbm(vec2 p) {
    mat2 rm = mat2(0.80, -0.60, 0.60, 0.80);
    float v = vnoise(p) * 0.50;
    p = rm * p * 2.08 + vec2(3.7, 1.9);
    v += vnoise(p) * 0.26;
    p = rm * p * 2.12 - vec2(2.3, 4.1);
    v += vnoise(p) * 0.15;
    p = rm * p * 2.15 + vec2(1.4, -2.8);
    v += vnoise(p) * 0.09;
    return v;
  }
  void main() {
    vec3 rd = normalize(
      uCamFwd +
      vScreenPos.x * uAspect * uTanHalfFov * uCamRight +
      vScreenPos.y * uTanHalfFov * uCamUp
    );
    vec3 sun = normalize(uSunDir);
    float elev = clamp(rd.y, 0.0, 1.0);
    vec3 midSky = mix(uHorizonColor, uZenithColor, 0.46) + vec3(-0.03, 0.07, 0.18);
    vec3 col = mix(uHorizonColor, midSky, smoothstep(0.0, 0.21, elev));
    col = mix(col, uZenithColor, smoothstep(0.16, 0.72, elev));
    float sunAmt = max(dot(rd, sun), 0.0);
    col += vec3(1.0, 0.58, 0.22) * pow(sunAmt, 4.5) * 0.42;
    col += vec3(1.0, 0.82, 0.46) * pow(sunAmt, 34.0) * 0.68;
    float disc = smoothstep(0.9966, 0.9989, sunAmt);
    col = mix(col, vec3(1.0, 0.98, 0.90), disc);
    if (rd.y > 0.025) {
      vec2 cp = rd.xz / (rd.y + 0.15);
      vec2 warp = vec2(cloudFbm(cp * 0.85), cloudFbm(cp * 0.85 + vec2(5.2, 1.3)));
      float density = cloudFbm(cp * 1.45 + warp * 0.55);
      float band = smoothstep(0.025, 0.16, rd.y) * smoothstep(0.95, 0.30, rd.y);
      float cumulus = smoothstep(0.49, 0.68, density) * band;
      vec2 sunStep = sun.xz * 0.09;
      float densitySun = cloudFbm((cp + sunStep) * 1.45 + warp * 0.55);
      float selfShadow = clamp(0.55 + (density - densitySun) * 3.4, 0.0, 1.0);
      vec3 cloudShadow = mix(vec3(0.44, 0.48, 0.60), uHorizonColor * 0.68 + vec3(0.16, 0.14, 0.18), 0.45);
      vec3 cloudLit = mix(vec3(1.0, 0.94, 0.86), vec3(1.0, 0.80, 0.56), pow(sunAmt, 2.2) * 0.65);
      vec3 cloudCol = mix(cloudShadow, cloudLit, selfShadow);
      col = mix(col, cloudCol, cumulus * 0.82);
      float cirrus = smoothstep(0.62, 0.84, vnoise(cp * vec2(1.2, 4.4) + vec2(3.1, -1.8))) * smoothstep(0.14, 0.48, rd.y);
      col = mix(col, vec3(1.0, 0.95, 0.88), cirrus * 0.22);
    }
    col = col / (vec3(1.0) + max(col - vec3(0.86), vec3(0.0)) * 0.45);
    gl_FragColor = vec4(col, 1.0);
  }
`;
const SHADOW_VS = `
  attribute vec2 aQuad;
  uniform mat4 uProj;
  uniform mat4 uView;
  uniform mat4 uModel;
  varying vec2 vUv;
  void main() {
    vUv = aQuad;
    gl_Position = uProj * uView * uModel * vec4(aQuad.x, 0.0, aQuad.y, 1.0);
  }
`;
const SHADOW_FS = `
  precision mediump float;
  varying vec2 vUv;
  uniform float uAlpha;
  void main() {
    float d = length(vUv);
    if (d > 1.0) discard;
    float soft = smoothstep(1.0, 0.0, d);
    gl_FragColor = vec4(0.03, 0.05, 0.08, soft * soft * uAlpha);
  }
`;
const PARTICLE_VS = `
  attribute vec3 aPos;
  attribute vec2 aCorner;
  attribute vec4 aColor;
  attribute float aSize;
  uniform mat4 uProj;
  uniform mat4 uView;
  uniform vec3 uCamRight;
  uniform vec3 uCamUp;
  varying vec2 vUv;
  varying vec4 vColor;
  varying float vSeed;
  varying float vSize;
  void main() {
    vec3 wp = aPos + uCamRight * (aCorner.x * aSize) + uCamUp * (aCorner.y * aSize);
    vUv = aCorner;
    vColor = aColor;
    vSize = aSize;
    vSeed = fract(sin(aSize * 12.9898 + dot(aPos, vec3(0.07, 0.05, 0.09))) * 43.758) * 6.2831853;
    gl_Position = uProj * uView * vec4(wp, 1.0);
  }
`;
const PARTICLE_FS = `
  precision mediump float;
  varying vec2 vUv;
  varying vec4 vColor;
  varying float vSeed;
  varying float vSize;
  uniform float uPartMode;
  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  float fbm2(vec2 p) {
    return vnoise(p) * 0.65 + vnoise(p * 2.18 + vec2(9.2, 4.7)) * 0.35;
  }
  void main() {
    float c = cos(vSeed);
    float s = sin(vSeed);
    vec2 rotUv = vec2(vUv.x * c - vUv.y * s, vUv.x * s + vUv.y * c);
    if (uPartMode < 0.5) {
      float n = fbm2(rotUv * 2.3 + vec2(vSeed, -vSeed * 0.6));
      float d = length(vUv) - (n - 0.46) * 0.46;
      if (d > 1.0) discard;
      float edge = pow(smoothstep(1.0, 0.14, d), 1.45);
      float rimLight = clamp(vUv.x * 0.42 + vUv.y * 0.62 + (n - 0.45) * 0.72, 0.0, 1.0);
      vec3 puffCol = mix(vColor.rgb * 0.62, vColor.rgb * 1.45 + vec3(0.11, 0.07, 0.04), rimLight);
      gl_FragColor = vec4(puffCol, edge * vColor.a);
    } else if (uPartMode < 1.5) {
      if (vSize > 2.35 && vSize < 21.5) {
        vec2 fUv = vec2(vUv.x * (1.18 + max(vUv.y, 0.0) * 0.42), vUv.y * 0.82 - 0.16);
        float n = fbm2(fUv * 3.1 + vec2(vSeed * 1.3, -vUv.y * 2.1));
        float d = length(fUv) - (n - 0.48) * 0.42;
        if (d > 1.0) discard;
        float core = smoothstep(0.62, 0.0, d);
        float wisp = pow(smoothstep(1.0, 0.10, d), 1.55);
        vec3 col = mix(vColor.rgb, vec3(1.0, 0.94, 0.64), core * 0.38);
        gl_FragColor = vec4(col, wisp * vColor.a);
      } else if (vSize <= 2.35) {
        float d = length(vUv);
        if (d > 1.0) discard;
        float sparkCore = exp(-d * d * 11.0);
        float halo = pow(smoothstep(1.0, 0.0, d), 2.5) * 0.64;
        vec3 col = mix(vColor.rgb, vec3(1.0, 0.99, 0.90), sparkCore * 0.72);
        gl_FragColor = vec4(col, (sparkCore + halo) * vColor.a);
      } else {
        float d = length(vUv);
        if (d > 1.0) discard;
        float soft = exp(-d * d * 3.4);
        gl_FragColor = vec4(vColor.rgb, soft * vColor.a);
      }
    } else if (uPartMode < 2.5) {
      float wN = fbm2(rotUv * 3.4 + vec2(vSeed * 1.4, -vSeed * 0.8));
      float d = length(vUv) - (wN - 0.48) * 0.44;
      if (d > 1.0) discard;
      float speck = smoothstep(0.56, 0.92, vnoise(rotUv * 9.0 + vec2(vSeed)));
      float alpha = pow(smoothstep(1.0, 0.08, d), 1.55) * (0.64 + 0.48 * speck) * vColor.a;
      vec3 col = mix(vColor.rgb, vec3(0.98, 0.99, 1.0), speck * 0.42);
      gl_FragColor = vec4(col, alpha);
    } else {
      float d = length(vUv);
      if (d > 1.0) discard;
      float core = exp(-d * d * 9.5);
      float halo = pow(smoothstep(1.0, 0.0, d), 2.3) * 0.55;
      gl_FragColor = vec4(mix(vColor.rgb, vec3(1.0), core * 0.65), (core + halo) * vColor.a);
    }
  }
`;
const POST_VS = `
  attribute vec2 aQuad;
  varying vec2 vUv;
  void main() {
    vUv = aQuad * 0.5 + 0.5;
    gl_Position = vec4(aQuad, 0.0, 1.0);
  }
`;
const POST_FS = `
  precision mediump float;
  varying vec2 vUv;
  uniform sampler2D uTex;
  uniform vec2 uTexel;
  vec3 bloomTap(vec2 uv) {
    vec3 s = texture2D(uTex, uv).rgb;
    float lum = dot(s, vec3(0.299, 0.587, 0.114));
    return s * smoothstep(0.74, 1.02, lum);
  }
  void main() {
    vec3 raw = texture2D(uTex, vUv).rgb;
    vec2 off = uTexel * 2.8;
    vec3 bloom = (
      bloomTap(vUv + vec2(off.x, off.y)) +
      bloomTap(vUv + vec2(-off.x, off.y)) +
      bloomTap(vUv + vec2(off.x, -off.y)) +
      bloomTap(vUv + vec2(-off.x, -off.y))
    ) * 0.25;
    raw += bloom * vec3(1.04, 0.96, 0.86) * 0.24;
    vec3 x = raw * raw * 1.24;
    vec3 aces = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
    vec3 col = sqrt(clamp(aces * 1.12, 0.0, 1.0));
    col = mix(col, col * col * (3.0 - 2.0 * col), 0.16);
    float luma = dot(col, vec3(0.299, 0.587, 0.114));
    col = clamp(mix(vec3(luma), col, 1.08), 0.0, 1.0);
    col += vec3(-0.008, -0.002, 0.014) * (1.0 - luma) + vec3(0.015, 0.007, -0.007) * luma;
    vec2 d = vUv - 0.5;
    float vig = clamp(1.0 - dot(d, d) * 0.36, 0.76, 1.0);
    col = clamp(col * vig, 0.0, 1.0);
    gl_FragColor = vec4(col, 1.0);
  }
`;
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
function buildTerrainMesh(world) {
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
        const baseR = 0.09 + warmth * 0.10 + patch * 0.30;
        const baseG = 0.21 + warmth * 0.09 + patch * 0.45;
        const baseB = 0.08 + (1 - warmth) * 0.02 + patch * 0.16;
        r = Math.max(0.05, baseR - t * 0.01);
        g = Math.max(0.14, baseG - t * 0.05);
        b = Math.max(0.05, baseB - t * 0.01);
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
        r = r + (0.42 + patch * 0.18 - r) * rockMix;
        g = g + (0.36 + patch * 0.15 - g) * rockMix;
        b = b + (0.29 + patch * 0.12 - b) * rockMix;
      }
      for (const f of world.fires) {
        const df = Math.hypot(wx - f.x, wz - f.z);
        if (df < 36) {
          const charBlend = Math.min(1, (1 - df / 36) * 1.25);
          r = r + (0.09 - r) * charBlend;
          g = g + (0.07 - g) * charBlend;
          b = b + (0.06 - b) * charBlend;
          if (df < 14 && !f.extinguished) {
            const emberBlend = Math.pow(1 - df / 14, 0.65);
            r = r + (0.96 - r) * emberBlend;
            g = g + (0.35 - g) * emberBlend;
            b = b + (0.05 - b) * emberBlend;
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
function buildForestMeshes(world) {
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
  const latSegs = 7;
  const lonSegs = 12;
  const sphereVerts = 1 + (latSegs - 1) * lonSegs + 1;
  const sphereDirs = [];
  sphereDirs.push([0, -1, 0]);
  for (let iv = 1; iv < latSegs; iv++) {
    const phi = -Math.PI * 0.5 + (iv / latSegs) * Math.PI;
    const cp = Math.cos(phi);
    const sp = Math.sin(phi);
    for (let iu = 0; iu < lonSegs; iu++) {
      const th = (iu / lonSegs) * Math.PI * 2;
      sphereDirs.push([cp * Math.cos(th), sp, cp * Math.sin(th)]);
    }
  }
  sphereDirs.push([0, 1, 0]);
  const sphereTris = [];
  for (let iu = 0; iu < lonSegs; iu++) {
    const iuNext = (iu + 1) % lonSegs;
    sphereTris.push([0, 1 + iu, 1 + iuNext]);
  }
  for (let iv = 1; iv < latSegs - 1; iv++) {
    const row0 = 1 + (iv - 1) * lonSegs;
    const row1 = 1 + iv * lonSegs;
    for (let iu = 0; iu < lonSegs; iu++) {
      const iuNext = (iu + 1) % lonSegs;
      const ia = row0 + iu;
      const ib = row1 + iu;
      const ic = row1 + iuNext;
      const id = row0 + iuNext;
      sphereTris.push([ia, ib, ic], [ia, ic, id]);
    }
  }
  const topPole = sphereVerts - 1;
  const topRow = 1 + (latSegs - 2) * lonSegs;
  for (let iu = 0; iu < lonSegs; iu++) {
    const iuNext = (iu + 1) % lonSegs;
    sphereTris.push([topRow + iu, topPole, topRow + iuNext]);
  }
  const addDisplacedSphere = (cx, cy, cz, rx, ry, rz, seedVal, baseCol, crownCol) => {
    const baseIdx = vertCount;
    const localPos = new Array(sphereVerts);
    const accN = new Array(sphereVerts);
    for (let k = 0; k < sphereVerts; k++) {
      const dir = sphereDirs[k];
      const bump =
        1.0 +
        0.13 * Math.sin(dir[0] * 4.5 + seedVal) * Math.cos(dir[1] * 3.8 - seedVal * 0.7) +
        0.08 * Math.sin(dir[2] * 5.6 + dir[1] * 4.2 + seedVal * 1.3) +
        0.05 * Math.cos((dir[0] - dir[2]) * 7.4 + seedVal * 2.1);
      const px = cx + dir[0] * rx * bump;
      const py = cy + dir[1] * ry * bump;
      const pz = cz + dir[2] * rz * bump;
      localPos[k] = [px, py, pz];
      accN[k] = [0, 0, 0];
      positions.push(px, py, pz);
      const tY = 0.5 + 0.5 * dir[1];
      const ao = 0.76 + 0.30 * tY;
      const r = (baseCol[0] + (crownCol[0] - baseCol[0]) * tY) * ao;
      const g = (baseCol[1] + (crownCol[1] - baseCol[1]) * tY) * ao;
      const b = (baseCol[2] + (crownCol[2] - baseCol[2]) * tY) * ao;
      colors.push(r, g, b);
    }
    for (const [t0, t1, t2] of sphereTris) {
      const a = localPos[t0];
      const b = localPos[t1];
      const c = localPos[t2];
      const ux = b[0] - a[0];
      const uy = b[1] - a[1];
      const uz = b[2] - a[2];
      const vx = c[0] - a[0];
      const vy = c[1] - a[1];
      const vz = c[2] - a[2];
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const vzTerm = ux * vy - uy * vx;
      accN[t0][0] += nx;
      accN[t0][1] += ny;
      accN[t0][2] += vzTerm;
      accN[t1][0] += nx;
      accN[t1][1] += ny;
      accN[t1][2] += vzTerm;
      accN[t2][0] += nx;
      accN[t2][1] += ny;
      accN[t2][2] += vzTerm;
      indices.push(baseIdx + t0, baseIdx + t1, baseIdx + t2);
    }
    for (let k = 0; k < sphereVerts; k++) {
      const n = accN[k];
      const nl = Math.hypot(n[0], n[1], n[2]) || 1;
      normals.push(n[0] / nl, n[1] / nl, n[2] / nl);
    }
    vertCount += sphereVerts;
  };
  for (let ti = 0; ti < world.trees.length; ti++) {
    const tree = world.trees[ti];
    const s = tree.scale;
    const tx = tree.x;
    const ty = tree.y;
    const tz = tree.z;
    const c = tree.tint;
    const rot = tree.rot || 0;
    const cr = Math.cos(rot);
    const sr = Math.sin(rot);
    const variant = tree.variant || 0;
    let puffs;
    let baseCol;
    let crownCol;
    let trunkH;
    if (variant === 0) {
      trunkH = 3.1 * s;
      baseCol = [0.045 * c, 0.175 * c, 0.088 * c];
      crownCol = [0.095 * c, 0.275 * c, 0.125 * c];
      puffs = [
        { ox: -0.70 * s, oy: 3.6 * s, oz: 0.45 * s, rx: 2.65 * s, ry: 2.15 * s, rz: 2.65 * s },
        { ox: 0.80 * s, oy: 3.9 * s, oz: -0.45 * s, rx: 2.55 * s, ry: 2.10 * s, rz: 2.55 * s },
        { ox: 0.15 * s, oy: 5.5 * s, oz: 0.25 * s, rx: 2.25 * s, ry: 2.15 * s, rz: 2.25 * s },
        { ox: -0.15 * s, oy: 7.4 * s, oz: -0.10 * s, rx: 1.55 * s, ry: 1.95 * s, rz: 1.55 * s },
      ];
    } else if (variant === 2) {
      trunkH = 2.9 * s;
      baseCol = [0.115 * c, 0.245 * c, 0.082 * c];
      crownCol = [0.225 * c, 0.365 * c, 0.125 * c];
      puffs = [
        { ox: -1.15 * s, oy: 4.0 * s, oz: 0.50 * s, rx: 2.55 * s, ry: 2.10 * s, rz: 2.55 * s },
        { ox: 1.15 * s, oy: 4.2 * s, oz: -0.40 * s, rx: 2.45 * s, ry: 2.05 * s, rz: 2.45 * s },
        { ox: 0.05 * s, oy: 4.4 * s, oz: -1.00 * s, rx: 2.25 * s, ry: 2.00 * s, rz: 2.25 * s },
        { ox: -0.10 * s, oy: 5.9 * s, oz: 0.15 * s, rx: 2.50 * s, ry: 2.20 * s, rz: 2.50 * s },
      ];
    } else if (ti % 2 === 0) {
      trunkH = 2.8 * s;
      baseCol = [0.068 * c, 0.215 * c, 0.082 * c];
      crownCol = [0.135 * c, 0.325 * c, 0.115 * c];
      puffs = [
        { ox: -0.65 * s, oy: 3.9 * s, oz: 0.35 * s, rx: 2.65 * s, ry: 2.15 * s, rz: 2.65 * s },
        { ox: 0.75 * s, oy: 4.1 * s, oz: -0.40 * s, rx: 2.45 * s, ry: 2.05 * s, rz: 2.45 * s },
        { ox: 0.10 * s, oy: 5.7 * s, oz: 0.05 * s, rx: 2.25 * s, ry: 2.15 * s, rz: 2.25 * s },
      ];
    } else {
      trunkH = 3.0 * s;
      baseCol = [0.058 * c, 0.205 * c, 0.084 * c];
      crownCol = [0.125 * c, 0.315 * c, 0.120 * c];
      puffs = [
        { ox: -0.95 * s, oy: 4.0 * s, oz: 0.40 * s, rx: 2.50 * s, ry: 2.10 * s, rz: 2.50 * s },
        { ox: 0.95 * s, oy: 4.3 * s, oz: -0.45 * s, rx: 2.35 * s, ry: 2.05 * s, rz: 2.35 * s },
        { ox: 0.0, oy: 5.8 * s, oz: 0.10 * s, rx: 2.25 * s, ry: 2.20 * s, rz: 2.25 * s },
      ];
    }
    const neededVerts = trunkSegs * 2 + puffs.length * sphereVerts;
    if (vertCount + neededVerts > MAX_CHUNK_VERTS) {
      flushChunk();
    }
    if (tree.charred) {
      const mixScorch = 0.78;
      baseCol = [
        baseCol[0] + (0.19 - baseCol[0]) * mixScorch,
        baseCol[1] + (0.12 - baseCol[1]) * mixScorch,
        baseCol[2] + (0.08 - baseCol[2]) * mixScorch,
      ];
      crownCol = [
        crownCol[0] + (0.24 - crownCol[0]) * mixScorch,
        crownCol[1] + (0.15 - crownCol[1]) * mixScorch,
        crownCol[2] + (0.09 - crownCol[2]) * mixScorch,
      ];
    }
    const rTrunkBot = 0.54 * s;
    const rTrunkTop = 0.38 * s;
    const trunkBaseCol = [0.20 * c, 0.13 * c, 0.07 * c];
    const trunkTopCol = [0.28 * c, 0.18 * c, 0.11 * c];
    const tBaseIdx = vertCount;
    for (let ring = 0; ring < 2; ring++) {
      const py = ring === 0 ? ty - 0.6 : ty + trunkH;
      const rad = ring === 0 ? rTrunkBot : rTrunkTop;
      const tcol = ring === 0 ? trunkBaseCol : trunkTopCol;
      for (let i = 0; i < trunkSegs; i++) {
        const th = (i / trunkSegs) * Math.PI * 2 + rot;
        const cz = Math.cos(th);
        const sx = Math.sin(th);
        positions.push(tx + sx * rad, py, tz + cz * rad);
        normals.push(sx, 0.05, cz);
        colors.push(tcol[0], tcol[1], tcol[2]);
      }
    }
    for (let i = 0; i < trunkSegs; i++) {
      const iNext = (i + 1) % trunkSegs;
      const ia = tBaseIdx + i;
      const ib = tBaseIdx + iNext;
      const ic = tBaseIdx + trunkSegs + iNext;
      const id = tBaseIdx + trunkSegs + i;
      indices.push(ia, ib, ic, ia, ic, id);
    }
    vertCount += trunkSegs * 2;
    for (let pi = 0; pi < puffs.length; pi++) {
      const pf = puffs[pi];
      const wx = tx + pf.ox * cr - pf.oz * sr;
      const wz = tz + pf.ox * sr + pf.oz * cr;
      addDisplacedSphere(wx, ty + pf.oy, wz, pf.rx, pf.ry, pf.rz, rot * 2.1 + pi * 1.9 + ti * 0.17, baseCol, crownCol);
    }
  }
  flushChunk();
  return chunks;
}
function buildLakeMesh(world) {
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
    const tz = gz / (NZ - 1);
    const wz = zMin + (zMax - zMin) * tz;
    for (let gx = 0; gx < NX; gx++) {
      const tx = gx / (NX - 1);
      const wx = xMin + (xMax - xMin) * tx;
      const h = world.getTerrainHeight(wx, wz);
      const depth = WATER_Y - h;
      let r;
      let g;
      let b;
      if (depth <= 0.45) {
        const t = Math.max(0, depth) / 0.45;
        r = 0.84 + (0.06 - 0.84) * t;
        g = 0.92 + (0.44 - 0.92) * t;
        b = 0.94 + (0.56 - 0.94) * t;
      } else if (depth < 4.5) {
        const t = (depth - 0.45) / 4.05;
        r = 0.06 + (0.02 - 0.06) * t;
        g = 0.44 + (0.16 - 0.44) * t;
        b = 0.56 + (0.34 - 0.56) * t;
      } else {
        r = 0.02;
        g = 0.16;
        b = 0.34;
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
function buildRunwayMesh() {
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
  pushQuad(
    [rx0, ry, RUNWAY.zEnd],
    [rx1, ry, RUNWAY.zEnd],
    [rx1, ry, RUNWAY.zStart],
    [rx0, ry, RUNWAY.zStart],
    [0.16, 0.18, 0.22]
  );
  const ly = ry + 0.08;
  for (let z = RUNWAY.zStart + 22; z < RUNWAY.zEnd - 22; z += 24) {
    pushQuad(
      [RUNWAY.x - 0.7, ly, z + 11],
      [RUNWAY.x + 0.7, ly, z + 11],
      [RUNWAY.x + 0.7, ly, z],
      [RUNWAY.x - 0.7, ly, z],
      [0.96, 0.97, 0.99]
    );
  }
  for (const zThresh of [RUNWAY.zStart + 8, RUNWAY.zEnd - 16]) {
    for (let k = -3; k <= 3; k++) {
      if (k === 0) continue;
      const sx = RUNWAY.x + k * 3.1;
      pushQuad(
        [sx - 0.95, ly, zThresh + 9],
        [sx + 0.95, ly, zThresh + 9],
        [sx + 0.95, ly, zThresh],
        [sx - 0.95, ly, zThresh],
        [0.96, 0.97, 0.99]
      );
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
    const c0 = Math.cos(a0);
    const s0 = Math.sin(a0);
    const c1 = Math.cos(a1);
    const s1 = Math.sin(a1);
    const p00 = [hx + c0 * archR, archY + s0 * 3.2, hz0];
    const p01 = [hx + c1 * archR, archY + s1 * 3.2, hz0];
    const p11 = [hx + c1 * archR, archY + s1 * 3.2, hz1];
    const p10 = [hx + c0 * archR, archY + s0 * 3.2, hz1];
    const n0 = [c0, s0 * 2.6, 0];
    const n1 = [c1, s1 * 2.6, 0];
    const nl0 = Math.hypot(n0[0], n0[1]) || 1;
    const nl1 = Math.hypot(n1[0], n1[1]) || 1;
    const u0 = [n0[0] / nl0, n0[1] / nl0, 0];
    const u1 = [n1[0] / nl1, n1[1] / nl1, 0];
    for (const [pt, nm] of [
      [p00, u0],
      [p01, u1],
      [p11, u1],
      [p00, u0],
      [p11, u1],
      [p10, u0],
    ]) {
      positions.push(pt[0], pt[1], pt[2]);
      normals.push(nm[0], nm[1], nm[2]);
      colors.push(roofCol[0], roofCol[1], roofCol[2]);
    }
    for (const [ga, gb, gc, nz] of [
      [[hx, archY, hz0], p01, p00, -1],
      [[hx, archY, hz1], p10, p11, 1],
    ]) {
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
function buildRunwayLightsData(world) {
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
    for (const sx of [rx0 - 0.9, rx1 + 0.9]) {
      addBeacon(sx, RUNWAY.y, z, AMBER, 2.3);
    }
  }
  for (const zT of [RUNWAY.zStart + 2, RUNWAY.zEnd - 2]) {
    for (let k = -3; k <= 3; k++) {
      addBeacon(RUNWAY.x + k * 3.8, RUNWAY.y, zT, GREEN, 2.4);
    }
  }
  for (let bar = 0; bar < 5; bar++) {
    const lz = RUNWAY.zEnd + 15 + bar * 20;
    for (let k = -1; k <= 1; k++) {
      const lx = RUNWAY.x + k * 4.5;
      const ly = Math.max(RUNWAY.y - 0.1, world.getTerrainHeight(lx, lz));
      addBeacon(lx, ly, lz, k === 0 ? GREEN : WHITE, 2.5);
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
function buildRingMesh(radius = 21, tube = 0.58, color = [1.0, 0.72, 0.12]) {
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
function createStaticMesh(gl, data) {
  const posBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
  gl.bufferData(gl.ARRAY_BUFFER, data.positions, gl.STATIC_DRAW);
  const normBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
  gl.bufferData(gl.ARRAY_BUFFER, data.normals, gl.STATIC_DRAW);
  const colBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, colBuf);
  gl.bufferData(gl.ARRAY_BUFFER, data.colors, gl.STATIC_DRAW);
  let idxBuf = null;
  let indexCount = 0;
  if (data.indices) {
    idxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.indices, gl.STATIC_DRAW);
    indexCount = data.indices.length;
  }
  return {
    posBuf,
    normBuf,
    colBuf,
    idxBuf,
    indexCount,
    vertexCount: data.vertexCount || 0,
  };
}
const DEFAULT_LIGHTING = {
  sunDir: [0.55, 0.42, -0.72],
  fogColor: [0.76, 0.72, 0.66],
  fogDensity: 0.00030,
  horizonColor: [0.95, 0.72, 0.48],
  zenithColor: [0.08, 0.24, 0.58],
};
export function createRenderer(canvas) {
  const gl =
    canvas.getContext('webgl', { antialias: true, preserveDrawingBuffer: true }) ||
    canvas.getContext('experimental-webgl', { antialias: true, preserveDrawingBuffer: true });
  if (!gl) {
    throw new Error('WebGL context could not be initialized.');
  }
  const solidProg = createProgram(gl, SOLID_VS, SOLID_FS);
  const skyProg = createProgram(gl, SKY_VS, SKY_FS);
  const shadowProg = createProgram(gl, SHADOW_VS, SHADOW_FS);
  const particleProg = createProgram(gl, PARTICLE_VS, PARTICLE_FS);
  const postProg = createProgram(gl, POST_VS, POST_FS);
  const quadBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const partPosBuf = gl.createBuffer();
  const partCornerBuf = gl.createBuffer();
  const partColorBuf = gl.createBuffer();
  const partSizeBuf = gl.createBuffer();
  const aircraftData = buildAircraftMeshData();
  const aircraftBodyMesh = createStaticMesh(gl, aircraftData.body);
  const aircraftPropMesh = createStaticMesh(gl, aircraftData.prop);
  const aircraftPropDiscMesh = createStaticMesh(gl, aircraftData.propDisc);
  const runwayMesh = createStaticMesh(gl, buildRunwayMesh());
  const fireRingMesh = createStaticMesh(gl, buildRingMesh(15.5, 0.58, [1.0, 0.72, 0.10]));
  const runwayRingMesh = createStaticMesh(gl, buildRingMesh(14.5, 0.56, [0.16, 0.95, 0.56]));
  let terrainMesh = null;
  let forestMeshes = [];
  let lakeMesh = null;
  let runwayLightsMesh = null;
  let runwayLightHalos = [];
  let papiLights = [];
  let cameraOverride = null;
  let postFbo = null;
  let postTex = null;
  let postDepth = null;
  let postW = 0;
  let postH = 0;
  let sceneLight = {
    sunDir: [...DEFAULT_LIGHTING.sunDir],
    fogColor: [...DEFAULT_LIGHTING.fogColor],
    fogDensity: DEFAULT_LIGHTING.fogDensity,
    horizonColor: [...DEFAULT_LIGHTING.horizonColor],
    zenithColor: [...DEFAULT_LIGHTING.zenithColor],
  };
  const camState = {
    x: -45,
    y: 40,
    z: 290,
    yaw: 0,
    pitch: 0,
    initialized: false,
  };
  let ambientParticles = [];
  let particleRng = createRng(9911);
  function ensurePostTarget(width, height) {
    if (postFbo && postW === width && postH === height) return;
    if (postFbo) gl.deleteFramebuffer(postFbo);
    if (postTex) gl.deleteTexture(postTex);
    if (postDepth) gl.deleteRenderbuffer(postDepth);
    postW = width;
    postH = height;
    postTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, postTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    postDepth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, postDepth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, width, height);
    postFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, postFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, postTex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, postDepth);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  function setSceneLighting(cfg) {
    if (!cfg) {
      sceneLight = {
        sunDir: [...DEFAULT_LIGHTING.sunDir],
        fogColor: [...DEFAULT_LIGHTING.fogColor],
        fogDensity: DEFAULT_LIGHTING.fogDensity,
        horizonColor: [...DEFAULT_LIGHTING.horizonColor],
        zenithColor: [...DEFAULT_LIGHTING.zenithColor],
      };
      return;
    }
    sceneLight = {
      sunDir: cfg.sunDir ? [...cfg.sunDir] : [...DEFAULT_LIGHTING.sunDir],
      fogColor: cfg.fogColor ? [...cfg.fogColor] : [...DEFAULT_LIGHTING.fogColor],
      fogDensity: cfg.fogDensity ?? DEFAULT_LIGHTING.fogDensity,
      horizonColor: cfg.horizonColor ? [...cfg.horizonColor] : [...DEFAULT_LIGHTING.horizonColor],
      zenithColor: cfg.zenithColor ? [...cfg.zenithColor] : [...DEFAULT_LIGHTING.zenithColor],
    };
  }
  function setCameraOverride(cfg) {
    cameraOverride = cfg ? { ...cfg } : null;
  }
  function rebuildWorldMeshes(world) {
    terrainMesh = createStaticMesh(gl, buildTerrainMesh(world));
    forestMeshes = buildForestMeshes(world).map((chunk) => createStaticMesh(gl, chunk));
    lakeMesh = createStaticMesh(gl, buildLakeMesh(world));
    const lightsData = buildRunwayLightsData(world);
    runwayLightsMesh = createStaticMesh(gl, lightsData.meshData);
    runwayLightHalos = lightsData.halos;
    papiLights = lightsData.papiLights;
    ambientParticles = [];
    particleRng = createRng(world.seed + 555);
    camState.initialized = false;
  }
  function clearParticles() {
    ambientParticles = [];
  }
  function stepParticles(world, dt) {
    for (const f of world.fires) {
      if (f.extinguished) continue;
      f.flameCooldown -= dt;
      f.smokeCooldown -= dt;
      if (f.flameCooldown <= 0) {
        f.flameCooldown = 0.025;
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
        if (particleRng.next() > 0.30) {
          ambientParticles.push({
            kind: 'ember',
            x: f.x + particleRng.range(-spread * 0.9, spread * 0.9),
            y: f.y + particleRng.range(3.0, 8.0),
            z: f.z + particleRng.range(-spread * 0.9, spread * 0.9),
            vx: particleRng.range(2.0, 12.0),
            vy: particleRng.range(22, 38) * sRoot,
            vz: particleRng.range(-6.0, 6.0),
            size: particleRng.range(0.8, 1.6),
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
          vx: particleRng.range(6.5, 13.0),
          vy: particleRng.range(20, 32),
          vz: particleRng.range(-3.0, 3.5),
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
    ambientParticles = next.slice(-1800);
  }
  function drawSolidMesh(
    mesh,
    proj,
    view,
    model,
    camPos,
    fireUniformVec,
    elapsed,
    unlit = 0,
    materialType = 0,
    alpha = 1.0
  ) {
    gl.useProgram(solidProg);
    const locPos = gl.getAttribLocation(solidProg, 'aPos');
    const locNorm = gl.getAttribLocation(solidProg, 'aNormal');
    const locCol = gl.getAttribLocation(solidProg, 'aColor');
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.posBuf);
    gl.enableVertexAttribArray(locPos);
    gl.vertexAttribPointer(locPos, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.normBuf);
    gl.enableVertexAttribArray(locNorm);
    gl.vertexAttribPointer(locNorm, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.colBuf);
    gl.enableVertexAttribArray(locCol);
    gl.vertexAttribPointer(locCol, 3, gl.FLOAT, false, 0, 0);
    gl.uniformMatrix4fv(gl.getUniformLocation(solidProg, 'uProj'), false, proj);
    gl.uniformMatrix4fv(gl.getUniformLocation(solidProg, 'uView'), false, view);
    gl.uniformMatrix4fv(gl.getUniformLocation(solidProg, 'uModel'), false, model);
    gl.uniform3f(
      gl.getUniformLocation(solidProg, 'uSunDir'),
      sceneLight.sunDir[0],
      sceneLight.sunDir[1],
      sceneLight.sunDir[2]
    );
    gl.uniform3f(gl.getUniformLocation(solidProg, 'uCamPos'), camPos[0], camPos[1], camPos[2]);
    gl.uniform3f(
      gl.getUniformLocation(solidProg, 'uFogColor'),
      sceneLight.fogColor[0],
      sceneLight.fogColor[1],
      sceneLight.fogColor[2]
    );
    gl.uniform1f(gl.getUniformLocation(solidProg, 'uFogDensity'), sceneLight.fogDensity);
    gl.uniform1f(gl.getUniformLocation(solidProg, 'uUnlit'), unlit);
    gl.uniform1f(gl.getUniformLocation(solidProg, 'uMaterialType'), materialType);
    gl.uniform1f(gl.getUniformLocation(solidProg, 'uAlpha'), alpha);
    gl.uniform1f(gl.getUniformLocation(solidProg, 'uTime'), elapsed);
    gl.uniform4fv(gl.getUniformLocation(solidProg, 'uFires'), fireUniformVec);
    if (mesh.idxBuf) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.idxBuf);
      gl.drawElements(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_SHORT, 0);
    } else {
      gl.drawArrays(gl.TRIANGLES, 0, mesh.vertexCount);
    }
    gl.disableVertexAttribArray(locPos);
    gl.disableVertexAttribArray(locNorm);
    gl.disableVertexAttribArray(locCol);
  }
  function drawParticles(list, proj, view, camRight, camUp, additive = false, partMode = 0) {
    if (list.length === 0) return;
    const pos = [];
    const corners = [];
    const cols = [];
    const sizes = [];
    const quad = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, -1],
      [1, 1],
      [-1, 1],
    ];
    for (const p of list) {
      for (const c of quad) {
        pos.push(p.x, p.y, p.z);
        corners.push(c[0], c[1]);
        cols.push(p.r, p.g, p.b, p.a);
        sizes.push(p.size);
      }
    }
    gl.useProgram(particleProg);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    const locPos = gl.getAttribLocation(particleProg, 'aPos');
    const locCor = gl.getAttribLocation(particleProg, 'aCorner');
    const locCol = gl.getAttribLocation(particleProg, 'aColor');
    const locSiz = gl.getAttribLocation(particleProg, 'aSize');
    gl.bindBuffer(gl.ARRAY_BUFFER, partPosBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pos), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(locPos);
    gl.vertexAttribPointer(locPos, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, partCornerBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(corners), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(locCor);
    gl.vertexAttribPointer(locCor, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, partColorBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(cols), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(locCol);
    gl.vertexAttribPointer(locCol, 4, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, partSizeBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(sizes), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(locSiz);
    gl.vertexAttribPointer(locSiz, 1, gl.FLOAT, false, 0, 0);
    gl.uniformMatrix4fv(gl.getUniformLocation(particleProg, 'uProj'), false, proj);
    gl.uniformMatrix4fv(gl.getUniformLocation(particleProg, 'uView'), false, view);
    gl.uniform3f(gl.getUniformLocation(particleProg, 'uCamRight'), camRight[0], camRight[1], camRight[2]);
    gl.uniform3f(gl.getUniformLocation(particleProg, 'uCamUp'), camUp[0], camUp[1], camUp[2]);
    gl.uniform1f(gl.getUniformLocation(particleProg, 'uPartMode'), partMode);
    gl.drawArrays(gl.TRIANGLES, 0, list.length * 6);
    gl.disableVertexAttribArray(locPos);
    gl.disableVertexAttribArray(locCor);
    gl.disableVertexAttribArray(locCol);
    gl.disableVertexAttribArray(locSiz);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
  function render(world, aircraft, elapsed, snapCamera = false) {
    const width = canvas.width;
    const height = canvas.height;
    ensurePostTarget(width, height);
    if (!camState.initialized || snapCamera) {
      camState.yaw = aircraft.yaw;
      camState.pitch = aircraft.pitch * 0.45;
      camState.initialized = true;
    } else {
      let yawDiff = aircraft.yaw - camState.yaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      camState.yaw += yawDiff * 0.14;
      camState.pitch += (aircraft.pitch * 0.45 - camState.pitch) * 0.12;
    }
    const camDist = cameraOverride?.dist ?? 21.0, camFwdX = Math.sin(camState.yaw), camFwdZ = -Math.cos(camState.yaw);
    const lat = cameraOverride?.lateral ?? 0, camX = aircraft.x - camFwdX * camDist + Math.cos(camState.yaw) * lat;
    const camZ = aircraft.z - camFwdZ * camDist + Math.sin(camState.yaw) * lat;
    let camY = Math.max(aircraft.y + (cameraOverride?.height ?? 4.8) - Math.sin(camState.pitch) * 3.0, world.getTerrainHeight(camX, camZ) + 1.8);
    const fwd = getForwardVector(aircraft), la = cameraOverride?.lookAhead ?? 46;
    const target = [aircraft.x + fwd.x * la, aircraft.y + fwd.y * (cameraOverride?.lookYScale ?? 28) + (cameraOverride?.lookYOffset ?? -2.2), aircraft.z + fwd.z * la];
    const camPos = [camX, camY, camZ], fovRad = ((cameraOverride?.fovDeg ?? 54) * Math.PI) / 180, aspect = width / Math.max(1, height);
    const proj = mat4Perspective(fovRad, aspect, 0.8, 2200), view = mat4LookAt(camPos, target, [0, 1, 0]), identity = mat4Identity();
    const camRight = [view[0], view[4], view[8]], camUp = [view[1], view[5], view[9]], camFwdVec = [-view[2], -view[6], -view[10]];
    const nearFires = world.fires.filter((f) => !f.extinguished).sort((a, b) => (a.x - aircraft.x) ** 2 + (a.z - aircraft.z) ** 2 - ((b.x - aircraft.x) ** 2 + (b.z - aircraft.z) ** 2));
    const fireUniformVec = new Float32Array(16);
    for (let i = 0; i < 4 && i < nearFires.length; i++) {
      const f = nearFires[i];
      fireUniformVec[i * 4] = f.x; fireUniformVec[i * 4 + 1] = f.y; fireUniformVec[i * 4 + 2] = f.z; fireUniformVec[i * 4 + 3] = f.intensity;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, postFbo);
    gl.viewport(0, 0, width, height);
    gl.clearColor(sceneLight.fogColor[0], sceneLight.fogColor[1], sceneLight.fogColor[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(skyProg);
    const locSky = gl.getAttribLocation(skyProg, 'aQuad');
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.enableVertexAttribArray(locSky);
    gl.vertexAttribPointer(locSky, 2, gl.FLOAT, false, 0, 0);
    gl.uniform3f(gl.getUniformLocation(skyProg, 'uCamFwd'), camFwdVec[0], camFwdVec[1], camFwdVec[2]);
    gl.uniform3f(gl.getUniformLocation(skyProg, 'uCamRight'), camRight[0], camRight[1], camRight[2]);
    gl.uniform3f(gl.getUniformLocation(skyProg, 'uCamUp'), camUp[0], camUp[1], camUp[2]);
    gl.uniform1f(gl.getUniformLocation(skyProg, 'uTanHalfFov'), Math.tan(fovRad * 0.5));
    gl.uniform1f(gl.getUniformLocation(skyProg, 'uAspect'), aspect);
    gl.uniform3f(
      gl.getUniformLocation(skyProg, 'uSunDir'),
      sceneLight.sunDir[0],
      sceneLight.sunDir[1],
      sceneLight.sunDir[2]
    );
    gl.uniform3f(
      gl.getUniformLocation(skyProg, 'uHorizonColor'),
      sceneLight.horizonColor[0],
      sceneLight.horizonColor[1],
      sceneLight.horizonColor[2]
    );
    gl.uniform3f(
      gl.getUniformLocation(skyProg, 'uZenithColor'),
      sceneLight.zenithColor[0],
      sceneLight.zenithColor[1],
      sceneLight.zenithColor[2]
    );
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disableVertexAttribArray(locSky);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    if (terrainMesh) {
      drawSolidMesh(terrainMesh, proj, view, identity, camPos, fireUniformVec, elapsed, 0, 0, 1.0);
    }
    if (lakeMesh) {
      drawSolidMesh(lakeMesh, proj, view, identity, camPos, fireUniformVec, elapsed, 0, 1, 1.0);
    }
    drawSolidMesh(runwayMesh, proj, view, identity, camPos, fireUniformVec, elapsed, 0, 5, 1.0);
    for (const chunk of forestMeshes) {
      drawSolidMesh(chunk, proj, view, identity, camPos, fireUniformVec, elapsed, 0, 4, 1.0);
    }
    if (runwayLightsMesh) {
      drawSolidMesh(runwayLightsMesh, proj, view, identity, camPos, fireUniformVec, elapsed, 0.95, 5, 1.0);
    }
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    const activeCount = countActiveFires(world);
    if (activeCount > 0) {
      const nearest = getNearestActiveFire(world, aircraft.x, aircraft.z);
      for (const f of world.fires) {
        if (f.extinguished) continue;
        const bob = Math.sin(elapsed * 2.4 + f.id) * 1.1;
        const angleToPlane = Math.atan2(aircraft.x - f.x, aircraft.z - f.z);
        const model = mat4Multiply(
          mat4Translate(f.x, f.ringY + bob, f.z),
          mat4RotateY(angleToPlane)
        );
        const unlit = f === nearest ? 0.85 : 0.45;
        drawSolidMesh(fireRingMesh, proj, view, model, camPos, fireUniformVec, elapsed, unlit, 6, 0.88);
      }
    } else {
      const approachModel = mat4Translate(RUNWAY.x, RUNWAY.y + 18, RUNWAY.zEnd + 16);
      drawSolidMesh(runwayRingMesh, proj, view, approachModel, camPos, fireUniformVec, elapsed, 0.85, 6, 0.88);
    }
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE);
    const airModel = mat4Multiply(
      mat4Translate(aircraft.x, aircraft.y, aircraft.z),
      mat4Multiply(
        mat4RotateY(-aircraft.yaw),
        mat4Multiply(mat4RotateX(aircraft.pitch), mat4RotateZ(-aircraft.roll))
      )
    );
    drawSolidMesh(aircraftBodyMesh, proj, view, airModel, camPos, fireUniformVec, elapsed, 0, 2, 1.0);
    for (const side of [-1, 1]) {
      const propLocal = mat4Multiply(
        mat4Translate(side * 2.55, 1.26, -2.72),
        mat4RotateZ(aircraft.propAngle * side)
      );
      const propModel = mat4Multiply(airModel, propLocal);
      drawSolidMesh(aircraftPropMesh, proj, view, propModel, camPos, fireUniformVec, elapsed, 0, 2.2, 1.0);
    }
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    for (const side of [-1, 1]) {
      const discLocal = mat4Multiply(
        mat4Translate(side * 2.55, 1.26, -2.76),
        mat4RotateZ(aircraft.propAngle * side * 0.35)
      );
      const discModel = mat4Multiply(airModel, discLocal);
      drawSolidMesh(aircraftPropDiscMesh, proj, view, discModel, camPos, fireUniformVec, elapsed, 0, 3, 0.28);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE);
    const groundY = Math.max(WATER_Y, world.getTerrainHeight(aircraft.x, aircraft.z));
    const agl = aircraft.y - groundY;
    if (agl > 0.2 && agl < 120) {
      const sOff = Math.min(20, agl * 0.24);
      const sunInvY = 1 / Math.max(0.26, sceneLight.sunDir[1]);
      const sx = aircraft.x - sceneLight.sunDir[0] * sunInvY * sOff * 0.48;
      const sz = aircraft.z - sceneLight.sunDir[2] * sunInvY * sOff * 0.48;
      const sy = Math.max(WATER_Y, world.getTerrainHeight(sx, sz)) + 0.24;
      const shAlpha = Math.max(0.12, 0.64 * Math.exp(-agl * 0.017));
      const shadowModel = mat4Multiply(
        mat4Translate(sx, sy, sz),
        mat4Multiply(mat4RotateY(-aircraft.yaw), mat4Scale(11.5 + agl * 0.11, 1, 7.5 + agl * 0.08))
      );
      gl.useProgram(shadowProg);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      const locShad = gl.getAttribLocation(shadowProg, 'aQuad');
      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
      gl.enableVertexAttribArray(locShad);
      gl.vertexAttribPointer(locShad, 2, gl.FLOAT, false, 0, 0);
      gl.uniformMatrix4fv(gl.getUniformLocation(shadowProg, 'uProj'), false, proj);
      gl.uniformMatrix4fv(gl.getUniformLocation(shadowProg, 'uView'), false, view);
      gl.uniformMatrix4fv(gl.getUniformLocation(shadowProg, 'uModel'), false, shadowModel);
      gl.uniform1f(gl.getUniformLocation(shadowProg, 'uAlpha'), shAlpha);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disableVertexAttribArray(locShad);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.enable(gl.CULL_FACE);
    }
    const smokeParts = [];
    const additiveParts = [];
    const lightParts = [];
    const waterParts = [];
    for (const f of world.fires) {
      if (f.extinguished) continue;
      const sRoot = Math.max(1.0, Math.sqrt(f.intensity));
      additiveParts.push({
        x: f.x,
        y: f.y + 6.5,
        z: f.z,
        size: 31 * sRoot,
        r: 1.0,
        g: 0.24,
        b: 0.02,
        a: 0.12,
      });
      additiveParts.push({
        x: f.x,
        y: f.y + 5.2,
        z: f.z,
        size: 22.5 * sRoot,
        r: 1.0,
        g: 0.46,
        b: 0.06,
        a: 0.16,
      });
    }
    for (const h of runwayLightHalos) {
      lightParts.push({ x: h.x, y: h.y, z: h.z, size: h.size * 0.9, r: h.r, g: h.g, b: h.b, a: 0.68 });
    }
    const glideDeg = (Math.atan2(Math.max(0, aircraft.y - RUNWAY.y), Math.max(12, Math.abs(aircraft.z - (RUNWAY.zEnd - 14)))) * 180) / Math.PI;
    for (const p of papiLights) {
      const w = glideDeg >= p.thresholdDeg;
      lightParts.push({ x: p.x, y: p.y, z: p.z, size: 2.9, r: 1.0, g: w ? 0.96 : 0.12, b: w ? 0.88 : 0.06, a: 0.95 });
    }
    for (const [lx, ly, lz, r, g, b, size, a] of [
      [-7.95, 1.33, -0.55, 1.0, 0.14, 0.10, 0.95, 0.85],
      [7.95, 1.33, -0.55, 0.12, 1.0, 0.42, 0.95, 0.85],
      [0, 3.55, 6.42, 1.0, 0.98, 0.92, 0.85, Math.sin(elapsed * 8.0) > -0.25 ? 0.88 : 0.35],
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
        additiveParts.push({
          x: p.x,
          y: p.y,
          z: p.z,
          size: p.size,
          r: 1.0,
          g: 0.18 + t * 0.22,
          b: 0.02 + t * 0.04,
          a: Math.min(0.40, t * 0.76),
        });
      } else if (p.kind === 'flameMid') {
        additiveParts.push({
          x: p.x,
          y: p.y,
          z: p.z,
          size: p.size,
          r: 1.0,
          g: 0.40 + t * 0.30,
          b: 0.04 + t * 0.12,
          a: Math.min(0.48, t * 0.84),
        });
      } else if (p.kind === 'flameCore') {
        additiveParts.push({
          x: p.x,
          y: p.y,
          z: p.z,
          size: p.size,
          r: 1.0,
          g: 0.72 + t * 0.20,
          b: 0.24 + t * 0.42,
          a: Math.min(0.56, t * 0.92),
        });
      } else if (p.kind === 'ember') {
        additiveParts.push({
          x: p.x,
          y: p.y,
          z: p.z,
          size: p.size,
          r: 1.0,
          g: 0.56 + t * 0.34,
          b: 0.10,
          a: Math.min(0.95, t * 1.4),
        });
      } else {
        const heatTint = Math.max(0, (t - 0.55) / 0.45) * 0.14;
        const shade = (p.shadeVar || 0.14) + (1 - t) * 0.14;
        smokeParts.push({
          x: p.x,
          y: p.y,
          z: p.z,
          size: p.size,
          r: shade + 0.04 + heatTint,
          g: shade + 0.01 + heatTint * 0.35,
          b: shade + 0.02,
          a: Math.min(0.76, t * 0.88 * (p.alphaScale || 1.0)),
        });
      }
    }
    for (let di = 0; di < aircraft.dropParticles.length; di++) {
      const d = aircraft.dropParticles[di];
      const age = 1 - Math.max(0, Math.min(1, d.life / 2.2));
      const mist = Math.min(1, age * 1.1);
      const h1 = Math.sin(di * 17.31 + age * 6.5);
      const h2 = Math.cos(di * 29.17 - age * 5.2);
      const spreadAmp = 0.65 + mist * 1.55;
      waterParts.push({
        x: d.x + h1 * spreadAmp,
        y: d.y + Math.sin(di * 7.13) * (0.45 + mist * 0.75),
        z: d.z + h2 * spreadAmp,
        size: 2.0 + mist * 1.75 + Math.abs(h1) * 0.65,
        r: 0.56 + mist * 0.34,
        g: 0.88 + mist * 0.10,
        b: 1.0,
        a: 0.74 - mist * 0.14,
      });
    }
    for (const t of aircraft.touchdownSmoke || []) {
      const ratio = Math.max(0, Math.min(1, t.life / t.maxLife));
      smokeParts.push({
        x: t.x,
        y: t.y,
        z: t.z,
        size: 1.8 + (1 - ratio) * 2.8,
        r: 0.88,
        g: 0.90,
        b: 0.92,
        a: ratio * 0.58,
      });
    }
    for (let si = 0; si < aircraft.sprayParticles.length; si++) {
      const s = aircraft.sprayParticles[si];
      const t = Math.max(0, Math.min(1, s.life / 0.6));
      const h1 = Math.sin(si * 13.7 + t * 9.0);
      const h2 = Math.cos(si * 23.1 - t * 7.5);
      waterParts.push({
        x: s.x + h1 * 0.55,
        y: s.y + Math.abs(h2) * 0.28,
        z: s.z + h2 * 0.55,
        size: 1.35 + (1 - t) * 1.45 + Math.abs(h1) * 0.45,
        r: 0.90,
        g: 0.96,
        b: 1.0,
        a: Math.min(0.68, s.life * 1.15),
      });
    }
    const byDepthDesc = (a, b) => {
      const da = Math.hypot(a.x - camPos[0], a.y - camPos[1], a.z - camPos[2]);
      const db = Math.hypot(b.x - camPos[0], b.y - camPos[1], b.z - camPos[2]);
      return db - da;
    };
    smokeParts.sort(byDepthDesc);
    waterParts.sort(byDepthDesc);
    drawParticles(smokeParts, proj, view, camRight, camUp, false, 0);
    drawParticles(additiveParts, proj, view, camRight, camUp, true, 1);
    drawParticles(lightParts, proj, view, camRight, camUp, true, 3);
    drawParticles(waterParts, proj, view, camRight, camUp, false, 2);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(postProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, postTex);
    gl.uniform1i(gl.getUniformLocation(postProg, 'uTex'), 0);
    gl.uniform2f(gl.getUniformLocation(postProg, 'uTexel'), 1 / width, 1 / height);
    const locPost = gl.getAttribLocation(postProg, 'aQuad');
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.enableVertexAttribArray(locPost);
    gl.vertexAttribPointer(locPost, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disableVertexAttribArray(locPost);
  }
  return {
    rebuildWorldMeshes,
    clearParticles,
    stepParticles,
    setSceneLighting,
    setCameraOverride,
    render,
  };
}