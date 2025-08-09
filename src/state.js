import { CHARACTERS, CHARACTER_ORDER, ISLANDS, cloneDeep, clamp } from './utils.js';

const STORAGE_KEY = 'pathheroes_save_v1';

export class State {
  constructor() {
    this._default = {
      version: 1,
      scrolls: 0,
      starScrolls: 0,
      lifeStones: 0,
      soundOn: true,
      musicVolume: 'medium', // low|medium|high
      graphicsQuality: 'high', // low|medium|high
      donation: { progress: 0, target: 0, total: 0 },
      achievements: {
        monstersKilled: 0,
        scrollsSpent: 0,
        series1_stage: 1, // 1..4 then 5 means done
        series2_stage: 1, // 1..2 then 3 done
        series3_stage: 1, // 1..5 then 6 done
      },
      // owned: per character id -> array of instances, each { upgrade: number }
      owned: { executioner: [ { upgrade: 0 }, { upgrade: 0 }, { upgrade: 0 } ] }, // старт: 3 Палача
      completed: this._makeCompleted(), // islandIndex -> bool[10]
    };
    this.data = this._load() || cloneDeep(this._default);
    this._normalize();
    this._save();
  }

  _makeCompleted() {
    const obj = {};
    for (let i = 1; i <= ISLANDS; i++) obj[i] = new Array(10).fill(false);
    return obj;
  }

  _normalize() {
    if (!this.data.completed) this.data.completed = this._makeCompleted();
    if (!this.data.owned) this.data.owned = {};
    if (typeof this.data.scrolls !== 'number') this.data.scrolls = 0;
    if (typeof this.data.starScrolls !== 'number') this.data.starScrolls = 0;
    if (!['low','medium','high'].includes(this.data.musicVolume)) this.data.musicVolume = 'medium';
    if (!this.data.donation || typeof this.data.donation !== 'object') this.data.donation = { progress: 0, target: 0, total: 0 };
    if (typeof this.data.donation.progress !== 'number') this.data.donation.progress = 0;
    if (typeof this.data.donation.total !== 'number') this.data.donation.total = 0;
    if (!this._isValidDonationTarget(this.data.donation.target)) this.data.donation.target = this._pickDonationTarget();
    if (!this.data.achievements) this.data.achievements = { monstersKilled: 0, scrollsSpent: 0, series1_stage: 1, series2_stage: 1, series3_stage: 1 };
    if (typeof this.data.achievements.monstersKilled !== 'number') this.data.achievements.monstersKilled = 0;
    if (typeof this.data.achievements.scrollsSpent !== 'number') this.data.achievements.scrollsSpent = 0;
    if (typeof this.data.achievements.series1_stage !== 'number') this.data.achievements.series1_stage = 1;
    if (typeof this.data.achievements.series2_stage !== 'number') this.data.achievements.series2_stage = 1;
    if (typeof this.data.achievements.series3_stage !== 'number') this.data.achievements.series3_stage = 1;
    // migrate legacy owned structure { count, upgrade } to array instances
    Object.keys(this.data.owned).forEach((id) => {
      const entry = this.data.owned[id];
      if (!CHARACTERS[id]) { delete this.data.owned[id]; return; }
      if (Array.isArray(entry)) return; // already new format
      if (entry && typeof entry === 'object' && 'count' in entry) {
        const cnt = Math.max(0, entry.count | 0);
        const up = Math.max(0, Math.min(10, entry.upgrade | 0));
        this.data.owned[id] = Array.from({ length: cnt }, () => ({ upgrade: up }));
      } else {
        // if malformed, reset
        this.data.owned[id] = [];
      }
    });
  }

  hasAnyCharacters() { return Object.values(this.data.owned).some((arr) => Array.isArray(arr) && arr.length > 0); }

  getCompletedCountOnIsland(island) {
    return (this.data.completed[island] || []).filter(Boolean).length;
  }

  isIslandUnlocked(island) {
    if (island === 1) return true;
    const prev = island - 1;
    return (this.data.completed[prev] || []).every(Boolean);
  }

  isLevelCompleted(island, level) {
    return !!this.data.completed[island]?.[level - 1];
  }

  canPlayLevel(island, level) {
    if (!this.isIslandUnlocked(island)) return false;
    return !this.isLevelCompleted(island, level);
  }

  markLevelCompleted(island, level) {
    if (!this.data.completed[island]) this.data.completed[island] = new Array(10).fill(false);
    this.data.completed[island][level - 1] = true;
    this._save();
  }

  addScrolls(amount) {
    this.data.scrolls = clamp((this.data.scrolls || 0) + amount, 0, 999999);
    this._save();
  }

  addStarScrolls(amount) {
    this.data.starScrolls = clamp((this.data.starScrolls || 0) + amount, 0, 999999);
    this._save();
  }

  addStones(amount) {
    this.data.lifeStones = clamp((this.data.lifeStones || 0) + amount, 0, 999999);
    this._save();
  }

  useScroll() {
    if (this.data.scrolls <= 0) return false;
    this.data.scrolls -= 1;
    this.data.achievements.scrollsSpent = (this.data.achievements.scrollsSpent || 0) + 1;
    this._save();
    return true;
  }

  useStarScroll() {
    if (this.data.starScrolls <= 0) return false;
    this.data.starScrolls -= 1;
    this._save();
    return true;
  }

  ownCharacter(charId, countDelta = 1) {
    if (!this.data.owned[charId] || !Array.isArray(this.data.owned[charId])) this.data.owned[charId] = [];
    for (let i = 0; i < countDelta; i++) this.data.owned[charId].push({ upgrade: 0 });
    this._save();
  }

  getInstances(charId) { return this.data.owned[charId] || []; }
  totalOwned(charId) { return this.getInstances(charId).length; }
  getUpgradeLevelInstance(charId, index) { return this.getInstances(charId)[index]?.upgrade || 0; }

  canUpgradeInstance(charId, index) {
    const inst = this.getInstances(charId)[index];
    if (!inst) return false;
    return inst.upgrade < 10 && this.data.lifeStones >= this.getUpgradeCost(charId, inst.upgrade + 1);
  }

  getUpgradeCost(charId, targetLevel) {
    // cost formula: 5 * targetLevel
    return 5 * targetLevel;
  }

  _isValidDonationTarget(n) { return [2,5,7,10,15,17,20,25].includes(n|0); }
  _pickDonationTarget() { const opts = [2,5,7,10,15,17,20,25]; return opts[Math.floor(Math.random()*opts.length)]; }

  donateOneStone() {
    if (this.data.lifeStones <= 0) return { ok: false, reason: 'no_stones' };
    this.data.lifeStones -= 1;
    this.data.donation.progress += 1;
    this.data.donation.total += 1;
    let reward = null; let reset = false;
    // Check thresholds
    const needResetByTotal = this.data.donation.total >= 25;
    const reachedTarget = this.data.donation.progress >= this.data.donation.target;
    if (reachedTarget || needResetByTotal) {
      reward = this._rollDonationReward(this.data.donation.target);
      reset = true;
    }
    if (reset) {
      this.data.donation.progress = 0;
      this.data.donation.total = 0;
      this.data.donation.target = this._pickDonationTarget();
    }
    this._save();
    return { ok: true, reward };
  }

  _rollDonationReward(target) {
    // Return object like { type: 'nothing'|'scroll'|'starScroll'|'character', value: 'executioner'|1 }
    const r = Math.random()*100;
    const pick = (table) => {
      let acc = 0;
      for (const [type, value, pct] of table) { acc += pct; if (r <= acc) return { type, value }; }
      return { type: 'nothing', value: 0 };
    };
    switch (target) {
      case 2:  return pick([[ 'nothing',0,75 ], [ 'character','executioner',22 ], [ 'scroll',1,3 ]]);
      case 5:  return pick([[ 'nothing',0,50 ], [ 'character','executioner',30 ], [ 'character','elder',15 ], [ 'scroll',1,5 ]]);
      case 7:  return pick([[ 'nothing',0,45 ], [ 'character','r9',35 ], [ 'scroll',1,15 ], [ 'character','fobos',5 ]]);
      case 10: return pick([[ 'nothing',0,40 ], [ 'character','r9',30 ], [ 'scroll',1,20 ], [ 'character','fobos',10 ]]);
      case 15: return pick([[ 'nothing',0,30 ], [ 'scroll',1,35 ], [ 'character','lord',20 ], [ 'character','fobos',15 ]]);
      case 17: return pick([[ 'nothing',0,20 ], [ 'scroll',1,40 ], [ 'character','lord',20 ], [ 'character','fobos',17 ], [ 'starScroll',1,3 ]]);
      case 20: return pick([[ 'nothing',0,10 ], [ 'character','lord',40 ], [ 'character','fobos',40 ], [ 'starScroll',1,10 ]]);
      case 25: return pick([[ 'character','lord',25 ], [ 'character','bastin',25 ], [ 'starScroll',1,50 ]]);
      default: return { type: 'nothing', value: 0 };
    }
  }

  applyUpgradeInstance(charId, index) {
    const inst = this.getInstances(charId)[index];
    if (!inst) return false;
    const target = clamp(inst.upgrade + 1, 0, 10);
    const cost = this.getUpgradeCost(charId, target);
    if (this.data.lifeStones < cost) return false;
    this.data.lifeStones -= cost;
    inst.upgrade = target;
    this._save();
    return true;
  }

  deleteInstance(charId, index) {
    const arr = this.getInstances(charId);
    if (!arr[index]) return false;
    arr.splice(index, 1);
    this.addStones(5);
    this._save();
    return true;
  }

  getCharacterDisplayStatsForUpgrade(charId, upgrade) {
    const base = CHARACTERS[charId];
    return { hp: base.hp + 50 * upgrade, atk: base.atk + 5 * upgrade, atkSpeed: base.atkSpeed };
  }

  exportToFile() {
    const blob = new Blob([JSON.stringify(this.data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'pathheroes-save.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  importFromObject(obj) {
    try {
      if (!obj || typeof obj !== 'object') return false;
      this.data = Object.assign({}, this._default, obj);
      this._normalize();
      this._save();
      return true;
    } catch (e) {
      console.error('Import failed', e);
      return false;
    }
  }

  resetProgress() {
    this.data = cloneDeep(this._default);
    this._save();
  }

  _save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch (e) {
      console.warn('LocalStorage save failed', e);
    }
  }

  _load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (e) {
      console.warn('LocalStorage load failed', e);
      return null;
    }
  }
}

