// Flight model: throttle, lift and stall, banked turns, ground contact.
// Arcade-honest rather than a simulator — every control does what a new
// pilot expects, but speed, altitude and bank still trade against each
// other, so throttle and turn discipline decide the missions.

window.SKY = window.SKY || {};

SKY.newPlane = function newPlane(start) {
  return {
    x: start.x,
    y: start.y,
    z: start.z,
    heading: start.heading || 0,
    pitch: 0,
    bank: 0,
    speed: start.speed || 0,
    vy: 0,
    throttle: start.throttle || 0,
    fuel: 100,
    hull: 100,
    boost: 1,
    boosting: false,
    stalled: false,
    onGround: !!start.onGround,
    landed: false,
    crashed: false,
    crashReason: '',
    propAngle: 0,
    shake: 0,
    gearDown: true,
    touchdownSink: 0,
    airTime: 0,
  };
};

// Advance the aircraft one step. `input` carries pitchCmd/rollCmd in
// [-1,1] plus throttle and boost flags; `events` collects one-shot
// happenings (touchdown, crash, stall) for sound and scoring.
SKY.stepPlane = function stepPlane(plane, input, world, dt, events) {
  const cfg = SKY.CONFIG.plane;
  if (plane.crashed) return;

  // --- Throttle and boost -------------------------------------------------
  if (input.throttleUp) plane.throttle += cfg.throttleRate * dt;
  if (input.throttleDown) plane.throttle -= cfg.throttleRate * dt;
  plane.throttle = SKY.clamp(plane.throttle, 0, 1);

  plane.boosting = !!(input.boost && plane.boost > 0.02 && plane.fuel > 0 && !plane.onGround);
  if (plane.boosting) plane.boost = Math.max(0, plane.boost - cfg.boostHeatRate * dt);
  else plane.boost = Math.min(1, plane.boost + cfg.boostCoolRate * dt);

  // Fuel burn follows the throttle lever; a dry tank means a glider.
  const burn = (0.16 + plane.throttle * 0.85 + (plane.boosting ? 0.9 : 0)) * dt;
  plane.fuel = Math.max(0, plane.fuel - burn);
  const enginePower = plane.fuel > 0 ? plane.throttle : 0;

  // --- Attitude ------------------------------------------------------------
  const authority = SKY.clamp(plane.speed / 46, 0.25, 1.15);
  const targetPitch = input.pitchCmd * cfg.maxPitch * authority;
  const targetBank = input.rollCmd * cfg.maxBank;
  plane.pitch = SKY.approach(plane.pitch, targetPitch, cfg.pitchRate * 2.2, dt);
  plane.bank = SKY.approach(plane.bank, targetBank, cfg.rollRate * 1.6, dt);

  // --- Speed: thrust against drag and gravity along the flight path -------
  const thrust = enginePower * 34 + (plane.boosting ? cfg.boostThrust : 0);
  const drag = 0.0038 * plane.speed * plane.speed + 1.6;
  const gravityAlongPath = Math.sin(plane.pitch) * 26;
  const groundDrag = plane.onGround ? plane.speed * 0.22 + 2.2 : 0;
  plane.speed += (thrust - drag - gravityAlongPath - groundDrag) * dt;
  plane.speed = SKY.clamp(plane.speed, 0, cfg.maxSpeed + (plane.boosting ? 22 : 0));

  // --- Stall: below flying speed the wing lets go and the nose drops ------
  const wasStalled = plane.stalled;
  plane.stalled = !plane.onGround && plane.speed < cfg.stallSpeed;
  if (plane.stalled) {
    plane.pitch = SKY.approach(plane.pitch, -0.34, 1.8, dt);
    plane.shake = Math.min(1, plane.shake + dt * 2.4);
    if (!wasStalled) events.push({ type: 'stall' });
  } else {
    plane.shake = Math.max(0, plane.shake - dt * 2.2);
  }

  // --- Turn: bank tilts the lift vector, speed widens the circle ----------
  if (!plane.onGround) {
    const turn = Math.sin(plane.bank) * cfg.turnRate * SKY.clamp(plane.speed / cfg.cruiseSpeed, 0.45, 1.35);
    plane.heading += turn * dt;
  } else if (plane.speed > 4) {
    // Rudder steering while rolling on the strip.
    plane.heading += input.rollCmd * 0.22 * dt * SKY.clamp(plane.speed / 30, 0, 1);
    plane.bank = SKY.approach(plane.bank, 0, 4, dt);
    plane.pitch = SKY.approach(plane.pitch, 0, 4, dt);
  }

  // --- Vertical motion: climb from pitch, sink when lift runs out ---------
  const liftRatio = SKY.clamp((plane.speed - cfg.stallSpeed * 0.55) / (cfg.cruiseSpeed - cfg.stallSpeed * 0.55), 0, 1.25);
  let vy = plane.speed * Math.sin(plane.pitch) * cfg.climbFactor;
  vy -= cfg.gravitySink * (1 - Math.min(1, liftRatio));
  if (plane.stalled) vy -= 13;
  if (plane.onGround) vy = Math.max(0, vy - 4);
  plane.vy = vy;

  // --- Integrate position ---------------------------------------------------
  const fx = Math.sin(plane.heading);
  const fz = Math.cos(plane.heading);
  plane.x += fx * plane.speed * dt;
  plane.z += fz * plane.speed * dt;
  plane.y += vy * dt;
  if (plane.y > SKY.CONFIG.plane.maxAltitude) {
    plane.y = SKY.CONFIG.plane.maxAltitude;
    plane.pitch = Math.min(plane.pitch, 0);
  }
  plane.propAngle += dt * (4 + enginePower * 46 + plane.speed * 0.12);
  if (!plane.onGround) plane.airTime += dt;

  // Soft world edge: warn, and let the pilot turn back on their own.
  const distHome = Math.hypot(plane.x, plane.z);
  if (distHome > SKY.CONFIG.worldRadius) events.push({ type: 'edge', dist: distHome });

  // --- Ground contact -------------------------------------------------------
  const groundY = Math.max(world.heightAt(plane.x, plane.z), SKY.CONFIG.seaLevel);
  const clearance = plane.y - groundY;
  if (clearance <= 1.6 && vy <= 2.5) {
    const onRunway = world.isOnRunway(plane.x, plane.z, 6);
    const overWater = world.heightAt(plane.x, plane.z) < 1;
    plane.touchdownSink = -vy;
    if (!plane.onGround) {
      // First touch this landing: judge it.
      const gentle = -vy < 5.5;
      const level = Math.abs(plane.bank) < 0.38;
      const aligned = Math.abs(SKY.angleDelta(plane.heading, 0)) < 0.5 ||
        Math.abs(SKY.angleDelta(plane.heading, Math.PI)) < 0.5;
      if (overWater) {
        if (gentle && level && plane.speed < 46) {
          plane.crashed = true;
          plane.crashReason = 'You ditched in the sea. The Dawn Patrol fishes you out, soggy but safe.';
          events.push({ type: 'ditch' });
        } else {
          plane.crashed = true;
          plane.crashReason = 'You hit the water hard. The sea always wins that argument.';
          events.push({ type: 'crash' });
        }
      } else if (!onRunway) {
        if (gentle && level && plane.speed < 40 && world.heightAt(plane.x, plane.z) < 46) {
          plane.hull = Math.max(0, plane.hull - 34);
          plane.onGround = true;
          plane.y = groundY + 1.6;
          events.push({ type: 'roughLanding', hull: plane.hull });
          if (plane.hull <= 0) {
            plane.crashed = true;
            plane.crashReason = 'The airframe gave up in a field. Walk home and think about runways.';
            events.push({ type: 'crash' });
          }
        } else {
          plane.crashed = true;
          plane.crashReason = 'You flew into the hillside. Terrain is not a suggestion.';
          events.push({ type: 'crash' });
        }
      } else if (!level || -vy > 11 || plane.speed > 78) {
        plane.crashed = true;
        plane.crashReason = !level
          ? 'A wingtip caught the strip and cartwheeled the plane.'
          : 'You arrived far too fast and far too steep. The runway objected.';
        events.push({ type: 'crash' });
      } else {
        plane.onGround = true;
        plane.y = groundY + 1.6;
        const damage = -vy > 7.5 ? 18 : -vy > 5.5 ? 7 : 0;
        plane.hull = Math.max(0, plane.hull - damage);
        events.push({
          type: 'touchdown',
          sink: -vy,
          speed: plane.speed,
          aligned,
          damage,
        });
        if (plane.hull <= 0) {
          plane.crashed = true;
          plane.crashReason = 'That landing was the last straw for the airframe.';
          events.push({ type: 'crash' });
        }
      }
    } else {
      plane.y = groundY + 1.6;
      plane.vy = 0;
    }
    if (plane.onGround && plane.speed < 3 && plane.throttle < 0.08) {
      if (!plane.landed) events.push({ type: 'stopped', onRunway });
      plane.landed = true;
    }
  } else if (clearance > 4) {
    plane.onGround = false;
    plane.landed = false;
  }
};

// Distance from the aircraft to a point, and the bearing to steer for it.
SKY.navTo = function navTo(plane, x, y, z) {
  const dx = x - plane.x;
  const dz = z - plane.z;
  return {
    distance: Math.hypot(dx, dz, (y || plane.y) - plane.y),
    groundDistance: Math.hypot(dx, dz),
    bearing: Math.atan2(dx, dz),
    relative: SKY.angleDelta(plane.heading, Math.atan2(dx, dz)),
    heightDelta: (y || plane.y) - plane.y,
  };
};
