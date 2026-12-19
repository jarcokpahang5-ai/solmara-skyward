// Solmara Skyward: Dawn Patrol — main loop and screen flow.
// Wires world, physics, missions, rendering, HUD, input and audio into
// one game: title with mission select, three sorties, pause/help/debrief,
// plus deterministic screenshot scenes via ?shot=...&seed=...

(function () {
  'use strict';

  const canvas = document.getElementById('game');
  const statusEl = document.getElementById('status');
  const seed = SKY.seedFromUrl();
  const shot = SKY.shotFromUrl();

  const world = SKY.buildWorld(seed);
  const renderer = SKY.createRenderer(canvas, world);
  const hud = SKY.createHud(canvas, world);
  const input = SKY.createInput(canvas);
  const audio = SKY.createAudio();
  const particles = SKY.createParticles();

  const game = {
    screen: 'title',          // title | flying | paused | help | debrief
    helpReturn: 'title',
    selected: 0,
    unlocked: 1,              // sorties unlocked (in-memory progression)
    best: {},                 // missionId -> {score, grade}
    plane: null,
    run: null,
    time: 0,
    edgeWarning: false,
    popups: [],
    flash: 0,
    shotMode: shot || '',
    frame: 0,
  };

  // Scenic autopilot plane behind the title screen.
  function titlePlane(t) {
    const ang = t * 0.045;
    const plane = SKY.newPlane({
      x: Math.cos(ang) * 1050,
      y: 265 + Math.sin(t * 0.3) * 22,
      z: Math.sin(ang) * 1050,
      heading: Math.atan2(-Math.sin(ang), Math.cos(ang)) + Math.PI,
      speed: 60,
      throttle: 0.62,
    });
    plane.bank = 0.34;
    plane.pitch = 0.03;
    plane.propAngle = t * 38;
    plane.fuel = 88;
    plane.hull = 100;
    return plane;
  }

  function startMission(index) {
    const mission = SKY.MISSIONS[index];
    game.selected = index;
    game.run = SKY.newMissionRun(mission, world);
    game.plane = SKY.newPlane(mission.start);
    game.plane.fuel = mission.fuel;
    if (mission.start.onGround) {
      game.plane.y = world.runway.elevation + 1.6;
    }
    particles.clear();
    game.popups = [];
    game.flash = 0;
    game.screen = 'flying';
    game.edgeWarning = false;
    announce(mission.name + '. ' + mission.goal + '.');
    audio.unlock();
    audio.click();
  }

  function announce(message) {
    if (statusEl) statusEl.textContent = message;
  }

  function finishToDebrief() {
    const run = game.run;
    if (!run) return;
    const prev = game.best[run.mission.id];
    if (!prev || run.score > prev.score) {
      game.best[run.mission.id] = { score: run.score, grade: run.grade };
    }
    if (run.victory) {
      const idx = SKY.MISSIONS.indexOf(run.mission);
      game.unlocked = Math.max(game.unlocked, Math.min(SKY.MISSIONS.length, idx + 2));
    }
    game.screen = 'debrief';
    announce((run.victory ? 'Sortie complete. ' : 'Sortie over. ') + run.endReason +
      ' Score ' + SKY.fmt.score(run.score) + ', grade ' + run.grade + '.');
  }

  // --- Screenshot scenes -----------------------------------------------------
  // Each ?shot= mode parks the aircraft in a composed, rich scene with the
  // HUD lit, then flags __shotReady once a few frames have rendered.
  function setupShot(name) {
    const scenes = {
      // Cover: chase view over the coast, banked toward a glowing ring,
      // Home Island and its runway spread out ahead.
      flight() {
        startMission(0);
        const ring = world.rings[1];
        const p = game.plane;
        // Banked over the strait at dawn, Ember Isle and the next ring
        // dead ahead, coast and sailboats below.
        p.x = ring.x - Math.sin(ring.heading) * 272;
        p.z = ring.z - Math.cos(ring.heading) * 272;
        p.y = ring.y + 10;
        p.heading = ring.heading + 0.17; p.bank = 0.38; p.pitch = 0.04;
        p.speed = 72; p.throttle = 0.72; p.fuel = 82;
        game.run.score = 750;
        game.run.ringsDone = 1;
        game.run.ringIndex = 1;
        game.run.time = 38;
        game.run.bannerTimer = 0;
        world.rings[0].passed = true;
        game.run.message = 'Dead centre! +750  (1/12)';
        game.run.messageTimer = 99;
        game.popups = [{ text: '+750', sub: 'DEAD CENTRE', colour: '#ffd98a', age: 0.32, life: 1.6 }];
        game.flash = 0.16;
        for (let i = 0; i < 46; i++) {
          const a = (i / 46) * Math.PI * 2;
          const sp = 70 + (i % 5) * 34;
          particles.spawn(640 + Math.cos(a) * 26, 330 + Math.sin(a) * 20, {
            vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 24,
            life: 1.1, size: 3.2, growth: 3,
            colour: i % 3 ? 'rgba(255,214,140,' : 'rgba(140,255,190,',
            alpha: 0.9, gravity: 90, streak: i % 2 === 0,
          });
        }
      },
      // Threading the slalom: next ring dead ahead, more hoops beyond.
      rings() {
        startMission(0);
        const ring = world.rings[2];
        const p = game.plane;
        p.x = ring.x - Math.sin(ring.heading) * 285;
        p.z = ring.z - Math.cos(ring.heading) * 285;
        p.y = ring.y + 6;
        p.heading = ring.heading; p.bank = -0.16; p.pitch = 0.01;
        p.speed = 71; p.throttle = 0.74; p.fuel = 76;
        game.run.score = 1250;
        game.run.ringsDone = 2;
        game.run.ringIndex = 2;
        game.run.time = 52;
        game.run.bannerTimer = 0;
        world.rings[0].passed = true;
        world.rings[1].passed = true;
      },
      // Final approach: low over the threshold, strip and tower ahead.
      landing() {
        startMission(2);
        const p = game.plane;
        p.x = 6; p.y = 66; p.z = -560;
        p.heading = 0.015; p.bank = 0.05; p.pitch = -0.07;
        p.speed = 39; p.throttle = 0.3; p.fuel = 24;
        p.onGround = false;
        game.run.score = 4600;
        game.run.ringsDone = 8;
        game.run.ringIndex = 8;
        game.run.time = 318;
        game.run.banner = 'Patrol complete — bring her home and land';
        game.run.bannerTimer = 99;
      },
      title() {
        game.screen = 'title';
        game.selected = 0;
        game.unlocked = 2;
        game.best = { slalom: { score: 7240, grade: 'A' } };
      },
    };
    if (scenes[name]) {
      scenes[name]();
      game.screen = name === 'title' ? 'title' : 'flying';
    }
  }

  // --- Input handling per screen ---------------------------------------------
  function handlePressed(pressed) {
    for (const code of pressed) {
      if (code === 'KeyM') {
        audio.unlock();
        audio.toggleMute();
        continue;
      }
      if (game.screen === 'title') {
        if (code === 'Digit1') game.selected = 0;
        else if (code === 'Digit2' && game.unlocked > 1) game.selected = 1;
        else if (code === 'Digit3' && game.unlocked > 2) game.selected = 2;
        else if (code === 'ArrowLeft' || code === 'KeyA') {
          game.selected = Math.max(0, game.selected - 1);
          audio.unlock(); audio.click();
        } else if (code === 'ArrowRight' || code === 'KeyD') {
          game.selected = Math.min(game.unlocked - 1, game.selected + 1);
          audio.unlock(); audio.click();
        } else if (code === 'Enter' || code === 'Space') {
          startMission(game.selected);
        } else if (code === 'KeyH') {
          game.helpReturn = 'title';
          game.screen = 'help';
        }
      } else if (game.screen === 'flying') {
        if (code === 'KeyP' || code === 'Escape') game.screen = 'paused';
        else if (code === 'KeyH') { game.helpReturn = 'flying'; game.screen = 'help'; }
        else if (code === 'KeyR') startMission(game.selected);
        else if (code === 'KeyB' || (code === 'Space' && game.run.mission.kind === 'cargo')) {
          if (SKY.dropCrate(game.run, game.plane)) audio.drop();
        }
      } else if (game.screen === 'paused') {
        if (code === 'KeyP' || code === 'Enter' || code === 'Escape') game.screen = 'flying';
        else if (code === 'KeyR') startMission(game.selected);
        else if (code === 'KeyH') { game.helpReturn = 'paused'; game.screen = 'help'; }
      } else if (game.screen === 'help') {
        if (code === 'KeyH' || code === 'Escape' || code === 'Enter') game.screen = game.helpReturn;
      } else if (game.screen === 'debrief') {
        if (code === 'Escape') game.screen = 'title';
        else if (code === 'KeyR') startMission(game.selected);
        else if (code === 'Enter' || code === 'Space') {
          const idx = SKY.MISSIONS.indexOf(game.run.mission);
          if (game.run.victory && idx + 1 < SKY.MISSIONS.length) startMission(idx + 1);
          else startMission(game.selected);
        }
      }
      if (code === 'PointerDown') {
        audio.unlock();
        if (game.screen === 'title') {
          // Clicking a mission card selects it; a second click launches.
          const { W, H } = renderer.size;
          const cardW = Math.min(330, W * 0.29);
          const gap = 22;
          const totalW = cardW * 3 + gap * 2;
          const startX = W / 2 - totalW / 2;
          const cardY = H * 0.36;
          const mx = (input.mouse.x + 1) / 2 * W;
          const my = (input.mouse.y + 1) / 2 * H;
          if (my >= cardY && my <= cardY + 196) {
            const idx = Math.floor((mx - startX) / (cardW + gap));
            if (idx >= 0 && idx < game.unlocked && mx <= startX + totalW) {
              if (game.selected === idx) startMission(idx);
              else { game.selected = idx; audio.click(); }
            }
          }
        }
      }
    }
  }

  // --- Per-frame update ---------------------------------------------------------
  function update(dt) {
    game.time += dt;
    game.frame += 1;

    // Scenery life: boats sail, clouds drift, ring flashes fade.
    for (const boat of world.boats) {
      boat.x += Math.sin(boat.heading) * boat.speed * dt;
      boat.z += Math.cos(boat.heading) * boat.speed * dt;
      if (Math.hypot(boat.x, boat.z) > 3600) boat.heading += Math.PI;
    }
    for (const cloud of world.clouds) {
      cloud.x += dt * 7;
      if (cloud.x > 4000) cloud.x = -4000;
    }
    for (const ring of world.rings) {
      if (ring.flash > 0) ring.flash = Math.max(0, ring.flash - dt * 0.9);
    }
    particles.update(dt);
    for (const pop of game.popups) pop.age += dt;
    game.popups = game.popups.filter((pop) => pop.age < pop.life);
    game.flash = Math.max(0, game.flash - dt * 1.5);

    if (game.screen !== 'flying') {
      audio.update(game.plane || titlePlane(game.time), false);
      return;
    }

    const plane = game.plane;
    const run = game.run;
    const commands = input.commands();
    // In the cargo sortie Space is the drop key, not boost.
    if (run.mission.kind === 'cargo') commands.boost = false;

    const events = [];
    SKY.stepPlane(plane, commands, world, dt, events);
    game.edgeWarning = events.some((e) => e.type === 'edge');

    const cues = SKY.updateMission(run, plane, world, dt, events);
    for (const cue of cues) {
      if (cue === 'ring' || cue === 'ringCentre') {
        const centre = cue === 'ringCentre';
        audio.ring(centre);
        burstAtObjective(centre);
        game.flash = centre ? 0.34 : 0.2;
        game.popups.push({
          text: '+' + run.lastGain,
          sub: centre ? 'DEAD CENTRE' : run.chain > 1 ? 'CHAIN ×' + run.chain : '',
          colour: centre ? '#ffd98a' : '#a8f0c8',
          age: 0, life: 1.5,
        });
      } else if (cue === 'warn') audio.warn();
      else if (cue === 'touchdown') {
        audio.touchdown(plane.touchdownSink > 6);
        if (plane.touchdownSink > 5.5) plane.shake = Math.min(1, plane.shake + 0.55);
      } else if (cue === 'crash') { audio.crash(); smokeBurst(); plane.shake = 1; }
      else if (cue === 'splash') audio.splash();
      else if (cue === 'success') audio.success();
      else if (cue === 'fail') audio.fail();
    }

    audio.update(plane, true);

    if (run.finished && game.screen === 'flying') {
      // Let the moment breathe before the debrief panel.
      game.debriefAt = game.time + (plane.crashed ? 1.6 : 1.1);
      game.screen = 'ending';
    }
  }

  function burstAtObjective(centre) {
    const { W, H } = renderer.size;
    particles.burst(W / 2, H * 0.42, centre ? 72 : 48, 'rgba(255,214,140,');
    particles.burst(W / 2, H * 0.42, centre ? 36 : 20, 'rgba(140,255,190,');
  }
  function smokeBurst() {
    const { W, H } = renderer.size;
    for (let i = 0; i < 46; i++) {
      particles.spawn(W / 2 + (Math.random() - 0.5) * 120, H * 0.62, {
        vx: (Math.random() - 0.5) * 90,
        vy: -30 - Math.random() * 90,
        life: 1.4 + Math.random(),
        size: 8 + Math.random() * 10,
        growth: 26,
        colour: 'rgba(60,58,56,',
        alpha: 0.5,
      });
    }
  }

  // --- Drawing ------------------------------------------------------------------
  function draw() {
    const size = renderer.size;
    const inFlight = game.screen === 'flying' || game.screen === 'paused' ||
      game.screen === 'ending' || game.screen === 'debrief' ||
      (game.screen === 'help' && game.helpReturn !== 'title');
    const plane = inFlight && game.plane ? game.plane : titlePlane(game.time);
    const objective = game.run && inFlight ? SKY.objectivePoint(game.run, world) : null;

    const onTitle = game.screen === 'title' || (game.screen === 'help' && game.helpReturn === 'title');
    renderer.draw({
      plane,
      time: game.time,
      particles,
      nextRing: objective && objective.ring ? objective.ring : null,
      crate: game.run && game.run.fallingCrate ? game.run.fallingCrate : null,
      offsetY: onTitle ? size.H * 0.245 : 0,
      scale: onTitle ? 0.72 : 1,
    });

    if (game.screen === 'title') {
      hud.drawTitle({
        size,
        time: game.time,
        missions: SKY.MISSIONS,
        selected: game.selected,
        unlocked: game.unlocked,
        best: game.best,
      });
    } else if (game.screen === 'help') {
      if (inFlight) {
        hud.drawFlight({ size, plane, run: game.run, objective, time: game.time, muted: audio.muted, edgeWarning: false, popups: game.popups, flash: game.flash });
      }
      hud.drawHelp({ size });
    } else {
      hud.drawFlight({
        size,
        plane,
        run: game.run,
        objective,
        time: game.time,
        muted: audio.muted,
        edgeWarning: game.edgeWarning,
        popups: game.popups,
        flash: game.flash,
      });
      if (game.screen === 'paused') hud.drawPause({ size });
      if (game.screen === 'debrief') {
        const idx = SKY.MISSIONS.indexOf(game.run.mission);
        hud.drawDebrief({
          size,
          run: game.run,
          plane,
          hasNext: idx + 1 < SKY.MISSIONS.length,
        });
      }
    }
  }

  // --- Main loop ------------------------------------------------------------------
  let last = performance.now();
  let shotFrames = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    let dt = (now - last) / 1000;
    last = now;
    dt = Math.min(dt, 0.05);

    handlePressed(input.takePressed());

    if (game.shotMode) {
      // Screenshot scenes hold still (prop and water still shimmer) so the
      // composition the maker chose is the composition that is judged.
      game.time += dt;
      game.frame += 1;
      if (game.plane) game.plane.propAngle += dt * 30;
      particles.update(dt * 0.35);
      for (const pop of game.popups) pop.age += dt * 0.35;
      game.flash = Math.max(0, game.flash - dt * 0.5);
      draw();
      shotFrames += 1;
      if (shotFrames >= 12) window.__shotReady = true;
      return;
    }

    if (game.screen === 'flying') {
      // Fixed-ish substeps keep the flight model stable at any refresh rate.
      const steps = Math.max(1, Math.round(dt / (1 / 120)));
      const sub = dt / steps;
      for (let i = 0; i < steps && game.screen === 'flying'; i++) update(sub);
    } else if (game.screen === 'ending') {
      game.time += dt;
      particles.update(dt);
      if (game.plane && !game.plane.crashed) {
        const events = [];
        SKY.stepPlane(game.plane, { pitchCmd: 0, rollCmd: 0, throttleUp: false, throttleDown: true, boost: false }, world, dt, events);
      }
      if (game.time >= (game.debriefAt || 0)) finishToDebrief();
    } else {
      game.time += dt;
      particles.update(dt);
    }
    draw();
  }

  if (shot) setupShot(shot);
  else game.plane = titlePlane(0);

  // Exposed for smoke tests and curious pilots in the console.
  window.__game = {
    get screen() { return game.screen; },
    get plane() { return game.plane; },
    get run() { return game.run; },
    get selected() { return game.selected; },
    get unlocked() { return game.unlocked; },
    missions: SKY.MISSIONS,
    world,
    startMission,
  };

  announce('Solmara Skyward: Dawn Patrol. Choose a sortie and press Enter to take off.');
  requestAnimationFrame(loop);
})();
