// Wind and gusts. Deterministic when given a seeded rng (used by tests).
export const WIND_MAX = 12;
const SMOOTH_RATE = 5; // how fast the current speed follows a gust target (1/s)
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Small seeded PRNG (mulberry32). clone() copies the state for what-if simulation. */
export function createRng(seed) {
  let a = seed >>> 0;
  return {
    next() {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    clone() { return createRng(a); },
  };
}

export function windLabel(speed) {
  if (Math.abs(speed) < 0.05) return 'Calm';
  return `${speed > 0 ? '\u2192' : '\u2190'} ${Math.abs(speed).toFixed(1)} m/s`;
}

export function windDescriptor(speed) {
  const a = Math.abs(speed);
  if (a < 0.05) return 'Calm';
  if (a < 2.5) return 'Light';
  if (a < 5.0) return 'Breeze';
  if (a < 8.0) return 'Strong';
  return 'Gale';
}

export class Wind {
  constructor(cfg = { mode: 'none' }, rng) {
    this.cfg = cfg; this.rng = rng;
    this.speed = 0;   // current speed (smoothly follows target during gusts)
    this.base = 0;    // speed chosen for this shot
    this.target = 0;  // speed the wind is moving toward
    this.timer = 0;   // time until next gust
    this.frozen = false; // when true, gusts are disabled (used by aim-estimation sims)
    this.events = [];
  }

  _rand(max) { return Math.round((this.rng.next() * 2 - 1) * max * 10) / 10; }
  _interval() { const [a, b] = this.cfg.interval || [0.4, 0.9]; return a + (b - a) * this.rng.next(); }

  /** Choose the wind for the next shot. */
  newShot() {
    const c = this.cfg;
    let v = 0;
    if (c.mode === 'steady') v = c.speed;
    else if (c.mode === 'shot' || c.mode === 'gust') v = this._rand(c.max);
    const from = this.speed;
    this.base = v; this.target = v; this.speed = v; this.timer = 0;
    this.events.push({ type: 'change', from, to: v });
  }

  /** Called when an arrow is released. */
  beginFlight() {
    if (this.cfg.mode === 'gust' && !this.frozen) this.timer = this._interval();
  }

  update(h, inFlight) {
    if (inFlight && this.cfg.mode === 'gust' && !this.frozen) {
      this.timer -= h;
      if (this.timer <= 0) {
        this.target = clamp(this.base + (this.rng.next() * 2 - 1) * this.cfg.gust, -WIND_MAX, WIND_MAX);
        this.timer = this._interval();
        this.events.push({ type: 'gust', to: this.target });
      }
    }
    this.speed += (this.target - this.speed) * Math.min(1, h * SMOOTH_RATE);
  }

  clone({ frozen = false } = {}) {
    const w = new Wind(this.cfg, this.rng.clone());
    w.speed = this.speed; w.base = this.base; w.target = this.target; w.timer = this.timer;
    w.frozen = frozen || this.frozen;
    return w;
  }

  drain() { const e = this.events; this.events = []; return e; }
}
