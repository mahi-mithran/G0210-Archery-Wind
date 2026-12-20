// Entry point: wires DOM, input, renderer and the game together. Everything here runs once.
import { Game, AUTO_NEXT_SECONDS } from './game.js';
import { Renderer } from './renderer.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { Storage } from './storage.js';
import { LEVELS } from './levels.js';

const $ = (id) => document.getElementById(id);

function createUI() {
  const overlays = { menu: $('menu'), paused: $('pause'), levelComplete: $('levelComplete'), gameOver: $('gameOver'), victory: $('victory') };
  const hud = { level: $('hudLevel'), score: $('hudScore'), scoreBar: $('hudScoreBar'), arrows: $('hudArrows'), arrowsStat: $('hudArrowsStat'), pips: $('hudPips'), wind: $('hudWind'), total: $('hudTotal'), best: $('hudBest') };
  const pauseBtn = $('pauseBtn');
  const touchHint = $('touchHint');
  const srAnnounce = $('srAnnounce');
  const isTouch = !!(globalThis.matchMedia?.('(pointer: coarse)').matches || (navigator.maxTouchPoints || 0) > 0);
  const cache = {};
  const announce = (msg) => {
    if (!srAnnounce || !msg) return;
    srAnnounce.textContent = '';
    srAnnounce.textContent = msg;
  };
  const setText = (key, el, text) => { if (cache[key] !== text) { cache[key] = text; el.textContent = text; } };
  const fillChips = (el, items) => {
    el.replaceChildren();
    for (const [k, v, gold] of items) {
      const chip = document.createElement('div');
      chip.className = gold ? 'stat-chip gold' : 'stat-chip';
      const ke = document.createElement('span'); ke.className = 'k'; ke.textContent = k;
      const ve = document.createElement('span'); ve.className = 'v'; ve.textContent = v;
      chip.append(ke, ve);
      el.appendChild(chip);
    }
  };
  return {
    showScene(scene, p) {
      for (const [name, el] of Object.entries(overlays)) el.hidden = name !== scene;
      pauseBtn.disabled = scene !== 'playing' && scene !== 'paused';
      if (scene === 'levelComplete') {
        $('lcStats').textContent = `Level ${p.level} score ${p.levelScore} / ${p.target}. Unused arrows ${p.arrowsLeft} (+${p.bonus}). Total ${p.total}.`;
        const badges = $('lcBadges');
        if (badges && p.stats) {
          fillChips(badges, [
            ['Accuracy', `${p.stats.levelAccuracy}%`, false],
            ['Bullseyes', String(p.stats.levelBullseyes), p.stats.levelBullseyes > 0],
            ['Best streak', `${p.stats.levelBestStreak}`, p.stats.levelBestStreak >= 3],
            ['Level best', `${p.levelBest}${p.newLevelBest ? ' \u2605' : ''}`, p.newLevelBest],
          ]);
        }
        cache.countdown = null;
        if ($('holdNextBtn')) {
          $('holdNextBtn').hidden = !game.autoNext;
          $('holdNextBtn').textContent = 'Hold';
        }
        if (game.autoNext) this.countdown(AUTO_NEXT_SECONDS);
        else setText('countdown', $('lcCountdown'), 'Auto-advance paused');
      } else if (scene === 'paused' && $('pauseStats') && p) {
        const acc = p.stats ? ` · Accuracy ${p.stats.levelAccuracy}%` : '';
        const best = p.levelBest ? ` · Best ${p.levelBest}` : '';
        $('pauseStats').textContent = `Level ${p.level}: ${p.name} · Score ${p.score}/${p.target}${acc}${best}`;
      } else if (scene === 'gameOver') {
        $('goReason').textContent = p.reason;
        const hint = $('goHint');
        if (hint) {
          hint.textContent = p.shortBy && p.shortBy <= 12
            ? `So close — only ${p.shortBy} points short! Watch the wind bar.`
            : (p.shortBy ? `${p.shortBy} points short of the target score.` : '');
        }
        const badges = $('goBadges');
        if (badges && p.stats) {
          fillChips(badges, [
            ['Accuracy', `${p.stats.levelAccuracy}%`, false],
            ['Bullseyes', String(p.stats.levelBullseyes), p.stats.levelBullseyes > 0],
            ['Best shot', `${p.stats.levelBestShot} pts`, false],
            ['Best streak', String(p.stats.levelBestStreak), false],
          ]);
        }
      } else if (scene === 'victory') {
        $('vicScore').textContent = `Final score: ${p.total}${p.newBest ? ' (New Best!)' : ` · Best: ${p.highScore}`}`;
        const rank = p.total >= 480 ? 'Master Archer' : (p.total >= 420 ? 'Gold Archer' : (p.total >= 360 ? 'Silver Archer' : 'Bronze Archer'));
        if ($('vicRank')) $('vicRank').textContent = rank;
        const badges = $('vicBadges');
        if (badges && p.stats) {
          fillChips(badges, [
            ['Accuracy', `${p.stats.totalAccuracy}%`, p.stats.totalAccuracy >= 85],
            ['Bullseyes', String(p.stats.totalBullseyes), p.stats.totalBullseyes >= 5],
            ['Best streak', String(p.stats.bestStreak), p.stats.bestStreak >= 5],
            ['Best shot', `${p.stats.bestShot} pts`, p.stats.bestShot >= 30],
          ]);
        }
      }
      else if (scene === 'menu') renderMenuOverview();
      const focusEl = scene === 'menu' ? $('startBtn') : scene === 'paused' ? $('resumeBtn') : null;
      if (focusEl) focusEl.focus({ preventScroll: true });
      if (scene === 'paused') announce('Game paused');
      else if (scene === 'levelComplete') announce(`Level ${p.level} complete. Total score ${p.total}.`);
      else if (scene === 'gameOver') announce(`Game over. ${p.reason}`);
      else if (scene === 'victory') announce(`Victory! Final score ${p.total}.`);
      if (typeof resetRestartConfirm === 'function') resetRestartConfirm();
    },
    announce,
    countdown(n) { setText('countdown', $('lcCountdown'), `Next level in ${n}s`); },
    update(h) {
      setText('level', hud.level, h.level); setText('score', hud.score, `${h.score} / ${h.target}`);
      setText('arrows', hud.arrows, String(h.arrows)); setText('wind', hud.wind, h.wind); setText('total', hud.total, String(h.total));
      if (hud.scoreBar && h.target > 0) {
        const pct = Math.min(100, Math.round((h.score / h.target) * 100));
        if (cache.scorePct !== pct) {
          cache.scorePct = pct;
          hud.scoreBar.style.width = `${pct}%`;
          hud.scoreBar.classList.toggle('done', pct >= 100);
        }
      }
      if (hud.arrowsStat) {
        const low = h.scene === 'playing' && h.arrows <= 2;
        if (cache.low !== low) { cache.low = low; hud.arrowsStat.classList.toggle('low-arrows', low); }
      }
      if (hud.wind) {
        const wcls = h.wind.startsWith('\u2192') ? 'tail' : (h.wind.startsWith('\u2190') ? 'head' : '');
        if (cache.wcls !== wcls) {
          cache.wcls = wcls;
          hud.wind.classList.toggle('tail', wcls === 'tail');
          hud.wind.classList.toggle('head', wcls === 'head');
        }
      }
      if (touchHint) {
        const showHint = isTouch && h.scene === 'playing' && (h.shotHistory ? h.shotHistory.length === 0 : true) && h.arrows === h.totalArrows;
        if (cache.touchHint !== showHint) { cache.touchHint = showHint; touchHint.hidden = !showHint; }
      }
      if (hud.best) setText('best', hud.best, String(h.highScore ?? 0));
      if (hud.pips && h.totalArrows) {
        const hist = h.shotHistory || [];
        const sig = `${h.totalArrows}:${h.arrows}:${hist.map((s) => `${s.ring}${s.bonus ? 'b' : ''}`).join(',')}`;
        if (cache.pips !== sig) {
          cache.pips = sig;
          hud.pips.replaceChildren();
          for (let i = 0; i < h.totalArrows; i++) {
            const dot = document.createElement('span');
            if (i < hist.length) {
              const s = hist[i];
              dot.className = s.ring < 0 ? 'pip miss' : (s.ring === 0 || s.bonus ? 'pip bull' : (s.ring <= 2 ? 'pip hit' : 'pip outer'));
            } else {
              dot.className = 'pip rem';
            }
            hud.pips.appendChild(dot);
          }
        }
      }
    },
  };
}

const canvas = $('game');
const renderer = new Renderer(canvas);
const input = new Input();
const sound = new Sound();
const storage = new Storage();
const ui = createUI();
const game = new Game({ renderer, input, ui, sound, storage });

const WIND_MODE_BADGE = { none: 'Calm', steady: 'Steady', shot: 'Shifts', gust: 'Gusts' };
function renderMenuOverview() {
  if ($('menuBest')) $('menuBest').textContent = `Best score: ${storage.getHighScore()}`;
  const box = $('menuLevels');
  if (!box) return;
  box.replaceChildren();
  LEVELS.forEach((lv, i) => {
    const best = storage.getLevelBest(i);
    const pill = document.createElement('div');
    pill.className = best > 0 ? 'lv-pill cleared' : 'lv-pill';
    const n = document.createElement('span'); n.className = 'n'; n.textContent = `L${lv.id}`;
    const w = document.createElement('span'); w.className = 'w';
    const hasBonus = lv.targets.some((t) => t.bonus);
    const hasMove = lv.targets.some((t) => t.move);
    w.textContent = hasBonus ? 'Finale' : (hasMove ? 'Moving' : (WIND_MODE_BADGE[lv.wind.mode] || lv.wind.mode));
    pill.append(n, w);
    if (best > 0) {
      const b = document.createElement('span'); b.className = 'b'; b.textContent = `${best} pts`;
      pill.appendChild(b);
    }
    box.appendChild(pill);
  });
}

const optSound = $('optSound');
const optGhost = $('optGhost');
const optAutoNext = $('optAutoNext');
const optReducedMotion = $('optReducedMotion');

function applySettings() {
  const s = storage.getSettings();
  sound.setMuted(s.muted);
  game.showGhost = s.showGhost;
  game.autoNext = s.autoNext;
  game.reducedMotion = s.reducedMotion;
  document.body.classList.toggle('reduced-motion', s.reducedMotion);
  if (optSound) optSound.checked = !s.muted;
  if (optGhost) optGhost.checked = s.showGhost;
  if (optAutoNext) optAutoNext.checked = s.autoNext;
  if (optReducedMotion) optReducedMotion.checked = s.reducedMotion;
  syncMuteBtn();
}

const muteBtn = $('muteBtn');
function syncMuteBtn() {
  if (!muteBtn) return;
  const muted = sound.isMuted();
  muteBtn.textContent = muted ? '\u{1F507}' : '\u{1F50A}';
  muteBtn.setAttribute('aria-pressed', String(muted));
  muteBtn.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
  if (optSound) optSound.checked = !muted;
}
function toggleMute() {
  const muted = sound.toggleMute();
  storage.setSetting('muted', muted);
  syncMuteBtn();
  ui.announce?.(muted ? 'Sound muted' : 'Sound unmuted');
}

if (optSound) optSound.addEventListener('change', () => { storage.setSetting('muted', !optSound.checked); applySettings(); });
if (optGhost) optGhost.addEventListener('change', () => { storage.setSetting('showGhost', optGhost.checked); applySettings(); });
if (optAutoNext) optAutoNext.addEventListener('change', () => { storage.setSetting('autoNext', optAutoNext.checked); applySettings(); });
if (optReducedMotion) optReducedMotion.addEventListener('change', () => { storage.setSetting('reducedMotion', optReducedMotion.checked); applySettings(); });

input.attach(window, canvas, {
  pause: () => game.togglePause(),
  chargeStart: () => { sound.unlock(); game.beginCharge(); },
  chargeRelease: () => game.releaseCharge(),
  drag: (aim, final) => { if (!final) sound.unlock(); game.dragAim(aim, final); },
  mute: () => toggleMute(),
  restart: () => {
    if (game.scene === 'gameOver' || ((game.scene === 'playing' || game.scene === 'paused') && (game.shots === 0 || game.levelScore === 0))) {
      game.restartLevel();
    } else if (game.scene === 'playing') {
      game.togglePause();
      handleRestartClick(pauseRestartBtn);
    } else if (game.scene === 'paused') {
      handleRestartClick(pauseRestartBtn);
    }
  },
});

let restartArmed = false;
let restartConfirmTimer = 0;
const pauseRestartBtn = $('pauseRestartBtn');
function resetRestartConfirm() {
  restartArmed = false;
  if (restartConfirmTimer) { clearTimeout(restartConfirmTimer); restartConfirmTimer = 0; }
  if (pauseRestartBtn) {
    pauseRestartBtn.textContent = 'Restart level';
    pauseRestartBtn.classList.remove('danger');
  }
}
function handleRestartClick(btn) {
  const needsConfirm = btn && btn.id === 'pauseRestartBtn' && game.scene === 'paused' && game.shots > 0 && game.levelScore > 0;
  if (needsConfirm && !restartArmed) {
    restartArmed = true;
    pauseRestartBtn.textContent = 'Confirm restart?';
    pauseRestartBtn.classList.add('danger');
    restartConfirmTimer = setTimeout(resetRestartConfirm, 3500);
    return;
  }
  resetRestartConfirm();
  game.restartLevel();
}

const actions = {
  start: () => { sound.unlock(); game.startGame(); },
  pause: () => game.togglePause(),
  resume: () => game.togglePause(),
  restart: (btn) => handleRestartClick(btn),
  menu: () => game.toMenu(),
  next: () => game.continueGame(),
  holdNext: () => {
    const held = game.toggleAutoNextHold();
    const btn = $('holdNextBtn');
    if (btn) btn.textContent = held ? 'Resume timer' : 'Hold';
    const cd = $('lcCountdown');
    if (cd) cd.textContent = held ? 'Timer paused' : `Next level in ${Math.max(0, Math.ceil(game.autoTimer))}s`;
  },
  again: () => { sound.unlock(); game.startGame(); },
  mute: () => toggleMute(),
};
applySettings();
renderMenuOverview();
document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn || btn.disabled) return;
  btn.blur(); // so Space keeps charging the bow instead of re-clicking the button
  actions[btn.dataset.action]?.(btn);
});
document.addEventListener('visibilitychange', () => { if (document.hidden) game.pause(); });

ui.update(game.hudState());
game.start();
