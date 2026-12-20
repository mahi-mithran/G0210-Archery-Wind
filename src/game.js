// Game state, scene machine, score, restart and the ONE requestAnimationFrame loop.
// Renderer, input and ui are injected so the whole game can run headless in tests.
import { LEVELS, LEVEL_COUNT } from './levels.js';
import { WORLD, PHYS, createArrow, stepArrow, predictPath, isOutOfBounds } from './arrow.js';
import { Wind, createRng, windLabel } from './wind.js';
import { createTargets, updateTargets, findHit, RING_NAMES } from './targets.js';

export const MAX_DT = 0.05;            // delta-time cap (seconds)
export const AUTO_NEXT_SECONDS = 5;    // level-complete auto progression
export const ARROW_BONUS = 5;          // points per unused arrow
export const AIM = { minAngle: 5, maxAngle: 80, minPower: 0.1, maxPower: 1, angleRate: 32, powerRate: 0.45, chargeTime: 1.3 };
const SHOT_COOLDOWN = 0.8;
const MAX_PARTICLES = 500;
const MAX_TRAIL = 40;
const RING_COLORS = ['#ffd23f', '#ff5d6c', '#4da3ff', '#c9d1d9', '#ffffff'];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Game {
  constructor({ renderer = null, input = null, ui = null, sound = null, storage = null, rng = null, raf = null, caf = null } = {}) {
    this.renderer = renderer; this.input = input; this.ui = ui; this.sound = sound; this.storage = storage;
    this.rng = rng || createRng((Math.random() * 4294967296) >>> 0);
    this.raf = raf || ((cb) => globalThis.requestAnimationFrame(cb));
    this.caf = caf || ((id) => globalThis.cancelAnimationFrame && globalThis.cancelAnimationFrame(id));
    this._frame = this._frame.bind(this);
    this.running = false; this.rafId = 0; this.last = 0;

    this.scene = 'menu';
    this.totalScore = 0;
    this.highScore = this.storage?.getHighScore?.() || 0;
    this.showGhost = true;
    this.autoNext = true;
    this.holdAutoNext = false;
    this.reducedMotion = false;
    this._resetRunStats();
    this.particles = []; this.texts = [];
    this.clock = 0; this.windFlash = 0; this.fwTimer = 0;
    this.summary = null; this.autoTimer = 0;
    this._setupLevel(0); // menu backdrop shows level 1
  }

  /* ---------- loop (single rAF chain) ---------- */
  start() {
    if (this.running) return false;
    this.running = true; this.last = 0;
    this.rafId = this.raf(this._frame);
    return true;
  }
  stop() { this.running = false; this.caf(this.rafId); }
  _frame(ts) {
    if (!this.running) return;
    const dt = this.last ? clamp((ts - this.last) / 1000, 0, MAX_DT) : 0;
    this.last = ts;
    this.tick(dt);
    this.render();
    this.rafId = this.raf(this._frame);
  }

  /* ---------- scene control ---------- */
  _setScene(scene, payload) { this.scene = scene; this.ui?.showScene?.(scene, payload); }

  _resetRunStats() {
    this.totalShots = 0; this.totalHits = 0; this.totalBullseyes = 0;
    this.totalBonusHits = 0; this.streak = 0; this.bestStreak = 0; this.bestShot = 0;
  }
  getStats() {
    const pct = (h, s) => (s > 0 ? Math.round((h / s) * 100) : 0);
    return {
      levelShots: this.shots, levelHits: this.hits, levelAccuracy: pct(this.hits, this.shots),
      levelBullseyes: this.levelBullseyes, levelBestShot: this.levelBestShot, levelBestStreak: this.levelBestStreak,
      totalShots: this.totalShots, totalHits: this.totalHits, totalAccuracy: pct(this.totalHits, this.totalShots),
      totalBullseyes: this.totalBullseyes, totalBonusHits: this.totalBonusHits,
      streak: this.streak, bestStreak: this.bestStreak, bestShot: this.bestShot,
    };
  }

  startGame() { this.totalScore = 0; this._resetRunStats(); this.loadLevel(0); }
  loadLevel(i) {
    this._setupLevel(i);
    this._setScene('playing');
    this.floatText(WORLD.W / 2, 110, `Level ${i + 1}: ${this.level.name}`, '#ffffff', 30, 2.6);
    this.floatText(WORLD.W / 2, 146, this.level.hint, '#ffe9a8', 20, 2.6);
    this.ui?.announce?.(`Level ${i + 1}: ${this.level.name}. ${this.level.hint}`);
  }
  restartLevel() { this.totalScore = this.levelStartTotal; this.loadLevel(this.levelIndex); }
  toMenu() { this.totalScore = 0; this._resetRunStats(); this._setupLevel(0); this._setScene('menu'); }
  continueGame() {
    if (this.scene !== 'levelComplete') return;
    this.holdAutoNext = false;
    this.loadLevel(this.levelIndex + 1);
  }
  toggleAutoNextHold() {
    if (this.scene !== 'levelComplete') return false;
    this.holdAutoNext = !this.holdAutoNext;
    return this.holdAutoNext;
  }
  togglePause() {
    if (this.scene === 'playing') { this.charging = false; this.dragging = false; this.dragLine = null; this._setScene('paused', { level: this.levelIndex + 1, name: this.level.name, score: this.levelScore, target: this.level.targetScore, levelBest: this.storage?.getLevelBest?.(this.levelIndex) || 0, stats: this.getStats() }); }
    else if (this.scene === 'paused') this._setScene('playing');
  }
  pause() { if (this.scene === 'playing') this.togglePause(); }

  _setupLevel(i) {
    this.levelIndex = i; this.level = LEVELS[i];
    this.targets = createTargets(this.level.targets);
    this.stuck = [];
    this.arrow = null; this.flightAcc = 0;
    this.arrowsLeft = this.level.arrows;
    this.levelScore = 0; this.levelStartTotal = this.totalScore;
    this.shots = 0; this.hits = 0;
    this.levelBullseyes = 0; this.levelBestShot = 0; this.levelStreak = 0; this.levelBestStreak = 0;
    this.time = 0; updateTargets(this.targets, 0);
    this.wind = new Wind(this.level.wind, this.rng);
    this.wind.newShot(); this.wind.drain();
    this.particles.length = 0; this.texts.length = 0; this.windFlash = 0;
    this.trail = []; this._trailStep = 0;
    this.recoil = 0; this.releasePower = 0; this.recoilTime = 0;
    this.targetShakes = this.targets.map(() => ({ amp: 0, t: 0 }));
    this.ripples = [];
    this.screenShake = 0;
    this.lastShot = null; this._curShot = null;
    this.shotHistory = [];
    if (this.showGhost === undefined) this.showGhost = true;
    this.aim = { angle: 35, power: 0.6 };
    this.charging = false; this.dragging = false; this.dragLine = null;
    this.cooldown = 0.5; this.pending = null;
    this._guideKey = ''; this._guide = null;
  }

  /* ---------- per-frame update ---------- */
  tick(dt) {
    this._fx(dt);
    if (this.scene !== 'paused') this.clock += dt;
    switch (this.scene) {
      case 'playing': this._playing(dt); break;
      case 'levelComplete':
        if (this.autoNext && !this.holdAutoNext) {
          this.autoTimer -= dt;
          this.ui?.countdown?.(Math.max(0, Math.ceil(this.autoTimer)));
          if (this.autoTimer <= 0) this.continueGame();
        }
        break;
      case 'victory':
        this.fwTimer -= dt;
        if (this.fwTimer <= 0) {
          this.fwTimer = 0.25 + Math.random() * 0.3;
          const hue = Math.floor(Math.random() * 360);
          this.burst(120 + Math.random() * 720, 70 + Math.random() * 220, `hsl(${hue} 90% 65%)`, 40, 260, 160);
        }
        break;
      default: break;
    }
    this.ui?.update?.(this.hudState());
  }

  _playing(dt) {
    if (this.cooldown > 0) {
      this.cooldown = Math.max(0, this.cooldown - dt);
      if (this.cooldown === 0 && this.pending) this._runPending();
      if (this.scene !== 'playing') return;
    }
    if (this.arrow) this._stepFlight(dt);
    else {
      this.time += dt; updateTargets(this.targets, this.time);
      this.wind.update(dt, false);
      this._aim(dt);
    }
    this._windEvents();
  }

  _aim(dt) {
    if (this.charging) this.aim.power = Math.min(AIM.maxPower, this.aim.power + dt / AIM.chargeTime);
    const ax = this.input?.axis ? this.input.axis() : { angle: 0, power: 0 };
    this.aim.angle = clamp(this.aim.angle + ax.angle * AIM.angleRate * dt, AIM.minAngle, AIM.maxAngle);
    if (!this.charging) this.aim.power = clamp(this.aim.power + ax.power * AIM.powerRate * dt, AIM.minPower, AIM.maxPower);
  }

  /* ---------- shooting ---------- */
  canShoot() {
    return this.scene === 'playing' && !this.arrow && this.cooldown <= 0 && !this.pending && this.arrowsLeft > 0;
  }
  beginCharge() {
    if (!this.canShoot() || this.charging) return;
    this.charging = true; this.aim.power = AIM.minPower;
  }
  releaseCharge() {
    if (!this.charging) return;
    this.charging = false;
    this.shoot();
  }
  dragAim(aim, final) {
    if (this.scene !== 'playing' || this.arrow) { this.dragging = false; this.dragLine = null; return; }
    if (aim && aim.valid) { this.aim.angle = aim.angle; this.aim.power = aim.power; this.dragging = !final; }
    if (!final && aim && aim.origin && aim.point) {
      this.dragLine = { origin: aim.origin, point: aim.point, valid: aim.valid, angle: aim.angle, power: aim.power };
    } else {
      this.dragLine = null;
    }
    if (final) { this.dragging = false; this.dragLine = null; if (aim && aim.valid) this.shoot(); }
  }
  shoot() {
    if (!this.canShoot()) return false;
    this.arrow = createArrow(this.aim.angle, this.aim.power);
    this.arrowsLeft--; this.shots++; this.totalShots++; this.flightAcc = 0;
    this.trail = [{ x: this.arrow.x, y: this.arrow.y, life: 0.55, max: 0.55 }]; this._trailStep = 0;
    this._curShot = { angle: this.aim.angle, power: this.aim.power, points: [{ x: this.arrow.x, y: this.arrow.y }] };
    this.recoil = 1; this.releasePower = this.aim.power; this.recoilTime = 0;
    this.charging = false; this.dragging = false; this.dragLine = null;
    this.wind.beginFlight();
    this.sound?.playRelease?.(this.aim.power);
    return true;
  }

  _stepFlight(dt) {
    this.flightAcc += dt;
    while (this.arrow && this.flightAcc >= PHYS.STEP) {
      this.flightAcc -= PHYS.STEP;
      this._substep(PHYS.STEP);
    }
  }
  _substep(h) {
    const a = this.arrow;
    this.time += h; updateTargets(this.targets, this.time);
    this.wind.update(h, true);
    stepArrow(a, this.wind.speed, h);
    if (++this._trailStep % 2 === 0) {
      if (this.trail.length >= MAX_TRAIL) this.trail.shift();
      this.trail.push({ x: a.x, y: a.y, life: 0.55, max: 0.55 });
    }
    if (this._curShot && this._trailStep % 4 === 0 && this._curShot.points.length < 55) {
      this._curShot.points.push({ x: a.x, y: a.y });
    }
    const hit = findHit(this.targets, a);
    if (hit) return this._onHit(hit, a);
    if (a.y >= WORLD.GROUND_Y) {
      const f = (WORLD.GROUND_Y - a.py) / (a.y - a.py);
      a.x = a.px + (a.x - a.px) * f; a.y = WORLD.GROUND_Y;
      return this._onMiss(a, true);
    }
    if (isOutOfBounds(a)) return this._onMiss(a, false);
    return undefined;
  }

  _onHit(hit, a) {
    this.levelScore += hit.points; this.totalScore += hit.points; this.hits++;
    this.totalHits++;
    this.streak++; this.levelStreak++;
    if (this.streak > this.bestStreak) this.bestStreak = this.streak;
    if (this.levelStreak > this.levelBestStreak) this.levelBestStreak = this.levelStreak;
    if (hit.points > this.bestShot) this.bestShot = hit.points;
    if (hit.points > this.levelBestShot) this.levelBestShot = hit.points;
    if (hit.ring === 0) { this.levelBullseyes++; this.totalBullseyes++; }
    if (hit.target.bonus) this.totalBonusHits++;
    this.shotHistory.push({ ring: hit.ring, points: hit.points, bonus: !!hit.target.bonus });
    this.stuck.push({ target: hit.target.id, oy: hit.y - hit.target.y, x: hit.x, y: hit.y, angle: a.angle });
    const sh = this.targetShakes[hit.target.id];
    if (sh) { sh.amp = hit.ring === 0 ? 1 : 0.55 + (4 - hit.ring) * 0.08; sh.t = 0; }
    const color = hit.target.bonus ? '#ffd23f' : RING_COLORS[hit.ring];
    this.floatText(hit.x, hit.y - 34, `+${hit.points}`, color, hit.ring === 0 ? 40 : 30);
    this.floatText(hit.x, hit.y - 66, hit.target.bonus ? `BONUS x${hit.target.mult}!` : RING_NAMES[hit.ring], '#ffffff', 18);
    if (this.levelStreak >= 3) this.floatText(hit.x, hit.y - 90, `${this.levelStreak} streak!`, '#7fe0ff', 15);
    this.burst(hit.x, hit.y, color, hit.ring === 0 ? 34 : 18, 220);
    if (hit.ring === 0 || hit.target.bonus) {
      this.spawnRipple(hit.x, hit.y, '#ffd23f', hit.target.r * 2.1, 0.7, 5);
      this.spawnRipple(hit.x, hit.y, '#fff7c2', hit.target.r * 1.35, 0.45, 3);
      if (!this.reducedMotion) this.screenShake = hit.target.bonus ? 1 : 0.75;
    } else {
      this.spawnRipple(hit.x, hit.y, color, hit.target.r * 0.95, 0.4, 2.5);
      if (!this.reducedMotion) this.screenShake = Math.max(this.screenShake, 0.18);
    }
    this.sound?.playHit?.(hit.ring, hit.target.bonus);
    this.ui?.announce?.(`${hit.target.bonus ? 'Bonus target! ' : ''}${RING_NAMES[hit.ring]} +${hit.points} points. Score ${this.levelScore} of ${this.level.targetScore}.`);
    this._afterShot();
  }
  _onMiss(a, ground) {
    this.streak = 0; this.levelStreak = 0;
    this.shotHistory.push({ ring: -1, points: 0, bonus: false });
    this.stuck.push({ target: -1, x: a.x, y: Math.min(a.y, WORLD.GROUND_Y), angle: a.angle });
    if (a.x > -20 && a.x < WORLD.W + 20) {
      this.floatText(clamp(a.x, 60, WORLD.W - 60), ground ? WORLD.GROUND_Y - 30 : 120, 'Miss', '#ff8a8a', 26);
      if (ground) this.burst(a.x, WORLD.GROUND_Y, '#b99a6b', 12, 110, 400);
    } else this.floatText(WORLD.W / 2, 120, 'Miss', '#ff8a8a', 26);
    this.sound?.playMiss?.(ground);
    this.ui?.announce?.(`Miss. ${this.arrowsLeft} arrows remaining.`);
    this._afterShot();
  }
  _afterShot() {
    if (this._curShot) { this.lastShot = this._curShot; this._curShot = null; }
    this.arrow = null; this.cooldown = SHOT_COOLDOWN;
    if (this.levelScore >= this.level.targetScore) this.pending = 'complete';
    else if (this.arrowsLeft <= 0) this.pending = 'over';
    else { this.pending = null; this.wind.newShot(); }
  }
  _runPending() {
    const p = this.pending; this.pending = null;
    if (p === 'complete') this._completeLevel();
    else if (p === 'over') this._gameOver(`Out of arrows: ${this.levelScore} of ${this.level.targetScore} points needed on level ${this.levelIndex + 1}.`);
  }

  _completeLevel() {
    const bonus = this.arrowsLeft * ARROW_BONUS;
    this.totalScore += bonus;
    const lvBest = this.storage?.recordLevelBest?.(this.levelIndex, this.levelScore) || { best: this.levelScore, isNew: false };
    const hiRes = this.storage?.recordHighScore?.(this.totalScore) || { best: Math.max(this.highScore, this.totalScore), isNew: this.totalScore > this.highScore };
    this.highScore = Math.max(this.highScore, hiRes.best, this.totalScore);
    this.summary = {
      level: this.levelIndex + 1, name: this.level.name, levelScore: this.levelScore, target: this.level.targetScore,
      arrowsLeft: this.arrowsLeft, bonus, total: this.totalScore, last: this.levelIndex === LEVEL_COUNT - 1,
      levelBest: lvBest.best, newLevelBest: lvBest.isNew, highScore: this.highScore, newBest: hiRes.isNew,
      stats: this.getStats(),
    };
    if (this.summary.last) {
      this.fwTimer = 0;
      this.sound?.playVictory?.();
      this._setScene('victory', this.summary);
    } else {
      this.autoTimer = AUTO_NEXT_SECONDS;
      this.holdAutoNext = false;
      this.sound?.playLevelComplete?.();
      this._setScene('levelComplete', this.summary);
    }
  }
  _gameOver(reason) {
    this.sound?.playGameOver?.();
    const shortBy = Math.max(0, this.level.targetScore - this.levelScore);
    this._setScene('gameOver', { reason, level: this.levelIndex + 1, shortBy, total: this.totalScore, stats: this.getStats() });
  }

  /* ---------- feedback ---------- */
  _windEvents() {
    for (const e of this.wind.drain()) {
      if (e.type === 'change' && Math.abs(e.to - e.from) >= 0.1) {
        this.windFlash = 1;
        this.floatText(WORLD.W - 112, 96, `Wind ${windLabel(e.to)}`, '#9be7ff', 20);
      } else if (e.type === 'gust') {
        this.windFlash = 1;
        this.sound?.playGust?.();
        this.floatText(WORLD.W - 112, 96, 'Gust!', '#ffd166', 24);
      }
    }
  }
  floatText(x, y, text, color = '#fff', size = 26, life = 1.3) {
    if (this.texts.length > 30) this.texts.shift();
    this.texts.push({ x, y, text, color, size, life, max: life });
  }
  spawnRipple(x, y, color, maxR, life = 0.55, lineWidth = 4) {
    if (this.ripples.length >= 24) this.ripples.shift();
    this.ripples.push({ x, y, color, maxR, life, max: life, lineWidth });
  }
  burst(x, y, color, n = 16, speed = 200, grav = 500) {
    for (let i = 0; i < n && this.particles.length < MAX_PARTICLES; i++) {
      const ang = Math.random() * Math.PI * 2, s = speed * (0.3 + Math.random() * 0.7);
      const life = 0.6 + Math.random() * 0.6;
      this.particles.push({ x, y, vx: Math.cos(ang) * s, vy: Math.sin(ang) * s, g: grav, life, max: life, color, size: 2 + Math.random() * 3 });
    }
  }
  _fx(dt) {
    let w = 0;
    for (const p of this.particles) {
      p.life -= dt; if (p.life <= 0) continue;
      p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      this.particles[w++] = p;
    }
    this.particles.length = w;
    w = 0;
    for (const t of this.texts) {
      t.life -= dt; if (t.life <= 0) continue;
      t.y -= 28 * dt;
      this.texts[w++] = t;
    }
    this.texts.length = w;
    w = 0;
    for (const tr of this.trail) {
      tr.life -= dt; if (tr.life <= 0) continue;
      this.trail[w++] = tr;
    }
    this.trail.length = w;
    if (this.recoil > 0) {
      this.recoil = Math.max(0, this.recoil - dt * 2.2);
      this.recoilTime += dt;
    }
    for (const sh of this.targetShakes) {
      if (sh.amp > 0) {
        sh.amp = Math.max(0, sh.amp - dt * 2.8);
        sh.t += dt;
      }
    }
    w = 0;
    for (const rp of this.ripples) {
      rp.life -= dt; if (rp.life <= 0) continue;
      this.ripples[w++] = rp;
    }
    this.ripples.length = w;
    if (this.screenShake > 0) this.screenShake = Math.max(0, this.screenShake - dt * 4);
    this.windFlash = Math.max(0, this.windFlash - dt * 1.4);
  }

  /* ---------- view ---------- */
  hudState() {
    return {
      scene: this.scene, level: `${this.levelIndex + 1} / ${LEVEL_COUNT}`, name: this.level.name,
      score: this.levelScore, target: this.level.targetScore, total: this.totalScore,
      arrows: this.arrowsLeft, totalArrows: this.level.arrows, shotHistory: this.shotHistory,
      wind: windLabel(this.wind.speed), highScore: this.highScore,
    };
  }
  _guidePath() {
    if (!this.level.guide || this.scene !== 'playing' || this.arrow) return null;
    const key = `${this.aim.angle.toFixed(2)}|${this.aim.power.toFixed(3)}`;
    if (key !== this._guideKey) { this._guideKey = key; this._guide = predictPath(this.aim.angle, this.aim.power); }
    return this._guide;
  }
  render() {
    if (!this.renderer) return;
    this.renderer.draw({
      scene: this.scene, theme: this.level.theme, clock: this.clock,
      targets: this.targets, stuck: this.stuck, arrow: this.arrow,
      aim: this.aim, charging: this.charging, dragging: this.dragging,
      ready: this.scene !== 'victory' && !this.arrow && this.arrowsLeft > 0,
      guide: this._guidePath(), windSpeed: this.wind.speed, windTarget: this.wind.target,
      windMode: this.level.wind.mode, windFlash: this.windFlash,
      particles: this.particles, texts: this.texts, trail: this.trail,
      recoil: this.recoil, releasePower: this.releasePower, recoilTime: this.recoilTime,
      targetShakes: this.targetShakes, ripples: this.ripples, dragLine: this.dragLine,
      lastShot: this.showGhost && this.scene === 'playing' && !this.arrow ? this.lastShot : null,
      fine: !!(this.input && this.input.isFine && this.input.isFine()),
      shake: this.reducedMotion ? 0 : this.screenShake,
    });
  }

  /**
   * What-if simulation of a shot from the current state (used by the headless tests / bots).
   * Does not touch the real game. frozenWind=true assumes the current wind never gusts.
   * Returns { points, err } where err is the closest normalised miss distance.
   */
  simulateShot(angle, power, { frozenWind = false } = {}) {
    const wind = this.wind.clone({ frozen: frozenWind });
    wind.beginFlight();
    const targets = this.targets.map((t) => ({ ...t }));
    const a = createArrow(angle, power);
    let time = this.time, err = Infinity;
    for (let n = 0; n < 1500; n++) {
      time += PHYS.STEP; updateTargets(targets, time);
      wind.update(PHYS.STEP, true);
      stepArrow(a, wind.speed, PHYS.STEP);
      const hit = findHit(targets, a);
      if (hit) return { points: hit.points, err: 0 };
      for (const t of targets) {
        if (a.px < t.x && a.x >= t.x) {
          const y = a.py + ((a.y - a.py) * (t.x - a.px)) / (a.x - a.px);
          err = Math.min(err, Math.abs(y - t.y) / t.r);
        }
      }
      if (a.y >= WORLD.GROUND_Y || isOutOfBounds(a)) break;
    }
    return { points: 0, err };
  }
}
