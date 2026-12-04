// Entry point: wires DOM, input, renderer and the game together. Everything here runs once.
import { Game, AUTO_NEXT_SECONDS } from './game.js';
import { Renderer } from './renderer.js';
import { Input } from './input.js';

const $ = (id) => document.getElementById(id);

function createUI() {
  const overlays = { menu: $('menu'), paused: $('pause'), levelComplete: $('levelComplete'), gameOver: $('gameOver'), victory: $('victory') };
  const hud = { level: $('hudLevel'), score: $('hudScore'), arrows: $('hudArrows'), wind: $('hudWind'), total: $('hudTotal') };
  const pauseBtn = $('pauseBtn');
  const cache = {};
  const setText = (key, el, text) => { if (cache[key] !== text) { cache[key] = text; el.textContent = text; } };
  return {
    showScene(scene, p) {
      for (const [name, el] of Object.entries(overlays)) el.hidden = name !== scene;
      pauseBtn.disabled = scene !== 'playing' && scene !== 'paused';
      if (scene === 'levelComplete') {
        $('lcStats').textContent = `Level ${p.level} score ${p.levelScore} / ${p.target}. Unused arrows ${p.arrowsLeft} (+${p.bonus}). Total ${p.total}.`;
        cache.countdown = null; this.countdown(AUTO_NEXT_SECONDS);
      } else if (scene === 'gameOver') $('goReason').textContent = p.reason;
      else if (scene === 'victory') $('vicScore').textContent = `Final score: ${p.total}`;
      const focusEl = scene === 'menu' ? $('startBtn') : scene === 'paused' ? $('resumeBtn') : null;
      if (focusEl) focusEl.focus({ preventScroll: true });
    },
    countdown(n) { setText('countdown', $('lcCountdown'), `Next level in ${n}s`); },
    update(h) {
      setText('level', hud.level, h.level); setText('score', hud.score, `${h.score} / ${h.target}`);
      setText('arrows', hud.arrows, String(h.arrows)); setText('wind', hud.wind, h.wind); setText('total', hud.total, String(h.total));
    },
  };
}

const canvas = $('game');
const renderer = new Renderer(canvas);
const input = new Input();
const ui = createUI();
const game = new Game({ renderer, input, ui });

input.attach(window, canvas, {
  pause: () => game.togglePause(),
  chargeStart: () => game.beginCharge(),
  chargeRelease: () => game.releaseCharge(),
  drag: (aim, final) => game.dragAim(aim, final),
});

const actions = {
  start: () => game.startGame(),
  pause: () => game.togglePause(),
  resume: () => game.togglePause(),
  restart: () => game.restartLevel(),
  menu: () => game.toMenu(),
  next: () => game.continueGame(),
  again: () => game.startGame(),
};
document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn || btn.disabled) return;
  btn.blur(); // so Space keeps charging the bow instead of re-clicking the button
  actions[btn.dataset.action]?.();
});
document.addEventListener('visibilitychange', () => { if (document.hidden) game.pause(); });

ui.update(game.hudState());
game.start();
