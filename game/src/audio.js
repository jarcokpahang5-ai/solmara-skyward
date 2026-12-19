// Procedural WebAudio: engine hum that follows the throttle, wind that
// follows the airspeed, and small synthesized cues for rings, landings
// and victories. No audio files, nothing loads from the network, and the
// context only starts after a user gesture, as browsers require.

window.SKY = window.SKY || {};

SKY.createAudio = function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineGain = null;
  let engineFilter = null;
  let windGain = null;
  let windFilter = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, pitch tracks throttle.
    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineFilter.connect(engineGain).connect(master);
    engineOsc = [];
    for (const detune of [0, 7, -5]) {
      const osc = ctx.createOscillator();
      osc.type = detune === 0 ? 'sawtooth' : 'square';
      osc.frequency.value = 62;
      osc.detune.value = detune * 12;
      osc.connect(engineFilter);
      osc.start();
      engineOsc.push(osc);
    }

    // Wind: looped filtered noise, louder and brighter with airspeed.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.72 + white * 0.28; // soften into a whoosh
      data[i] = last * 1.6;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    windFilter.Q.value = 0.6;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    noise.connect(windFilter).connect(windGain).connect(master);
    noise.start();
    started = true;
    return true;
  }

  function tone(freq, dur, type, vol, when, slideTo) {
    if (!ctx) return;
    const t0 = ctx.currentTime + (when || 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol || 0.18, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function thud(vol) {
    if (!ctx) return;
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(96, t0);
    osc.frequency.exponentialRampToValueAtTime(34, t0 + 0.32);
    gain.gain.setValueAtTime(vol || 0.4, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.38);
    osc.connect(gain).connect(master);
    osc.start(t0);
    osc.stop(t0 + 0.42);
  }

  return {
    get muted() { return muted; },
    get started() { return started; },
    unlock() { ensure(); },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    // Called every frame while flying.
    update(plane, flying) {
      if (!ctx || !started) return;
      const t = ctx.currentTime;
      const rpm = flying ? 0.25 + plane.throttle * 0.95 + (plane.boosting ? 0.25 : 0) : 0;
      const base = 52 + rpm * 88;
      for (let i = 0; i < engineOsc.length; i++) {
        engineOsc[i].frequency.setTargetAtTime(base * (i === 0 ? 1 : 2.02), t, 0.08);
      }
      engineFilter.frequency.setTargetAtTime(320 + rpm * 900, t, 0.1);
      engineGain.gain.setTargetAtTime(flying && plane.fuel > 0 ? 0.028 + plane.throttle * 0.05 : 0, t, 0.12);
      const wind = flying ? SKY.clamp((plane.speed - 18) / 110, 0, 1) : 0;
      windGain.gain.setTargetAtTime(wind * 0.14, t, 0.15);
      windFilter.frequency.setTargetAtTime(480 + wind * 1500, t, 0.15);
    },
    ring(centre) {
      tone(centre ? 1180 : 880, 0.34, 'sine', 0.2);
      tone(centre ? 1760 : 1320, 0.42, 'sine', 0.14, 0.07);
      if (centre) tone(2349, 0.5, 'sine', 0.09, 0.14);
      tone(1560, 0.28, 'triangle', 0.05, 0, 620); // whoosh through the hoop
    },
    click() { tone(660, 0.07, 'triangle', 0.1); },
    warn() { tone(392, 0.16, 'square', 0.05); tone(392, 0.16, 'square', 0.05, 0.2); },
    touchdown(hard) { thud(hard ? 0.5 : 0.28); },
    crash() { thud(0.65); tone(180, 0.7, 'sawtooth', 0.12, 0, 42); },
    splash() { thud(0.3); tone(520, 0.5, 'sine', 0.1, 0, 140); },
    drop() { tone(740, 0.4, 'sine', 0.12, 0, 240); },
    success() {
      [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.42, 'triangle', 0.16, i * 0.13));
    },
    fail() {
      [392, 330, 262].forEach((f, i) => tone(f, 0.4, 'triangle', 0.14, i * 0.16));
    },
  };
};
