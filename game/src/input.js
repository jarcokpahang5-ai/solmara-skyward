// Keyboard and mouse input. One job: turn raw events into the command
// object physics understands, plus one-shot key presses for menus.

window.SKY = window.SKY || {};

SKY.createInput = function createInput(canvas) {
  const held = new Set();
  const pressedQueue = [];
  const mouse = { x: 0, y: 0, down: false, active: false, seen: false };

  const GAME_KEYS = new Set([
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space',
    'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyP', 'KeyR', 'KeyM', 'KeyH',
    'KeyB', 'KeyC', 'Enter', 'Escape', 'Digit1', 'Digit2', 'Digit3',
    'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight',
  ]);

  window.addEventListener('keydown', (ev) => {
    if (GAME_KEYS.has(ev.code)) ev.preventDefault();
    if (!ev.repeat) pressedQueue.push(ev.code);
    held.add(ev.code);
  });
  window.addEventListener('keyup', (ev) => held.delete(ev.code));
  window.addEventListener('blur', () => held.clear());

  canvas.addEventListener('pointermove', (ev) => {
    const rect = canvas.getBoundingClientRect();
    mouse.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = ((ev.clientY - rect.top) / rect.height) * 2 - 1;
    mouse.seen = true;
  });
  canvas.addEventListener('pointerdown', (ev) => {
    mouse.down = true;
    mouse.active = true;
    const rect = canvas.getBoundingClientRect();
    mouse.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = ((ev.clientY - rect.top) / rect.height) * 2 - 1;
    pressedQueue.push('PointerDown');
  });
  window.addEventListener('pointerup', () => {
    mouse.down = false;
  });

  function down(...codes) {
    return codes.some((c) => held.has(c));
  }

  return {
    mouse,
    // Drain one-shot presses since the last frame.
    takePressed() {
      const out = pressedQueue.slice();
      pressedQueue.length = 0;
      return out;
    },
    // Continuous flight commands for this frame.
    commands() {
      let pitchCmd = 0;
      let rollCmd = 0;
      if (down('ArrowUp')) pitchCmd += 1;    // arcade: Up climbs
      if (down('ArrowDown')) pitchCmd -= 1;
      if (down('ArrowLeft', 'KeyA')) rollCmd -= 1;
      if (down('ArrowRight', 'KeyD')) rollCmd += 1;

      // Holding the mouse steers toward the pointer: a gentle alternative
      // for pilots who would rather point than tap keys.
      if (mouse.down && mouse.seen) {
        if (Math.abs(mouse.x) > 0.08) rollCmd = SKY.clamp(mouse.x * 1.5, -1, 1);
        if (Math.abs(mouse.y) > 0.08) pitchCmd = SKY.clamp(-mouse.y * 1.4, -1, 1);
      }

      return {
        pitchCmd,
        rollCmd,
        throttleUp: down('KeyW', 'ShiftLeft', 'ShiftRight'),
        throttleDown: down('KeyS', 'KeyC', 'ControlLeft', 'ControlRight'),
        boost: down('Space'),
      };
    },
  };
};
