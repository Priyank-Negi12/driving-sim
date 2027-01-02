
// Turns keyboard and Xbox controller input into driving controls.
// Both input methods produce the same Controls object.

export interface Controls {
  throttle: number;  // 1 = forward, -1 = reverse
  steer: number;     // 1 = left, -1 = right
  handbrake: boolean;
  reset: boolean;
}

// Keyboard controls
export function createKeyboard(): () => Controls {
  const down = new Set<string>();

  window.addEventListener('keydown', (e) => {
    if(document.querySelector('#home[open]'))return;
    if (e.code.startsWith('Arrow') || e.code === 'Space') {
      e.preventDefault();
    }
    down.add(e.code);
  });

  window.addEventListener('keyup', (e) => down.delete(e.code));

  window.addEventListener('blur', () => down.clear());

  const held = (a: string, b: string) =>
    down.has(a) || down.has(b) ? 1 : 0;

  return () => ({
    throttle: held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown'),
    steer: held('KeyA', 'ArrowLeft') - held('KeyD', 'ArrowRight'),
    handbrake: down.has('Space'),
    reset: down.has('KeyR'),
  });
}

// Xbox controller support
function readGamepad(): Controls | null {
  const gamepads = navigator.getGamepads?.() ?? [];

  // Find the first connected controller.
  const pad = Array.from(gamepads).find(
    (gamepad) => gamepad !== null && gamepad.connected
  );

  if (!pad) return null;

  // Xbox standard mapping:
  // Axis 0 = left stick horizontal
  // Axis 1 = left stick vertical
  // Button 0 = A
  // Button 1 = B
  // Button 6 = LT
  // Button 7 = RT

  const deadzone = 0.12;

  let steer = pad.axes[0] ?? 0;

  // Remove small accidental stick movements.
  if (Math.abs(steer) < deadzone) {
    steer = 0;
  }

  // Convert Xbox stick direction to game steering direction.
  // Left stick left is negative, but our game uses positive = left.
  steer = -steer;

  // Xbox triggers range from 0 to 1.
  const brake = pad.buttons[6]?.value ?? 0;
  const accelerate = pad.buttons[7]?.value ?? 0;

  return {
    throttle: accelerate - brake,
    steer,
    handbrake: pad.buttons[0]?.pressed ?? false,
    reset: pad.buttons[1]?.pressed ?? false,
  };
}

// Combines keyboard and controller input.
// Keyboard and controller can both be used.
export function createControls(): () => Controls {
  const readKeyboard = createKeyboard();

  return () => {
    const keyboard = readKeyboard();
    const gamepad = readGamepad();

    if (!gamepad) return keyboard;

    // Use whichever input has the stronger value.
    return {
      throttle:
        Math.abs(gamepad.throttle) > Math.abs(keyboard.throttle)
          ? gamepad.throttle
          : keyboard.throttle,

      steer:
        Math.abs(gamepad.steer) > Math.abs(keyboard.steer)
          ? gamepad.steer
          : keyboard.steer,

      handbrake: keyboard.handbrake || gamepad.handbrake,
      reset: keyboard.reset || gamepad.reset,
    };
  };
}
