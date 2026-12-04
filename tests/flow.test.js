// Headless tests: physics/wind, full flow through every level to victory, game over, restart, menu, pause,
// single rAF loop, one-time listeners, renderer smoke test with a fake canvas, and level winnability bots.
import assert from 'node:assert/strict';
import { Game, MAX_DT, AUTO_NEXT_SECONDS } from '../src/game.js';
import { LEVELS, LEVEL_COUNT } from '../src/levels.js';
import { createArrow, stepArrow, WORLD, PHYS } from '../src/arrow.js';
import { Wind, createRng } from '../src/wind.js';
import { Input, dragToAim } from '../src/input.js';
import { Renderer } from '../src/renderer.js';
import { findHit, ringOf, createTargets } from '../src/targets.js';

let passed = 0;
const test = async (name, fn) => {
  try { await fn(); passed++; console.log(`  ok   ${name}`); }
  catch (e) { console.log(`  FAIL ${name}\n       ${e.stack}`); process.exitCode = 1; }
};

/* ---------- helpers ---------- */
function makeGame(seed = 1) {
  const log = [];
  const ui = { showScene: (s, p) => log.push([s, p]), update() {}, countdown() {} };
  const input = { axis: () => ({ angle: 0, power: 0 }) };
  const renderer = { frames: 0, draw(v) { this.frames++; this.last = v; } };
  const game = new Game({ renderer, input, ui, rng: createRng(seed) });
  return { game, log, renderer };
}
const step = (g, seconds, dt = 1 / 60) => { for (let t = 0; t < seconds; t += dt) { g.tick(dt); g.render(); } };
function settle(g) { // run until the arrow has landed and the cooldown is over (or scene changed)
  for (let i = 0; i < 1200 && g.scene === 'playing' && (g.arrow || g.cooldown > 0); i++) g.tick(1 / 60);
}
const better = (a, b) => !b || a.points > b.points || (a.points === b.points && a.err < b.err);
function bestAim(g, frozen) {
  let best = null, bp = null;
  for (let ang = 5; ang <= 80; ang += 2) for (let pw = 0.2; pw <= 1.0001; pw += 0.04) {
    const r = g.simulateShot(ang, pw, { frozenWind: frozen });
    if (better(r, best)) { best = r; bp = { angle: ang, power: pw }; }
  }
  const c = { ...bp };
  for (let ang = c.angle - 2; ang <= c.angle + 2; ang += 0.25) for (let pw = c.power - 0.04; pw <= c.power + 0.04; pw += 0.01) {
    if (ang < 5 || ang > 80 || pw < 0.1 || pw > 1) continue;
    const r = g.simulateShot(ang, pw, { frozenWind: frozen });
    if (better(r, best)) { best = r; bp = { angle: ang, power: pw }; }
  }
  return bp;
}
function gauss(rng) { return Math.sqrt(-2 * Math.log(rng.next() + 1e-9)) * Math.cos(2 * Math.PI * rng.next()); }
/** Play the current level with a bot until the scene changes. mode: 'perfect' | 'frozen' | 'noisy' */
function playLevel(g, mode, noiseRng) {
  let guard = 0;
  while (g.scene === 'playing' && guard++ < 100) {
    if (g.canShoot()) {
      const aim = bestAim(g, mode !== 'perfect');
      let { angle, power } = aim;
      if (mode === 'noisy') { angle += gauss(noiseRng) * 0.5; power += gauss(noiseRng) * 0.01; }
      if (mode === 'rough') { angle += gauss(noiseRng) * 2.0; power += gauss(noiseRng) * 0.04; }
      if (mode === 'sloppy') { angle += gauss(noiseRng) * 1.0; power += gauss(noiseRng) * 0.02; }
      g.aim.angle = Math.min(80, Math.max(5, angle)); g.aim.power = Math.min(1, Math.max(0.1, power));
      assert.ok(g.shoot(), 'shoot accepted');
    }
    settle(g);
    if (g.scene === 'playing' && !g.canShoot() && g.cooldown === 0 && !g.arrow) g.tick(1 / 60);
  }
}
const landX = (angle, power, wind) => {
  const a = createArrow(angle, power);
  for (let i = 0; i < 2000 && a.y < WORLD.GROUND_Y; i++) stepArrow(a, wind);
  return a.x;
};

/* ---------- 1. physics and wind ---------- */
await test('arrow follows a gravity arc (rises then falls, lands beyond the bow)', () => {
  const a = createArrow(45, 0.8); let minY = a.y;
  for (let i = 0; i < 2000 && a.y < WORLD.GROUND_Y; i++) { stepArrow(a, 0); minY = Math.min(minY, a.y); }
  assert.ok(minY < WORLD.BOW_Y - 100, 'peaked well above bow'); assert.ok(a.x > 300);
});
await test('wind changes the arrow path (tailwind farther, headwind shorter, drift scales with speed)', () => {
  const calm = landX(40, 0.8, 0), tail = landX(40, 0.8, 6), head = landX(40, 0.8, -6), strong = landX(40, 0.8, 10);
  console.log(`         landing x: calm ${calm.toFixed(0)}, +6 -> ${tail.toFixed(0)}, -6 -> ${head.toFixed(0)}, +10 -> ${strong.toFixed(0)}`);
  assert.ok(tail > calm + 30 && head < calm - 30 && strong > tail);
});
await test('mid-flight gusts change the path vs. the same wind without gusts (level 5 config)', () => {
  const cfg = LEVELS[4].wind; let differing = 0, sumShift = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const w1 = new Wind(cfg, createRng(seed)); w1.newShot(); const w2 = w1.clone({ frozen: true });
    w1.beginFlight(); w2.beginFlight();
    const a1 = createArrow(40, 0.8), a2 = createArrow(40, 0.8); let gusts = 0;
    for (let i = 0; i < 2000 && a1.y < WORLD.GROUND_Y; i++) { w1.update(PHYS.STEP, true); stepArrow(a1, w1.speed); }
    for (let i = 0; i < 2000 && a2.y < WORLD.GROUND_Y; i++) { w2.update(PHYS.STEP, true); stepArrow(a2, w2.speed); }
    gusts = w1.drain().filter((e) => e.type === 'gust').length;
    sumShift += Math.abs(a1.x - a2.x);
    if (gusts > 0 && Math.abs(a1.x - a2.x) > 5) differing++;
  }
  console.log(`         ${differing}/10 seeds shifted >5px by mid-flight gusts; mean shift ${(sumShift / 10).toFixed(1)}px`);
  assert.ok(differing >= 5 && sumShift / 10 >= 8);
});
await test('wind modes behave per level data (none/steady/per-shot change)', () => {
  const w0 = new Wind(LEVELS[0].wind, createRng(1)); w0.newShot(); assert.equal(w0.speed, 0);
  const w1 = new Wind(LEVELS[1].wind, createRng(1)); w1.newShot(); w1.newShot(); assert.equal(w1.speed, 3);
  const w2 = new Wind(LEVELS[2].wind, createRng(5)); const seen = new Set();
  for (let i = 0; i < 12; i++) { w2.newShot(); seen.add(w2.speed); assert.ok(Math.abs(w2.speed) <= 5); }
  assert.ok(seen.size > 5, 'per-shot wind varies');
});
await test('ring scoring: bullseye 10 ... edge 2, miss outside; hits use the segment (no tunnelling)', () => {
  const t = createTargets([{ x: 500, y: 300, r: 50 }])[0];
  assert.deepEqual([0, 9, 11, 21, 31, 41, 49.9, 51].map((d) => ringOf(t, d)), [0, 0, 1, 2, 3, 4, 4, -1]);
  const fast = { px: 490, py: 300, x: 700, y: 302 }; // crosses x=500 within one step
  const hit = findHit([t], fast); assert.ok(hit && hit.ring === 0 && hit.points === 10);
});

/* ---------- 2. full flow ---------- */
await test('headless run through all levels to the victory screen (auto + manual progression)', () => {
  const { game: g, log, renderer } = makeGame(11);
  assert.equal(g.scene, 'menu');
  g.startGame(); assert.equal(g.scene, 'playing');
  const scenes = [];
  for (let lv = 0; lv < LEVEL_COUNT; lv++) {
    assert.equal(g.levelIndex, lv);
    assert.equal(g.targets.length, LEVELS[lv].targets.length, 'targets not duplicated');
    assert.equal(g.stuck.length, 0, 'no leftover arrows'); assert.equal(g.arrow, null);
    assert.equal(g.arrowsLeft, LEVELS[lv].arrows);
    assert.equal(g.hudState().level, `${lv + 1} / ${LEVEL_COUNT}`);
    playLevel(g, 'perfect');
    scenes.push(g.scene);
    if (lv < LEVEL_COUNT - 1) {
      assert.equal(g.scene, 'levelComplete', `level ${lv + 1} complete`);
      assert.ok(g.levelScore >= LEVELS[lv].targetScore);
      if (lv === 0) g.continueGame();                  // manual Continue
      else { step(g, AUTO_NEXT_SECONDS + 0.5); }       // automatic progression
    }
  }
  assert.equal(g.scene, 'victory'); step(g, 3);
  assert.ok(g.particles.length > 0, 'victory fireworks');
  console.log(`         scenes after each level: ${scenes.join(' > ')}; total score ${g.totalScore}`);
  console.log(`         ui scene log: ${log.map((l) => l[0]).join(' > ')}`);
  assert.ok(renderer.frames > 0);
});
await test('game over: out of arrows shows the reason; Retry restores level state; menu return resets', () => {
  const { game: g, log } = makeGame(3);
  g.startGame(); step(g, 1);
  for (let i = 0; i < LEVELS[0].arrows; i++) { g.aim.angle = 80; g.aim.power = 0.12; assert.ok(g.shoot()); settle(g); step(g, 1); }
  assert.equal(g.scene, 'gameOver');
  const over = log.filter((l) => l[0] === 'gameOver').pop()[1];
  assert.match(over.reason, /Out of arrows/); console.log(`         reason: "${over.reason}"`);
  g.restartLevel();
  assert.equal(g.scene, 'playing'); assert.equal(g.arrowsLeft, LEVELS[0].arrows); assert.equal(g.levelScore, 0);
  assert.equal(g.targets.length, 1); assert.equal(g.stuck.length, 0);
  g.toMenu(); assert.equal(g.scene, 'menu'); assert.equal(g.totalScore, 0);
  g.startGame(); assert.equal(g.levelIndex, 0); assert.equal(g.scene, 'playing');
});
await test('restart/level change never accumulate arrows, targets, particles (20 restarts)', () => {
  const { game: g } = makeGame(4);
  g.startGame();
  for (let i = 0; i < 20; i++) { g.aim.angle = 40; g.aim.power = 0.7; g.shoot(); step(g, 0.3); g.restartLevel(); assert.equal(g.targets.length, 1); assert.equal(g.stuck.length, 0); assert.equal(g.arrow, null); assert.equal(g.particles.length, 0); assert.equal(g.texts.length, 2); }
});
await test('pause freezes the world; shooting is blocked; resume continues', () => {
  const { game: g } = makeGame(5);
  g.startGame(); step(g, 1);
  g.aim.angle = 40; g.aim.power = 0.7; assert.ok(g.shoot()); step(g, 0.1);
  const snap = { x: g.arrow.x, y: g.arrow.y, time: g.time, left: g.arrowsLeft };
  g.togglePause(); assert.equal(g.scene, 'paused'); step(g, 2);
  assert.deepEqual({ x: g.arrow.x, y: g.arrow.y, time: g.time, left: g.arrowsLeft }, snap);
  assert.equal(g.shoot(), false);
  g.togglePause(); assert.equal(g.scene, 'playing'); step(g, 0.2); assert.ok(g.arrow ? g.arrow.x > snap.x : true);
  g.pause(); assert.equal(g.scene, 'paused'); g.restartLevel(); assert.equal(g.scene, 'playing');
});
await test('keyboard-style charge: beginCharge raises power, releaseCharge shoots exactly one arrow', () => {
  const { game: g } = makeGame(6);
  g.startGame(); step(g, 1);
  g.beginCharge(); step(g, 0.65); assert.ok(g.aim.power > 0.5 && g.aim.power < 0.75, `power ${g.aim.power}`);
  g.releaseCharge(); assert.ok(g.arrow); assert.equal(g.arrowsLeft, LEVELS[0].arrows - 1);
  g.releaseCharge(); assert.equal(g.arrowsLeft, LEVELS[0].arrows - 1);
  g.beginCharge(); assert.equal(g.charging, false, 'cannot charge while an arrow is flying');
});
await test('delta time is capped and exactly one rAF chain exists', () => {
  let outstanding = 0, maxOutstanding = 0, cb = null; const dts = [];
  const raf = (f) => { outstanding++; maxOutstanding = Math.max(maxOutstanding, outstanding); cb = f; return 1; };
  const g = new Game({ raf, caf: () => {}, rng: createRng(1) });
  const origTick = g.tick.bind(g); g.tick = (dt) => { dts.push(dt); origTick(dt); };
  assert.equal(g.start(), true); assert.equal(g.start(), false); g.startGame();
  let ts = 0;
  for (let i = 0; i < 200; i++) { const f = cb; outstanding--; ts += i === 50 ? 5000 : 16.7; f(ts); }
  g.restartLevel(); g.toMenu(); g.startGame();
  assert.equal(maxOutstanding, 1, 'never more than one pending frame');
  assert.ok(Math.max(...dts) <= MAX_DT + 1e-9, `max dt ${Math.max(...dts)}`);
  g.stop();
});
await test('Input attaches listeners once and maps keys / drags correctly', () => {
  const reg = (name) => { const m = new Map(); return { name, n: 0, m, addEventListener(t, f) { this.n++; m.set(t, f); }, removeEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 540 }) }; };
  const win = reg('win'), canvas = reg('canvas'); const calls = [];
  const h = { pause: () => calls.push('pause'), chargeStart: () => calls.push('cs'), chargeRelease: () => calls.push('cr'), drag: (a, f) => calls.push(['drag', a && a.valid, f]) };
  const input = new Input();
  assert.equal(input.attach(win, canvas, h), true); const n1 = win.n + canvas.n;
  assert.equal(input.attach(win, canvas, h), false); input.attach(win, canvas, h);
  assert.equal(win.n + canvas.n, n1, 'no duplicate listeners'); assert.equal(n1, 7);
  const ev = (code, extra = {}) => ({ code, repeat: false, target: { tagName: 'BODY' }, preventDefault() {}, ...extra });
  win.m.get('keydown')(ev('Space')); win.m.get('keydown')(ev('Space', { repeat: true })); win.m.get('keyup')(ev('Space'));
  assert.deepEqual(calls.splice(0), ['cs', 'cr']);
  win.m.get('keydown')(ev('Escape')); assert.deepEqual(calls.splice(0), ['pause']);
  win.m.get('keydown')(ev('ArrowUp')); win.m.get('keydown')(ev('ArrowLeft'));
  assert.deepEqual(input.axis(), { angle: 1, power: -1 }); win.m.get('keyup')(ev('ArrowUp')); assert.equal(input.axis().angle, 0);
  const pe = (x, y) => ({ pointerId: 1, button: 0, clientX: x, clientY: y, preventDefault() {} });
  canvas.m.get('pointerdown')(pe(500, 300)); canvas.m.get('pointermove')(pe(380, 360)); canvas.m.get('pointerup')(pe(380, 360));
  assert.deepEqual(calls.splice(0), [['drag', true, false], ['drag', true, true]]);
  const a = dragToAim({ x: 500, y: 300 }, { x: 380, y: 360 });
  assert.ok(a.valid && Math.abs(a.angle - 26.6) < 0.2 && Math.abs(a.power - 134.16 / 170) < 0.01);
  assert.equal(dragToAim({ x: 500, y: 300 }, { x: 495, y: 305 }).valid, false);
  // drag through the game: shoots on release
  const { game: g } = makeGame(8); g.startGame(); step(g, 1);
  g.dragAim(a, false); assert.equal(g.dragging, true); g.dragAim(a, true); assert.ok(g.arrow);
});
await test('renderer draws every theme and state without errors (fake 2D context)', () => {
  const grad = { addColorStop() {} };
  const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (k === 'createLinearGradient' || k === 'createRadialGradient') ? () => grad : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  const canvas = { getContext: () => ctx, width: 0, height: 0 };
  const r = new Renderer(canvas);
  const { game: g } = makeGame(2); g.renderer = r;
  g.startGame();
  for (let lv = 0; lv < LEVEL_COUNT; lv++) {
    g.loadLevel(lv); g.beginCharge(); step(g, 0.5); g.releaseCharge(); step(g, 1.5); g.burst(400, 300, '#fff', 20); g.render();
    g.wind.speed = lv % 2 ? -7 : 7; g.render(); g.wind.speed = 0; g.render();
  }
  g.scene = 'victory'; g.render();
});

/* ---------- 3. winnability ---------- */
await test('every level is winnable: perfect-information bot wins each level on 6 seeds', () => {
  const rows = [];
  for (let lv = 0; lv < LEVEL_COUNT; lv++) {
    let wins = 0, shots = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const { game: g } = makeGame(seed * 101 + lv); g.totalScore = 0; g.loadLevel(lv);
      playLevel(g, 'perfect'); shots += g.shots;
      if (g.scene === 'levelComplete' || g.scene === 'victory') wins++;
    }
    rows.push(`L${lv + 1}: ${wins}/6 wins, avg ${(shots / 6).toFixed(1)}/${LEVELS[lv].arrows} arrows`);
    assert.equal(wins, 6, `level ${lv + 1} must be winnable`);
  }
  console.log('         ' + rows.join('\n         '));
});
await test('difficulty check (informational): bots without gust knowledge and with aiming error', () => {
  const N = 12; const out = [];
  for (const [label, mode] of [['no-gust-knowledge bot', 'frozen'], ['frozen bot + aim noise (0.5 deg, 1% power)', 'noisy'], ['frozen bot + sloppy aim (1.0 deg, 2% power)', 'sloppy'], ['frozen bot + rough aim (2.0 deg, 4% power)', 'rough']]) {
    const row = [];
    for (let lv = 0; lv < LEVEL_COUNT; lv++) {
      let wins = 0, used = 0;
      for (let s = 1; s <= N; s++) {
        const { game: g } = makeGame(s * 7919 + lv); g.totalScore = 0; g.loadLevel(lv);
        playLevel(g, mode, createRng(s + 5)); used += g.shots; if (g.scene === 'levelComplete' || g.scene === 'victory') wins++;
      }
      row.push(`L${lv + 1} ${wins}/${N} (${(used / N).toFixed(1)}/${LEVELS[lv].arrows} arrows)`);
    }
    out.push(`${label}: ${row.join('  ')}`);
  }
  console.log('         ' + out.join('\n         '));
});

console.log(`\n${passed} test(s) passed${process.exitCode ? ', SOME FAILED' : ''}`);
