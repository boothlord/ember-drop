import { createAudioSystem } from './audio.js';
import { createAircraft, updateFlight } from './flight.js';
import { renderHud } from './hud.js';
import { getMissionById, MISSIONS } from './missions.js';
import { createRenderer } from './renderer.js';
import { applyShotScene } from './shots.js';
import { countActiveFires, createWorld, updateWorld } from './world.js';

const FIXED_DT = 1 / 60;
const MAX_FRAME_DT = 0.1;

export const GAME_STATE = {
  MENU: 'MENU',
  PLAYING: 'PLAYING',
  PAUSED: 'PAUSED',
  WON: 'WON',
  LOST: 'LOST',
};

function parseQueryParams() {
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  const mission = params.get('mission');
  const seedRaw = Number(params.get('seed'));
  const seed = Number.isFinite(seedRaw) && seedRaw > 0 ? Math.floor(seedRaw) : 4242;
  return { shot, mission, seed };
}

function bootstrap() {
  const glCanvas = document.getElementById('gl-canvas');
  const hudCanvas = document.getElementById('hud-canvas');
  const hudCtx = hudCanvas.getContext('2d');

  const menuEl = document.getElementById('menu-screen');
  const pauseEl = document.getElementById('pause-screen');
  const endEl = document.getElementById('end-screen');
  const endBadgeEl = document.getElementById('end-badge');
  const endTitleEl = document.getElementById('end-title');
  const endSummaryEl = document.getElementById('end-summary');
  const endStatsEl = document.getElementById('end-stats');

  const btnStart = document.getElementById('btn-start');
  const btnResume = document.getElementById('btn-resume');
  const btnPauseRestart = document.getElementById('btn-pause-restart');
  const btnRestart = document.getElementById('btn-restart');
  const missionListEl = document.getElementById('mission-list');

  const { shot, mission: missionParam, seed } = parseQueryParams();
  const shotMission = shot === 'approach' ? 'canyon' : shot === 'landing' ? 'dusk' : 'valley';
  const renderer = createRenderer(glCanvas);
  const audio = createAudioSystem();

  const keys = new Set();
  const pointer = { active: false, nx: 0, ny: 0 };

  const game = {
    mode: GAME_STATE.MENU,
    seed,
    missionId: getMissionById(missionParam || shotMission).id,
    elapsed: 0,
    world: null,
    aircraft: null,
    failReason: '',
    isShotMode: Boolean(shot),
  };

  function renderMissionButtons() {
    missionListEl.innerHTML = '';
    for (const m of MISSIONS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mission-btn${m.id === game.missionId ? ' active' : ''}`;
      btn.innerHTML = `<strong>${m.shortName}</strong><span>${m.tag || `${m.fires.length} Fires · ${m.timeLimit}s`}</span>`;
      btn.addEventListener('click', () => {
        game.missionId = m.id;
        renderMissionButtons();
        resetWorld(GAME_STATE.MENU);
      });
      missionListEl.appendChild(btn);
    }
  }

  function syncOverlays() {
    menuEl.classList.toggle('visible', game.mode === GAME_STATE.MENU);
    pauseEl.classList.toggle('visible', game.mode === GAME_STATE.PAUSED);
    const finished = game.mode === GAME_STATE.WON || game.mode === GAME_STATE.LOST;
    endEl.classList.toggle('visible', finished);

    if (finished) {
      const won = game.mode === GAME_STATE.WON;
      endBadgeEl.textContent = won ? 'MISSION SUCCESS' : 'MISSION FAILED';
      endBadgeEl.classList.toggle('success', won);
      endTitleEl.textContent = won ? 'FIRES CONTAINED' : game.failReason;
      endSummaryEl.textContent = won
        ? 'All wildfires extinguished and safe touchdown confirmed at Lakeside Strip.'
        : 'Return to base and relaunch the water bomber sortie.';
      const remaining = countActiveFires(game.world);
      const extinguished = game.world.fires.length - remaining;
      endStatsEl.innerHTML = [
        `MISSION: ${game.world.mission.shortName}`,
        `FINAL SCORE: ${game.aircraft.score}`,
        `FIRES EXTINGUISHED: ${extinguished} / ${game.world.fires.length}`,
        `TIME REMAINING: ${Math.ceil(game.world.missionTime)}s`,
      ].join('<br />');
    }
  }

  let logicalW = 1280;
  let logicalH = 480;
  let canvasDpr = 1;

  function resizeCanvases() {
    logicalW = Math.max(320, glCanvas.clientWidth || window.innerWidth);
    logicalH = Math.max(240, glCanvas.clientHeight || window.innerHeight);
    canvasDpr = game.isShotMode ? 2 : Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(logicalW * canvasDpr);
    const h = Math.round(logicalH * canvasDpr);
    if (glCanvas.width !== w || glCanvas.height !== h) {
      glCanvas.width = w;
      glCanvas.height = h;
    }
    if (hudCanvas.width !== w || hudCanvas.height !== h) {
      hudCanvas.width = w;
      hudCanvas.height = h;
    }
  }

  function resetWorld(nextMode) {
    const mission = getMissionById(game.missionId);
    game.world = createWorld(game.seed, mission);
    game.aircraft = createAircraft(mission);
    game.elapsed = 0;
    game.failReason = '';
    game.mode = nextMode;
    renderer.setSceneLighting(mission.lighting);
    renderer.rebuildWorldMeshes(game.world);
    // Pre-seed smoke and flames so the valley looks alive immediately
    for (let i = 0; i < 45; i++) {
      renderer.stepParticles(game.world, FIXED_DT);
    }
    syncOverlays();
  }

  function startSortie() {
    audio.unlock();
    if (game.mode === GAME_STATE.MENU) {
      game.mode = GAME_STATE.PLAYING;
      syncOverlays();
    } else {
      resetWorld(GAME_STATE.PLAYING);
    }
  }

  function togglePause() {
    if (game.isShotMode) return;
    if (game.mode === GAME_STATE.PLAYING) {
      game.mode = GAME_STATE.PAUSED;
      syncOverlays();
    } else if (game.mode === GAME_STATE.PAUSED) {
      game.mode = GAME_STATE.PLAYING;
      syncOverlays();
    }
  }

  function readInput() {
    let pitch = 0;
    let roll = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) pitch -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) pitch += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) roll -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) roll += 1;

    if (pointer.active) {
      roll += pointer.nx;
      pitch += pointer.ny;
    }

    return {
      pitch: Math.max(-1, Math.min(1, pitch)),
      roll: Math.max(-1, Math.min(1, roll)),
      throttleUp: keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyE'),
      throttleDown: keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('KeyQ'),
      drop: keys.has('Space'),
    };
  }

  function update(dt) {
    game.elapsed += dt;
    const prevExtinguished = game.aircraft.firesPutOut;
    const input = readInput();

    updateFlight(game.aircraft, game.world, input, dt);
    updateWorld(game.world, dt);
    renderer.stepParticles(game.world, dt);

    if (game.aircraft.firesPutOut > prevExtinguished) {
      audio.playChime();
    }

    if (game.aircraft.landed) {
      audio.playVictoryChime();
      game.mode = GAME_STATE.WON;
      syncOverlays();
    } else if (game.aircraft.crashed) {
      game.mode = GAME_STATE.LOST;
      game.failReason = game.aircraft.crashReason || 'AIRCRAFT LOST';
      syncOverlays();
    } else if (game.world.overrun) {
      game.mode = GAME_STATE.LOST;
      game.failReason = 'WILDFIRE OVERRUN';
      syncOverlays();
    } else if (game.world.missionTime <= 0) {
      game.mode = GAME_STATE.LOST;
      game.failReason = 'TIME EXPIRED';
      syncOverlays();
    }
  }

  function render(snapCamera = false) {
    resizeCanvases();
    renderer.render(game.world, game.aircraft, game.elapsed, snapCamera);
    hudCtx.setTransform(canvasDpr, 0, 0, canvasDpr, 0, 0);
    renderHud(hudCtx, logicalW, logicalH, game.world, game.aircraft, game.mode);
  }

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    keys.add(e.code);
    if (e.code === 'KeyP' || e.code === 'Escape') {
      togglePause();
    } else if (e.code === 'KeyR' && !game.isShotMode) {
      audio.unlock();
      resetWorld(GAME_STATE.PLAYING);
    } else if (e.code === 'Enter' && game.mode === GAME_STATE.MENU) {
      startSortie();
    }
  });

  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
  });

  glCanvas.addEventListener('pointerdown', (e) => {
    if (game.mode !== GAME_STATE.PLAYING) return;
    pointer.active = true;
    pointer.nx = ((e.clientX / Math.max(1, window.innerWidth)) - 0.5) * 2;
    pointer.ny = ((e.clientY / Math.max(1, window.innerHeight)) - 0.5) * 2;
  });

  window.addEventListener('pointermove', (e) => {
    if (!pointer.active) return;
    pointer.nx = ((e.clientX / Math.max(1, window.innerWidth)) - 0.5) * 2;
    pointer.ny = ((e.clientY / Math.max(1, window.innerHeight)) - 0.5) * 2;
  });

  window.addEventListener('pointerup', () => {
    pointer.active = false;
    pointer.nx = 0;
    pointer.ny = 0;
  });

  btnStart.addEventListener('click', startSortie);
  btnResume.addEventListener('click', togglePause);
  btnPauseRestart.addEventListener('click', () => {
    audio.unlock();
    resetWorld(GAME_STATE.PLAYING);
  });
  btnRestart.addEventListener('click', () => {
    audio.unlock();
    resetWorld(GAME_STATE.PLAYING);
  });

  window.addEventListener('resize', resizeCanvases);
  resizeCanvases();

  if (game.isShotMode) {
    document.documentElement.classList.add('shot-mode');
    audio.setMuted(true);
    resetWorld(GAME_STATE.PLAYING);
    applyShotScene(shot, game.world, game.aircraft, renderer);
    render(true);
    window.__SHOT_READY__ = true;
    document.documentElement.dataset.shotReady = 'true';
    return;
  }

  renderMissionButtons();
  resetWorld(GAME_STATE.MENU);

  let accumulator = 0;
  let lastTime = performance.now();

  function frame(now) {
    const dt = Math.min((now - lastTime) / 1000, MAX_FRAME_DT);
    lastTime = now;

    if (game.mode === GAME_STATE.MENU) {
      // Gentle scenic flyover orbit behind menu overlay
      game.elapsed += dt;
      game.aircraft.propAngle += 32 * dt;
      renderer.stepParticles(game.world, dt);
    } else if (game.mode === GAME_STATE.PLAYING) {
      accumulator += dt;
      while (accumulator >= FIXED_DT) {
        update(FIXED_DT);
        accumulator -= FIXED_DT;
      }
    }

    audio.update(game.aircraft, game.mode === GAME_STATE.PLAYING);
    render(false);
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

bootstrap();
