/**
 * Procedural Web Audio synthesizer for engine drone, water scooping, water drop, and alerts.
 * Stays completely silent when muted or in deterministic screenshot mode.
 */

export function createAudioSystem() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let scoopGain = null;
  let dropGain = null;
  let muted = false;
  let started = false;

  function buildNoiseBuffer(audioCtx) {
    const len = audioCtx.sampleRate;
    const buffer = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    // Deterministic LCG noise so zero external audio assets are needed
    let s = 1337;
    for (let i = 0; i < len; i++) {
      s = (s * 1664525 + 1013904223) >>> 0;
      data[i] = (s / 4294967296) * 2 - 1;
    }
    return buffer;
  }

  function unlock() {
    if (muted || started) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    ctx = new AudioCtx();

    engineOsc = ctx.createOscillator();
    engineGain = ctx.createGain();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 54;
    engineGain.gain.value = 0.0;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 210;

    engineOsc.connect(filter);
    filter.connect(engineGain);
    engineGain.connect(ctx.destination);
    engineOsc.start();

    const noiseBuffer = buildNoiseBuffer(ctx);

    const scoopSource = ctx.createBufferSource();
    scoopSource.buffer = noiseBuffer;
    scoopSource.loop = true;
    const scoopFilter = ctx.createBiquadFilter();
    scoopFilter.type = 'bandpass';
    scoopFilter.frequency.value = 600;
    scoopFilter.Q.value = 1.1;
    scoopGain = ctx.createGain();
    scoopGain.gain.value = 0.0;
    scoopSource.connect(scoopFilter);
    scoopFilter.connect(scoopGain);
    scoopGain.connect(ctx.destination);
    scoopSource.start();

    const dropSource = ctx.createBufferSource();
    dropSource.buffer = noiseBuffer;
    dropSource.loop = true;
    const dropFilter = ctx.createBiquadFilter();
    dropFilter.type = 'lowpass';
    dropFilter.frequency.value = 450;
    dropGain = ctx.createGain();
    dropGain.gain.value = 0.0;
    dropSource.connect(dropFilter);
    dropFilter.connect(dropGain);
    dropGain.connect(ctx.destination);
    dropSource.start();

    started = true;
  }

  function setMuted(nextMuted) {
    muted = nextMuted;
    if (muted && ctx) {
      if (engineGain) engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
      if (scoopGain) scoopGain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
      if (dropGain) dropGain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
    }
  }

  function update(aircraft, active) {
    if (!started || !ctx || !engineGain || !engineOsc) return;
    if (muted || !active) {
      engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
      if (scoopGain) scoopGain.gain.setTargetAtTime(0, ctx.currentTime, 0.06);
      if (dropGain) dropGain.gain.setTargetAtTime(0, ctx.currentTime, 0.06);
      return;
    }
    const freq = 48 + aircraft.throttle * 42 + (aircraft.isScooping ? 12 : 0);
    const vol = 0.035 + aircraft.throttle * 0.035;
    engineOsc.frequency.setTargetAtTime(freq, ctx.currentTime, 0.06);
    engineGain.gain.setTargetAtTime(vol, ctx.currentTime, 0.06);
    if (scoopGain) scoopGain.gain.setTargetAtTime(aircraft.isScooping ? 0.08 : 0.0, ctx.currentTime, 0.05);
    if (dropGain) dropGain.gain.setTargetAtTime(aircraft.isDropping ? 0.095 : 0.0, ctx.currentTime, 0.05);
  }

  function playChime() {
    if (muted || !ctx) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(780, ctx.currentTime + 0.18);
    g.gain.setValueAtTime(0.08, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.26);
  }

  function playVictoryChime() {
    if (muted || !ctx) return;
    const notes = [523.25, 659.25, 783.99];
    for (let i = 0; i < notes.length; i++) {
      const startAt = ctx.currentTime + i * 0.11;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(notes[i], startAt);
      g.gain.setValueAtTime(0.001, startAt);
      g.gain.linearRampToValueAtTime(0.09, startAt + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, startAt + 0.32);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(startAt);
      osc.stop(startAt + 0.34);
    }
  }

  return {
    unlock,
    setMuted,
    update,
    playChime,
    playVictoryChime,
  };
}
