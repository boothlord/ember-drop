/** WebGL renderer coordinator: camera rig, render passes, post-processing, and world mesh bindings. */
import { buildAircraftMeshData } from './aircraft-mesh.js';
import { getForwardVector } from './flight.js';
import { collectRenderParticles, stepAmbientParticles } from './particles.js';
import { createRng } from './prng.js';
import { PARTICLE_FS, PARTICLE_VS, POST_FS, POST_VS, SHADOW_FS, SHADOW_VS, SKY_FS, SKY_VS, SOLID_FS, SOLID_VS } from './shaders.js';
import { buildForestMeshes, buildGrassMeshes, buildLakeMesh, buildRingMesh, buildRunwayLightsData, buildRunwayMesh, buildTerrainMesh } from './terrain-mesh.js';
import { countActiveFires, getNearestActiveFire, RUNWAY, WATER_Y } from './world.js';

function mat4Identity() {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}
function mat4Multiply(a, b) {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    const b0 = b[col * 4], b1 = b[col * 4 + 1], b2 = b[col * 4 + 2], b3 = b[col * 4 + 3];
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
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
}
function mat4LookAt(eye, target, up) {
  let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
  let len = Math.hypot(zx, zy, zz) || 1;
  zx /= len; zy /= len; zz /= len;
  let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
  len = Math.hypot(xx, xy, xz) || 1;
  xx /= len; xy /= len; xz /= len;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  return new Float32Array([
    xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
    -(xx * eye[0] + xy * eye[1] + xz * eye[2]), -(yx * eye[0] + yy * eye[1] + yz * eye[2]), -(zx * eye[0] + zy * eye[1] + zz * eye[2]), 1,
  ]);
}
const mat4Translate = (x, y, z) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
const mat4Scale = (sx, sy, sz) => new Float32Array([sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, 0, 0, 0, 1]);
function mat4RotateX(a) {
  const c = Math.cos(a), s = Math.sin(a);
  return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]);
}
function mat4RotateY(a) {
  const c = Math.cos(a), s = Math.sin(a);
  return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
}
function mat4RotateZ(a) {
  const c = Math.cos(a), s = Math.sin(a);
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

function createStaticMesh(gl, data) {
  const makeBuf = (arr, target = gl.ARRAY_BUFFER) => {
    const b = gl.createBuffer();
    gl.bindBuffer(target, b);
    gl.bufferData(target, arr, gl.STATIC_DRAW);
    return b;
  };
  return {
    posBuf: makeBuf(data.positions),
    normBuf: makeBuf(data.normals),
    colBuf: makeBuf(data.colors),
    idxBuf: data.indices ? makeBuf(data.indices, gl.ELEMENT_ARRAY_BUFFER) : null,
    indexCount: data.indices ? data.indices.length : 0,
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
  if (!gl) throw new Error('WebGL context could not be initialized.');

  const solidProg = createProgram(gl, SOLID_VS, SOLID_FS);
  const skyProg = createProgram(gl, SKY_VS, SKY_FS);
  const shadowProg = createProgram(gl, SHADOW_VS, SHADOW_FS);
  const particleProg = createProgram(gl, PARTICLE_VS, PARTICLE_FS);
  const postProg = createProgram(gl, POST_VS, POST_FS);

  const quadBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const partPosBuf = gl.createBuffer(), partCornerBuf = gl.createBuffer(), partColorBuf = gl.createBuffer(), partSizeBuf = gl.createBuffer();

  const aircraftData = buildAircraftMeshData();
  const aircraftBodyMesh = createStaticMesh(gl, aircraftData.body);
  const aircraftPropMesh = createStaticMesh(gl, aircraftData.prop);
  const aircraftPropDiscMesh = createStaticMesh(gl, aircraftData.propDisc);
  const runwayMesh = createStaticMesh(gl, buildRunwayMesh());
  const fireRingMesh = createStaticMesh(gl, buildRingMesh(15.5, 0.52, [1.0, 0.74, 0.14]));
  const runwayRingMesh = createStaticMesh(gl, buildRingMesh(10.0, 0.40, [0.16, 0.95, 0.58]));

  let terrainMesh = null, forestMeshes = [], grassMeshes = [], lakeMesh = null, runwayLightsMesh = null;
  let runwayLightHalos = [], papiLights = [], cameraOverride = null;
  let postFbo = null, postTex = null, postDepth = null, postW = 0, postH = 0;
  let sceneLight = {
    sunDir: [...DEFAULT_LIGHTING.sunDir],
    fogColor: [...DEFAULT_LIGHTING.fogColor],
    fogDensity: DEFAULT_LIGHTING.fogDensity,
    horizonColor: [...DEFAULT_LIGHTING.horizonColor],
    zenithColor: [...DEFAULT_LIGHTING.zenithColor],
  };
  const camState = { x: -45, y: 40, z: 290, yaw: 0, pitch: 0, initialized: false };
  let ambientParticles = [], particleRng = createRng(9911);

  function ensurePostTarget(width, height) {
    if (postFbo && postW === width && postH === height) return;
    if (postFbo) gl.deleteFramebuffer(postFbo);
    if (postTex) gl.deleteTexture(postTex);
    if (postDepth) gl.deleteRenderbuffer(postDepth);
    postW = width; postH = height;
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
    const src = cfg || DEFAULT_LIGHTING;
    sceneLight = {
      sunDir: [...(src.sunDir || DEFAULT_LIGHTING.sunDir)],
      fogColor: [...(src.fogColor || DEFAULT_LIGHTING.fogColor)],
      fogDensity: src.fogDensity ?? DEFAULT_LIGHTING.fogDensity,
      horizonColor: [...(src.horizonColor || DEFAULT_LIGHTING.horizonColor)],
      zenithColor: [...(src.zenithColor || DEFAULT_LIGHTING.zenithColor)],
    };
  }
  function setCameraOverride(cfg) {
    cameraOverride = cfg ? { ...cfg } : null;
  }
  function rebuildWorldMeshes(world) {
    terrainMesh = createStaticMesh(gl, buildTerrainMesh(world));
    forestMeshes = buildForestMeshes(world).map((chunk) => createStaticMesh(gl, chunk));
    grassMeshes = buildGrassMeshes(world).map((chunk) => createStaticMesh(gl, chunk));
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
    ambientParticles = stepAmbientParticles(ambientParticles, world, particleRng, dt);
  }

  function drawSolidMesh(mesh, proj, view, model, camPos, fireUniformVec, elapsed, unlit = 0, materialType = 0, alpha = 1.0) {
    gl.useProgram(solidProg);
    const bindAttr = (name, buf) => {
      const loc = gl.getAttribLocation(solidProg, name);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
      return loc;
    };
    const locPos = bindAttr('aPos', mesh.posBuf);
    const locNorm = bindAttr('aNormal', mesh.normBuf);
    const locCol = bindAttr('aColor', mesh.colBuf);
    gl.uniformMatrix4fv(gl.getUniformLocation(solidProg, 'uProj'), false, proj);
    gl.uniformMatrix4fv(gl.getUniformLocation(solidProg, 'uView'), false, view);
    gl.uniformMatrix4fv(gl.getUniformLocation(solidProg, 'uModel'), false, model);
    gl.uniform3f(gl.getUniformLocation(solidProg, 'uSunDir'), sceneLight.sunDir[0], sceneLight.sunDir[1], sceneLight.sunDir[2]);
    gl.uniform3f(gl.getUniformLocation(solidProg, 'uCamPos'), camPos[0], camPos[1], camPos[2]);
    gl.uniform3f(gl.getUniformLocation(solidProg, 'uFogColor'), sceneLight.fogColor[0], sceneLight.fogColor[1], sceneLight.fogColor[2]);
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
    const pos = [], corners = [], cols = [], sizes = [];
    const quad = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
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
    const bindDyn = (name, buf, data, sz) => {
      const loc = gl.getAttribLocation(particleProg, name);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, sz, gl.FLOAT, false, 0, 0);
      return loc;
    };
    const l0 = bindDyn('aPos', partPosBuf, pos, 3);
    const l1 = bindDyn('aCorner', partCornerBuf, corners, 2);
    const l2 = bindDyn('aColor', partColorBuf, cols, 4);
    const l3 = bindDyn('aSize', partSizeBuf, sizes, 1);
    gl.uniformMatrix4fv(gl.getUniformLocation(particleProg, 'uProj'), false, proj);
    gl.uniformMatrix4fv(gl.getUniformLocation(particleProg, 'uView'), false, view);
    gl.uniform3f(gl.getUniformLocation(particleProg, 'uCamRight'), camRight[0], camRight[1], camRight[2]);
    gl.uniform3f(gl.getUniformLocation(particleProg, 'uCamUp'), camUp[0], camUp[1], camUp[2]);
    gl.uniform1f(gl.getUniformLocation(particleProg, 'uPartMode'), partMode);
    gl.drawArrays(gl.TRIANGLES, 0, list.length * 6);
    gl.disableVertexAttribArray(l0);
    gl.disableVertexAttribArray(l1);
    gl.disableVertexAttribArray(l2);
    gl.disableVertexAttribArray(l3);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  function render(world, aircraft, elapsed, snapCamera = false) {
    const width = canvas.width, height = canvas.height;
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
    const camDist = cameraOverride?.dist ?? 20.5, camFwdX = Math.sin(camState.yaw), camFwdZ = -Math.cos(camState.yaw);
    const lat = cameraOverride?.lateral ?? 0, camX = aircraft.x - camFwdX * camDist + Math.cos(camState.yaw) * lat;
    const camZ = aircraft.z - camFwdZ * camDist + Math.sin(camState.yaw) * lat;
    const camY = Math.max(aircraft.y + (cameraOverride?.height ?? 4.6) - Math.sin(camState.pitch) * 3.0, world.getTerrainHeight(camX, camZ) + 1.8);
    const fwd = getForwardVector(aircraft), la = cameraOverride?.lookAhead ?? 46;
    const target = [aircraft.x + fwd.x * la, aircraft.y + fwd.y * (cameraOverride?.lookYScale ?? 28) + (cameraOverride?.lookYOffset ?? -2.2), aircraft.z + fwd.z * la];
    const camPos = [camX, camY, camZ], fovRad = ((cameraOverride?.fovDeg ?? 52) * Math.PI) / 180, aspect = width / Math.max(1, height);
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
    gl.uniform3f(gl.getUniformLocation(skyProg, 'uSunDir'), sceneLight.sunDir[0], sceneLight.sunDir[1], sceneLight.sunDir[2]);
    gl.uniform3f(gl.getUniformLocation(skyProg, 'uHorizonColor'), sceneLight.horizonColor[0], sceneLight.horizonColor[1], sceneLight.horizonColor[2]);
    gl.uniform3f(gl.getUniformLocation(skyProg, 'uZenithColor'), sceneLight.zenithColor[0], sceneLight.zenithColor[1], sceneLight.zenithColor[2]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disableVertexAttribArray(locSky);

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    if (terrainMesh) drawSolidMesh(terrainMesh, proj, view, identity, camPos, fireUniformVec, elapsed, 0, 0, 1.0);
    if (lakeMesh) drawSolidMesh(lakeMesh, proj, view, identity, camPos, fireUniformVec, elapsed, 0, 1, 1.0);
    drawSolidMesh(runwayMesh, proj, view, identity, camPos, fireUniformVec, elapsed, 0, 5, 1.0);
    for (const chunk of forestMeshes) drawSolidMesh(chunk, proj, view, identity, camPos, fireUniformVec, elapsed, 0, 4, 1.0);
    if (runwayLightsMesh) drawSolidMesh(runwayLightsMesh, proj, view, identity, camPos, fireUniformVec, elapsed, 0.95, 5, 1.0);

    gl.disable(gl.CULL_FACE);
    for (const chunk of grassMeshes) drawSolidMesh(chunk, proj, view, identity, camPos, fireUniformVec, elapsed, 0, 7, 1.0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    if (countActiveFires(world) > 0) {
      const nearest = getNearestActiveFire(world, aircraft.x, aircraft.z);
      for (const f of world.fires) {
        if (f.extinguished) continue;
        const bob = Math.sin(elapsed * 2.4 + f.id) * 1.1;
        const angleToPlane = Math.atan2(aircraft.x - f.x, aircraft.z - f.z);
        const model = mat4Multiply(mat4Translate(f.x, f.ringY + bob, f.z), mat4RotateY(angleToPlane));
        drawSolidMesh(fireRingMesh, proj, view, model, camPos, fireUniformVec, elapsed, f === nearest ? 0.85 : 0.45, 6, 0.88);
      }
    } else {
      drawSolidMesh(runwayRingMesh, proj, view, mat4Translate(RUNWAY.x, RUNWAY.y + 10.6, RUNWAY.zEnd + 18), camPos, fireUniformVec, elapsed, 0.85, 6, 0.88);
    }
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE);

    const airModel = mat4Multiply(mat4Translate(aircraft.x, aircraft.y, aircraft.z), mat4Multiply(mat4RotateY(-aircraft.yaw), mat4Multiply(mat4RotateX(aircraft.pitch), mat4RotateZ(-aircraft.roll))));
    drawSolidMesh(aircraftBodyMesh, proj, view, airModel, camPos, fireUniformVec, elapsed, 0, 2, 1.0);
    for (const side of [-1, 1]) {
      drawSolidMesh(aircraftPropMesh, proj, view, mat4Multiply(airModel, mat4Multiply(mat4Translate(side * 2.55, 1.26, -2.72), mat4RotateZ(aircraft.propAngle * side))), camPos, fireUniformVec, elapsed, 0, 2.2, 1.0);
    }
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    for (const side of [-1, 1]) {
      drawSolidMesh(aircraftPropDiscMesh, proj, view, mat4Multiply(airModel, mat4Multiply(mat4Translate(side * 2.55, 1.26, -2.76), mat4RotateZ(aircraft.propAngle * side * 0.35))), camPos, fireUniformVec, elapsed, 0, 3, 0.28);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE);

    const groundY = Math.max(WATER_Y, world.getTerrainHeight(aircraft.x, aircraft.z));
    const agl = aircraft.y - groundY;
    if (agl > 0.2 && agl < 120) {
      const sOff = Math.min(20, agl * 0.24), sunInvY = 1 / Math.max(0.26, sceneLight.sunDir[1]);
      const sx = aircraft.x - sceneLight.sunDir[0] * sunInvY * sOff * 0.48;
      const sz = aircraft.z - sceneLight.sunDir[2] * sunInvY * sOff * 0.48;
      const sy = Math.max(WATER_Y, world.getTerrainHeight(sx, sz)) + 0.24;
      const shadowModel = mat4Multiply(mat4Translate(sx, sy, sz), mat4Multiply(mat4RotateY(-aircraft.yaw), mat4Scale(11.5 + agl * 0.11, 1, 7.5 + agl * 0.08)));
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
      gl.uniform1f(gl.getUniformLocation(shadowProg, 'uAlpha'), Math.max(0.12, 0.64 * Math.exp(-agl * 0.017)));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disableVertexAttribArray(locShad);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.enable(gl.CULL_FACE);
    }

    const { smokeParts, additiveParts, lightParts, waterParts } = collectRenderParticles(world, aircraft, airModel, ambientParticles, runwayLightHalos, papiLights, camPos, elapsed);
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

  return { rebuildWorldMeshes, clearParticles, stepParticles, setSceneLighting, setCameraOverride, render };
}
