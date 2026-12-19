// The Solmara archipelago: islands, sea floor, the home runway, target
// rings, the cargo drop zone and all the scenery that makes the terrain
// recognisable from the air. Pure data + height queries; no drawing here.

window.SKY = window.SKY || {};

SKY.buildWorld = function buildWorld(seed) {
  const cfg = SKY.CONFIG;
  const rng = SKY.makeRng(seed * 7919 + 13);

  // Hand-placed islands so every mission route reads the same way, with
  // seeded jitter on the outer islets so ?seed= still changes the view.
  const islands = [
    { name: 'Home Island', x: 0, z: 0, radius: 780, peak: 96, squash: 1.25 },
    { name: 'Ember Isle', x: 1500, z: 900, radius: 620, peak: 150, squash: 0.9 },
    { name: 'Gull Rock', x: -1350, z: 1250, radius: 520, peak: 128, squash: 1.1 },
    { name: 'Tidewater', x: 1150, z: -1250, radius: 700, peak: 88, squash: 1.3 },
    { name: 'Lantern Cay', x: -1250, z: -1050, radius: 560, peak: 112, squash: 0.95 },
    { name: 'Far Shoal', x: 250, z: 2150, radius: 640, peak: 132, squash: 1.05 },
    { name: 'South Reef', x: -350, z: -2250, radius: 600, peak: 104, squash: 1.15 },
  ];
  for (let i = 0; i < 7; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = 2600 + rng() * 1300;
    islands.push({
      name: 'Outer Islet ' + (i + 1),
      x: Math.cos(ang) * dist,
      z: Math.sin(ang) * dist,
      radius: 380 + rng() * 420,
      peak: 60 + rng() * 90,
      squash: 0.8 + rng() * 0.6,
    });
  }

  const runway = Object.assign({}, cfg.runway);

  // Terrain height at a world point. Analytic (island domes + fractal
  // hills) so physics, rendering and the minimap all sample the same land.
  function rawHeight(x, z) {
    let h = -26; // sea floor
    for (const isl of islands) {
      const dx = x - isl.x;
      const dz = (z - isl.z) * isl.squash;
      const d = Math.sqrt(dx * dx + dz * dz) / isl.radius;
      if (d >= 1.6) continue;
      // Smooth dome that shelves into a beach, then drops under the sea.
      const dome = Math.pow(Math.max(0, 1 - d * d), 1.35) * isl.peak;
      const hills = (SKY.fbm2(x / 340, z / 340, seed, 4) - 0.42) * 72 * Math.max(0, 1 - d);
      const ridges = Math.abs(SKY.noise2(x / 150, z / 150, seed + 55) - 0.5) * 34 * Math.max(0, 1 - d * 1.15);
      h = Math.max(h, dome + hills + ridges - 14);
    }
    return h;
  }

  // Flatten a plateau for the runway and its apron, blending at the edges
  // so the strip sits in the island instead of floating on it.
  function heightAt(x, z) {
    let h = rawHeight(x, z);
    const dx = Math.abs(x - runway.x);
    const dz = Math.abs(z - runway.z);
    const halfW = runway.width / 2 + 90;
    const halfL = runway.length / 2 + 150;
    if (dx < halfW + 220 && dz < halfL + 220) {
      const tx = SKY.clamp((halfW + 220 - dx) / 220, 0, 1);
      const tz = SKY.clamp((halfL + 220 - dz) / 220, 0, 1);
      const t = Math.min(tx, tz);
      const blend = t * t * (3 - 2 * t);
      h = SKY.lerp(h, runway.elevation, blend);
    }
    return h;
  }

  function isOnRunway(x, z, margin) {
    const m = margin || 0;
    return (
      Math.abs(x - runway.x) <= runway.width / 2 + m &&
      Math.abs(z - runway.z) <= runway.length / 2 + m
    );
  }

  // The ring circuit: a slalom that tours the inner islands. Each ring
  // faces the previous one so a clean line threads them in order.
  const ringSpots = [
    [0, 150, 760],
    [520, 190, 1180],
    [1080, 240, 980],
    [1420, 210, 420],
    [1180, 170, -260],
    [640, 150, -760],
    [60, 180, -1080],
    [-560, 220, -820],
    [-1080, 260, -240],
    [-1240, 230, 520],
    [-760, 190, 1120],
    [-260, 160, 860],
  ];
  const rings = ringSpots.map((spot, i) => {
    const prev = ringSpots[(i + ringSpots.length - 1) % ringSpots.length];
    const heading = Math.atan2(spot[0] - prev[0], spot[2] - prev[2]);
    return {
      id: i,
      x: spot[0],
      y: spot[1],
      z: spot[2],
      radius: 34,
      heading,
      passed: false,
      flash: 0,
    };
  });

  // Ring 1 faces the spawn/runway approach due north, so the first hoop
  // a pilot meets is square-on and registers flying straight at it.
  rings[0].heading = 0;

  // Cargo drop zone on Tidewater: concentric scoring rings on the grass.
  const cargoTarget = { x: 1150, z: -1180, y: 0, radii: [46, 105, 190] };
  cargoTarget.y = heightAt(cargoTarget.x, cargoTarget.z);

  // Scenery scatter, seeded and stored once: pine trees on the slopes,
  // cottages near the field, a lighthouse on Gull Rock, harbour cranes.
  const trees = [];
  for (let i = 0; i < 2600 && trees.length < 900; i++) {
    const isl = islands[Math.floor(rng() * 7)];
    const ang = rng() * Math.PI * 2;
    const dist = Math.sqrt(rng()) * isl.radius * 0.92;
    const x = isl.x + Math.cos(ang) * dist;
    const z = isl.z + Math.sin(ang) * dist;
    const y = heightAt(x, z);
    if (y < 7 || y > 92) continue;
    if (isOnRunway(x, z, 130)) continue;
    trees.push({ x, y, z, size: 9 + rng() * 13, tone: rng() });
  }

  const houses = [];
  const houseSpots = [
    [-150, 190], [-190, 90], [-165, -40], [-205, -170], [170, 150],
    [205, 20], [180, -130], [150, -260], [-130, 320], [140, 330],
    [1080, -1050], [1230, -1080], [1150, -1330],
  ];
  for (const spot of houseSpots) {
    houses.push({
      x: spot[0] + (rng() - 0.5) * 24,
      z: spot[1] + (rng() - 0.5) * 24,
      y: 0,
      rot: rng() * Math.PI,
      tone: rng(),
    });
  }
  for (const h of houses) h.y = heightAt(h.x, h.z);

  const landmarks = [
    { kind: 'lighthouse', name: 'Gull Rock Light', x: -1350, z: 1250 },
    { kind: 'tower', name: 'Solmara Tower', x: -118, z: 268 },
    { kind: 'hangar', name: 'Dawn Hangar', x: 128, z: 250 },
    { kind: 'windmill', name: 'Ember Windmill', x: 1500, z: 900 },
    { kind: 'beacon', name: 'Lantern Beacon', x: -1250, z: -1050 },
  ];
  for (const lm of landmarks) lm.y = heightAt(lm.x, lm.z);

  // Clouds drift slowly east; positions wrap around the play area.
  const clouds = [];
  for (let i = 0; i < 90; i++) {
    clouds.push({
      x: (rng() - 0.5) * 7600,
      y: 330 + rng() * 320,
      z: (rng() - 0.5) * 7600,
      size: 90 + rng() * 190,
      puffs: 4 + Math.floor(rng() * 4),
      seed: rng() * 1000,
    });
  }

  // Buoys and sailboats give the sea scale and motion.
  const boats = [];
  for (let i = 0; i < 16; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = 950 + rng() * 2200;
    boats.push({
      x: Math.cos(ang) * dist,
      z: Math.sin(ang) * dist,
      heading: rng() * Math.PI * 2,
      speed: 3 + rng() * 4,
      tone: rng(),
    });
  }

  return {
    seed,
    islands,
    runway,
    rings,
    cargoTarget,
    trees,
    houses,
    landmarks,
    clouds,
    boats,
    heightAt,
    rawHeight,
    isOnRunway,
    resetRings() {
      for (const r of rings) {
        r.passed = false;
        r.flash = 0;
      }
    },
  };
};
