// Solmara Skyward: Dawn Patrol — shared tuning constants.
// One clear job: every number the rest of the game agrees on lives here,
// so physics, rendering and missions never drift apart.

window.SKY = window.SKY || {};

SKY.CONFIG = {
  title: 'Solmara Skyward',
  subtitle: 'Dawn Patrol',

  // World (metres). x = east, z = north, y = up. Heading 0 faces north (+z).
  worldRadius: 4200,          // soft edge: a warning, then a gentle turn-back nudge
  seaLevel: 0,
  runway: {
    x: 0, z: 0,               // centre of the strip on Home Island
    heading: 0,               // strip runs north-south
    length: 520,
    width: 46,
    elevation: 14,
    name: 'Solmara Field',
  },

  // Aircraft envelope.
  plane: {
    maxSpeed: 118,            // m/s, displayed as knots
    cruiseSpeed: 62,
    stallSpeed: 24,
    minSpeed: 0,
    maxAltitude: 950,
    maxPitch: 0.62,           // radians, nose up positive
    maxBank: 1.15,
    pitchRate: 1.15,          // rad/s toward the commanded pitch
    rollRate: 2.6,
    turnRate: 0.62,           // rad/s at full bank and cruise speed
    climbFactor: 0.92,        // vertical speed = speed * sin(pitch) * this
    gravitySink: 9.5,         // m/s of sink the wing must out-lift
    throttleRate: 0.55,       // throttle units per second
    boostThrust: 26,          // extra m/s^2-ish push while boosting
    boostHeatRate: 0.34,      // boost meter drain per second
    boostCoolRate: 0.16,
  },

  // Camera: a chase view parked behind and above the tail.
  camera: {
    back: 26,                 // metres behind the aircraft
    up: 8.5,
    focal: 1.05,              // focal length as a multiple of canvas height
    horizon: 0.46,            // horizon line as a fraction of canvas height
    lookAhead: 260,
  },

  terrain: {
    cell: 46,                 // grid spacing for the projected heightfield
    range: 2600,              // how far the heightfield is drawn
    fogStart: 900,
    fogEnd: 2500,
  },

  scoring: {
    ring: 500,
    ringCentreBonus: 250,     // threading the middle of the hoop
    cargoBullseye: 1500,
    cargoNear: 800,
    cargoFar: 350,
    landingSmooth: 900,
    landingFirm: 450,
    timeBonusPerSecond: 12,
    fuelBonusPerUnit: 6,
    hullBonusPerPoint: 4,
  },

  colours: {
    ink: '#10202e',
    paper: '#fff7e8',
    amber: '#ffb454',
    coral: '#ff6b57',
    teal: '#2ec4b6',
    skyTop: '#2b6cb0',
    skyMid: '#7ec8e3',
    skyLow: '#ffd9a0',
    seaDeep: '#14607e',
    seaShallow: '#2a9db8',
  },
};

// Display helpers shared by HUD and screens.
SKY.fmt = {
  knots: (ms) => Math.round(ms * 1.94384),
  feet: (m) => Math.round(m * 3.28084),
  headingDeg: (rad) => {
    let d = Math.round((rad * 180) / Math.PI) % 360;
    if (d < 0) d += 360;
    return d;
  },
  pad3: (n) => String(n).padStart(3, '0'),
  time: (s) => {
    s = Math.max(0, Math.floor(s));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  },
  score: (n) => Math.round(n).toLocaleString('en-US'),
};

SKY.clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
SKY.lerp = (a, b, t) => a + (b - a) * t;
// Frame-rate independent approach toward a target.
SKY.approach = (v, target, rate, dt) => v + (target - v) * (1 - Math.exp(-rate * dt));
// Shortest signed angle from a to b, in (-pi, pi].
SKY.angleDelta = (a, b) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};
