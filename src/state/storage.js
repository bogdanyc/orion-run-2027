import { HQ_UPGRADES, SECTORS } from '../config/sectors.js';
import { getHeroById } from '../config/heroes.js?v=202707';

const STORAGE_KEY = 'orion_run_newyear_v1';

const DEFAULT_SAVE = {
  credits: 120,
  cleared: {}, // sectorId -> best stars (1..3)
  upgrades: {
    startSquad: 0,
    damage: 0,
    fireRate: 0,
    scaling: 0,
  },
  stats: {
    runs: 0,
    enemiesDestroyed: 0,
    maxArmy: 0,
    vipCaptured: 0,
  },
  heroId: 'dima',
  introSeen: false,
  seenBridges: {},
  muted: false,
  selectedSector: 's1',
};

export function loadSave() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_SAVE);
    const parsed = JSON.parse(raw);
    return {
      ...structuredClone(DEFAULT_SAVE),
      ...parsed,
      upgrades: { ...DEFAULT_SAVE.upgrades, ...(parsed.upgrades || {}) },
      cleared: { ...(parsed.cleared || {}) },
      stats: { ...DEFAULT_SAVE.stats, ...(parsed.stats || {}) },
      seenBridges: { ...(parsed.seenBridges || {}) },
    };
  } catch {
    return structuredClone(DEFAULT_SAVE);
  }
}

export function persistSave(save) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Opaque sandbox fallback: state stays live in memory
  }
}

export function resetSave() {
  const fresh = structuredClone(DEFAULT_SAVE);
  persistSave(fresh);
  return fresh;
}

export function isSectorUnlocked(save, sector) {
  if (!sector.requires || sector.requires.length === 0) return true;
  return sector.requires.every((reqId) => Boolean(save.cleared[reqId]));
}

export function pickNextUnclearedSector(save, excludeId = null) {
  const nextInOrder = SECTORS.find(
    (s) => s.id !== excludeId && isSectorUnlocked(save, s) && !save.cleared[s.id]
  );
  if (nextInOrder) return nextInOrder;
  const anyUncleared = SECTORS.find((s) => isSectorUnlocked(save, s) && !save.cleared[s.id]);
  if (anyUncleared) return anyUncleared;
  return SECTORS[SECTORS.length - 1];
}

export function getUpgradeCost(upgradeDef, currentLevel) {
  return Math.round(upgradeDef.baseCost * Math.pow(upgradeDef.costScale, currentLevel));
}

export function getSquadStats(save) {
  const u = save.upgrades;
  const hero = getHeroById(save.heroId);
  const m = hero.mods || {};
  return {
    startSquad: Math.max(1, 2 + (u.startSquad || 0) + (m.startSquadBonus || 0)),
    damageMult: (1 + (u.damage || 0) * 0.2) * (m.damageMult || 1),
    fireRateMult: (1 + (u.fireRate || 0) * 0.13) * (m.fireRateMult || 1),
    scalingMult: (1 + (u.scaling || 0) * 0.15) * (m.creditsMult || 1),
    startShield: m.startShield || 0,
    powerRating: 1 + Math.floor(((u.startSquad || 0) + (u.damage || 0) + (u.fireRate || 0) + (u.scaling || 0)) / 2),
  };
}

export function getTotalStars(save) {
  return Object.values(save.cleared).reduce((sum, s) => sum + (s || 0), 0);
}

export function getMaxStars() {
  return SECTORS.length * 3;
}

export function getUpgradeDef(id) {
  return HQ_UPGRADES.find((u) => u.id === id);
}
