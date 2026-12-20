// Keyboard, mouse and touch input. Listeners are attached exactly once (attach() is idempotent).
import { WORLD } from './arrow.js';

export const DRAG = { maxPull: 170, minPull: 26 }; // logical px
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Slingshot-style aiming: pull back (left/down) from the press point, release to shoot. */
export function dragToAim(origin, p) {
  const dx = origin.x - p.x, dy = p.y - origin.y;
  const len = Math.hypot(dx, dy);
  return {
    angle: clamp((Math.atan2(dy, dx) * 180) / Math.PI, 5, 80),
    power: clamp(len / DRAG.maxPull, 0.1, 1),
    valid: len >= DRAG.minPull && dx > 0,
  };
}

export class Input {
  constructor() {
    this.keys = new Set();
    this.attached = false;
    this.drag = null;
    this.handlers = null;
    this.canvas = null;
    this._bound = [];
  }

  /** handlers: { pause(), chargeStart(), chargeRelease(), drag(aim|null, final) } */
  attach(win, canvas, handlers) {
    if (this.attached) return false;
    this.attached = true;
    this.handlers = handlers; this.canvas = canvas;
    const on = (t, type, fn, opts) => { t.addEventListener(type, fn, opts); this._bound.push([t, type, fn, opts]); };
    on(win, 'keydown', (e) => this._keyDown(e));
    on(win, 'keyup', (e) => this._keyUp(e));
    on(win, 'blur', () => this._reset());
    on(canvas, 'pointerdown', (e) => this._down(e));
    on(canvas, 'pointermove', (e) => this._move(e));
    on(canvas, 'pointerup', (e) => this._up(e, false));
    on(canvas, 'pointercancel', (e) => this._up(e, true));
    return true;
  }

  detach() {
    for (const [t, type, fn, opts] of this._bound) t.removeEventListener(type, fn, opts);
    this._bound = []; this.attached = false;
  }

  /** Held-key axes, polled by the game each frame. Shift = fine adjustment. */
  axis() {
    const k = this.keys;
    const fine = k.has('ShiftLeft') || k.has('ShiftRight') ? 0.25 : 1;
    return {
      angle: ((k.has('ArrowUp') ? 1 : 0) - (k.has('ArrowDown') ? 1 : 0)) * fine,
      power: ((k.has('ArrowRight') ? 1 : 0) - (k.has('ArrowLeft') ? 1 : 0)) * fine,
    };
  }

  isFine() {
    return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
  }

  _reset() {
    this.keys.clear();
    if (this.drag) { this.handlers.drag(null, true); this.drag = null; }
    this.handlers.chargeRelease();
  }

  _keyDown(e) {
    const code = e.code;
    const onButton = e.target && e.target.tagName === 'BUTTON';
    if (code === 'Escape' || code === 'KeyP') {
      if (!e.repeat) this.handlers.pause();
      e.preventDefault();
      return;
    }
    if (code === 'KeyM') {
      if (!e.repeat && this.handlers.mute) this.handlers.mute();
      return;
    }
    if (code === 'KeyR') {
      if (!e.repeat && this.handlers.restart) this.handlers.restart();
      return;
    }
    if (code === 'Space') {
      if (onButton) return; // let a focused button handle its own activation
      e.preventDefault();
      if (!e.repeat && !this.keys.has('Space')) { this.keys.add('Space'); this.handlers.chargeStart(); }
      return;
    }
    if (code.startsWith('Arrow') || code.startsWith('Shift')) {
      if (code.startsWith('Arrow') && !onButton) e.preventDefault();
      this.keys.add(code);
    }
  }

  _keyUp(e) {
    const code = e.code;
    if (code === 'Space') {
      if (this.keys.delete('Space')) this.handlers.chargeRelease();
      return;
    }
    this.keys.delete(code);
  }

  _logical(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * WORLD.W) / r.width, y: ((e.clientY - r.top) * WORLD.H) / r.height };
  }

  _down(e) {
    if (e.button !== undefined && e.button !== 0) return;
    if (this.drag) return;
    this.drag = { id: e.pointerId, origin: this._logical(e), aim: null };
    if (this.canvas.setPointerCapture) { try { this.canvas.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ } }
    e.preventDefault();
  }

  _move(e) {
    if (!this.drag || e.pointerId !== this.drag.id) return;
    const pt = this._logical(e);
    const aim = dragToAim(this.drag.origin, pt);
    aim.origin = this.drag.origin;
    aim.point = pt;
    this.drag.aim = aim;
    this.handlers.drag(this.drag.aim, false);
  }

  _up(e, cancelled) {
    if (!this.drag || e.pointerId !== this.drag.id) return;
    const aim = cancelled ? null : this.drag.aim;
    this.drag = null;
    this.handlers.drag(aim, true);
  }
}
