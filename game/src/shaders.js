/** WebGL shader sources for EMBER DROP solid world, sky dome, shadow, particles, and post-processing. */

export const SOLID_VS = `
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

export const SOLID_FS = `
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
    float w = vnoise(p * 0.12 + vec2(t * 0.20, -t * 0.14)) * 0.46;
    w += vnoise((m1 * p) * 0.28 + vec2(-t * 0.28, t * 0.18)) * 0.30;
    w += vnoise((m2 * p) * 0.68 + vec2(t * 0.42, -t * 0.36)) * 0.16;
    w += vnoise(p * 1.65 - vec2(t * 0.58, t * 0.48)) * 0.08;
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
      float eps = 0.42;
      float h0 = waterWave(vWorldPos.xz, uTime);
      float hx = waterWave(vWorldPos.xz + vec2(eps, 0.0), uTime);
      float hz = waterWave(vWorldPos.xz + vec2(0.0, eps), uTime);
      n = normalize(vec3((h0 - hx) * 1.48, 1.0, (h0 - hz) * 1.48));
    }

    if (uMaterialType < 0.5 && uUnlit < 0.1) {
      vec2 wp = vWorldPos.xz;
      float nMacro = fbm3(wp * 0.013);
      float nMid = fbm3(wp * 0.062 + vec2(11.3, 5.7));
      float nFine = vnoise(wp * 0.38 - vec2(4.1, 8.9));
      float nMicro = vnoise(wp * 1.42 + vec2(2.7, 14.3));
      float nClump = vnoise(wp * 0.88 + vec2(7.3, -3.1));
      float nBlade = vnoise(wp * 3.6 + vec2(nFine * 2.2, -nMicro * 1.9));
      float rawSlope = 1.0 - max(n.y, 0.0);
      float nRel0 = fbm3(wp * 0.12 + vec2(5.2, 8.1));
      float nRelX = fbm3((wp + vec2(0.85, 0.0)) * 0.12 + vec2(5.2, 8.1));
      float nRelZ = fbm3((wp + vec2(0.0, 0.85)) * 0.12 + vec2(5.2, 8.1));
      float bumpAmp = 0.38 + smoothstep(0.09, 0.30, rawSlope) * 0.62;
      float detailX = (nRel0 - nRelX) * bumpAmp + (nFine - 0.5) * 0.15 + (nMicro - 0.5) * 0.09 + (nClump - 0.5) * 0.12 + (nBlade - 0.5) * 0.08;
      float detailZ = (nRel0 - nRelZ) * bumpAmp + (nMicro - 0.5) * 0.11 - (nFine - 0.5) * 0.10 - (nClump - 0.5) * 0.10 + (nBlade - 0.5) * 0.08;
      n = normalize(vec3(n.x + detailX, n.y, n.z + detailZ));
      float slope = 1.0 - max(n.y, 0.0);

      vec3 pineMoss = vec3(0.07, 0.17, 0.06);
      vec3 sageMeadow = vec3(0.17, 0.28, 0.10);
      vec3 dryGrass = vec3(0.32, 0.31, 0.14);
      vec3 lushBlade = vec3(0.24, 0.37, 0.12);
      vec3 meadowRich = mix(pineMoss, sageMeadow, smoothstep(0.25, 0.74, nMacro));
      vec3 grassPatch = mix(meadowRich, dryGrass, smoothstep(0.46, 0.85, nMid) * 0.62);
      float bladeHighlight = smoothstep(0.42, 0.82, nBlade) * (0.45 + 0.55 * nClump) * (1.0 - smoothstep(0.10, 0.24, slope));
      grassPatch = mix(grassPatch, lushBlade, bladeHighlight * 0.72);
      vec3 soilTone = vec3(0.24, 0.18, 0.12) * (0.82 + 0.34 * nFine);
      float soilMask = smoothstep(0.32, 0.10, nMid) * 0.50 + smoothstep(0.08, 0.22, slope) * 0.45;
      vec3 groundCol = mix(grassPatch, soilTone, clamp(soilMask, 0.0, 0.78));
      groundCol *= 0.78 + 0.44 * (nClump * 0.50 + nBlade * 0.50);

      float forestBlend = 1.0 - smoothstep(44.0, 102.0, vWorldPos.y);
      baseAlbedo = mix(baseAlbedo, mix(baseAlbedo, groundCol, 0.84), forestBlend);

      float strata = vnoise(vec2(wp.x * 0.032 + wp.y * 0.028, vWorldPos.y * 0.44 + nMid * 3.6));
      vec3 rockCol = mix(vec3(0.24, 0.23, 0.24), vec3(0.47, 0.42, 0.37), strata);
      rockCol *= 0.72 + 0.50 * (nFine * 0.55 + nMicro * 0.45);
      float rockMask = smoothstep(0.11, 0.28, slope) * smoothstep(1.6, 10.0, vWorldPos.y);
      rockMask = max(rockMask, smoothstep(62.0, 102.0, vWorldPos.y) * (0.58 + 0.42 * nMid));
      baseAlbedo = mix(baseAlbedo, rockCol, clamp(rockMask, 0.0, 0.94));

      float snowThresh = 126.0 + (nMacro - 0.5) * 42.0 + (nMid - 0.5) * 20.0;
      float snowCrevice = smoothstep(0.36, 0.78, nMacro * 0.65 + nMid * 0.35);
      float snowMask = smoothstep(snowThresh, snowThresh + 26.0, vWorldPos.y) * smoothstep(0.62, 0.88, n.y) * snowCrevice;
      vec3 snowShade = mix(vec3(0.74, 0.82, 0.92), vec3(0.94, 0.96, 1.0), 0.52 + 0.48 * nFine);
      baseAlbedo = mix(baseAlbedo, snowShade, snowMask);

      if (vWorldPos.y > -0.35 && vWorldPos.y < 3.40 && abs(vWorldPos.x + 45.0) < 178.0 && abs(vWorldPos.z - 25.0) < 375.0) {
        float edgeH = 1.38 + (nMid - 0.5) * 1.10;
        float sandMask = 1.0 - smoothstep(0.05, edgeH, vWorldPos.y);
        vec3 drySand = vec3(0.75, 0.66, 0.46) * (0.88 + 0.24 * nFine);
        vec3 wetSand = vec3(0.42, 0.36, 0.25);
        vec3 sandCol = mix(wetSand, drySand, smoothstep(-0.05, 0.48, vWorldPos.y));
        baseAlbedo = mix(baseAlbedo, sandCol, sandMask * 0.90);
        float lap = sin(uTime * 1.8 + wp.x * 0.14 + wp.y * 0.11) * 0.03;
        float foamLine = exp(-pow((vWorldPos.y - (0.05 + lap)) * 7.2, 2.0));
        baseAlbedo = mix(baseAlbedo, vec3(0.92, 0.97, 1.0), foamLine * 0.80);
      }

      for (int i = 0; i < 4; i++) {
        if (uFires[i].w > 0.01) {
          float dChar = length(vWorldPos.xz - uFires[i].xz) + (nMid - 0.5) * 13.0 + (nFine - 0.5) * 5.0;
          float charMask = 1.0 - smoothstep(14.0, 38.0, dChar);
          vec3 sootCol = mix(vec3(0.04, 0.035, 0.035), vec3(0.14, 0.09, 0.06), nFine);
          baseAlbedo = mix(baseAlbedo, sootCol, charMask * 0.92);
          float crackMask = (1.0 - smoothstep(3.5, 14.0, dChar)) * smoothstep(0.44, 0.72, nMid);
          baseAlbedo = mix(baseAlbedo, vec3(1.0, 0.40, 0.04), crackMask * 0.88);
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
          if (abs(vLocalPos.x) > 0.26) seam = max(seam, seamLine(vLocalPos.z, 6.42, 0.020));
        }
      }
      baseAlbedo *= mix(1.0, 0.28, seam * 0.90);
    } else if (uMaterialType > 3.5 && uMaterialType < 4.5) {
      float isBark = step(vColor.g * 1.15, vColor.r);
      if (isBark > 0.5) {
        float barkGrain = vnoise(vec2((vWorldPos.x + vWorldPos.z) * 4.0, vWorldPos.y * 0.6));
        baseAlbedo *= 0.72 + barkGrain * 0.50;
      } else {
        float leafMacro = fbm3(vWorldPos.xz * 0.62 + vec2(vWorldPos.y * 0.45, -vWorldPos.y * 0.35));
        float leafMicro = vnoise(vWorldPos.xz * 2.85 + vec2(-vWorldPos.y * 2.1, vWorldPos.y * 1.5));
        float leafBumpX = (leafMacro - 0.5) * 0.44 + (leafMicro - 0.5) * 0.28;
        float leafBumpZ = (leafMicro - 0.5) * 0.44 - (leafMacro - 0.5) * 0.24;
        n = normalize(n + vec3(leafBumpX, (leafMicro - 0.5) * 0.20, leafBumpZ));
        baseAlbedo *= 0.76 + leafMacro * 0.34 + leafMicro * 0.18;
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
      diff = max((dot(n, sun) + 0.28) / 1.28, 0.0);
    } else if (uMaterialType > 6.5) {
      diff = max((dot(n, sun) + 0.16) / 1.16, 0.0);
    }
    vec3 skyFill = mix(vec3(0.24, 0.34, 0.50), vec3(0.44, 0.54, 0.68), 0.5 + 0.5 * n.y);
    vec3 sunKey = vec3(1.14, 0.98, 0.80) * diff * 0.94;
    vec3 lit = baseAlbedo * (skyFill + sunKey);

    vec3 fireGlow = vec3(0.0);
    for (int i = 0; i < 4; i++) {
      if (uFires[i].w > 0.01) {
        vec3 toFire = uFires[i].xyz + vec3(0.0, 5.0, 0.0) - vWorldPos;
        float d = length(toFire);
        float radius = 66.0 + uFires[i].w * 30.0;
        if (d < radius) {
          float falloff = pow(1.0 - d / radius, 1.85);
          float nDotF = max(dot(n, normalize(toFire)), 0.18);
          fireGlow += vec3(1.0, 0.38, 0.05) * falloff * nDotF * (0.90 * uFires[i].w);
        }
      }
    }
    lit += mix(vec3(0.38), baseAlbedo, 0.60) * fireGlow * 1.38;

    if (uMaterialType > 0.5 && uMaterialType < 1.5) {
      vec3 halfVec = normalize(sun + viewDir);
      vec3 reflDir = reflect(-viewDir, n);
      float ndh = max(dot(n, halfVec), 0.0);
      float ndv = max(dot(n, viewDir), 0.0);
      float fresnel = 0.05 + 0.95 * pow(1.0 - ndv, 3.8);
      vec3 reflSky = mix(vec3(0.96, 0.74, 0.50), vec3(0.10, 0.34, 0.70), clamp(reflDir.y * 1.45, 0.0, 1.0));
      float mtnShade = smoothstep(0.16, 0.01, reflDir.y);
      reflSky = mix(reflSky, vec3(0.05, 0.12, 0.18), mtnShade * 0.52);
      lit = mix(lit, reflSky, clamp(fresnel * 0.76, 0.0, 0.80));
      float broadSpec = pow(ndh, 38.0) * 0.42;
      float glintSpec = pow(ndh, 240.0) * 1.35;
      lit += vec3(1.0, 0.84, 0.56) * broadSpec + vec3(1.0, 0.97, 0.86) * glintSpec;
    } else if (uMaterialType > 1.5 && uMaterialType < 2.5) {
      vec3 halfVec = normalize(sun + viewDir);
      float ndh = max(dot(n, halfVec), 0.0);
      float ndv = max(dot(n, viewDir), 0.0);
      float isGlass = step(vColor.r * 1.35, vColor.b) * step(0.30, vColor.b);
      float metalSpec = pow(ndh, 52.0) * 0.46 + pow(ndh, 16.0) * 0.12;
      float glassSpec = pow(ndh, 110.0) * 1.35;
      float fres = pow(1.0 - ndv, 2.8);
      vec3 warmBounce = vec3(0.28, 0.22, 0.16) * max(-n.y, 0.0) * 0.24;
      float cg = isGlass * smoothstep(1.18, 0.74, vLocalPos.y) * smoothstep(-1.75, -2.95, vLocalPos.z);
      vec3 pl = mix(vec3(0.16, 0.92, 0.86), vec3(1.0, 0.70, 0.16), smoothstep(0.2, 0.6, abs(vLocalPos.x)));
      lit *= 0.90;
      lit += mix(
        vec3(1.0, 0.95, 0.84) * metalSpec + vec3(0.45, 0.72, 0.98) * fres * 0.20,
        vec3(0.95, 0.98, 1.0) * (glassSpec + fres * 0.50) + pl * (0.34 + cg * 0.74),
        isGlass
      );
      lit += vec3(1.0, 0.86, 0.66) * pow(1.0 - ndv, 2.6) * 0.18 + warmBounce;
    } else if (uMaterialType > 2.5 && uMaterialType < 3.5) {
      lit = baseAlbedo * (0.76 + diff * 0.42);
    } else if (uMaterialType > 3.5 && uMaterialType < 4.5) {
      float isBark = step(vColor.g * 1.15, vColor.r);
      if (isBark < 0.5) {
        float ndv = max(dot(n, viewDir), 0.0);
        float sss = pow(max(dot(-sun, viewDir), 0.0), 3.0) * 0.28;
        float canopyRim = pow(1.0 - ndv, 2.4) * max(0.25, n.y) * 0.24;
        lit += vec3(0.50, 0.66, 0.24) * sss + vec3(0.54, 0.70, 0.28) * canopyRim;
      }
    } else if (uMaterialType > 6.5) {
      float sss = pow(max(dot(-sun, viewDir), 0.0), 3.4) * 0.15;
      lit += vec3(0.42, 0.48, 0.18) * sss;
    }

    vec3 finalCol = mix(lit, baseAlbedo * 1.18, uUnlit);
    if (uMaterialType > 5.5 && uMaterialType < 6.5) {
      float ringAng = atan(vLocalPos.y, vLocalPos.x + 1e-5);
      float seg = smoothstep(-0.18, 0.18, sin(ringAng * 12.0 + uTime * 2.0));
      float rim = pow(1.0 - abs(dot(n, viewDir)), 1.75);
      finalCol = baseAlbedo * (0.90 + 0.64 * rim + 0.26 * seg);
      outAlpha = uAlpha * (0.52 + 0.34 * rim + 0.14 * seg);
    }
    finalCol = finalCol / (vec3(1.0) + max(finalCol - vec3(0.86), vec3(0.0)) * 0.45);
    vec3 rayVec = vWorldPos - uCamPos;
    float dist = length(rayVec);
    vec3 rayDir = rayVec / max(dist, 0.001);
    float sunScatter = pow(max(dot(rayDir, sun), 0.0), 4.0);
    vec3 scatterFog = mix(uFogColor, vec3(1.0, 0.78, 0.52), sunScatter * 0.48);
    float heightAtten = exp(-max(vWorldPos.y, 0.0) * 0.0034);
    float fog = 1.0 - exp(-pow(max(dist * uFogDensity * (0.68 + 0.32 * heightAtten), 0.0001), 1.46));
    float fogAmt = clamp(fog, 0.0, 0.64);
    if (uMaterialType > 1.5 && uMaterialType < 3.5) fogAmt *= 0.20;
    if (uMaterialType > 5.5 && uMaterialType < 6.5) fogAmt *= 0.32;
    gl_FragColor = vec4(mix(finalCol, scatterFog, fogAmt), outAlpha);
  }
`;

export const SKY_VS = `
  attribute vec2 aQuad;
  varying vec2 vScreenPos;
  void main() {
    vScreenPos = aQuad;
    gl_Position = vec4(aQuad, 0.999, 1.0);
  }
`;

export const SKY_FS = `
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
      vec3 cloudShadow = mix(vec3(0.42, 0.46, 0.58), uHorizonColor * 0.66 + vec3(0.16, 0.14, 0.18), 0.45);
      vec3 cloudLit = mix(vec3(1.0, 0.94, 0.86), vec3(1.0, 0.80, 0.56), pow(sunAmt, 2.2) * 0.65);
      col = mix(col, mix(cloudShadow, cloudLit, selfShadow), cumulus * 0.82);
      float cirrus = smoothstep(0.62, 0.84, vnoise(cp * vec2(1.2, 4.4) + vec2(3.1, -1.8))) * smoothstep(0.14, 0.48, rd.y);
      col = mix(col, vec3(1.0, 0.95, 0.88), cirrus * 0.24);
    }

    col = col / (vec3(1.0) + max(col - vec3(0.86), vec3(0.0)) * 0.45);
    gl_FragColor = vec4(col, 1.0);
  }
`;

export const SHADOW_VS = `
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

export const SHADOW_FS = `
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

export const PARTICLE_VS = `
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

export const PARTICLE_FS = `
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
      float core = exp(-d * d * 12.5);
      float halo = pow(smoothstep(1.0, 0.0, d), 2.8) * 0.42;
      gl_FragColor = vec4(mix(vColor.rgb, vec3(1.0), core * 0.60), (core + halo) * vColor.a);
    }
  }
`;

export const POST_VS = `
  attribute vec2 aQuad;
  varying vec2 vUv;
  void main() {
    vUv = aQuad * 0.5 + 0.5;
    gl_Position = vec4(aQuad, 0.0, 1.0);
  }
`;

export const POST_FS = `
  precision mediump float;
  varying vec2 vUv;
  uniform sampler2D uTex;
  uniform vec2 uTexel;

  vec3 bloomTap(vec2 uv) {
    vec3 s = texture2D(uTex, uv).rgb;
    float lum = dot(s, vec3(0.299, 0.587, 0.114));
    return s * smoothstep(0.76, 1.04, lum);
  }

  void main() {
    vec3 raw = texture2D(uTex, vUv).rgb;
    vec2 off = uTexel * 2.6;
    vec3 bloom = (
      bloomTap(vUv + vec2(off.x, off.y)) +
      bloomTap(vUv + vec2(-off.x, off.y)) +
      bloomTap(vUv + vec2(off.x, -off.y)) +
      bloomTap(vUv + vec2(-off.x, -off.y))
    ) * 0.25;
    raw += bloom * vec3(1.04, 0.96, 0.86) * 0.20;
    vec3 x = raw * raw * 1.24;
    vec3 aces = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
    vec3 col = sqrt(clamp(aces * 1.12, 0.0, 1.0));
    col = mix(col, col * col * (3.0 - 2.0 * col), 0.16);
    float luma = dot(col, vec3(0.299, 0.587, 0.114));
    col = clamp(mix(vec3(luma), col, 1.08), 0.0, 1.0);
    col += vec3(-0.008, -0.002, 0.014) * (1.0 - luma) + vec3(0.015, 0.007, -0.007) * luma;
    vec2 d = vUv - 0.5;
    float vig = clamp(1.0 - dot(d, d) * 0.28, 0.84, 1.0);
    gl_FragColor = vec4(clamp(col * vig, 0.0, 1.0), 1.0);
  }
`;
