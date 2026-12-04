// Targets: rings, scoring, moving targets and arrow-plane hit detection.
export const RING_POINTS = [10, 8, 6, 4, 2];            // bullseye first
export const RING_NAMES = ['BULLSEYE!', 'Inner ring', 'Middle ring', 'Outer ring', 'Edge'];

export function createTargets(defs) {
  return defs.map((d, i) => ({
    id: i, x: d.x, y0: d.y, y: d.y, r: d.r,
    amp: d.move ? d.move.amp : 0,
    speed: d.move ? d.move.speed : 0,
    phase: d.move ? d.move.phase || 0 : 0,
    bonus: !!d.bonus, mult: d.bonus ? d.mult || 3 : 1,
  }));
}

/** Targets move vertically as a pure function of time. */
export function updateTargets(targets, time) {
  for (const t of targets) t.y = t.amp ? t.y0 + t.amp * Math.sin(time * t.speed + t.phase) : t.y0;
}

/** Ring index 0 (bullseye) .. 4 (edge), or -1 when dy is outside the face. */
export function ringOf(t, dy) {
  const d = Math.abs(dy) / t.r;
  if (d > 1) return -1;
  return Math.min(4, Math.floor(d * 5));
}

/**
 * Did the arrow tip cross a target's plane during its last step inside the face?
 * Uses the segment prev->current so fast arrows never tunnel through.
 */
export function findHit(targets, a) {
  let best = null;
  for (const t of targets) {
    if (a.px < t.x && a.x >= t.x) {
      const f = (t.x - a.px) / (a.x - a.px);
      const y = a.py + (a.y - a.py) * f;
      const dy = y - t.y;
      const ring = ringOf(t, dy);
      if (ring >= 0 && (!best || f < best.f)) {
        best = { target: t, f, x: t.x, y, dy, ring, points: RING_POINTS[ring] * t.mult };
      }
    }
  }
  return best;
}
