// Deterministic randomness: a small seeded PRNG plus value noise.
// The same ?seed= always grows the same archipelago, clouds and trees,
// which is what makes the screenshot modes reproducible.

window.SKY = window.SKY || {};

SKY.makeRng = function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  // mulberry32: tiny, fast, good enough for scenery.
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

// Hash a pair of integer lattice coordinates to [0,1). Stable across runs
// and independent of call order, unlike a sequential PRNG stream.
SKY.hash2 = function hash2(ix, iz, seed) {
  let h = Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

function smooth(t) {
  return t * t * (3 - 2 * t);
}

// Smooth value noise in [0,1) at any world position.
SKY.noise2 = function noise2(x, z, seed) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const a = SKY.hash2(ix, iz, seed);
  const b = SKY.hash2(ix + 1, iz, seed);
  const c = SKY.hash2(ix, iz + 1, seed);
  const d = SKY.hash2(ix + 1, iz + 1, seed);
  const u = smooth(fx);
  const v = smooth(fz);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};

// Fractal noise: a few octaves of value noise, still in roughly [0,1).
SKY.fbm2 = function fbm2(x, z, seed, octaves) {
  let sum = 0;
  let amp = 0.55;
  let freq = 1;
  let norm = 0;
  const n = octaves || 4;
  for (let i = 0; i < n; i++) {
    sum += SKY.noise2(x * freq, z * freq, seed + i * 101) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.13;
  }
  return sum / norm;
};

// Read the ?seed= parameter once; default keeps the hand-tuned layout.
SKY.seedFromUrl = function seedFromUrl() {
  try {
    const raw = new URLSearchParams(window.location.search).get('seed');
    const n = raw === null ? NaN : parseInt(raw, 10);
    return Number.isFinite(n) ? n : 7;
  } catch (err) {
    return 7;
  }
};

SKY.shotFromUrl = function shotFromUrl() {
  try {
    return new URLSearchParams(window.location.search).get('shot') || '';
  } catch (err) {
    return '';
  }
};
