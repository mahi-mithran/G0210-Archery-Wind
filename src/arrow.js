// Arrow physics: gravity arc plus wind acceleration. Pure functions, no DOM.
export const WORLD = Object.freeze({ W: 960, H: 540, GROUND_Y: 470, BOW_X: 120, BOW_Y: 410 });
export const PHYS = Object.freeze({
  GRAVITY: 700,      // px/s^2 downward
  WIND_K: 12,        // px/s^2 of sideways acceleration per 1 unit of wind speed
  MAX_SPEED: 820,    // px/s at full power
  STEP: 1 / 120,     // fixed physics sub-step
  MAX_FLIGHT: 10,    // seconds before an arrow is discarded
  NOCK: 20,          // distance of the arrow tip from the bow centre at launch
});

export const launchSpeed = (power) => PHYS.MAX_SPEED * power;

/** Create an arrow. Angle is in degrees above horizontal, power is 0..1. y points down. */
export function createArrow(angleDeg, power) {
  const r = (angleDeg * Math.PI) / 180;
  const dx = Math.cos(r), dy = -Math.sin(r);
  const sp = launchSpeed(power);
  const x = WORLD.BOW_X + dx * PHYS.NOCK, y = WORLD.BOW_Y + dy * PHYS.NOCK;
  return { x, y, px: x, py: y, vx: dx * sp, vy: dy * sp, angle: Math.atan2(dy, dx), t: 0 };
}

/** Advance one physics step. windSpeed is signed (positive = toward the targets). */
export function stepArrow(a, windSpeed, h = PHYS.STEP) {
  a.px = a.x; a.py = a.y;
  a.vx += windSpeed * PHYS.WIND_K * h;
  a.vy += PHYS.GRAVITY * h;
  a.x += a.vx * h; a.y += a.vy * h;
  a.angle = Math.atan2(a.vy, a.vx);
  a.t += h;
  return a;
}

export const isOutOfBounds = (a) => a.x > WORLD.W + 40 || a.x < -40 || a.t > PHYS.MAX_FLIGHT;

/** No-wind path used by the dotted aim guide (one point every 6 steps = 0.05 s). */
export function predictPath(angleDeg, power) {
  const a = createArrow(angleDeg, power);
  const pts = [];
  for (let n = 1; n < 600; n++) {
    stepArrow(a, 0);
    if (n % 6 === 0) pts.push({ x: a.x, y: a.y });
    if (a.y >= WORLD.GROUND_Y || a.x > WORLD.W) break;
  }
  return pts;
}
