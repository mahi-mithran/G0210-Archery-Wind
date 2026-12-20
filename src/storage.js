// Safe localStorage persistence for high scores and per-level bests.
const PROGRESS_KEY = 'archery_wind_progress_v1';

function getStore() {
  try {
    const ls = globalThis.localStorage;
    if (!ls) return null;
    const probe = '__aw_probe__';
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    return ls;
  } catch (_) {
    return null;
  }
}

export class Storage {
  constructor() {
    this.store = getStore();
    this.progress = this._loadProgress();
  }

  _loadProgress() {
    const fallback = { highScore: 0, levelBests: {} };
    if (!this.store) return fallback;
    try {
      const raw = this.store.getItem(PROGRESS_KEY);
      if (!raw) return fallback;
      const data = JSON.parse(raw);
      return {
        highScore: Number.isFinite(data?.highScore) && data.highScore > 0 ? Math.floor(data.highScore) : 0,
        levelBests: data && typeof data.levelBests === 'object' && data.levelBests ? data.levelBests : {},
      };
    } catch (_) {
      return fallback;
    }
  }

  _saveProgress() {
    if (!this.store) return;
    try { this.store.setItem(PROGRESS_KEY, JSON.stringify(this.progress)); } catch (_) { /* ignore */ }
  }

  getHighScore() { return this.progress.highScore; }
  getLevelBest(levelIndex) { return Number(this.progress.levelBests[String(levelIndex)] || 0); }

  recordLevelBest(levelIndex, score) {
    const key = String(levelIndex);
    const prev = this.getLevelBest(levelIndex);
    if (score > prev) {
      this.progress.levelBests[key] = score;
      this._saveProgress();
      return { score, best: score, isNew: true };
    }
    return { score, best: prev, isNew: false };
  }

  recordHighScore(total) {
    const prev = this.progress.highScore;
    if (total > prev) {
      this.progress.highScore = total;
      this._saveProgress();
      return { total, best: total, isNew: true };
    }
    return { total, best: prev, isNew: false };
  }
}
