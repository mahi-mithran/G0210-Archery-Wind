// Drawing only. Reads a view-model from the game and paints it on a 960x540 logical canvas.
import { WORLD } from './arrow.js';
import { RING_POINTS } from './targets.js';
import { windLabel, windDescriptor, WIND_MAX } from './wind.js';

const { W, H, GROUND_Y, BOW_X, BOW_Y } = WORLD;
const RING_COLORS = ['#ffd23f', '#e63946', '#2f7fe0', '#222831', '#f4f4f4'];
const BONUS_COLORS = ['#fff3a0', '#ff9f1c', '#ffffff', '#ff9f1c', '#ffe066'];
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    const s = Math.min(2, globalThis.devicePixelRatio || 1);
    this.scale = s;
    this._bgCache = new Map();
    this._groundGrads = new Map();
    canvas.width = Math.round(W * s); canvas.height = Math.round(H * s);
    this.ctx.setTransform(s, 0, 0, s, 0, 0);
  }

  _getBackdrop(th) {
    if (typeof document === 'undefined' || !document.createElement || !this.ctx.drawImage) return null;
    const key = `${th.id}@${this.scale}`;
    let off = this._bgCache.get(key);
    if (!off) {
      off = document.createElement('canvas');
      off.width = Math.round(W * this.scale);
      off.height = Math.round(H * this.scale);
      const oc = off.getContext && off.getContext('2d');
      if (!oc) return null;
      oc.setTransform(this.scale, 0, 0, this.scale, 0, 0);
      sky(oc, th);
      this._bgCache.set(key, off);
    }
    return off;
  }

  _groundGrad(th) {
    let g = this._groundGrads.get(th.id);
    if (!g) {
      g = this.ctx.createLinearGradient(0, GROUND_Y, 0, H);
      g.addColorStop(0, th.groundTop); g.addColorStop(1, th.groundBottom);
      this._groundGrads.set(th.id, g);
    }
    return g;
  }

  draw(v) {
    const c = this.ctx;
    c.clearRect(0, 0, W, H);
    const sh = v.shake || 0;
    const sx = sh > 0.01 ? Math.sin(v.clock * 73) * sh * 4.5 : 0;
    const sy = sh > 0.01 ? Math.cos(v.clock * 61) * sh * 3.5 : 0;
    c.save();
    if (sx || sy) c.translate(sx, sy);
    const bg = this._getBackdrop(v.theme);
    if (bg) c.drawImage(bg, 0, 0, W, H);
    else sky(c, v.theme);
    scenery(c, v);
    groundBase(c, this._groundGrad(v.theme));
    grass(c, v);
    ambientWeather(c, v);
    windStreaks(c, v);
    pennant(c, v);
    const shakeX = (id) => {
      const sh = v.targetShakes && v.targetShakes[id];
      return sh && sh.amp > 0 ? Math.sin(sh.t * 50) * sh.amp * 6.5 : 0;
    };
    for (const t of v.targets) drawTarget(c, t, v.clock, shakeX(t.id));
    for (const s of v.stuck) {
      const t = s.target >= 0 ? v.targets[s.target] : null;
      const dx = t ? shakeX(t.id) : 0;
      drawArrow(c, t ? t.x + dx : s.x, t ? t.y + s.oy : s.y, s.angle);
    }
    if (v.lastShot) drawGhostArc(c, v.lastShot);
    if (v.guide) guide(c, v.guide);
    if (v.scene === 'playing' && v.ready) drawAimArc(c, v.aim, !!v.fine);
    if (v.arrow) drawArrowShadow(c, v.arrow);
    if (v.trail && v.trail.length > 1) drawTrail(c, v.trail);
    archer(c, v);
    if (v.arrow) drawArrow(c, v.arrow.x, v.arrow.y, v.arrow.angle);
    for (const p of v.particles) {
      c.globalAlpha = clamp(p.life / p.max, 0, 1); c.fillStyle = p.color;
      c.beginPath(); c.arc(p.x, p.y, p.size, 0, Math.PI * 2); c.fill();
    }
    if (v.ripples && v.ripples.length) {
      for (const rp of v.ripples) {
        const p = 1 - clamp(rp.life / rp.max, 0, 1);
        const eased = 1 - (1 - p) * (1 - p);
        c.globalAlpha = (1 - p) * 0.85;
        c.strokeStyle = rp.color;
        c.lineWidth = Math.max(1, rp.lineWidth * (1 - p * 0.7));
        c.beginPath(); c.arc(rp.x, rp.y, 6 + rp.maxR * eased, 0, Math.PI * 2); c.stroke();
      }
    }
    c.globalAlpha = 1;
    for (const t of v.texts) {
      c.globalAlpha = clamp(t.life / Math.min(t.max, 0.6), 0, 1);
      c.font = `800 ${t.size}px system-ui, sans-serif`; c.textAlign = 'center';
      c.lineWidth = 5; c.strokeStyle = 'rgba(0,0,0,.55)'; c.strokeText(t.text, t.x, t.y);
      c.fillStyle = t.color; c.fillText(t.text, t.x, t.y);
    }
    c.globalAlpha = 1;
    c.restore();
    if (v.dragLine) drawDragReticle(c, v.dragLine);
    windPanel(c, v);
    aimPanel(c, v);
  }
}

/* ---------- helpers ---------- */
function rrect(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function cloud(c, x, y, s, color = 'rgba(255,255,255,.88)') {
  c.fillStyle = color; c.beginPath();
  c.arc(x, y, 22 * s, 0, 7); c.arc(x + 24 * s, y - 10 * s, 28 * s, 0, 7);
  c.arc(x + 54 * s, y, 22 * s, 0, 7); c.arc(x + 26 * s, y + 8 * s, 24 * s, 0, 7); c.fill();
}
function hills(c, color, base, amp, freq, seed) {
  c.fillStyle = color; c.beginPath(); c.moveTo(0, GROUND_Y);
  for (let x = 0; x <= W; x += 12) c.lineTo(x, base - amp * Math.sin(x * freq + seed) - amp * 0.5 * Math.sin(x * freq * 2.3 + seed * 2));
  c.lineTo(W, GROUND_Y); c.closePath(); c.fill();
}
function peaks(c, color, snow, base, seed, tall) {
  const n = 7, pts = [];
  c.fillStyle = color; c.beginPath(); c.moveTo(-10, GROUND_Y);
  for (let i = 0; i <= n; i++) {
    const x = (i * W) / n - 20 + hash(i + seed) * 30, py = base - tall * (0.5 + hash(i * 3 + seed));
    c.lineTo(x, py); pts.push([x, py]);
    c.lineTo(x + W / n / 2, base + 30 - hash(i + seed * 5) * 30);
  }
  c.lineTo(W + 10, GROUND_Y); c.closePath(); c.fill();
  if (snow) {
    c.fillStyle = snow;
    for (const [x, y] of pts) { c.beginPath(); c.moveTo(x, y); c.lineTo(x - 22, y + 34); c.lineTo(x - 6, y + 28); c.lineTo(x + 6, y + 38); c.lineTo(x + 24, y + 32); c.closePath(); c.fill(); }
  }
}
function pines(c, base, count, h, color, seed, sway) {
  c.fillStyle = color;
  for (let i = 0; i < count; i++) {
    const x = ((i + hash(i + seed) * 0.6) * W) / count, hh = h * (0.7 + hash(i * 3 + seed) * 0.6);
    const sw = sway * Math.sin(i * 1.7);
    for (let k = 0; k < 3; k++) {
      const y = base - hh * 0.28 * k, wdt = hh * (0.34 - k * 0.07);
      c.beginPath(); c.moveTo(x + sw * (k + 1) * 0.4, y - hh * 0.5); c.lineTo(x - wdt, y); c.lineTo(x + wdt, y); c.closePath(); c.fill();
    }
    c.fillRect(x - 3, base, 6, 10);
  }
}
function drawArrow(c, x, y, ang, len = 50) {
  c.save(); c.translate(x, y); c.rotate(ang);
  c.strokeStyle = '#e0bd8a'; c.lineWidth = 2.6; c.lineCap = 'round';
  c.beginPath(); c.moveTo(-len, 0); c.lineTo(-4, 0); c.stroke();
  c.fillStyle = '#d5dde2'; c.beginPath(); c.moveTo(2, 0); c.lineTo(-10, -4); c.lineTo(-10, 4); c.closePath(); c.fill();
  c.strokeStyle = '#e63946'; c.lineWidth = 2;
  for (let k = 0; k < 3; k++) {
    c.beginPath(); c.moveTo(-len + k * 5, 0); c.lineTo(-len + k * 5 - 6, -5); c.moveTo(-len + k * 5, 0); c.lineTo(-len + k * 5 - 6, 5); c.stroke();
  }
  c.restore();
}

/* ---------- backdrop ---------- */
function sky(c, th) {
  const g = c.createLinearGradient(0, 0, 0, GROUND_Y);
  g.addColorStop(0, th.skyTop); g.addColorStop(1, th.skyBottom);
  c.fillStyle = g; c.fillRect(0, 0, W, H);
}

function scenery(c, v) {
  const t = v.clock, w = v.windSpeed, sway = clamp(w, -8, 8) * 0.9;
  switch (v.theme.id) {
    case 'field':
      cloud(c, ((t * 8 + 100) % (W + 240)) - 120, 80, 1); cloud(c, ((t * 5 + 560) % (W + 240)) - 120, 140, 0.8);
      hills(c, '#9ad98c', GROUND_Y - 70, 35, 0.011, 1); hills(c, '#79c46d', GROUND_Y - 35, 25, 0.019, 4);
      break;
    case 'forest':
      cloud(c, ((t * 6 + 300) % (W + 240)) - 120, 70, 0.9);
      hills(c, '#6fae78', GROUND_Y - 60, 30, 0.012, 2);
      pines(c, GROUND_Y - 24, 15, 150, '#2f7a4a', 3, sway * 0.5); pines(c, GROUND_Y - 4, 11, 200, '#1f5d38', 8, sway);
      break;
    case 'mountain':
      cloud(c, ((t * 9 + 200) % (W + 240)) - 120, 90, 1.1); cloud(c, ((t * 6 + 700) % (W + 240)) - 120, 150, 0.8);
      peaks(c, '#8ea3bd', '#f4f8ff', GROUND_Y - 60, 2, 150); peaks(c, '#667b96', '#ffffff', GROUND_Y - 20, 7, 110);
      break;
    case 'dusk': {
      for (let i = 0; i < 50; i++) { c.globalAlpha = 0.35 + 0.5 * Math.abs(Math.sin(t + i)); c.fillStyle = '#fff'; c.fillRect(hash(i) * W, hash(i + 40) * 220, 2, 2); }
      c.globalAlpha = 1;
      const sg = c.createRadialGradient(W * 0.72, GROUND_Y - 30, 10, W * 0.72, GROUND_Y - 30, 150);
      sg.addColorStop(0, '#fff2b0'); sg.addColorStop(0.35, '#ffb347'); sg.addColorStop(1, 'rgba(255,120,80,0)');
      c.fillStyle = sg; c.fillRect(0, 0, W, GROUND_Y);
      peaks(c, '#5a3466', null, GROUND_Y - 50, 4, 130); hills(c, '#3a2347', GROUND_Y - 25, 22, 0.016, 5);
      break;
    }
    case 'storm': {
      for (let i = 0; i < 6; i++) cloud(c, ((t * (6 + i) + i * 190) % (W + 300)) - 150, 50 + (i % 3) * 35, 1.6, 'rgba(40,46,60,.9)');
      hills(c, '#3d4a45', GROUND_Y - 50, 28, 0.013, 6);
      pines(c, GROUND_Y - 10, 13, 170, '#26332d', 5, sway * 1.4);
      const ph = t % 5.3;
      if (ph < 0.2) {
        const bx = 120 + hash(Math.floor(t / 5.3)) * 700;
        c.strokeStyle = 'rgba(255,255,255,.95)'; c.lineWidth = 3; c.beginPath(); c.moveTo(bx, 0);
        for (let y = 40, x = bx; y < GROUND_Y - 80; y += 40) { x += (hash(y + bx) - 0.5) * 60; c.lineTo(x, y); }
        c.stroke();
        c.fillStyle = `rgba(255,255,255,${0.45 * (1 - ph / 0.2)})`; c.fillRect(0, 0, W, H);
      }
      break;
    }
    case 'castle': {
      cloud(c, ((t * 7 + 150) % (W + 240)) - 120, 70, 1); hills(c, '#92ad7c', GROUND_Y - 55, 28, 0.012, 3);
      c.fillStyle = '#7b8494'; c.fillRect(430, GROUND_Y - 175, W - 430, 175);
      for (let x = 430; x < W; x += 28) c.fillRect(x, GROUND_Y - 195, 16, 20);
      c.fillStyle = '#6a7384';
      for (const tx of [450, 690, 900]) {
        c.fillRect(tx - 34, GROUND_Y - 260, 68, 260);
        for (let k = 0; k < 4; k++) c.fillRect(tx - 34 + k * 20, GROUND_Y - 280, 12, 20);
        c.fillStyle = '#2d3340'; c.fillRect(tx - 6, GROUND_Y - 220, 12, 30); c.fillStyle = '#6a7384';
        c.fillStyle = '#8b2c3a'; c.fillRect(tx - 1, GROUND_Y - 330, 3, 52);
        const len = 24 + Math.abs(w) * 3, dir = w >= 0 ? 1 : -1;
        c.beginPath(); c.moveTo(tx + 2, GROUND_Y - 328);
        for (let k = 0; k <= 8; k++) c.lineTo(tx + 2 + dir * (len * k) / 8, GROUND_Y - 328 + Math.sin(t * 8 - k) * 3);
        for (let k = 8; k >= 0; k--) c.lineTo(tx + 2 + dir * (len * k) / 8, GROUND_Y - 312 + Math.sin(t * 8 - k) * 3);
        c.fill(); c.fillStyle = '#6a7384';
      }
      c.fillStyle = '#3b2f2a'; c.fillRect(820, GROUND_Y - 70, 50, 70);
      break;
    }
    default: break;
  }
}

function groundBase(c, grad) {
  c.fillStyle = grad; c.fillRect(0, GROUND_Y, W, H - GROUND_Y);
  c.strokeStyle = 'rgba(0,0,0,.18)'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, GROUND_Y); c.lineTo(W, GROUND_Y); c.stroke();
}

function grass(c, v) {
  const lean = clamp(v.windSpeed, -10, 10) * 0.8; // grass blades lean with the wind
  c.strokeStyle = 'rgba(255,255,255,.18)'; c.lineWidth = 2;
  for (let i = 0; i < 70; i++) {
    const x = hash(i + 9) * W, y = GROUND_Y + 6 + hash(i + 77) * 58, bend = lean * (0.8 + 0.4 * Math.sin(v.clock * 3 + i));
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + bend, y - 12); c.stroke();
  }
}

function ambientWeather(c, v) {
  const t = v.clock, w = v.windSpeed, id = v.theme.id;
  c.save();
  if (id === 'storm') {
    const vx = w * 28, vy = 430;
    c.strokeStyle = 'rgba(200,225,255,.32)'; c.lineWidth = 1.3; c.lineCap = 'round';
    for (let i = 0; i < 40; i++) {
      const x = (((hash(i * 3 + 11) * W + t * vx * (0.85 + hash(i + 7) * 0.3)) % (W + 80)) + (W + 80)) % (W + 80) - 40;
      const y = ((hash(i * 5 + 23) * GROUND_Y + t * vy * (0.85 + hash(i + 19) * 0.3)) % GROUND_Y);
      const dx = vx * 0.032, dy = 13;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + dx, y + dy); c.stroke();
    }
  } else if (id === 'mountain') {
    c.fillStyle = 'rgba(255,255,255,.72)';
    for (let i = 0; i < 28; i++) {
      const sp = 28 + hash(i + 13) * 32;
      const x = (((hash(i * 7 + 5) * W + t * w * 22 + Math.sin(t + i) * 14) % (W + 40)) + (W + 40)) % (W + 40) - 20;
      const y = ((hash(i * 3 + 17) * GROUND_Y + t * sp) % GROUND_Y);
      c.beginPath(); c.arc(x, y, 1.3 + hash(i + 41) * 1.4, 0, Math.PI * 2); c.fill();
    }
  } else if (id === 'forest') {
    for (let i = 0; i < 16; i++) {
      const x = (((hash(i * 11 + 3) * W + t * (w * 18 + 12) + Math.sin(t * 2 + i) * 18) % (W + 60)) + (W + 60)) % (W + 60) - 30;
      const y = ((hash(i * 7 + 29) * GROUND_Y + t * (20 + hash(i) * 16)) % (GROUND_Y - 6));
      c.fillStyle = i % 3 === 0 ? 'rgba(235,205,90,.65)' : 'rgba(110,195,110,.65)';
      c.beginPath(); c.ellipse(x, y, 4, 2, Math.sin(t * 3 + i) * 0.9, 0, Math.PI * 2); c.fill();
    }
  } else if (id === 'dusk') {
    for (let i = 0; i < 14; i++) {
      const x = (((hash(i * 9 + 4) * W + Math.sin(t * 0.8 + i * 2) * 20) % W) + W) % W;
      const y = GROUND_Y - 20 - ((hash(i * 5 + 37) * 260 + t * 14) % 260);
      c.globalAlpha = 0.25 + 0.45 * Math.abs(Math.sin(t * 2.5 + i));
      c.fillStyle = '#ffe082';
      c.beginPath(); c.arc(x, y, 2, 0, Math.PI * 2); c.fill();
    }
  } else {
    // field / castle sunlit pollen motes
    c.fillStyle = 'rgba(255,250,210,.55)';
    for (let i = 0; i < 18; i++) {
      const x = (((hash(i * 13 + 2) * W + t * (w * 12 + 8)) % (W + 40)) + (W + 40)) % (W + 40) - 20;
      const y = 70 + hash(i * 3 + 53) * (GROUND_Y - 90) + Math.sin(t * 1.4 + i) * 12;
      c.globalAlpha = 0.25 + 0.35 * Math.abs(Math.sin(t + i * 1.7));
      c.beginPath(); c.arc(x, y, 1.5, 0, Math.PI * 2); c.fill();
    }
  }
  c.restore();
}

function windStreaks(c, v) {
  const s = v.windSpeed;
  if (Math.abs(s) < 0.3) return;
  c.strokeStyle = 'rgba(255,255,255,.28)'; c.lineWidth = 1.6; c.lineCap = 'round';
  for (let i = 0; i < 16; i++) {
    const len = 14 + Math.abs(s) * 4;
    const x = (((hash(i) * W + v.clock * s * 45) % (W + 120)) + (W + 120)) % (W + 120) - 60, y = 40 + hash(i + 31) * (GROUND_Y - 90);
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.sign(s) * len, y); c.stroke();
  }
}

function pennant(c, v) {
  const px = 380, top = GROUND_Y - 120, s = v.windSpeed, dir = s >= 0 ? 1 : -1;
  c.strokeStyle = '#d7d7d7'; c.lineWidth = 4; c.beginPath(); c.moveTo(px, GROUND_Y); c.lineTo(px, top); c.stroke();
  const len = 18 + Math.min(70, Math.abs(s) * 8), sag = Math.max(0, 1 - Math.abs(s) / 5) * 0.9;
  c.fillStyle = '#ff4d5a'; c.beginPath(); c.moveTo(px, top);
  const pts = [];
  for (let k = 0; k <= 10; k++) {
    const f = k / 10;
    pts.push([px + dir * len * f, top + sag * len * f + Math.sin(v.clock * 9 * (0.4 + Math.abs(s) / 8) - k * 0.8) * 4 * f]);
  }
  for (const [x, y] of pts) c.lineTo(x, y);
  for (let k = 10; k >= 0; k--) c.lineTo(pts[k][0], pts[k][1] + 16 * (1 - k / 10));
  c.closePath(); c.fill();
}

/* ---------- targets, archer, guide ---------- */
function drawTarget(c, t, clock, dx = 0) {
  const tx = t.x + dx;
  c.fillStyle = 'rgba(0,0,0,.18)'; c.beginPath(); c.ellipse(tx, GROUND_Y + 4, t.r * 0.6, 8, 0, 0, 7); c.fill();
  c.strokeStyle = '#6b4a2b'; c.lineWidth = 6; c.lineCap = 'round';
  c.beginPath(); c.moveTo(tx, t.y); c.lineTo(t.x, GROUND_Y - 10);
  c.moveTo(t.x, GROUND_Y - 40); c.lineTo(t.x - 28, GROUND_Y + 6); c.moveTo(t.x, GROUND_Y - 40); c.lineTo(t.x + 28, GROUND_Y + 6); c.stroke();
  if (t.bonus) {
    c.fillStyle = `rgba(255,214,64,${0.25 + 0.15 * Math.sin(clock * 6)})`;
    c.beginPath(); c.arc(tx, t.y, t.r + 12, 0, 7); c.fill();
  }
  c.fillStyle = '#8a5a2b'; c.beginPath(); c.arc(tx, t.y, t.r + 5, 0, 7); c.fill();
  const cols = t.bonus ? BONUS_COLORS : RING_COLORS;
  for (let i = 4; i >= 0; i--) {
    c.fillStyle = cols[i]; c.beginPath(); c.arc(tx, t.y, (t.r * (i + 1)) / 5, 0, 7); c.fill();
    c.strokeStyle = 'rgba(0,0,0,.25)'; c.lineWidth = 1; c.stroke();
  }
  if (t.bonus) {
    c.font = '800 15px system-ui, sans-serif'; c.textAlign = 'center'; c.fillStyle = '#fff';
    c.strokeStyle = 'rgba(0,0,0,.6)'; c.lineWidth = 3;
    c.strokeText(`BONUS x${t.mult}`, tx, t.y - t.r - 12); c.fillText(`BONUS x${t.mult}`, tx, t.y - t.r - 12);
  }
}

function drawAimArc(c, aim, fine) {
  const rad = 74;
  c.save();
  const baseCol = fine ? 'rgba(143,211,255,.55)' : 'rgba(255,255,255,.22)';
  c.strokeStyle = baseCol; c.lineWidth = fine ? 2 : 1.5;
  c.beginPath();
  c.arc(BOW_X, BOW_Y, rad, (-80 * Math.PI) / 180, (-5 * Math.PI) / 180);
  c.stroke();
  for (let deg = 15; deg <= 75; deg += 15) {
    const r = (-deg * Math.PI) / 180;
    const inner = deg % 30 === 0 ? rad - 7 : rad - 4;
    c.beginPath();
    c.moveTo(BOW_X + Math.cos(r) * inner, BOW_Y + Math.sin(r) * inner);
    c.lineTo(BOW_X + Math.cos(r) * (rad + 2), BOW_Y + Math.sin(r) * (rad + 2));
    c.stroke();
  }
  const ar = (-aim.angle * Math.PI) / 180;
  c.strokeStyle = fine ? '#8fd3ff' : '#ffcf4a'; c.lineWidth = 2.5;
  c.beginPath();
  c.moveTo(BOW_X + Math.cos(ar) * (rad - 10), BOW_Y + Math.sin(ar) * (rad - 10));
  c.lineTo(BOW_X + Math.cos(ar) * (rad + 8), BOW_Y + Math.sin(ar) * (rad + 8));
  c.stroke();
  c.restore();
}

function drawGhostArc(c, shot) {
  if (!shot || !shot.points || shot.points.length < 2) return;
  c.save();
  if (c.setLineDash) c.setLineDash([4, 6]);
  c.strokeStyle = 'rgba(255,255,255,.35)';
  c.lineWidth = 1.8;
  c.beginPath();
  c.moveTo(shot.points[0].x, shot.points[0].y);
  for (let i = 1; i < shot.points.length; i++) c.lineTo(shot.points[i].x, shot.points[i].y);
  c.stroke();
  if (c.setLineDash) c.setLineDash([]);
  const end = shot.points[shot.points.length - 1];
  c.strokeStyle = 'rgba(255,207,74,.55)';
  c.lineWidth = 1.5;
  c.beginPath(); c.arc(end.x, end.y, 4, 0, Math.PI * 2); c.stroke();
  c.restore();
}

function guide(c, pts) {
  c.fillStyle = 'rgba(255,255,255,.85)';
  for (const p of pts) { c.beginPath(); c.arc(p.x, p.y, 2.4, 0, 7); c.fill(); }
}

function drawArrowShadow(c, a) {
  if (a.x < -30 || a.x > W + 30) return;
  const alt = Math.max(0, GROUND_Y - a.y);
  const f = clamp(1 - alt / 460, 0, 1);
  if (f <= 0.02) return;
  const rx = Math.max(7, (24 * Math.max(0.4, Math.abs(Math.cos(a.angle)))) * (0.45 + 0.55 * f));
  const ry = 2 + 2.8 * f;
  c.save();
  c.fillStyle = `rgba(0,0,0,${(0.06 + 0.24 * f).toFixed(3)})`;
  c.beginPath();
  c.ellipse(a.x, GROUND_Y + 5, rx, ry, 0, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

function drawTrail(c, trail) {
  c.save();
  c.lineCap = 'round';
  for (let i = 1; i < trail.length; i++) {
    const a = trail[i - 1], b = trail[i];
    const ratio = i / trail.length;
    const fade = clamp(b.life / b.max, 0, 1);
    c.globalAlpha = fade * ratio * 0.65;
    c.strokeStyle = ratio > 0.7 ? '#fff7d6' : '#ffffff';
    c.lineWidth = 1 + ratio * 2.8;
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.lineTo(b.x, b.y);
    c.stroke();
  }
  c.restore();
}

function archer(c, v) {
  const a = (v.aim.angle * Math.PI) / 180, dx = Math.cos(a), dy = -Math.sin(a);
  const hipY = GROUND_Y - 44, shY = GROUND_Y - 80, bx = 92;
  c.strokeStyle = '#2b2d42'; c.lineWidth = 6; c.lineCap = 'round';
  c.beginPath(); c.moveTo(bx, hipY); c.lineTo(bx - 14, GROUND_Y); c.moveTo(bx, hipY); c.lineTo(bx + 14, GROUND_Y);
  c.moveTo(bx, hipY); c.lineTo(bx, shY); c.stroke();
  c.fillStyle = '#f2c9a0'; c.beginPath(); c.arc(bx, shY - 14, 12, 0, 7); c.fill();
  c.fillStyle = '#c0392b'; c.beginPath(); c.arc(bx, shY - 18, 12, Math.PI, 0); c.fill();
  const recoil = v.recoil || 0;
  const kick = !v.ready && recoil > 0 ? recoil * (v.releasePower || 0.5) * 4 : 0;
  const handX = BOW_X - dx * kick, handY = BOW_Y - dy * kick;
  const pull = v.charging || v.dragging || v.ready
    ? v.aim.power * 30
    : (recoil > 0 ? Math.sin((v.recoilTime || 0) * 58) * recoil * (v.releasePower || 0.5) * 14 : 0);
  const nx = -dy, ny = dx; // perpendicular (n points down when aiming right)
  const t1 = [handX - nx * 40, handY - ny * 40], t2 = [handX + nx * 40, handY + ny * 40];
  const P = [handX - dx * pull, handY - dy * pull];
  c.strokeStyle = '#2b2d42'; c.lineWidth = 4;
  c.beginPath(); c.moveTo(bx, shY); c.lineTo(handX, handY); c.stroke();            // bow arm
  if (v.ready) { c.beginPath(); c.moveTo(bx, shY); c.lineTo(P[0], P[1]); c.stroke(); } // string arm
  else if (recoil > 0) { // follow-through arm drift after release
    c.beginPath(); c.moveTo(bx, shY); c.lineTo(bx - dx * 22 * (1 - recoil * 0.4), shY - dy * 14 + 10); c.stroke();
  }
  c.strokeStyle = '#8a5a2b'; c.lineWidth = 5;
  c.beginPath(); c.moveTo(t1[0], t1[1]); c.quadraticCurveTo(handX + dx * (26 - kick * 0.4), handY + dy * (26 - kick * 0.4), t2[0], t2[1]); c.stroke();
  c.strokeStyle = recoil > 0.1 && !v.ready ? '#fff7d6' : '#f5f5f5'; c.lineWidth = recoil > 0.1 && !v.ready ? 1.8 : 1.5;
  c.beginPath(); c.moveTo(t1[0], t1[1]); c.lineTo(P[0], P[1]); c.lineTo(t2[0], t2[1]); c.stroke();
  if (v.ready) {
    const tipX = handX + dx * 20, tipY = handY + dy * 20;
    drawArrow(c, tipX, tipY, Math.atan2(dy, dx), Math.hypot(tipX - P[0], tipY - P[1]));
  }
}

function drawDragReticle(c, dl) {
  const ox = dl.origin.x, oy = dl.origin.y, px = dl.point.x, py = dl.point.y;
  const col = dl.valid ? '#ffcf4a' : 'rgba(255,255,255,.5)';
  c.save();
  // Anchor ring
  c.strokeStyle = col; c.lineWidth = 2;
  c.beginPath(); c.arc(ox, oy, 14, 0, Math.PI * 2); c.stroke();
  c.fillStyle = col; c.beginPath(); c.arc(ox, oy, 3, 0, Math.PI * 2); c.fill();
  // Pull vector line (dashed if supported)
  if (c.setLineDash) c.setLineDash([6, 5]);
  c.strokeStyle = dl.valid ? 'rgba(255,207,74,.85)' : 'rgba(255,255,255,.45)';
  c.lineWidth = 2.5;
  c.beginPath(); c.moveTo(ox, oy); c.lineTo(px, py); c.stroke();
  if (c.setLineDash) c.setLineDash([]);
  // Handle knob
  c.fillStyle = dl.valid ? '#fff' : '#ccc';
  c.beginPath(); c.arc(px, py, 7, 0, Math.PI * 2); c.fill();
  c.strokeStyle = col; c.lineWidth = 2; c.stroke();
  // Pill readout near anchor
  const label = dl.valid ? `${dl.angle.toFixed(0)}\u00B0 \u00B7 ${(dl.power * 100).toFixed(0)}%` : 'Pull left';
  const pw = 92, ph = 24;
  const lx = clamp(ox - pw / 2, 8, W - pw - 8), ly = clamp(oy - 44, 8, GROUND_Y - ph - 4);
  c.fillStyle = 'rgba(10,20,40,.78)'; rrect(c, lx, ly, pw, ph, 12); c.fill();
  c.strokeStyle = col; c.lineWidth = 1.2; c.stroke();
  c.fillStyle = '#fff'; c.font = '700 12px system-ui, sans-serif'; c.textAlign = 'center';
  c.fillText(label, lx + pw / 2, ly + 16);
  c.restore();
}

/* ---------- canvas HUD panels ---------- */
function windPanel(c, v) {
  const x = W - 214, y = 12, w = 202, h = 74, s = v.windSpeed;
  c.fillStyle = 'rgba(10,20,40,.66)'; rrect(c, x, y, w, h, 12); c.fill();
  if (v.windFlash > 0) { c.strokeStyle = `rgba(255,214,102,${v.windFlash})`; c.lineWidth = 3; rrect(c, x, y, w, h, 12); c.stroke(); }
  const desc = windDescriptor(s);
  const abs = Math.abs(s);
  const barColor = abs < 0.05 ? '#9fb3c8' : (s > 0 ? '#7fe0ff' : '#ff9f68');
  c.fillStyle = '#9fb3c8'; c.font = '700 10px system-ui, sans-serif'; c.textAlign = 'left';
  c.fillText(`WIND \u00B7 ${desc.toUpperCase()}`, x + 12, y + 18);
  c.fillStyle = '#fff'; c.font = '800 18px system-ui, sans-serif';
  c.fillText(windLabel(s).replace(/^[\u2190\u2192] /, ''), x + 12, y + 46);
  // Centered bipolar strength bar (-WIND_MAX .. +WIND_MAX)
  const bx = x + 12, by = y + 57, bw = w - 24, bh = 8, mid = bx + bw / 2;
  c.fillStyle = 'rgba(255,255,255,.14)'; rrect(c, bx, by, bw, bh, 4); c.fill();
  if (abs >= 0.05) {
    const fw = Math.min(bw / 2, (abs / WIND_MAX) * (bw / 2));
    c.fillStyle = barColor;
    rrect(c, s > 0 ? mid : mid - fw, by, fw, bh, 3); c.fill();
  }
  c.fillStyle = 'rgba(255,255,255,.65)'; c.fillRect(mid - 1, by - 2, 2, bh + 4);
  // Segmented tick marks
  c.fillStyle = 'rgba(10,20,40,.45)';
  for (let i = 1; i <= 3; i++) {
    const off = (bw / 2) * (i / 4);
    c.fillRect(mid + off - 0.5, by, 1, bh);
    c.fillRect(mid - off - 0.5, by, 1, bh);
  }
  // Mid-flight gust target marker
  if (v.windMode === 'gust') {
    const gt = v.windTarget !== undefined ? v.windTarget : s;
    if (Math.abs(gt - s) > 0.35) {
      const gx = clamp(mid + (gt / WIND_MAX) * (bw / 2), bx + 2, bx + bw - 2);
      c.fillStyle = '#ffd166';
      c.fillRect(gx - 1.5, by - 3, 3, bh + 6);
    }
    const pulse = v.windFlash > 0.1 ? '#ffd166' : 'rgba(255,209,102,.7)';
    c.fillStyle = pulse; c.font = '700 9px system-ui, sans-serif'; c.textAlign = 'right';
    c.fillText('GUSTY', x + w - 12, y + 18);
  }
  // Direction arrow
  const cx = x + 148, cy = y + 34;
  if (abs < 0.05) { c.fillStyle = '#9fb3c8'; c.beginPath(); c.arc(cx, cy, 6, 0, 7); c.fill(); return; }
  const dir = Math.sign(s), len = Math.min(60, 14 + abs * 5), x0 = cx - (dir * len) / 2, x1 = cx + (dir * len) / 2;
  c.strokeStyle = barColor; c.fillStyle = barColor; c.lineWidth = 5; c.lineCap = 'round';
  c.beginPath(); c.moveTo(x0, cy); c.lineTo(x1 - dir * 8, cy); c.stroke();
  c.beginPath(); c.moveTo(x1, cy); c.lineTo(x1 - dir * 14, cy - 9); c.lineTo(x1 - dir * 14, cy + 9); c.closePath(); c.fill();
}

function aimPanel(c, v) {
  if (v.scene === 'victory') return;
  const x = 14, y = GROUND_Y + 14, w = 230, h = 46;
  c.fillStyle = 'rgba(10,20,40,.55)'; rrect(c, x, y, w, h, 10); c.fill();
  c.fillStyle = '#fff'; c.font = '700 13px system-ui, sans-serif'; c.textAlign = 'left';
  c.fillText(`ANGLE ${v.aim.angle.toFixed(0)}\u00B0`, x + 12, y + 19);
  c.fillText(`POWER ${(v.aim.power * 100).toFixed(0)}%`, x + 12, y + 37);
  c.fillStyle = 'rgba(255,255,255,.18)'; rrect(c, x + 100, y + 26, 114, 10, 5); c.fill();
  const g = c.createLinearGradient(x + 100, 0, x + 214, 0); g.addColorStop(0, '#5be37d'); g.addColorStop(0.6, '#ffd23f'); g.addColorStop(1, '#ff5d6c');
  c.fillStyle = g; rrect(c, x + 100, y + 26, Math.max(10, 114 * v.aim.power), 10, 5); c.fill();
  if (v.charging) { c.strokeStyle = '#fff'; c.lineWidth = 2; rrect(c, x + 99, y + 25, 116, 12, 6); c.stroke(); }
  if (v.lastShot) {
    const mx = x + 100 + 114 * clamp(v.lastShot.power, 0, 1);
    c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(mx, y + 23); c.lineTo(mx, y + 39); c.stroke();
    c.fillStyle = 'rgba(255,255,255,.78)'; c.font = '600 10px system-ui, sans-serif'; c.textAlign = 'right';
    c.fillText(`LAST ${v.lastShot.angle.toFixed(0)}\u00B0`, x + w - 12, y + 18);
  }
  if (v.fine) {
    c.fillStyle = '#8fd3ff'; rrect(c, x + w + 8, y + 11, 48, 24, 8); c.fill();
    c.fillStyle = '#062038'; c.font = '800 11px system-ui, sans-serif'; c.textAlign = 'center';
    c.fillText('FINE', x + w + 32, y + 27);
  }
}
