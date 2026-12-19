// Rendering: a pseudo-3D projected heightfield over a dawn sea, drawn
// with plain Canvas 2D. Camera-space terrain strips give perspective
// density where it matters; every object (rings, runway, trees, houses,
// clouds, the aircraft itself) is projected through the same lens.

window.SKY = window.SKY || {};

SKY.createRenderer = function createRenderer(canvas, world) {
  const ctx = canvas.getContext('2d');
  const cfg = SKY.CONFIG;
  let W = 1280;
  let H = 800;

  // Height cache: the analytic terrain sampled once into a grid, then
  // bilinearly read thousands of times per frame.
  const GRID_STEP = 30;
  const GRID_EXTENT = 4600;
  const GRID_N = Math.floor((GRID_EXTENT * 2) / GRID_STEP) + 1;
  const grid = new Float32Array(GRID_N * GRID_N);
  for (let iz = 0; iz < GRID_N; iz++) {
    for (let ix = 0; ix < GRID_N; ix++) {
      grid[iz * GRID_N + ix] = world.heightAt(-GRID_EXTENT + ix * GRID_STEP, -GRID_EXTENT + iz * GRID_STEP);
    }
  }
  function heightCached(x, z) {
    const gx = SKY.clamp((x + GRID_EXTENT) / GRID_STEP, 0, GRID_N - 1.001);
    const gz = SKY.clamp((z + GRID_EXTENT) / GRID_STEP, 0, GRID_N - 1.001);
    const ix = Math.floor(gx);
    const iz = Math.floor(gz);
    const fx = gx - ix;
    const fz = gz - iz;
    const a = grid[iz * GRID_N + ix];
    const b = grid[iz * GRID_N + ix + 1];
    const c = grid[(iz + 1) * GRID_N + ix];
    const d = grid[(iz + 1) * GRID_N + ix + 1];
    return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
  }

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();

  // Camera state rebuilt each frame from the plane.
  const cam = { x: 0, y: 100, z: 0, heading: 0, pitch: 0, bank: 0, focal: 800, horizonY: 360 };
  function setCamera(plane, time) {
    const fx = Math.sin(plane.heading);
    const fz = Math.cos(plane.heading);
    cam.x = plane.x - fx * cfg.camera.back;
    cam.z = plane.z - fz * cfg.camera.back;
    cam.y = plane.y + cfg.camera.up;
    cam.heading = plane.heading;
    cam.pitch = plane.pitch;
    cam.bank = plane.bank;
    cam.focal = H * cfg.camera.focal;
    const shake = plane.shake * Math.sin(time * 47) * 5;
    cam.horizonY = H * cfg.camera.horizon + plane.pitch * cam.focal * 0.52 + shake;
    cam.fx = fx;
    cam.fz = fz;
    cam.rx = fz;   // right vector
    cam.rz = -fx;
  }

  // Project a world point. Returns null behind the camera.
  function project(x, y, z) {
    const dx = x - cam.x;
    const dz = z - cam.z;
    const cz = dx * cam.fx + dz * cam.fz;
    if (cz < 6) return null;
    const cx = dx * cam.rx + dz * cam.rz;
    const cy = y - cam.y;
    let sx = W / 2 + (cx / cz) * cam.focal;
    let sy = cam.horizonY - (cy / cz) * cam.focal;
    // Roll the whole world gently against the bank.
    const roll = -cam.bank * 0.42;
    if (roll !== 0) {
      const ox = sx - W / 2;
      const oy = sy - H * 0.52;
      const cos = Math.cos(roll);
      const sin = Math.sin(roll);
      sx = W / 2 + ox * cos - oy * sin;
      sy = H * 0.52 + ox * sin + oy * cos;
    }
    return { x: sx, y: sy, z: cz, scale: cam.focal / cz };
  }

  function fogMix(dist) {
    return SKY.clamp((dist - cfg.terrain.fogStart) / (cfg.terrain.fogEnd - cfg.terrain.fogStart), 0, 1);
  }
  const FOG = [247, 205, 160];
  function fogged(r, g, b, dist) {
    const t = fogMix(dist) * 0.82;
    return 'rgb(' +
      Math.round(SKY.lerp(r, FOG[0], t)) + ',' +
      Math.round(SKY.lerp(g, FOG[1], t)) + ',' +
      Math.round(SKY.lerp(b, FOG[2], t)) + ')';
  }

  // Terrain colour by height band, slope shading and a stable per-cell
  // variation so fields and forest read as texture, not flat paint.
  // Height colour ramp, interpolated so coasts and slopes shade smoothly
  // instead of banding into mosaic tiles.
  const RAMP = [
    [-30, 16, 84, 116],   // deep sea
    [-9, 24, 112, 142],
    [-2.5, 38, 148, 168],
    [0.6, 74, 186, 186],  // shallows
    [2.2, 232, 210, 154], // wet sand
    [5, 240, 218, 162],   // beach
    [14, 128, 190, 98],   // meadow
    [34, 76, 158, 86],    // forest
    [66, 82, 140, 84],    // high pasture
    [104, 116, 122, 96],  // moor
    [138, 140, 128, 112], // rock
    [172, 238, 240, 242], // snowcap
  ];
  function rampColour(h) {
    if (h <= RAMP[0][0]) return RAMP[0].slice(1);
    for (let i = 1; i < RAMP.length; i++) {
      if (h <= RAMP[i][0]) {
        const a = RAMP[i - 1];
        const b = RAMP[i];
        const t = (h - a[0]) / (b[0] - a[0]);
        return [SKY.lerp(a[1], b[1], t), SKY.lerp(a[2], b[2], t), SKY.lerp(a[3], b[3], t)];
      }
    }
    return RAMP[RAMP.length - 1].slice(1);
  }

  function terrainColour(h, slope, wx, wz, dist, time) {
    const vary = SKY.hash2(Math.floor(wx / 55), Math.floor(wz / 55), world.seed + 9);
    let [r, g, b] = rampColour(h);
    if (h >= 5 && h < 58 && vary > 0.72) { r += 22; g += 15; b -= 7; } // sunlit fields
    if (h >= 5 && vary < 0.16) { r -= 13; g -= 10; }                   // shaded woods
    if (h < 1.2) { const m = 0.96 + vary * 0.07; r *= m; g *= m; b *= m; }
    // Dawn sun from the east: east-facing slopes glow, west slopes cool.
    const shade = SKY.clamp(1 - slope * 0.55, 0.62, 1.22);
    r *= shade; g *= shade; b *= shade * 0.99;
    if (h < 1.2) {
      // Sea glints that twinkle with time.
      const glint = SKY.hash2(Math.floor(wx / 38), Math.floor(wz / 38), world.seed + Math.floor(time * 1.4));
      if (glint > 0.96) { r += 42; g += 38; b += 26; }
    }
    return fogged(r, g, b, dist);
  }

  function drawSky(plane, time) {
    const grad = ctx.createLinearGradient(0, 0, 0, Math.max(1, cam.horizonY + H * 0.24));
    grad.addColorStop(0, '#24507e');
    grad.addColorStop(0.42, '#5d9ec9');
    grad.addColorStop(0.74, '#a8d3e6');
    grad.addColorStop(0.94, '#ffd9a0');
    grad.addColorStop(1, '#ffb27a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // The dawn sun sits in the east; it swings across the sky as you turn.
    const sunBearing = Math.PI / 2;
    const rel = SKY.angleDelta(plane.heading, sunBearing);
    if (Math.abs(rel) < 1.9) {
      const sx = W / 2 + Math.tan(rel) * cam.focal * 0.9;
      const sy = cam.horizonY - H * 0.13;
      const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, H * 0.55);
      glow.addColorStop(0, 'rgba(255,236,190,0.95)');
      glow.addColorStop(0.12, 'rgba(255,196,110,0.55)');
      glow.addColorStop(1, 'rgba(255,170,90,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);
      ctx.beginPath();
      ctx.arc(sx, sy, H * 0.035, 0, Math.PI * 2);
      ctx.fillStyle = '#fff3cf';
      ctx.fill();
    }

    // A few high birds, wheeling over the water.
    ctx.strokeStyle = 'rgba(30,48,66,0.55)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 7; i++) {
      const bx = W * (0.14 + i * 0.11) + Math.sin(time * 0.24 + i * 1.7) * 26;
      const by = H * (0.13 + (i % 3) * 0.045) + Math.cos(time * 0.4 + i) * 7;
      const flap = Math.sin(time * 6 + i * 2.1) * 3.4;
      ctx.beginPath();
      ctx.moveTo(bx - 8, by + flap);
      ctx.quadraticCurveTo(bx - 2, by - 2, bx, by);
      ctx.quadraticCurveTo(bx + 2, by - 2, bx + 8, by + flap);
      ctx.stroke();
    }
  }

  function drawTerrain(time) {
    // Camera-space strips: rows grow geometrically with distance, columns
    // fan across the view. Far rows first so near ground paints over.
    const ROWS = 66;
    const COLS = 98;
    const halfFovTan = (W / 2) / cam.focal + 0.22;
    const rowDist = [];
    for (let i = 0; i <= ROWS; i++) {
      const t = i / ROWS;
      rowDist.push(16 * Math.pow(cfg.terrain.range / 16, t * t * 0.72 + t * 0.28));
    }
    // Sample the strip vertices once, reuse between quads.
    const verts = [];
    for (let r = 0; r <= ROWS; r++) {
      const dist = rowDist[r];
      const row = [];
      for (let c = 0; c <= COLS; c++) {
        const side = ((c / COLS) * 2 - 1) * halfFovTan * dist;
        const wx = cam.x + cam.fx * dist + cam.rx * side;
        const wz = cam.z + cam.fz * dist + cam.rz * side;
        const h = heightCached(wx, wz);
        const p = project(wx, Math.max(h, -1.5), wz);
        row.push({ p, h, wx, wz, dist });
      }
      verts.push(row);
    }
    for (let r = ROWS - 1; r >= 0; r--) {
      const near = verts[r];
      const far = verts[r + 1];
      for (let c = 0; c < COLS; c++) {
        const a = near[c];
        const b = near[c + 1];
        const d = far[c + 1];
        const e = far[c];
        if (!a.p || !b.p || !d.p || !e.p) continue;
        const hMid = (a.h + b.h + d.h + e.h) / 4;
        const slope = ((b.h - a.h) + (d.h - e.h)) / Math.max(18, a.dist * 0.06);
        ctx.fillStyle = terrainColour(hMid, slope, (a.wx + d.wx) / 2, (a.wz + d.wz) / 2, a.dist, time);
        ctx.beginPath();
        ctx.moveTo(a.p.x, a.p.y + 1.5);
        ctx.lineTo(b.p.x, b.p.y + 1.5);
        ctx.lineTo(d.p.x, d.p.y);
        ctx.lineTo(e.p.x, e.p.y);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  function poly(points, fill, stroke, lineWidth) {
    ctx.beginPath();
    points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth || 1; ctx.stroke(); }
  }

  function drawRunway(time) {
    const r = world.runway;
    const hw = r.width / 2;
    const hl = r.length / 2;
    const y = r.elevation + 0.6;
    const corners = [
      project(r.x - hw, y, r.z - hl), project(r.x + hw, y, r.z - hl),
      project(r.x + hw, y, r.z + hl), project(r.x - hw, y, r.z + hl),
    ];
    if (corners.some((p) => !p)) {
      // Too close to project whole: draw the visible threshold instead.
    } else {
      poly(corners, '#3c4652', 'rgba(255,247,232,0.85)', 2);
      // Apron beside the tower end.
      const apron = [
        project(r.x + hw, y, r.z + 60), project(r.x + hw + 74, y, r.z + 60),
        project(r.x + hw + 74, y, r.z + 300), project(r.x + hw, y, r.z + 300),
      ];
      if (apron.every(Boolean)) poly(apron, '#4a545f');
    }
    // Centreline dashes and threshold stripes, projected segment by segment.
    ctx.fillStyle = 'rgba(255,247,232,0.92)';
    for (let z = -hl + 26; z < hl - 20; z += 44) {
      const dash = [
        project(r.x - 1.4, y + 0.2, r.z + z), project(r.x + 1.4, y + 0.2, r.z + z),
        project(r.x + 1.4, y + 0.2, r.z + z + 22), project(r.x - 1.4, y + 0.2, r.z + z + 22),
      ];
      if (dash.every(Boolean)) poly(dash, 'rgba(255,247,232,0.92)');
    }
    for (const endZ of [-hl + 8, hl - 34]) {
      for (let i = -3; i <= 3; i++) {
        if (i === 0) continue;
        const stripe = [
          project(r.x + i * 5.4 - 1.7, y + 0.2, r.z + endZ),
          project(r.x + i * 5.4 + 1.7, y + 0.2, r.z + endZ),
          project(r.x + i * 5.4 + 1.7, y + 0.2, r.z + endZ + 26),
          project(r.x + i * 5.4 - 1.7, y + 0.2, r.z + endZ + 26),
        ];
        if (stripe.every(Boolean)) poly(stripe, 'rgba(255,247,232,0.95)');
      }
    }
    // Edge lights, amber, pulsing gently; green at the thresholds.
    for (let z = -hl; z <= hl; z += 52) {
      for (const sx of [-hw - 2.5, hw + 2.5]) {
        const p = project(r.x + sx, y + 1.2, r.z + z);
        if (!p) continue;
        const glow = 0.65 + 0.35 * Math.sin(time * 2.4 + z * 0.05);
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1.4, p.scale * 1.15), 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,180,84,' + glow.toFixed(2) + ')';
        ctx.fill();
      }
    }
    // PAPI-style approach lights beside the south threshold.
    for (let i = 0; i < 4; i++) {
      const p = project(r.x - hw - 12 - i * 7, y + 1.4, r.z - hl + 30);
      if (!p) continue;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1.8, p.scale * 1.5), 0, Math.PI * 2);
      ctx.fillStyle = i < 2 ? '#ff5a4e' : '#ffffff';
      ctx.fill();
    }
    // Windsock by the apron, streaming with the dawn breeze.
    const poleBase = project(r.x + hw + 30, y, r.z + 120);
    const poleTop = project(r.x + hw + 30, y + 15, r.z + 120);
    if (poleBase && poleTop) {
      ctx.strokeStyle = '#e8e2d4';
      ctx.lineWidth = Math.max(1, poleTop.scale * 0.5);
      ctx.beginPath(); ctx.moveTo(poleBase.x, poleBase.y); ctx.lineTo(poleTop.x, poleTop.y); ctx.stroke();
      const flutter = Math.sin(time * 3.2) * 2.2;
      const sockEnd = project(r.x + hw + 30 + 13, y + 13.4 + flutter * 0.2, r.z + 124);
      if (sockEnd) {
        ctx.strokeStyle = '#ff7a3c';
        ctx.lineWidth = Math.max(2, poleTop.scale * 1.5);
        ctx.beginPath(); ctx.moveTo(poleTop.x, poleTop.y); ctx.lineTo(sockEnd.x, sockEnd.y); ctx.stroke();
      }
    }
  }

  function drawCargoTarget(time) {
    const t = world.cargoTarget;
    const colours = ['rgba(255,107,87,0.9)', 'rgba(255,247,232,0.85)', 'rgba(255,180,84,0.8)'];
    for (let i = t.radii.length - 1; i >= 0; i--) {
      const pts = [];
      let ok = true;
      for (let a = 0; a < 28; a++) {
        const ang = (a / 28) * Math.PI * 2;
        const x = t.x + Math.cos(ang) * t.radii[i];
        const z = t.z + Math.sin(ang) * t.radii[i];
        const p = project(x, heightCached(x, z) + 1.2, z);
        if (!p) { ok = false; break; }
        pts.push(p);
      }
      if (ok) poly(pts, null, colours[i], Math.max(1.6, 2600 / Math.max(60, pts[0].z)));
    }
    // A smoke flare marks the spot from far away.
    const base = project(t.x, t.y + 2, t.z);
    if (base && base.z < 2400) {
      for (let i = 0; i < 6; i++) {
        const rise = ((time * 14 + i * 17) % 92);
        const p = project(t.x + Math.sin(time + i) * 3, t.y + 4 + rise, t.z);
        if (!p) continue;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(2, p.scale * (3 + rise * 0.09)), 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,122,60,' + (0.34 * (1 - rise / 92)).toFixed(2) + ')';
        ctx.fill();
      }
    }
  }

  function drawRing(ring, isNext, time) {
    const centre = project(ring.x, ring.y, ring.z);
    if (!centre || centre.z > 3200) return;
    const rx = Math.cos(ring.heading);
    const rz = -Math.sin(ring.heading);
    const pts = [];
    for (let i = 0; i <= 30; i++) {
      const a = (i / 30) * Math.PI * 2;
      const x = ring.x + rx * Math.cos(a) * ring.radius;
      const z = ring.z + rz * Math.cos(a) * ring.radius;
      const y = ring.y + Math.sin(a) * ring.radius;
      const p = project(x, y, z);
      if (!p) return;
      pts.push(p);
    }
    const pulse = isNext ? 0.72 + 0.28 * Math.sin(time * 4.2) : 1;
    let colour;
    if (ring.passed) colour = 'rgba(94,220,150,0.5)';
    else if (isNext) colour = 'rgba(255,180,84,' + pulse.toFixed(2) + ')';
    else colour = 'rgba(46,196,182,0.62)';
    if (isNext && !ring.passed) {
      // Soft disc so the hoop reads as a target, not a wire.
      poly(pts, 'rgba(255,196,110,0.10)');
    }
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.lineJoin = 'round';
    // Halo first, then the hoop itself, so the ring glows against terrain.
    ctx.strokeStyle = ring.passed ? 'rgba(94,220,150,0.22)'
      : isNext ? 'rgba(255,170,70,0.34)' : 'rgba(46,196,182,0.20)';
    ctx.lineWidth = SKY.clamp(centre.scale * 6.5, 5, 30);
    ctx.stroke();
    ctx.strokeStyle = colour;
    ctx.lineWidth = SKY.clamp(centre.scale * 3.4, 2.6, 17);
    ctx.stroke();
    // Bright core line.
    ctx.strokeStyle = ring.passed ? 'rgba(220,255,230,0.55)' : 'rgba(255,248,225,0.9)';
    ctx.lineWidth = SKY.clamp(centre.scale * 0.9, 1, 5);
    ctx.stroke();
    // Four lamps around the hoop.
    for (let i = 0; i < 4; i++) {
      const p = pts[i * 7 + 2];
      ctx.beginPath();
      ctx.arc(p.x, p.y, SKY.clamp(centre.scale * 1.5, 1.6, 7), 0, Math.PI * 2);
      ctx.fillStyle = isNext ? '#ffe9b8' : 'rgba(210,255,248,0.85)';
      ctx.fill();
    }
    if (ring.flash > 0) {
      ctx.beginPath();
      ctx.arc(centre.x, centre.y, centre.scale * ring.radius * (1.15 - ring.flash * 0.3), 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(160,255,190,' + (ring.flash * 0.8).toFixed(2) + ')';
      ctx.lineWidth = 4;
      ctx.stroke();
    }
  }

  function drawTree(tree) {
    const base = project(tree.x, tree.y, tree.z);
    if (!base || base.z > 1150) return;
    const s = base.scale * tree.size;
    if (s < 2.2) return;
    const top = project(tree.x, tree.y + tree.size, tree.z);
    if (!top) return;
    const green = tree.tone > 0.6 ? '#2e6b45' : tree.tone > 0.3 ? '#37784c' : '#275c3c';
    ctx.fillStyle = green;
    for (let tier = 0; tier < 3; tier++) {
      const ty = base.y - (base.y - top.y) * (tier / 3);
      const halfW = s * 0.34 * (1 - tier * 0.26);
      const tierH = (base.y - top.y) / 2.6;
      ctx.beginPath();
      ctx.moveTo(base.x - halfW, ty);
      ctx.lineTo(base.x + halfW, ty);
      ctx.lineTo(base.x, ty - tierH);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#6b4a2f';
    ctx.fillRect(base.x - Math.max(0.7, s * 0.045), base.y - s * 0.12, Math.max(1.4, s * 0.09), s * 0.14);
  }

  function drawHouse(house) {
    const base = project(house.x, house.y, house.z);
    if (!base || base.z > 1500) return;
    const w = base.scale * 17;
    const h = base.scale * 9;
    if (w < 3) return;
    const wall = house.tone > 0.5 ? '#f3e3c2' : '#e9d8e8';
    const roof = house.tone > 0.5 ? '#b5523c' : '#7a4a63';
    ctx.fillStyle = wall;
    ctx.fillRect(base.x - w / 2, base.y - h, w, h);
    ctx.fillStyle = roof;
    ctx.beginPath();
    ctx.moveTo(base.x - w * 0.62, base.y - h);
    ctx.lineTo(base.x + w * 0.62, base.y - h);
    ctx.lineTo(base.x, base.y - h * 1.75);
    ctx.closePath();
    ctx.fill();
    // Lit windows: dawn, somebody is making tea.
    ctx.fillStyle = 'rgba(255,196,92,0.95)';
    const win = Math.max(1.2, w * 0.13);
    ctx.fillRect(base.x - w * 0.3, base.y - h * 0.62, win, win);
    ctx.fillRect(base.x + w * 0.16, base.y - h * 0.62, win, win);
  }

  function drawLandmark(lm, time) {
    const base = project(lm.x, lm.y, lm.z);
    if (!base || base.z > 2600) return;
    const s = base.scale;
    if (lm.kind === 'lighthouse') {
      const hgt = s * 54;
      const wdt = Math.max(3, s * 11);
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = i % 2 ? '#e8e2d4' : '#c94f3d';
        const y0 = base.y - (hgt / 4) * i;
        const taper = 1 - i * 0.13;
        ctx.fillRect(base.x - (wdt * taper) / 2, y0 - hgt / 4, wdt * taper, hgt / 4 + 1);
      }
      ctx.fillStyle = '#2b3540';
      ctx.fillRect(base.x - wdt * 0.34, base.y - hgt - s * 7, wdt * 0.68, s * 7);
      const beam = 0.5 + 0.5 * Math.sin(time * 0.9);
      ctx.beginPath();
      ctx.arc(base.x, base.y - hgt - s * 3.5, Math.max(2, s * 3.4), 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,232,160,' + (0.45 + beam * 0.55).toFixed(2) + ')';
      ctx.fill();
    } else if (lm.kind === 'tower') {
      const hgt = s * 42;
      const wdt = Math.max(3, s * 13);
      ctx.fillStyle = '#e6ddcb';
      ctx.fillRect(base.x - wdt / 2, base.y - hgt, wdt, hgt);
      ctx.fillStyle = '#33566b';
      ctx.fillRect(base.x - wdt * 0.72, base.y - hgt - s * 9, wdt * 1.44, s * 9);
      ctx.fillStyle = 'rgba(170,225,240,0.95)';
      ctx.fillRect(base.x - wdt * 0.6, base.y - hgt - s * 7.6, wdt * 1.2, s * 5.4);
      ctx.fillStyle = '#c94f3d';
      ctx.beginPath();
      ctx.moveTo(base.x - wdt * 0.8, base.y - hgt - s * 9);
      ctx.lineTo(base.x + wdt * 0.8, base.y - hgt - s * 9);
      ctx.lineTo(base.x, base.y - hgt - s * 16);
      ctx.closePath();
      ctx.fill();
    } else if (lm.kind === 'hangar') {
      const wdt = s * 62;
      const hgt = s * 21;
      ctx.fillStyle = '#7d8b96';
      ctx.beginPath();
      ctx.moveTo(base.x - wdt / 2, base.y);
      ctx.quadraticCurveTo(base.x, base.y - hgt * 1.9, base.x + wdt / 2, base.y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#5b6a75';
      ctx.fillRect(base.x - wdt * 0.3, base.y - hgt * 0.92, wdt * 0.6, hgt * 0.92);
      ctx.fillStyle = '#ffb454';
      ctx.font = '700 ' + Math.max(5, s * 6) + 'px system-ui, sans-serif';
      ctx.textAlign = 'center';
      if (s * 6 > 6) ctx.fillText('SOLMARA', base.x, base.y - hgt * 1.28);
    } else if (lm.kind === 'windmill') {
      const hgt = s * 46;
      ctx.strokeStyle = '#e8e2d4';
      ctx.lineWidth = Math.max(1.4, s * 2.2);
      ctx.beginPath();
      ctx.moveTo(base.x - s * 7, base.y);
      ctx.lineTo(base.x, base.y - hgt);
      ctx.lineTo(base.x + s * 7, base.y);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(240,238,230,0.92)';
      ctx.lineWidth = Math.max(1.2, s * 1.7);
      for (let i = 0; i < 3; i++) {
        const a = time * 0.7 + (i * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.moveTo(base.x, base.y - hgt);
        ctx.lineTo(base.x + Math.cos(a) * s * 21, base.y - hgt + Math.sin(a) * s * 21);
        ctx.stroke();
      }
    } else if (lm.kind === 'beacon') {
      const hgt = s * 30;
      ctx.fillStyle = '#e8e2d4';
      ctx.fillRect(base.x - Math.max(1.6, s * 3), base.y - hgt, Math.max(3.2, s * 6), hgt);
      const blink = Math.sin(time * 2.6) > 0.4;
      ctx.beginPath();
      ctx.arc(base.x, base.y - hgt - s * 3, Math.max(2, s * 3), 0, Math.PI * 2);
      ctx.fillStyle = blink ? '#7df0c8' : 'rgba(125,240,200,0.25)';
      ctx.fill();
    }
  }

  function drawBoat(boat, time) {
    const p = project(boat.x, 1.5, boat.z);
    if (!p || p.z > 2400) return;
    const s = p.scale;
    if (s * 16 < 3) return;
    const bob = Math.sin(time * 1.3 + boat.x * 0.01) * s * 0.7;
    ctx.fillStyle = boat.tone > 0.5 ? '#8a4a38' : '#33566b';
    ctx.beginPath();
    ctx.moveTo(p.x - s * 9, p.y + bob);
    ctx.lineTo(p.x + s * 9, p.y + bob);
    ctx.lineTo(p.x + s * 6, p.y + s * 3.4 + bob);
    ctx.lineTo(p.x - s * 6, p.y + s * 3.4 + bob);
    ctx.closePath();
    ctx.fill();
    // Sail catching first light.
    ctx.fillStyle = 'rgba(255,248,232,0.96)';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - s * 17 + bob);
    ctx.lineTo(p.x, p.y + bob);
    ctx.lineTo(p.x + s * 8, p.y + bob);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,180,84,0.9)';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - s * 17 + bob);
    ctx.lineTo(p.x, p.y + bob);
    ctx.lineTo(p.x - s * 5.5, p.y + bob);
    ctx.closePath();
    ctx.fill();
  }

  function drawCloud(cloud, time) {
    const p = project(cloud.x, cloud.y, cloud.z);
    if (!p || p.z > 4200 || p.z < 320) return; // inside a cloud: whiteout, skip
    const s = Math.min(p.scale * cloud.size, 300);
    if (s < 6) return;
    const rng = SKY.makeRng(Math.floor(cloud.seed));
    ctx.fillStyle = 'rgba(255,250,242,0.76)';
    for (let i = 0; i < cloud.puffs; i++) {
      const ox = (rng() - 0.5) * s * 1.35;
      const oy = (rng() - 0.5) * s * 0.3;
      const r = s * (0.18 + rng() * 0.17);
      ctx.beginPath();
      ctx.ellipse(p.x + ox, p.y + oy, r * 1.45, r * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Warm underlight from the dawn.
    ctx.fillStyle = 'rgba(255,196,140,0.35)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + s * 0.13, s * 0.62, s * 0.13, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawShadow(plane) {
    const groundY = Math.max(heightCached(plane.x, plane.z), 0);
    const p = project(plane.x, groundY + 0.8, plane.z);
    if (!p) return;
    const height = Math.max(0, plane.y - groundY);
    const fade = SKY.clamp(1 - height / 420, 0.08, 0.5);
    const wdt = p.scale * 21 * (1 + height / 260);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(-plane.bank * 0.3);
    ctx.beginPath();
    ctx.ellipse(0, 0, wdt, wdt * 0.22, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(10,30,40,' + fade.toFixed(2) + ')';
    ctx.fill();
    ctx.restore();
  }

  // The aircraft: a little dawn-patrol monoplane seen from behind-above,
  // banking and pitching with the controls, prop a translucent blur.
  function drawPlane(plane, time, particles) {
    const unit = H / 800;
    const cx = W / 2;
    const cy = H * 0.635 - plane.pitch * H * 0.055 + Math.sin(time * 2.1) * 1.6 * unit;
    const span = 300 * unit;             // wingtip to wingtip
    const bankVis = plane.bank * 0.92;
    const pitchSquash = 1 - Math.abs(plane.pitch) * 0.34;

    // Exhaust puffs and wingtip vapour feed the particle pool.
    if (particles && !plane.onGround && plane.speed > 30) {
      if (Math.random() < 0.75) {
        particles.spawn(cx + Math.sin(bankVis) * 14 * unit, cy + 16 * unit, {
          vx: (Math.random() - 0.5) * 12, vy: 46 + Math.random() * 26,
          life: 0.55, size: 4.5 * unit, growth: 16 * unit,
          colour: 'rgba(240,240,238,', alpha: 0.30,
        });
      }
      if (Math.abs(plane.bank) > 0.55 && plane.speed > 52) {
        for (const sideSign of [-1, 1]) {
          const tx = cx + Math.cos(bankVis) * sideSign * span * 0.5;
          const ty = cy + Math.sin(bankVis) * sideSign * span * 0.5 + 4 * unit;
          particles.spawn(tx, ty, {
            vx: -Math.sin(bankVis) * sideSign * 8, vy: 58,
            life: 0.8, size: 3.2 * unit, growth: 11 * unit,
            colour: 'rgba(255,252,246,', alpha: 0.42,
          });
        }
      }
    }

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(bankVis);
    ctx.scale(1, pitchSquash);

    const cream = '#f6ead2';
    const creamShade = '#dcc9a4';
    const coral = '#e85d43';
    const coralDark = '#c2432f';
    const teal = '#1f7a72';
    const ink = '#20303e';

    // Tailplane.
    ctx.fillStyle = coral;
    ctx.beginPath();
    ctx.moveTo(-span * 0.185, 44 * unit);
    ctx.lineTo(-span * 0.05, 30 * unit);
    ctx.lineTo(span * 0.05, 30 * unit);
    ctx.lineTo(span * 0.185, 44 * unit);
    ctx.lineTo(span * 0.165, 54 * unit);
    ctx.lineTo(-span * 0.165, 54 * unit);
    ctx.closePath();
    ctx.fill();

    // Main wing with dihedral, coral tips and aileron lines.
    const wingY = 6 * unit;
    const tipY = wingY - 17 * unit;
    const wingGrad = ctx.createLinearGradient(-span / 2, 0, span / 2, 0);
    wingGrad.addColorStop(0, creamShade);
    wingGrad.addColorStop(0.5, cream);
    wingGrad.addColorStop(1, creamShade);
    ctx.fillStyle = wingGrad;
    ctx.beginPath();
    ctx.moveTo(-span / 2, tipY);
    ctx.lineTo(-span * 0.07, wingY - 13 * unit);
    ctx.lineTo(span * 0.07, wingY - 13 * unit);
    ctx.lineTo(span / 2, tipY);
    ctx.lineTo(span / 2, tipY + 17 * unit);
    ctx.lineTo(span * 0.07, wingY + 15 * unit);
    ctx.lineTo(-span * 0.07, wingY + 15 * unit);
    ctx.lineTo(-span / 2, tipY + 17 * unit);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,70,45,0.35)';
    ctx.lineWidth = 1.4 * unit;
    ctx.stroke();
    // Coral wingtips + teal cheatline.
    for (const sgn of [-1, 1]) {
      ctx.fillStyle = coral;
      ctx.beginPath();
      ctx.moveTo(sgn * span / 2, tipY);
      ctx.lineTo(sgn * span * 0.385, tipY + 6.5 * unit);
      ctx.lineTo(sgn * span * 0.385, tipY + 22 * unit);
      ctx.lineTo(sgn * span / 2, tipY + 17 * unit);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(90,70,45,0.4)';
      ctx.beginPath();
      ctx.moveTo(sgn * span * 0.2, wingY + 2 * unit);
      ctx.lineTo(sgn * span * 0.37, tipY + 15 * unit);
      ctx.stroke();
      // Roundels.
      ctx.beginPath();
      ctx.arc(sgn * span * 0.3, wingY + 1 * unit, 11 * unit, 0, Math.PI * 2);
      ctx.fillStyle = teal;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(sgn * span * 0.3, wingY + 1 * unit, 5.5 * unit, 0, Math.PI * 2);
      ctx.fillStyle = '#ffb454';
      ctx.fill();
      // Navigation lights: port red, starboard green, strobing.
      const strobe = Math.sin(time * 7) > 0.82;
      ctx.beginPath();
      ctx.arc(sgn * span * 0.495, tipY + 8 * unit, (strobe ? 4.6 : 3) * unit, 0, Math.PI * 2);
      ctx.fillStyle = sgn < 0 ? '#ff4b3e' : '#3ee08a';
      ctx.fill();
    }

    // Fuselage: tapered body from tail to engine cowling.
    const bodyGrad = ctx.createLinearGradient(-26 * unit, 0, 26 * unit, 0);
    bodyGrad.addColorStop(0, creamShade);
    bodyGrad.addColorStop(0.45, cream);
    bodyGrad.addColorStop(1, '#c9b088');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(-7 * unit, 52 * unit);
    ctx.quadraticCurveTo(-24 * unit, 18 * unit, -25 * unit, -16 * unit);
    ctx.quadraticCurveTo(-24 * unit, -44 * unit, -13 * unit, -58 * unit);
    ctx.lineTo(13 * unit, -58 * unit);
    ctx.quadraticCurveTo(24 * unit, -44 * unit, 25 * unit, -16 * unit);
    ctx.quadraticCurveTo(24 * unit, 18 * unit, 7 * unit, 52 * unit);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,70,45,0.4)';
    ctx.lineWidth = 1.4 * unit;
    ctx.stroke();

    // Teal spine stripe.
    ctx.fillStyle = teal;
    ctx.beginPath();
    ctx.moveTo(-6 * unit, 50 * unit);
    ctx.quadraticCurveTo(-9 * unit, 6 * unit, -8 * unit, -34 * unit);
    ctx.lineTo(8 * unit, -34 * unit);
    ctx.quadraticCurveTo(9 * unit, 6 * unit, 6 * unit, 50 * unit);
    ctx.closePath();
    ctx.fill();

    // Vertical fin with a sun badge.
    ctx.fillStyle = coral;
    ctx.beginPath();
    ctx.moveTo(-3 * unit, 52 * unit);
    ctx.quadraticCurveTo(-4 * unit, 22 * unit, -2 * unit, 12 * unit);
    ctx.lineTo(9 * unit, 16 * unit);
    ctx.quadraticCurveTo(10 * unit, 36 * unit, 7 * unit, 52 * unit);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = coralDark;
    ctx.fillRect(6.4 * unit, 17 * unit, 2.6 * unit, 34 * unit);
    ctx.beginPath();
    ctx.arc(2.5 * unit, 30 * unit, 5.2 * unit, 0, Math.PI * 2);
    ctx.fillStyle = '#ffd98a';
    ctx.fill();

    // Canopy: glass with a dawn highlight and the pilot's silhouette.
    const glass = ctx.createLinearGradient(-15 * unit, -40 * unit, 15 * unit, -6 * unit);
    glass.addColorStop(0, '#bfe6f2');
    glass.addColorStop(0.55, '#5d94ad');
    glass.addColorStop(1, '#2e5a72');
    ctx.fillStyle = glass;
    ctx.beginPath();
    ctx.ellipse(0, -22 * unit, 15.5 * unit, 21 * unit, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2 * unit;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -26 * unit, 6.4 * unit, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(24,38,50,0.85)';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-6 * unit, -33 * unit, 5 * unit, 9 * unit, -0.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fill();
    // Canopy frame bars.
    ctx.strokeStyle = 'rgba(24,38,50,0.7)';
    ctx.lineWidth = 1.6 * unit;
    ctx.beginPath();
    ctx.moveTo(-15 * unit, -22 * unit);
    ctx.lineTo(15 * unit, -22 * unit);
    ctx.stroke();

    // Engine cowling and exhaust stubs.
    ctx.fillStyle = coral;
    ctx.beginPath();
    ctx.ellipse(0, -56 * unit, 17 * unit, 11 * unit, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = ink;
    ctx.fillRect(-19 * unit, -50 * unit, 5 * unit, 9 * unit);
    ctx.fillRect(14 * unit, -50 * unit, 5 * unit, 9 * unit);

    // Propeller: translucent disc plus two blurred blades.
    const propR = 47 * unit;
    ctx.beginPath();
    ctx.ellipse(0, -62 * unit, propR, propR * 0.34, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(40,44,50,0.16)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(40,44,50,0.28)';
    ctx.lineWidth = 1.6 * unit;
    ctx.stroke();
    for (let i = 0; i < 2; i++) {
      const a = plane.propAngle + i * Math.PI;
      const bx = Math.cos(a) * propR;
      const by = -62 * unit + Math.sin(a) * propR * 0.34;
      ctx.strokeStyle = 'rgba(34,30,26,0.75)';
      ctx.lineWidth = 5.5 * unit;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -62 * unit);
      ctx.lineTo(bx, by);
      ctx.stroke();
      ctx.strokeStyle = '#ffb454';
      ctx.lineWidth = 5.5 * unit;
      ctx.beginPath();
      ctx.moveTo(bx * 0.86, -62 * unit + (by + 62 * unit) * 0.86);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, -62 * unit, 6.5 * unit, 0, Math.PI * 2);
    ctx.fillStyle = '#8a4a38';
    ctx.fill();

    // Landing gear with spats, always down on this little bush plane.
    for (const sgn of [-1, 1]) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = 3.4 * unit;
      ctx.beginPath();
      ctx.moveTo(sgn * 13 * unit, 12 * unit);
      ctx.lineTo(sgn * 30 * unit, 34 * unit);
      ctx.stroke();
      ctx.fillStyle = coral;
      ctx.beginPath();
      ctx.ellipse(sgn * 31 * unit, 38 * unit, 7.5 * unit, 10 * unit, sgn * 0.16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.ellipse(sgn * 31 * unit, 45 * unit, 6 * unit, 4.6 * unit, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Boost flames lick from the exhausts.
    if (plane.boosting) {
      for (const sgn of [-1, 1]) {
        const fx = cx + Math.cos(bankVis) * sgn * 17 * unit - Math.sin(bankVis) * -46 * unit;
        const fy = cy + Math.sin(bankVis) * sgn * 17 * unit + Math.cos(bankVis) * -46 * unit;
        const len = (30 + Math.random() * 26) * unit;
        const grad = ctx.createLinearGradient(fx, fy, fx, fy + len);
        grad.addColorStop(0, 'rgba(255,220,150,0.9)');
        grad.addColorStop(0.5, 'rgba(255,140,60,0.55)');
        grad.addColorStop(1, 'rgba(255,90,40,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(fx - 4 * unit, fy);
        ctx.lineTo(fx + 4 * unit, fy);
        ctx.lineTo(fx, fy + len);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  function drawCrate(crate) {
    const p = project(crate.x, crate.y, crate.z);
    if (!p) return;
    const s = Math.max(3, p.scale * 7);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(crate.spin);
    ctx.fillStyle = '#a4713e';
    ctx.fillRect(-s / 2, -s / 2, s, s);
    ctx.strokeStyle = '#6e4a26';
    ctx.lineWidth = Math.max(1, s * 0.09);
    ctx.strokeRect(-s / 2, -s / 2, s, s);
    ctx.beginPath();
    ctx.moveTo(-s / 2, -s / 2); ctx.lineTo(s / 2, s / 2);
    ctx.moveTo(s / 2, -s / 2); ctx.lineTo(-s / 2, s / 2);
    ctx.stroke();
    ctx.restore();
    // Parachute canopy.
    ctx.beginPath();
    ctx.arc(p.x, p.y - s * 0.95, s * 0.85, Math.PI, 0);
    ctx.fillStyle = 'rgba(255,180,84,0.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,70,45,0.6)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(p.x - s * 0.85, p.y - s * 0.95); ctx.lineTo(p.x, p.y - s * 0.4);
    ctx.moveTo(p.x + s * 0.85, p.y - s * 0.95); ctx.lineTo(p.x, p.y - s * 0.4);
    ctx.stroke();
  }

  // Full scene. `view` carries plane, run, time and the particle pool.
  function draw(view) {
    const plane = view.plane;
    const time = view.time;
    setCamera(plane, time);
    drawSky(plane, time);
    drawTerrain(time);
    drawCargoTarget(time);
    drawRunway(time);

    // Objects sorted far to near so overlap reads correctly.
    const drawables = [];
    for (const tree of world.trees) {
      const d = Math.hypot(tree.x - cam.x, tree.z - cam.z);
      if (d < 1200) drawables.push({ d, fn: () => drawTree(tree) });
    }
    for (const house of world.houses) {
      const d = Math.hypot(house.x - cam.x, house.z - cam.z);
      if (d < 1700) drawables.push({ d, fn: () => drawHouse(house) });
    }
    for (const lm of world.landmarks) {
      const d = Math.hypot(lm.x - cam.x, lm.z - cam.z);
      if (d < 2800) drawables.push({ d, fn: () => drawLandmark(lm, time) });
    }
    for (const boat of world.boats) {
      const d = Math.hypot(boat.x - cam.x, boat.z - cam.z);
      if (d < 2600) drawables.push({ d, fn: () => drawBoat(boat, time) });
    }
    drawables.sort((a, b) => b.d - a.d);
    for (const item of drawables) item.fn();

    const nextRing = view.nextRing || null;
    const sortedRings = world.rings.slice().sort((a, b) =>
      Math.hypot(b.x - cam.x, b.z - cam.z) - Math.hypot(a.x - cam.x, a.z - cam.z));
    for (const ring of sortedRings) drawRing(ring, ring === nextRing, time);

    if (view.crate) drawCrate(view.crate);

    drawShadow(plane);

    // Clouds after terrain, before the plane, so we can skim their tops.
    const clouds = world.clouds
      .map((c) => ({ c, d: Math.hypot(c.x - cam.x, c.z - cam.z) }))
      .filter((o) => o.d < 4400)
      .sort((a, b) => b.d - a.d);
    for (const o of clouds) drawCloud(o.c, time);

    if (view.particles) view.particles.draw(ctx);
    drawPlane(plane, time, view.particles);
  }

  return {
    draw,
    project,
    heightCached,
    get size() { return { W, H }; },
    ctx,
  };
};

// Screen-space particle pool: exhaust, vapour trails, ring bursts, smoke.
SKY.createParticles = function createParticles() {
  const pool = [];
  return {
    spawn(x, y, opts) {
      if (pool.length > 420) pool.shift();
      pool.push({
        x, y,
        vx: opts.vx || 0,
        vy: opts.vy || 0,
        life: opts.life || 0.6,
        age: 0,
        size: opts.size || 4,
        growth: opts.growth || 10,
        colour: opts.colour || 'rgba(255,255,255,',
        alpha: opts.alpha || 0.4,
        gravity: opts.gravity || 0,
      });
    },
    burst(x, y, count, colour) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 40 + Math.random() * 150;
        this.spawn(x, y, {
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - 30,
          life: 0.7 + Math.random() * 0.5,
          size: 3 + Math.random() * 4,
          growth: 4,
          colour: colour || 'rgba(255,214,140,',
          alpha: 0.85,
          gravity: 120,
        });
      }
    },
    update(dt) {
      for (let i = pool.length - 1; i >= 0; i--) {
        const p = pool[i];
        p.age += dt;
        if (p.age >= p.life) { pool.splice(i, 1); continue; }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += p.gravity * dt;
        p.size += p.growth * dt;
      }
    },
    draw(ctx) {
      for (const p of pool) {
        const t = 1 - p.age / p.life;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(0.6, p.size), 0, Math.PI * 2);
        ctx.fillStyle = p.colour + (p.alpha * t).toFixed(3) + ')';
        ctx.fill();
      }
    },
    clear() { pool.length = 0; },
    get count() { return pool.length; },
  };
};
