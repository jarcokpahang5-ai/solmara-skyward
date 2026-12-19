// HUD and screens: compass tape, speed and altitude tapes, artificial
// horizon, throttle/fuel/hull gauges, mission banner, minimap, and the
// title / pause / help / debrief panels. Instruments that look flown:
// brass-rimmed, warmly lit, every number where a pilot expects it.

window.SKY = window.SKY || {};

SKY.createHud = function createHud(canvas, world) {
  const ctx = canvas.getContext('2d');
  const fmt = SKY.fmt;

  function panel(x, y, w, h, radius) {
    const r = radius || 12;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function glassPanel(x, y, w, h, radius) {
    panel(x, y, w, h, radius);
    ctx.fillStyle = 'rgba(13,28,40,0.62)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,214,150,0.4)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  function text(str, x, y, size, colour, align, weight) {
    ctx.font = (weight || 600) + ' ' + size + 'px "Avenir Next", "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = colour || '#fff7e8';
    ctx.fillText(str, x, y);
  }

  function compassTape(W, plane) {
    const w = Math.min(460, W * 0.42);
    const x = W / 2 - w / 2;
    const y = 14;
    glassPanel(x, y, w, 40, 10);
    const heading = (plane.heading * 180) / Math.PI;
    const pxPerDeg = w / 90;
    ctx.save();
    panel(x + 3, y + 3, w - 6, 34, 8);
    ctx.clip();
    const firstTick = Math.floor((heading - 50) / 5) * 5;
    for (let tick = firstTick; tick <= heading + 50; tick += 5) {
      const deg = ((tick % 360) + 360) % 360;
      const tx = W / 2 + (tick - heading) * pxPerDeg;
      const major = deg % 30 === 0;
      ctx.strokeStyle = major ? 'rgba(255,247,232,0.95)' : 'rgba(255,247,232,0.4)';
      ctx.lineWidth = major ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(tx, y + 8);
      ctx.lineTo(tx, y + (major ? 20 : 15));
      ctx.stroke();
      if (major) {
        const label = deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S' : deg === 270 ? 'W' : String(deg / 10);
        text(label, tx, y + 29, 13, deg % 90 === 0 ? '#ffb454' : '#fff7e8', 'center', 700);
      }
    }
    ctx.restore();
    // Lubber line + digital heading.
    ctx.fillStyle = '#ff6b57';
    ctx.beginPath();
    ctx.moveTo(W / 2 - 6, y + 2);
    ctx.lineTo(W / 2 + 6, y + 2);
    ctx.lineTo(W / 2, y + 11);
    ctx.closePath();
    ctx.fill();
    text(fmt.pad3(fmt.headingDeg(plane.heading)) + '°', W / 2, y + 56, 15, '#fff7e8', 'center', 700);
  }

  function verticalTape(x, y, h, value, step, format, label, accent, dangerBelow) {
    const w = 86;
    glassPanel(x, y, w, h, 10);
    const pxPerUnit = h / (step * 6);
    ctx.save();
    panel(x + 3, y + 3, w - 6, h - 6, 8);
    ctx.clip();
    const base = Math.round(value / step) * step;
    for (let i = -4; i <= 4; i++) {
      const v = base + i * step;
      const ty = y + h / 2 - (v - value) * pxPerUnit;
      if (ty < y + 8 || ty > y + h - 8) continue;
      ctx.strokeStyle = 'rgba(255,247,232,0.5)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + w - 16, ty);
      ctx.lineTo(x + w - 6, ty);
      ctx.stroke();
      text(format(v), x + w - 21, ty, 12.5, 'rgba(255,247,232,0.75)', 'right', 600);
    }
    if (dangerBelow !== null && dangerBelow !== undefined) {
      const dy = y + h / 2 - (dangerBelow - value) * pxPerUnit;
      if (dy > y && dy < y + h) {
        ctx.fillStyle = 'rgba(255,80,64,0.35)';
        ctx.fillRect(x + 3, dy, w - 6, y + h - 3 - dy);
      }
    }
    ctx.restore();
    // Current value box.
    panel(x + 8, y + h / 2 - 17, w - 16, 34, 7);
    ctx.fillStyle = 'rgba(10,22,32,0.92)';
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    text(format(Math.round(value)), x + w / 2, y + h / 2 + 1, 19, '#fff7e8', 'center', 800);
    text(label, x + w / 2, y - 13, 11.5, 'rgba(255,247,232,0.85)', 'center', 700);
  }

  function artificialHorizon(cx, cy, r, plane) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(-plane.bank);
    const pitchPx = plane.pitch * r * 1.15;
    ctx.fillStyle = '#4d94c4';
    ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
    ctx.fillStyle = '#8a6a44';
    ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
    ctx.fillStyle = 'rgba(255,247,232,0.95)';
    ctx.fillRect(-r * 1.6, pitchPx - 1.2, r * 3.2, 2.4);
    ctx.strokeStyle = 'rgba(255,247,232,0.75)';
    ctx.lineWidth = 1.6;
    for (const deg of [-20, -10, 10, 20]) {
      const ly = pitchPx - deg * r * 0.02;
      const half = deg % 20 === 0 ? r * 0.34 : r * 0.2;
      ctx.beginPath();
      ctx.moveTo(-half, ly);
      ctx.lineTo(half, ly);
      ctx.stroke();
    }
    ctx.restore();
    // Bezel + fixed aircraft symbol.
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,214,150,0.75)';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.strokeStyle = '#ffb454';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.62, cy);
    ctx.lineTo(cx - r * 0.2, cy);
    ctx.lineTo(cx - r * 0.12, cy + r * 0.13);
    ctx.moveTo(cx + r * 0.62, cy);
    ctx.lineTo(cx + r * 0.2, cy);
    ctx.lineTo(cx + r * 0.12, cy + r * 0.13);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 3, 0, Math.PI * 2);
    ctx.fillStyle = '#ffb454';
    ctx.fill();
    text('ATTITUDE', cx, cy + r + 13, 10.5, 'rgba(255,247,232,0.8)', 'center', 700);
  }

  function gaugeBar(x, y, w, label, value01, colour, valueText, warn) {
    text(label, x, y, 11.5, 'rgba(255,247,232,0.88)', 'left', 700);
    const bx = x + 62;
    const bw = w - 62 - 52;
    panel(bx, y - 7, bw, 14, 7);
    ctx.fillStyle = 'rgba(10,22,32,0.8)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,214,150,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
    const fillW = Math.max(0, Math.min(1, value01)) * (bw - 4);
    if (fillW > 2) {
      panel(bx + 2, y - 5, fillW, 10, 5);
      ctx.fillStyle = warn ? '#ff5a4e' : colour;
      ctx.fill();
    }
    text(valueText, bx + bw + 8, y, 12.5, warn ? '#ff8a7a' : '#fff7e8', 'left', 700);
  }

  function minimap(W, plane, run, objective) {
    const r = 78;
    const cx = W - r - 22;
    const cy = r + 36;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = 'rgba(16,74,102,0.88)';
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    const scale = r / 2500;
    const toMap = (x, z) => [cx + (x - plane.x) * scale, cy - (z - plane.z) * scale];
    // Islands.
    for (const isl of world.islands) {
      const [mx, my] = toMap(isl.x, isl.z);
      if (Math.hypot(mx - cx, my - cy) > r + isl.radius * scale) continue;
      ctx.beginPath();
      ctx.ellipse(mx, my, isl.radius * scale, isl.radius * scale / isl.squash, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(94,164,96,0.95)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(238,214,156,0.9)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    // Runway.
    const [rx, ry] = toMap(world.runway.x, world.runway.z);
    ctx.strokeStyle = '#fff7e8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(rx, ry - world.runway.length * scale / 2);
    ctx.lineTo(rx, ry + world.runway.length * scale / 2);
    ctx.stroke();
    // Rings.
    for (const ring of world.rings) {
      const [mx, my] = toMap(ring.x, ring.z);
      if (Math.hypot(mx - cx, my - cy) > r - 4) continue;
      ctx.beginPath();
      ctx.arc(mx, my, ring === (objective && objective.ring) ? 5 : 3.4, 0, Math.PI * 2);
      ctx.fillStyle = ring.passed ? '#5edc96' : ring === (objective && objective.ring) ? '#ffb454' : '#2ec4b6';
      ctx.fill();
    }
    if (run && run.mission.kind === 'cargo') {
      const [mx, my] = toMap(world.cargoTarget.x, world.cargoTarget.z);
      ctx.strokeStyle = '#ff6b57';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(mx, my, 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(mx - 10, my); ctx.lineTo(mx + 10, my);
      ctx.moveTo(mx, my - 10); ctx.lineTo(mx, my + 10);
      ctx.stroke();
    }
    ctx.restore();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,214,150,0.65)';
    ctx.lineWidth = 2;
    ctx.stroke();
    text('N', cx, cy - r - 12, 13, '#ffb454', 'center', 800);
    // Aircraft arrow, rotated to heading (map is north-up).
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(plane.heading);
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(7, 8);
    ctx.lineTo(0, 4);
    ctx.lineTo(-7, 8);
    ctx.closePath();
    ctx.fillStyle = '#fff7e8';
    ctx.fill();
    ctx.strokeStyle = '#10202e';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  }

  function objectiveArrow(W, H, plane, objective, time) {
    if (!objective) return;
    const nav = SKY.navTo(plane, objective.x, objective.y, objective.z);
    const cx = W / 2;
    const cy = H * 0.295;
    const pulse = 0.5 + 0.5 * Math.sin((time || 0) * 4.2);
    // Pulsing halo so the eye lands here first.
    ctx.beginPath();
    ctx.arc(cx, cy, 24 + pulse * 5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,196,110,' + (0.35 + pulse * 0.4).toFixed(2) + ')';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 21, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(13,28,40,0.45)';
    ctx.fill();
    // Arrow points toward the objective relative to the nose.
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(nav.relative);
    ctx.beginPath();
    ctx.moveTo(0, -19);
    ctx.lineTo(12.5, 10);
    ctx.lineTo(0, 3.5);
    ctx.lineTo(-12.5, 10);
    ctx.closePath();
    ctx.fillStyle = '#ffb454';
    ctx.fill();
    ctx.strokeStyle = 'rgba(16,32,46,0.85)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // Chevrons marching toward the objective.
    for (let i = 0; i < 2; i++) {
      const off = 26 + ((time || 0) * 26 + i * 13) % 26;
      ctx.globalAlpha = 0.75 - off / 70;
      ctx.beginPath();
      ctx.moveTo(-8, -off + 6);
      ctx.lineTo(0, -off);
      ctx.lineTo(8, -off + 6);
      ctx.strokeStyle = '#ffd98a';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
    const distText = nav.groundDistance >= 1000
      ? (nav.groundDistance / 1000).toFixed(1) + ' km'
      : Math.round(nav.groundDistance) + ' m';
    const heightText = Math.abs(nav.heightDelta) > 18
      ? (nav.heightDelta > 0 ? '  ▲ ' : '  ▼ ') + Math.abs(Math.round(nav.heightDelta)) + ' m'
      : '';
    const label = objective.label + ' · ' + distText + heightText;
    ctx.font = '700 14.5px "Avenir Next", "Segoe UI", system-ui, sans-serif';
    const labelW = Math.max(236, ctx.measureText(label).width + 36);
    glassPanel(cx - labelW / 2, cy + 24, labelW, 32, 9);
    text(label, cx, cy + 41, 14.5, '#fff7e8', 'center', 700);
  }

  // In-flight HUD.
  function drawFlight(state) {
    const { W, H } = state.size;
    const plane = state.plane;
    const run = state.run;

    compassTape(W, plane);
    verticalTape(22, H * 0.30, H * 0.34, fmt.knots(plane.speed), 20,
      (v) => String(v), 'AIRSPEED KT', plane.stalled ? '#ff5a4e' : '#2ec4b6',
      fmt.knots(SKY.CONFIG.plane.stallSpeed));
    verticalTape(W - 108, H * 0.30, H * 0.34, fmt.feet(plane.y), 200,
      (v) => v.toLocaleString('en-US'), 'ALTITUDE FT', '#ffb454', null);

    // Vertical speed readout under the altimeter.
    const vs = Math.round(plane.vy * 196.85);
    glassPanel(W - 108, H * 0.30 + H * 0.34 + 14, 86, 34, 9);
    text((vs > 0 ? '+' : '') + vs + ' fpm', W - 65, H * 0.30 + H * 0.34 + 32, 13.5,
      vs < -700 ? '#ff8a7a' : '#fff7e8', 'center', 700);

    artificialHorizon(128, H - 118, 62, plane);

    // Engine / airframe gauges, bottom centre-left.
    const gx = 222;
    const gy = H - 168;
    glassPanel(gx - 14, gy - 26, 330, 118, 12);
    gaugeBar(gx, gy, 302, 'THROTTLE', plane.throttle, '#ffb454', Math.round(plane.throttle * 100) + '%', false);
    gaugeBar(gx, gy + 30, 302, 'FUEL', plane.fuel / 100, '#2ec4b6',
      Math.round(plane.fuel) + '%', plane.fuel < 18);
    gaugeBar(gx, gy + 60, 302, 'HULL', plane.hull / 100, '#7ed491',
      Math.round(plane.hull) + '%', plane.hull < 35);
    gaugeBar(gx, gy + 90, 302, 'BOOST', plane.boost, '#ff8a5c',
      plane.boosting ? 'BURN' : Math.round(plane.boost * 100) + '%', false);

    minimap(W, plane, run, state.objective);
    objectiveArrow(W, H, plane, state.objective, state.time);

    // Mission banner and score, top-left.
    if (run) {
      glassPanel(22, 14, 332, 86, 12);
      text(run.mission.name.toUpperCase(), 38, 36, 14, '#ffb454', 'left', 800);
      const left = Math.max(0, run.mission.timeLimit - run.time);
      text('Score ' + fmt.score(run.score) + '   ·   ' + fmt.time(left) + ' left', 38, 60, 16.5, '#fff7e8', 'left', 700);
      let progress = '';
      if (run.mission.kind === 'rings') progress = 'Rings ' + run.ringsDone + ' / 12' + (run.chain > 1 ? '   ·   chain ×' + run.chain : '');
      else if (run.mission.kind === 'cargo') progress = 'Crates ' + run.cratesLeft + ' in the bay';
      else progress = run.ringsDone < run.mission.ringGoal
        ? 'Patrol rings ' + run.ringsDone + ' / ' + run.mission.ringGoal
        : 'Land on Solmara Field';
      text(progress, 38, 82, 14, 'rgba(255,247,232,0.88)', 'left', 600);

      if (run.bannerTimer > 0) {
        const bw = Math.min(640, W * 0.7);
        glassPanel(W / 2 - bw / 2, H * 0.155, bw, 46, 12);
        text(run.banner, W / 2, H * 0.155 + 24, 19, '#fff7e8', 'center', 800);
      }
      if (run.messageTimer > 0 && run.message) {
        const mw = Math.min(540, W * 0.6);
        glassPanel(W / 2 - mw / 2, H * 0.705, mw, 42, 11);
        text(run.message, W / 2, H * 0.705 + 22, 16.5, '#ffe9b8', 'center', 700);
      }
    }

    // Warnings, centre screen where they cannot be missed.
    const warnings = [];
    if (plane.stalled) warnings.push(['STALL', '#ff5a4e']);
    if (plane.fuel <= 0) warnings.push(['TANKS DRY — GLIDING', '#ff5a4e']);
    else if (plane.fuel < 15) warnings.push(['LOW FUEL', '#ffb454']);
    if (plane.hull < 35 && !plane.crashed) warnings.push(['AIRFRAME CRITICAL', '#ff8a7a']);
    if (state.edgeWarning) warnings.push(['TURN BACK — EDGE OF THE CHART', '#ffb454']);
    warnings.forEach((warn, i) => {
      const y = H * 0.215 + i * 40;
      const blink = Math.sin(state.time * 6) > -0.35;
      if (!blink) return;
      glassPanel(W / 2 - 170, y - 17, 340, 34, 9);
      text(warn[0], W / 2, y + 1, 16.5, warn[1], 'center', 800);
    });

    // Score popups float up from the hoop and fade.
    if (state.popups) {
      for (const pop of state.popups) {
        const t = pop.age / pop.life;
        const scale = t < 0.18 ? 0.6 + (t / 0.18) * 0.55 : 1.15 - (t - 0.18) * 0.18;
        ctx.save();
        ctx.globalAlpha = t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1;
        ctx.translate(W / 2, H * 0.475 - t * H * 0.10);
        ctx.scale(scale, scale);
        ctx.font = '900 40px "Avenir Next", "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 7;
        ctx.strokeStyle = 'rgba(16,32,46,0.75)';
        ctx.strokeText(pop.text, 0, 0);
        ctx.fillStyle = pop.colour || '#ffd98a';
        ctx.fillText(pop.text, 0, 0);
        if (pop.sub) {
          ctx.font = '800 17px "Avenir Next", "Segoe UI", system-ui, sans-serif';
          ctx.lineWidth = 5;
          ctx.strokeText(pop.sub, 0, 32);
          ctx.fillStyle = '#fff7e8';
          ctx.fillText(pop.sub, 0, 32);
        }
        ctx.restore();
      }
    }
    // Warm flash the instant a ring is threaded.
    if (state.flash > 0.01) {
      ctx.fillStyle = 'rgba(255,214,150,' + (state.flash * 0.55).toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
    }

    // Onboarding chips for the first seconds of a sortie, then gone.
    if (run && run.time < 11 && !run.finished) {
      const fade = run.time > 9 ? (11 - run.time) / 2 : Math.min(1, run.time / 0.6);
      const chips = run.mission.kind === 'patrol'
        ? [['W', 'throttle up'], ['↑', 'climb'], ['← →', 'bank & turn'], ['SPACE', 'boost']]
        : run.mission.kind === 'cargo'
          ? [['↑ ↓', 'pitch'], ['← →', 'bank & turn'], ['B', 'drop crate'], ['W / S', 'throttle']]
          : [['↑ ↓', 'pitch'], ['← →', 'bank & turn'], ['SPACE', 'boost'], ['◎', 'follow the arrow']];
      ctx.save();
      ctx.globalAlpha = Math.max(0, fade);
      const chipW = 168;
      const totalW = chipW * chips.length + 14 * (chips.length - 1);
      let chipX = W / 2 - totalW / 2;
      const chipY = H - 64;
      chips.forEach(([key, label]) => {
        glassPanel(chipX, chipY, chipW, 44, 11);
        text(key, chipX + 16, chipY + 23, 16, '#ffb454', 'left', 900);
        text(label, chipX + chipW - 14, chipY + 23, 14.5, '#fff7e8', 'right', 700);
        chipX += chipW + 14;
      });
      ctx.restore();
    }

    // Controls reminder, bottom-right (hidden while onboarding chips show).
    if (!run || run.time >= 11) {
      text('↑↓ pitch · ←→/AD roll · W/S throttle · Space boost · B drop · P pause · H help',
        W - 22, H - 20, 12.5, 'rgba(255,247,232,0.72)', 'right', 600);
    }
    if (state.muted) text('MUTED (M)', W - 22, H - 42, 12.5, '#ffb454', 'right', 700);
  }

  function dim(W, H, alpha) {
    ctx.fillStyle = 'rgba(8,20,32,' + alpha + ')';
    ctx.fillRect(0, 0, W, H);
  }

  function drawTitle(state) {
    const { W, H } = state.size;
    // Gentle top/bottom vignette instead of a flat dim: the dawn stays alive.
    const vg = ctx.createLinearGradient(0, 0, 0, H);
    vg.addColorStop(0, 'rgba(10,22,44,0.42)');
    vg.addColorStop(0.42, 'rgba(10,22,44,0.10)');
    vg.addColorStop(1, 'rgba(10,22,44,0.38)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
    const cx = W / 2;
    const titleSize = Math.min(82, W * 0.068);
    ctx.save();
    ctx.font = '900 ' + titleSize + 'px "Avenir Next", "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(8,18,36,0.65)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 5;
    const titleGrad = ctx.createLinearGradient(0, H * 0.145 - titleSize / 2, 0, H * 0.145 + titleSize / 2);
    titleGrad.addColorStop(0, '#fffdf4');
    titleGrad.addColorStop(0.62, '#ffe9c4');
    titleGrad.addColorStop(1, '#ffb454');
    ctx.fillStyle = titleGrad;
    ctx.fillText('SOLMARA SKYWARD', cx, H * 0.145);
    ctx.restore();
    // Winged sun badge between masthead and subtitle.
    const badgeY = H * 0.145 + 44;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,214,150,0.9)';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    for (const sgn of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(cx + sgn * 20, badgeY + i * 6 - 4);
        ctx.quadraticCurveTo(cx + sgn * (64 + i * 16), badgeY - 10 + i * 7, cx + sgn * (118 + i * 22), badgeY + 2 + i * 6);
        ctx.stroke();
      }
    }
    ctx.beginPath();
    ctx.arc(cx, badgeY, 13, 0, Math.PI * 2);
    ctx.fillStyle = '#ffb454';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, badgeY, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#fff3cf';
    ctx.fill();
    ctx.restore();
    text('—  D A W N   P A T R O L  —', cx, H * 0.145 + 82, 21, '#ffb454', 'center', 700);
    text('Three sorties over a waking archipelago. Thread the rings, drop the crates, bring her home.',
      cx, H * 0.145 + 112, 16.5, 'rgba(255,247,232,0.92)', 'center', 600);

    // Mission cards.
    const cardW = Math.min(330, W * 0.29);
    const cardH = 196;
    const gap = 22;
    const totalW = cardW * 3 + gap * 2;
    const startX = cx - totalW / 2;
    const cardY = H * 0.36;
    state.missions.forEach((mission, i) => {
      const x = startX + i * (cardW + gap);
      const selected = state.selected === i;
      const unlocked = state.unlocked > i;
      const lift = selected ? -8 : 0;
      ctx.save();
      if (selected) {
        ctx.shadowColor = 'rgba(255,180,84,0.55)';
        ctx.shadowBlur = 26;
        ctx.shadowOffsetY = 6;
      }
      panel(x, cardY + lift, cardW, cardH, 16);
      ctx.fillStyle = selected ? 'rgba(26,56,78,0.94)' : 'rgba(13,28,40,0.78)';
      ctx.fill();
      ctx.restore();
      panel(x, cardY + lift, cardW, cardH, 16);
      ctx.strokeStyle = selected ? '#ffb454' : 'rgba(255,214,150,0.35)';
      ctx.lineWidth = selected ? 3 : 1.4;
      ctx.stroke();
      // Accent stripe in the sortie's colour.
      const accents = ['#ffb454', '#2ec4b6', '#ff6b57'];
      ctx.save();
      panel(x, cardY + lift, cardW, cardH, 16);
      ctx.clip();
      ctx.fillStyle = accents[i];
      ctx.fillRect(x, cardY + lift, cardW, 6);
      ctx.restore();
      text(String(i + 1), x + 30, cardY + lift + 38, 30, selected ? '#ffb454' : 'rgba(255,247,232,0.6)', 'center', 900);
      text(mission.name.split('·')[1].trim(), x + 58, cardY + lift + 38, 19, '#fff7e8', 'left', 800);
      wrapText(mission.brief, x + 22, cardY + lift + 76, cardW - 44, 19, 14.5, 'rgba(255,247,232,0.88)');
      const best = state.best[mission.id];
      const foot = !unlocked
        ? 'Finish the previous sortie to unlock'
        : best
          ? 'Best ' + fmt.score(best.score) + ' · Grade ' + best.grade
          : 'Not flown yet';
      text(foot, x + 22, cardY + lift + cardH - 24, 13.5, unlocked ? '#7ed491' : 'rgba(255,247,232,0.55)', 'left', 700);
      if (!unlocked) text('🔒', x + cardW - 30, cardY + lift + 38, 20, '#fff7e8', 'center', 700);
    });

    const helpY = cardY + cardH + 46;
    glassPanel(cx - Math.min(470, W * 0.44), helpY - 30, Math.min(940, W * 0.88), 118, 14);
    const ctaPulse = 0.5 + 0.5 * Math.sin((state.time || 0) * 3.4);
    panel(cx - 252, helpY - 21, 504, 42, 21);
    ctx.fillStyle = 'rgba(255,180,84,' + (0.20 + ctaPulse * 0.16).toFixed(2) + ')';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,196,110,' + (0.55 + ctaPulse * 0.45).toFixed(2) + ')';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    text('1 / 2 / 3 or ← → to choose  ·  ENTER to take off ✈', cx, helpY + 1, 18, '#ffe9b8', 'center', 800);
    text('↑ ↓ pitch (Up climbs) · ← → or A D roll · W / S throttle · SPACE boost · B drop crate',
      cx, helpY + 32, 15, 'rgba(255,247,232,0.88)', 'center', 600);
    text('P pause · R restart sortie · H help · M mute · hold mouse to steer',
      cx, helpY + 58, 15, 'rgba(255,247,232,0.88)', 'center', 600);
  }

  function wrapText(str, x, y, maxW, lineH, size, colour) {
    ctx.font = '600 ' + size + 'px "Avenir Next", "Segoe UI", system-ui, sans-serif';
    const words = str.split(' ');
    let line = '';
    let ly = y;
    for (const word of words) {
      const trial = line ? line + ' ' + word : word;
      if (ctx.measureText(trial).width > maxW && line) {
        text(line, x, ly, size, colour, 'left', 600);
        line = word;
        ly += lineH;
      } else {
        line = trial;
      }
    }
    if (line) text(line, x, ly, size, colour, 'left', 600);
    return ly;
  }

  function drawHelp(state) {
    const { W, H } = state.size;
    dim(W, H, 0.55);
    const w = Math.min(720, W * 0.86);
    const h = Math.min(560, H * 0.82);
    const x = W / 2 - w / 2;
    const y = H / 2 - h / 2;
    panel(x, y, w, h, 18);
    ctx.fillStyle = 'rgba(13,28,40,0.94)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,214,150,0.5)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    text('PILOT\'S NOTES', W / 2, y + 42, 26, '#ffb454', 'center', 900);
    const lines = [
      ['↑ / ↓', 'Pitch — Up climbs, Down descends'],
      ['← → or A / D', 'Roll into a banked turn (steeper bank, tighter turn)'],
      ['W / S or Shift / Ctrl', 'Throttle up / down'],
      ['SPACE', 'Boost while the meter lasts (cargo sortie: also drops)'],
      ['B', 'Drop a crate (Sortie 2)'],
      ['Mouse hold', 'Steer toward the pointer'],
      ['P · R · H · M · Esc', 'Pause · restart sortie · help · mute · back'],
      ['', ''],
      ['Flying well', ''],
      ['', 'Speed is life: below the red band on the airspeed tape the wing stalls.'],
      ['', 'Dive to gain speed, climb to spend it. Bank gently at low speed.'],
      ['', 'Land on the strip, level and slow — sink under 700 fpm is a good arrival.'],
      ['', 'Fuel burns with throttle. The Dawn Patrol rewards a light hand.'],
    ];
    let ly = y + 88;
    for (const [key, desc] of lines) {
      if (key && !desc) {
        text(key.toUpperCase(), x + 44, ly, 15, '#ffb454', 'left', 800);
      } else {
        if (key) text(key, x + 44, ly, 15, '#7ed4c8', 'left', 800);
        text(desc, x + 238, ly, 15, 'rgba(255,247,232,0.92)', 'left', 600);
      }
      ly += 31;
    }
    text('Press H or Esc to return to the sky', W / 2, y + h - 32, 15, '#fff7e8', 'center', 700);
  }

  function drawPause(state) {
    const { W, H } = state.size;
    dim(W, H, 0.45);
    text('PAUSED', W / 2, H * 0.4, 52, '#fff7e8', 'center', 900);
    text('The dawn holds its breath.', W / 2, H * 0.4 + 48, 17, 'rgba(255,247,232,0.9)', 'center', 600);
    text('P or Enter — resume · R — restart sortie · Esc — title', W / 2, H * 0.4 + 92, 16, '#ffb454', 'center', 700);
  }

  function drawDebrief(state) {
    const { W, H } = state.size;
    const run = state.run;
    const plane = state.plane;
    dim(W, H, 0.42);
    const w = Math.min(620, W * 0.88);
    const h = 470;
    const x = W / 2 - w / 2;
    const y = H / 2 - h / 2;
    panel(x, y, w, h, 18);
    ctx.fillStyle = 'rgba(13,28,40,0.94)';
    ctx.fill();
    ctx.strokeStyle = run.victory ? '#7ed491' : 'rgba(255,138,122,0.7)';
    ctx.lineWidth = 2;
    ctx.stroke();

    text(run.victory ? 'SORTIE COMPLETE' : 'SORTIE OVER', W / 2, y + 48, 34,
      run.victory ? '#7ed491' : '#ff8a7a', 'center', 900);
    text(run.mission.name, W / 2, y + 84, 16, '#ffb454', 'center', 700);
    wrapTextCentred(run.endReason, W / 2, y + 118, w - 90, 22, 16, 'rgba(255,247,232,0.94)');

    // Grade medallion.
    const gx = x + 96;
    const gy = y + 236;
    ctx.beginPath();
    ctx.arc(gx, gy, 52, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,180,84,0.14)';
    ctx.fill();
    ctx.strokeStyle = '#ffb454';
    ctx.lineWidth = 3;
    ctx.stroke();
    text(run.grade || 'D', gx, gy + 2, 54, '#ffb454', 'center', 900);
    text('GRADE', gx, gy + 72, 12, 'rgba(255,247,232,0.8)', 'center', 700);

    const rows = [
      ['Score', fmt.score(run.score)],
      ['Time', fmt.time(run.time) + ' of ' + fmt.time(run.mission.timeLimit)],
      ['Rings', String(run.ringsDone)],
      ['Fuel remaining', Math.round(plane.fuel) + '%'],
      ['Hull', Math.round(plane.hull) + '%'],
    ];
    if (run.victory) {
      rows.push(['Bonuses (time/fuel/hull)',
        '+' + fmt.score((run.timeBonus || 0) + (run.fuelBonus || 0) + (run.hullBonus || 0))]);
    }
    let ry = y + 176;
    for (const [label, value] of rows) {
      text(label, x + 190, ry, 16, 'rgba(255,247,232,0.82)', 'left', 600);
      text(value, x + w - 48, ry, 16.5, '#fff7e8', 'right', 800);
      ry += 34;
    }

    const nextHint = run.victory && state.hasNext
      ? 'Enter — next sortie · R — fly again · Esc — title'
      : 'Enter / R — fly again · Esc — title';
    text(nextHint, W / 2, y + h - 36, 16.5, '#ffb454', 'center', 800);
  }

  function wrapTextCentred(str, cx, y, maxW, lineH, size, colour) {
    ctx.font = '600 ' + size + 'px "Avenir Next", "Segoe UI", system-ui, sans-serif';
    const words = str.split(' ');
    let line = '';
    let ly = y;
    for (const word of words) {
      const trial = line ? line + ' ' + word : word;
      if (ctx.measureText(trial).width > maxW && line) {
        text(line, cx, ly, size, colour, 'center', 600);
        line = word;
        ly += lineH;
      } else {
        line = trial;
      }
    }
    if (line) text(line, cx, ly, size, colour, 'center', 600);
  }

  return { drawFlight, drawTitle, drawHelp, drawPause, drawDebrief };
};
