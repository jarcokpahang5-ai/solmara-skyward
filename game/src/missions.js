// The three sorties of the Dawn Patrol, plus scoring and grades.
// Each mission is a small state machine the main loop feeds with plane
// state and physics events; it answers with objectives, banners, score.

window.SKY = window.SKY || {};

SKY.MISSIONS = [
  {
    id: 'slalom',
    name: 'Sortie 1 · Ring Slalom',
    brief: 'Thread all 12 dawn rings around the islands. Centre hits pay double. Beat the clock, then the sky is yours.',
    goal: 'Fly through every ring',
    timeLimit: 300,
    fuel: 100,
    start: { x: 0, y: 164, z: 340, heading: 0, speed: 64, throttle: 0.68 },
    kind: 'rings',
  },
  {
    id: 'cargo',
    name: 'Sortie 2 · Cargo Drop',
    brief: 'Carry medical crates to Tidewater. Line up over the painted target and press B (or Space) to drop. Low and slow drops truest — but mind the hills.',
    goal: 'Drop the crate on the target',
    timeLimit: 300,
    fuel: 100,
    start: { x: -420, y: 230, z: -420, heading: 2.05, speed: 62, throttle: 0.66 },
    kind: 'cargo',
    crates: 3,
  },
  {
    id: 'patrol',
    name: 'Sortie 3 · Dawn Patrol',
    brief: 'The full patrol: 8 rings, then bring her home and land on Solmara Field before the tanks run dry. Fuel is tight — throttle discipline wins.',
    goal: '8 rings, then land at home',
    timeLimit: 420,
    fuel: 62,
    start: { x: 0, y: 16, z: -210, heading: 0, speed: 0, throttle: 0.38, onGround: true },
    kind: 'patrol',
    ringGoal: 8,
  },
];

SKY.gradeFor = function gradeFor(score, mission) {
  const par = mission.kind === 'rings' ? 8200 : mission.kind === 'cargo' ? 2600 : 6800;
  if (score >= par) return 'S';
  if (score >= par * 0.78) return 'A';
  if (score >= par * 0.55) return 'B';
  if (score >= par * 0.32) return 'C';
  return 'D';
};

// Fresh run state for one sortie.
SKY.newMissionRun = function newMissionRun(mission, world) {
  world.resetRings();
  return {
    mission,
    time: 0,
    score: 0,
    ringsDone: 0,
    ringIndex: 0,             // next ring in the slalom order
    cratesLeft: mission.crates || 0,
    cratesDropped: 0,
    bestDrop: null,
    landedHome: false,
    finished: false,
    victory: false,
    endReason: '',
    banner: mission.goal,
    bannerTimer: 4.5,
    message: '',
    messageTimer: 0,
    lastRingAt: -99,
    chain: 0,             // rings threaded in quick succession
    lastGain: 0,
    lastCentre: false,
    prevSide: null,           // which side of the next ring plane we were on
  };
};

// The point the HUD objective arrow should steer the pilot toward.
SKY.objectivePoint = function objectivePoint(run, world) {
  const kind = run.mission.kind;
  if (kind === 'rings' || (kind === 'patrol' && run.ringsDone < run.mission.ringGoal)) {
    const ring = world.rings[run.ringIndex % world.rings.length];
    return { x: ring.x, y: ring.y, z: ring.z, label: 'Ring ' + (run.ringsDone + 1), ring };
  }
  if (kind === 'cargo') {
    const t = world.cargoTarget;
    return { x: t.x, y: t.y + 60, z: t.z, label: 'Drop zone' };
  }
  const r = world.runway;
  return { x: r.x, y: r.elevation + 30, z: r.z, label: 'Solmara Field — land' };
};

function say(run, text, seconds) {
  run.message = text;
  run.messageTimer = seconds || 2.6;
}

// Feed one frame into the mission. Returns cue names for audio/effects.
SKY.updateMission = function updateMission(run, plane, world, dt, events) {
  const cues = [];
  if (run.finished) return cues;
  run.time += dt;
  if (run.bannerTimer > 0) run.bannerTimer -= dt;
  if (run.messageTimer > 0) run.messageTimer -= dt;

  const scoring = SKY.CONFIG.scoring;
  const kind = run.mission.kind;
  const wantsRings = kind === 'rings' || (kind === 'patrol' && run.ringsDone < run.mission.ringGoal);

  // --- Ring threading: detect crossing the ring's plane inside the hoop ---
  if (wantsRings) {
    const ring = world.rings[run.ringIndex % world.rings.length];
    // Ring plane normal follows its heading.
    const nx = Math.sin(ring.heading);
    const nz = Math.cos(ring.heading);
    const side = (plane.x - ring.x) * nx + (plane.z - ring.z) * nz;
    if (run.prevSide !== null && run.prevSide < 0 && side >= 0 && !plane.onGround) {
      const dx = plane.x - ring.x;
      const dy = plane.y - ring.y;
      const dz = plane.z - ring.z;
      // Distance from the ring centre within its plane.
      const along = dx * nx + dz * nz;
      const inPlane = Math.hypot(dx - along * nx, dy, dz - along * nz);
      if (inPlane <= ring.radius) {
        const centre = inPlane <= ring.radius * 0.42;
        ring.passed = true;
        ring.flash = 1;
        run.ringsDone += 1;
        run.ringIndex += 1;
        run.prevSide = null;
        // Chain bonus: rings in quick succession pay extra, centre hits
        // refill the boost meter — threading cleanly keeps you fast.
        run.chain = run.time - run.lastRingAt < 30 ? run.chain + 1 : 1;
        const chainBonus = Math.min(200, Math.max(0, run.chain - 1) * 50);
        const gained = scoring.ring + (centre ? scoring.ringCentreBonus : 0) + chainBonus;
        run.score += gained;
        run.lastGain = gained;
        run.lastCentre = centre;
        if (centre) plane.boost = Math.min(1, plane.boost + 0.3);
        say(run, (centre ? 'Dead centre! +' : 'Ring clear! +') + gained +
          (run.chain > 1 ? '  chain ×' + run.chain : '') +
          '  (' + run.ringsDone + (kind === 'rings' ? '/12' : '/' + run.mission.ringGoal) + ')');
        cues.push(centre ? 'ringCentre' : 'ring');
        run.lastRingAt = run.time;
        if (kind === 'rings' && run.ringsDone >= world.rings.length) {
          finishRun(run, plane, true, 'Every ring threaded. The islands applaud, quietly, in bird.');
          cues.push('success');
        } else if (kind === 'patrol' && run.ringsDone >= run.mission.ringGoal) {
          run.banner = 'Patrol complete — bring her home and land';
          run.bannerTimer = 5;
          say(run, 'All patrol rings done. Land on Solmara Field!');
        }
        return cues;
      } else if (inPlane <= ring.radius * 1.7) {
        say(run, 'So close — outside the hoop. Circle back!');
        cues.push('warn');
      }
    }
    run.prevSide = side;
  }

  // --- Cargo: a dropped crate falls with the plane's momentum --------------
  if (run.fallingCrate) {
    const crate = run.fallingCrate;
    crate.vy -= 22 * dt;
    crate.x += crate.vx * dt;
    crate.z += crate.vz * dt;
    crate.y += crate.vy * dt;
    crate.spin += dt * 2.2;
    const groundY = Math.max(world.heightAt(crate.x, crate.z), 0);
    if (crate.y <= groundY + 2) {
      const t = world.cargoTarget;
      const dist = Math.hypot(crate.x - t.x, crate.z - t.z);
      let gained = 0;
      let verdict = '';
      if (dist <= t.radii[0]) { gained = scoring.cargoBullseye; verdict = 'Bullseye! The crates land in the painted heart.'; }
      else if (dist <= t.radii[1]) { gained = scoring.cargoNear; verdict = 'On the inner ring — Tidewater sends thanks.'; }
      else if (dist <= t.radii[2]) { gained = scoring.cargoFar; verdict = 'Inside the outer ring. Good enough, pilot.'; }
      else verdict = 'The crate splashes down ' + Math.round(dist) + ' m from the target.';
      run.score += gained;
      run.bestDrop = run.bestDrop === null ? dist : Math.min(run.bestDrop, dist);
      run.fallingCrate = null;
      say(run, verdict + (gained ? ' +' + gained : ''), 3.6);
      cues.push(gained ? 'ring' : 'warn');
      if (gained > 0) {
        finishRun(run, plane, true, verdict);
        cues.push('success');
      } else if (run.cratesLeft <= 0) {
        finishRun(run, plane, false, 'Out of crates. Tidewater will manage until tomorrow.');
        cues.push('fail');
      }
    }
  }

  // --- Physics events: landings, crashes, warnings --------------------------
  for (const ev of events) {
    if (ev.type === 'touchdown') {
      const smooth = ev.sink < 3.2;
      const gained = smooth ? scoring.landingSmooth : scoring.landingFirm;
      if (kind === 'patrol' && run.ringsDone >= run.mission.ringGoal) {
        run.score += gained;
        run.landedHome = true;
        say(run, (smooth ? 'Greased it on! +' : 'Firm arrival. +') + gained + ' — roll to a stop.', 3.4);
        cues.push('touchdown');
      } else {
        say(run, smooth ? 'Lovely touchdown. Take off again when ready (W).' : 'Thump. She forgives you, this time.', 3);
        cues.push('touchdown');
      }
    } else if (ev.type === 'stopped') {
      if (kind === 'patrol' && run.ringsDone >= run.mission.ringGoal && ev.onRunway) {
        finishRun(run, plane, true, 'Home, parked, and the sun is up. Textbook Dawn Patrol.');
        cues.push('success');
      }
    } else if (ev.type === 'roughLanding') {
      say(run, 'Rough field landing — hull at ' + Math.round(ev.hull) + '%.', 3.2);
      cues.push('touchdown');
    } else if (ev.type === 'stall') {
      say(run, 'STALL — nose down, throttle up!', 2);
      cues.push('warn');
    } else if (ev.type === 'crash' || ev.type === 'ditch') {
      finishRun(run, plane, false, plane.crashReason);
      cues.push(ev.type === 'ditch' ? 'splash' : 'crash');
    }
  }

  // --- Clock and tanks --------------------------------------------------------
  if (!run.finished && run.time > run.mission.timeLimit) {
    finishRun(run, plane, false, 'The sortie window closed. Dawn waits for no pilot.');
    cues.push('fail');
  }
  if (!run.finished && plane.fuel <= 0 && plane.onGround && plane.speed < 3 && kind === 'patrol') {
    finishRun(run, plane, false, 'Tanks dry and not home. A long walk, then.');
    cues.push('fail');
  }
  return cues;
};

// Drop a crate (cargo sortie). Returns true if one actually left the bay.
SKY.dropCrate = function dropCrate(run, plane) {
  if (run.mission.kind !== 'cargo' || run.cratesLeft <= 0 || run.fallingCrate) return false;
  if (plane.onGround) return false;
  run.cratesLeft -= 1;
  run.cratesDropped += 1;
  run.fallingCrate = {
    x: plane.x,
    y: plane.y - 3,
    z: plane.z,
    vx: Math.sin(plane.heading) * plane.speed * 0.92,
    vz: Math.cos(plane.heading) * plane.speed * 0.92,
    vy: plane.vy * 0.6,
    spin: 0,
  };
  say(run, 'Crate away! (' + run.cratesLeft + ' left in the bay)');
  return true;
};

function finishRun(run, plane, victory, reason) {
  if (run.finished) return;
  run.finished = true;
  run.victory = victory;
  run.endReason = reason;
  if (victory) {
    const scoring = SKY.CONFIG.scoring;
    const timeLeft = Math.max(0, run.mission.timeLimit - run.time);
    run.timeBonus = Math.round(timeLeft * scoring.timeBonusPerSecond);
    run.fuelBonus = Math.round(plane.fuel * scoring.fuelBonusPerUnit);
    run.hullBonus = Math.round(plane.hull * scoring.hullBonusPerPoint);
    run.score += run.timeBonus + run.fuelBonus + run.hullBonus;
  } else {
    run.timeBonus = 0;
    run.fuelBonus = 0;
    run.hullBonus = 0;
  }
  run.grade = SKY.gradeFor(run.score, run.mission);
}
SKY.finishRun = finishRun;
