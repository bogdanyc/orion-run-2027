import { HQ_UPGRADES, SECTORS, hasAlkobufetBonus } from '../config/sectors.js?v=202711';
import { getHeroById } from '../config/heroes.js?v=202707';
import { getAssetUrl, getSprite } from '../assets/sprites.js';
import {
  getMaxStars,
  getSquadStats,
  getTotalStars,
  getUpgradeCost,
  getVisibleSectors,
  isSectorUnlocked,
} from '../state/storage.js?v=202711';

// Winding serpentine paths (7-stage for Igor & Katya P; 8-stage with Alkobufet Shashlychnaya pit-stop before s7 for the rest!)
const LAND_W = 1080;
const LAND_H = 560;
const LAND_POS_7 = {
  s1: { x: 112, y: 405, rx: 74, ry: 37 },
  s2: { x: 245, y: 205, rx: 74, ry: 37 },
  s3: { x: 412, y: 398, rx: 74, ry: 37 },
  s4: { x: 562, y: 186, rx: 76, ry: 38 },
  s5: { x: 705, y: 405, rx: 76, ry: 38 },
  s6: { x: 850, y: 210, rx: 78, ry: 39 },
  s7: { x: 978, y: 355, rx: 88, ry: 44 },
};
const LAND_POS_8 = {
  s1: { x: 96, y: 405, rx: 70, ry: 35 },
  s2: { x: 216, y: 205, rx: 70, ry: 35 },
  s3: { x: 356, y: 400, rx: 70, ry: 35 },
  s4: { x: 488, y: 188, rx: 72, ry: 36 },
  s5: { x: 616, y: 404, rx: 72, ry: 36 },
  s6: { x: 742, y: 200, rx: 74, ry: 37 },
  s_bufet: { x: 856, y: 396, rx: 76, ry: 38 },
  s7: { x: 984, y: 214, rx: 84, ry: 42 },
};

const PORT_W = 420;
const PORT_H = 770;
const PORT_POS_7 = {
  s1: { x: 118, y: 678, rx: 84, ry: 39 },
  s2: { x: 306, y: 576, rx: 84, ry: 39 },
  s3: { x: 114, y: 466, rx: 84, ry: 39 },
  s4: { x: 308, y: 374, rx: 84, ry: 39 },
  s5: { x: 114, y: 274, rx: 84, ry: 39 },
  s6: { x: 310, y: 190, rx: 85, ry: 40 },
  s7: { x: 194, y: 96, rx: 95, ry: 44 },
};
const PORT_POS_8 = {
  s1: { x: 118, y: 686, rx: 80, ry: 37 },
  s2: { x: 306, y: 600, rx: 80, ry: 37 },
  s3: { x: 114, y: 514, rx: 80, ry: 37 },
  s4: { x: 308, y: 430, rx: 80, ry: 37 },
  s5: { x: 114, y: 344, rx: 80, ry: 37 },
  s6: { x: 308, y: 260, rx: 80, ry: 37 },
  s_bufet: { x: 114, y: 178, rx: 82, ry: 38 },
  s7: { x: 266, y: 92, rx: 90, ry: 42 },
};

const EDGES_7 = [
  ['s1', 's2'],
  ['s2', 's3'],
  ['s3', 's4'],
  ['s4', 's5'],
  ['s5', 's6'],
  ['s6', 's7'],
];
const EDGES_8 = [
  ['s1', 's2'],
  ['s2', 's3'],
  ['s3', 's4'],
  ['s4', 's5'],
  ['s5', 's6'],
  ['s6', 's_bufet'],
  ['s_bufet', 's7'],
];

function getActiveEdges(save) {
  return hasAlkobufetBonus(save && save.heroId) ? EDGES_8 : EDGES_7;
}

function getBridgeCurve(a, b, idx, portrait) {
  const mx = (a.x + b.x) * 0.5;
  const my = (a.y + b.y) * 0.5;
  const bend = idx % 2 === 0 ? 1 : -1;
  if (portrait) {
    return { cx: mx + bend * 44, cy: my - 12 };
  }
  return { cx: mx, cy: my + bend * 46 };
}

function evalQuadBezier(a, c, b, t) {
  const u = 1 - t;
  return {
    x: u * u * a.x + 2 * u * t * c.cx + t * t * b.x,
    y: u * u * a.y + 2 * u * t * c.cy + t * t * b.y,
  };
}

function findSectorPath(fromId, toId, save) {
  if (fromId === toId) return [fromId];
  const visible = getVisibleSectors(save);
  const edges = getActiveEdges(save);
  const adj = {};
  for (const s of visible) adj[s.id] = [];
  for (const [a, b] of edges) {
    const secA = visible.find((s) => s.id === a);
    const secB = visible.find((s) => s.id === b);
    if (!secA || !secB) continue;
    if (isSectorUnlocked(save, secA) && isSectorUnlocked(save, secB)) {
      adj[a].push(b);
      adj[b].push(a);
    }
  }
  const queue = [[fromId]];
  const visited = new Set([fromId]);
  while (queue.length > 0) {
    const path = queue.shift();
    const last = path[path.length - 1];
    if (last === toId) return path;
    for (const next of adj[last] || []) {
      if (!visited.has(next)) {
        visited.add(next);
        queue.push([...path, next]);
      }
    }
  }
  return [fromId, toId];
}

// Track hero logically by sector + interpolation progress so resizing landscape <-> portrait never breaks hero position!
let heroMapState = {
  sectorId: 's1',
  fromId: 's1',
  toId: 's1',
  legT: 1,
  queue: [],
  facing: 1,
  dust: [],
  hop: 0,
};

export function createClusterMapView({
  container,
  save,
  celebrateSectorId = null,
  autoWalkToSectorId = null,
  onSelectSector,
  onLaunchSector,
  onOpenCustomizer,
  onWatchEnding,
  onBuyUpgrade,
  onToggleMute,
  onResetSave,
}) {
  let destroyed = false;
  let rafId = null;
  let hoveredSectorId = null;
  let upgradesOpen = false;
  let resetArmed = false;
  let resetTimer = null;
  let celebrateAge = celebrateSectorId ? 0 : 99;

  const visibleSectors = getVisibleSectors(save);
  const allowBufet = hasAlkobufetBonus(save && save.heroId);
  const activeEdges = getActiveEdges(save);
  const activeLandPos = allowBufet ? LAND_POS_8 : LAND_POS_7;
  const activePortPos = allowBufet ? PORT_POS_8 : PORT_POS_7;

  // Keep hero safely on a visible sector if player switches to Igor/Katya P while parked on s_bufet
  if (!activeLandPos[heroMapState.sectorId]) {
    heroMapState.sectorId = 's6';
    heroMapState.fromId = 's6';
    heroMapState.toId = 's6';
    heroMapState.legT = 1;
    heroMapState.queue = [];
  }
  if (!activeLandPos[save.selectedSector]) {
    save.selectedSector = allowBufet ? 's_bufet' : 's7';
  }

  if (celebrateSectorId && activeLandPos[celebrateSectorId]) {
    heroMapState.sectorId = celebrateSectorId;
    heroMapState.fromId = celebrateSectorId;
    heroMapState.toId = celebrateSectorId;
    heroMapState.legT = 1;
    heroMapState.queue = [];
    heroMapState.hop = 1.0;
    // Automatically walk hero to the next unlocked path right after celebration beat!
    if (autoWalkToSectorId && autoWalkToSectorId !== celebrateSectorId && activeLandPos[autoWalkToSectorId]) {
      const pathIds = findSectorPath(celebrateSectorId, autoWalkToSectorId, save);
      heroMapState.queue = pathIds.slice(1);
      if (heroMapState.queue.length > 0) {
        heroMapState.fromId = celebrateSectorId;
        heroMapState.toId = heroMapState.queue.shift();
        heroMapState.legT = 0;
      }
    }
  }

  const stars = Array.from({ length: 110 }, () => ({
    x: Math.random(),
    y: Math.random() * 0.36,
    r: 0.6 + Math.random() * 1.4,
    phase: Math.random() * Math.PI * 2,
    bright: Math.random() > 0.86,
  }));

  function hasAffordableUpgrade() {
    return HQ_UPGRADES.some((u) => {
      const lvl = save.upgrades[u.id] || 0;
      return lvl < u.maxLevel && save.credits >= getUpgradeCost(u, lvl);
    });
  }

  function renderUpgradeCardsHtml() {
    return HQ_UPGRADES.map((u) => {
      const lvl = save.upgrades[u.id] || 0;
      const isMax = lvl >= u.maxLevel;
      const cost = getUpgradeCost(u, lvl);
      const afford = !isMax && save.credits >= cost;
      return `
        <button class="drawer-upg ${afford ? 'can-buy' : ''} ${isMax ? 'is-max' : ''}"
                data-upgrade="${u.id}" ${isMax || !afford ? 'disabled' : ''}>
          <div class="drawer-upg-icon">${u.icon}</div>
          <div class="drawer-upg-body">
            <div class="drawer-upg-row">
              <strong>${u.name}</strong>
              <span>LVL ${lvl}/${u.maxLevel}</span>
            </div>
            <small>${u.describe(lvl)}</small>
          </div>
          <div class="drawer-upg-cost">${isMax ? 'МАКС' : `⚡ ${cost}`}</div>
        </button>
      `;
    }).join('');
  }

  function bindUpgradeCards() {
    container.querySelectorAll('.drawer-upg').forEach((btn) => {
      btn.addEventListener('click', () => onBuyUpgrade(btn.dataset.upgrade));
    });
  }

  function buildChrome() {
    const selected = visibleSectors.find((s) => s.id === save.selectedSector) || visibleSectors[0];
    const unlocked = isSectorUnlocked(save, selected);
    const bestStars = save.cleared[selected.id] || 0;
    const stats = getSquadStats(save);
    const totalStars = getTotalStars(save);
    const maxStars = getMaxStars(save);
    const canBuy = hasAffordableUpgrade();
    const hero = getHeroById(save.heroId);
    const avatarUrl = getAssetUrl(hero.avatarSprite);

    container.innerHTML = `
      <div class="world-screen">
        <canvas id="world-map-canvas"></canvas>

        <header class="world-top-hud">
          <div class="world-brand-group">
            <div class="brand-minimal">
              <span class="y2k-star">❄</span>
              <span class="brand-name">ORION 2027</span>
            </div>
            <div class="res-pill credits"><span>⚡</span><strong id="map-credits">${save.credits}</strong></div>
            <div class="res-pill stars"><span>★</span><strong id="map-stars">${totalStars}/${maxStars}</strong></div>
          </div>

          <div class="world-actions">
            ${save.cleared.s7 ? `<button class="tactile-pill-btn" id="map-btn-ending"><span>🎄 <span class="btn-txt-label">ФИНАЛ</span></span></button>` : ''}
            <button class="tactile-pill-btn" id="map-btn-hero">
              <img class="mini-hero-img" src="${avatarUrl}" alt="${hero.name}" draggable="false" />
              <span class="btn-txt-label">${hero.name.toUpperCase()}</span>
            </button>
            <button class="tactile-pill-btn" id="map-btn-hq">
              <span>⬆ <span class="btn-txt-label">ШТАБ</span></span>
              <i class="notif-dot ${canBuy ? '' : 'hidden'}" id="hq-notif-dot"></i>
            </button>
            <button class="tactile-icon-btn" id="map-btn-mute" title="Звук">${save.muted ? '🔇' : '🔊'}</button>
            <button class="tactile-icon-btn subtle" id="map-btn-reset" title="Сбросить прогресс">↺</button>
          </div>
        </header>

        <div class="world-bottom-bar" style="--sec-accent: ${selected.accent};">
          <div class="wb-info">
            <div class="wb-kicker">
              <span class="wb-code">${selected.code}</span>
              <span class="wb-boss">☠ ${unlocked ? selected.boss.name : 'ЗАКРЫТО'}</span>
              ${bestStars > 0 ? `<span class="wb-stars">${'★'.repeat(bestStars)}${'☆'.repeat(3 - bestStars)}</span>` : ''}
            </div>
            <div class="wb-title-row">
              <h2>${unlocked ? selected.name : 'Сектор в тумане'}</h2>
              <span class="wb-reward">⚡ ${Math.round(selected.rewardBase * stats.scalingMult)}+</span>
            </div>
          </div>
          <button class="btn-chunky-play" id="map-btn-launch" ${unlocked ? '' : 'disabled'}>
            ${unlocked ? (bestStars > 0 ? '↻ ИГРАТЬ' : '▶ ИГРАТЬ') : '🔒'}
          </button>
        </div>

        <div class="hq-drawer-backdrop ${upgradesOpen ? '' : 'hidden'}" id="hq-backdrop">
          <div class="hq-drawer">
            <div class="hq-drawer-head">
              <div>
                <div class="hq-drawer-kicker">ORION SOFT // ШТАБ</div>
                <h3>Прокачка кластера</h3>
              </div>
              <div class="hq-drawer-right">
                <span class="res-pill credits">⚡ <strong id="drawer-credits">${save.credits}</strong></span>
                <button class="tactile-icon-btn" id="hq-close">✕</button>
              </div>
            </div>
            <div class="hq-drawer-list" id="hq-drawer-list">
              ${renderUpgradeCardsHtml()}
            </div>
          </div>
        </div>
      </div>
    `;

    const endBtn = container.querySelector('#map-btn-ending');
    if (endBtn && onWatchEnding) endBtn.addEventListener('click', onWatchEnding);
    container.querySelector('#map-btn-hero').addEventListener('click', onOpenCustomizer);
    container.querySelector('#map-btn-mute').addEventListener('click', onToggleMute);
    container.querySelector('#map-btn-hq').addEventListener('click', () => {
      upgradesOpen = !upgradesOpen;
      updateDrawerVisibility();
    });
    container.querySelector('#hq-close').addEventListener('click', () => {
      upgradesOpen = false;
      updateDrawerVisibility();
    });
    container.querySelector('#hq-backdrop').addEventListener('click', (e) => {
      if (e.target.id === 'hq-backdrop') {
        upgradesOpen = false;
        updateDrawerVisibility();
      }
    });
    bindUpgradeCards();
    const launchBtn = container.querySelector('#map-btn-launch');
    if (launchBtn) {
      launchBtn.addEventListener('click', () => onLaunchSector(save.selectedSector));
    }
    const resetBtn = container.querySelector('#map-btn-reset');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        if (!resetArmed) {
          resetArmed = true;
          resetBtn.textContent = '✓?';
          resetBtn.style.borderColor = '#ff2ec4';
          clearTimeout(resetTimer);
          resetTimer = setTimeout(() => {
            resetArmed = false;
            if (!destroyed) {
              resetBtn.textContent = '↺';
              resetBtn.style.borderColor = '';
            }
          }, 2800);
          return;
        }
        resetArmed = false;
        clearTimeout(resetTimer);
        heroMapState = { sectorId: 's1', fromId: 's1', toId: 's1', legT: 1, queue: [], facing: 1, dust: [], hop: 0 };
        onResetSave();
      });
    }
  }

  function updateDrawerVisibility() {
    const bd = container.querySelector('#hq-backdrop');
    if (bd) bd.classList.toggle('hidden', !upgradesOpen);
  }

  buildChrome();

  const canvas = container.querySelector('#world-map-canvas');
  const ctx = canvas.getContext('2d');
  let viewW = 900;
  let viewH = 600;
  let dpr = Math.min(2, window.devicePixelRatio || 1);

  function isPortrait() {
    return viewW < viewH * 0.92 || viewW < 640;
  }

  function getLayout() {
    const portrait = isPortrait();
    const worldW = portrait ? PORT_W : LAND_W;
    const worldH = portrait ? PORT_H : LAND_H;
    const posMap = portrait ? activePortPos : activeLandPos;
    const padTop = portrait ? 64 : 62;
    const padBot = portrait ? 102 : 92;
    const padX = portrait ? 6 : 22;
    const availW = Math.max(200, viewW - padX * 2);
    const availH = Math.max(200, viewH - padTop - padBot);
    const scale = Math.min(availW / worldW, availH / worldH);
    const ox = (viewW - worldW * scale) * 0.5;
    const oy = padTop + (availH - worldH * scale) * 0.5;
    return { portrait, worldW, worldH, posMap, scale, ox, oy };
  }

  function screenToWorld(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const { scale, ox, oy } = getLayout();
    return { x: (sx - ox) / scale, y: (sy - oy) / scale };
  }

  function hitTestSector(wx, wy) {
    const { posMap } = getLayout();
    for (const sec of visibleSectors) {
      const p = posMap[sec.id];
      if (!p) continue;
      const dx = (wx - p.x) / (p.rx * 1.15);
      const dy = (wy - p.y) / (p.ry * 1.65);
      if (dx * dx + dy * dy <= 1.0) return sec;
    }
    return null;
  }

  function resizeCanvas() {
    if (destroyed) return;
    const rect = canvas.getBoundingClientRect();
    viewW = Math.max(320, Math.floor(rect.width));
    viewH = Math.max(360, Math.floor(rect.height));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.floor(viewW * dpr);
    canvas.height = Math.floor(viewH * dpr);
  }
  resizeCanvas();

  function walkHeroTo(targetSectorId) {
    const startFrom = heroMapState.legT < 1 ? heroMapState.toId : heroMapState.sectorId;
    const pathIds = findSectorPath(startFrom, targetSectorId, save);
    heroMapState.queue = pathIds.slice(1);
    if (heroMapState.legT >= 1 && heroMapState.queue.length > 0) {
      heroMapState.fromId = heroMapState.sectorId;
      heroMapState.toId = heroMapState.queue.shift();
      heroMapState.legT = 0;
    } else if (heroMapState.queue.length === 0 && heroMapState.legT >= 1) {
      heroMapState.hop = 1.0;
    }
  }

  canvas.addEventListener('pointermove', (e) => {
    const pt = screenToWorld(e.clientX, e.clientY);
    const hit = hitTestSector(pt.x, pt.y);
    hoveredSectorId = hit ? hit.id : null;
    canvas.style.cursor = hit ? 'pointer' : 'default';
  });

  canvas.addEventListener('click', (e) => {
    const pt = screenToWorld(e.clientX, e.clientY);
    const hit = hitTestSector(pt.x, pt.y);
    if (!hit) return;
    if (isSectorUnlocked(save, hit)) {
      walkHeroTo(hit.id);
    }
    onSelectSector(hit.id);
    updateBottomBar();
  });

  function updateBottomBar() {
    const selected = visibleSectors.find((s) => s.id === save.selectedSector) || visibleSectors[0];
    const unlocked = isSectorUnlocked(save, selected);
    const bestStars = save.cleared[selected.id] || 0;
    const stats = getSquadStats(save);
    const bar = container.querySelector('.world-bottom-bar');
    if (!bar) return;
    bar.style.setProperty('--sec-accent', selected.accent);
    bar.querySelector('.wb-code').textContent = selected.code;
    bar.querySelector('.wb-boss').textContent = `☠ ${unlocked ? selected.boss.name : 'ЗАКРЫТО'}`;
    const kicker = bar.querySelector('.wb-kicker');
    const oldStars = kicker.querySelector('.wb-stars');
    if (oldStars) oldStars.remove();
    if (bestStars > 0) {
      const span = document.createElement('span');
      span.className = 'wb-stars';
      span.textContent = '★'.repeat(bestStars) + '☆'.repeat(3 - bestStars);
      kicker.appendChild(span);
    }
    bar.querySelector('h2').textContent = unlocked ? selected.name : 'Сектор в тумане';
    bar.querySelector('.wb-reward').textContent = `⚡ ${Math.round(selected.rewardBase * stats.scalingMult)}+`;
    const btn = bar.querySelector('#map-btn-launch');
    btn.disabled = !unlocked;
    btn.textContent = unlocked ? (bestStars > 0 ? '↻ ИГРАТЬ' : '▶ ИГРАТЬ') : '🔒';
  }

  // ==================== 3D SPRITE SYNTHWAVE WORLD MAP RENDER ====================

  function drawWorld(nowSec, dt) {
    if (celebrateAge < 4) celebrateAge += dt;

    const layout = getLayout();
    const { posMap, scale, ox, oy, portrait } = layout;

    // Advance hero walking smoothly along bridges
    const walking = heroMapState.legT < 1;
    if (walking) {
      heroMapState.legT = Math.min(1, heroMapState.legT + dt * 1.45);
      const a = posMap[heroMapState.fromId];
      const b = posMap[heroMapState.toId];
      if (a && b && Math.abs(b.x - a.x) > 4) {
        heroMapState.facing = b.x >= a.x ? 1 : -1;
      }
      if (Math.random() < dt * 18 && a && b) {
        const t = heroMapState.legT;
        heroMapState.dust.push({
          x: a.x + (b.x - a.x) * t,
          y: a.y + (b.y - a.y) * t - 8,
          r: 3 + Math.random() * 2.5,
          color: Math.random() < 0.5 ? '#FF2EC4' : '#38E8FF',
          age: 0,
          life: 0.42,
        });
      }
      if (heroMapState.legT >= 1) {
        heroMapState.sectorId = heroMapState.toId;
        if (heroMapState.queue.length > 0) {
          heroMapState.fromId = heroMapState.sectorId;
          heroMapState.toId = heroMapState.queue.shift();
          heroMapState.legT = 0;
        } else {
          heroMapState.hop = 1.0;
        }
      }
    }
    heroMapState.hop = Math.max(0, heroMapState.hop - dt * 3.2);
    for (const d of heroMapState.dust) d.age += dt;
    heroMapState.dust = heroMapState.dust.filter((d) => d.age < d.life);

    ctx.save();
    ctx.scale(dpr, dpr);

    // 1. Pitch-black Synthwave Deep Space + Horizon Magenta Flare
    const horizonScreenY = viewH * (portrait ? 0.17 : 0.25);
    const skyGrad = ctx.createLinearGradient(0, 0, 0, viewH);
    skyGrad.addColorStop(0, '#020107');
    skyGrad.addColorStop(portrait ? 0.12 : 0.18, '#13052A');
    skyGrad.addColorStop(portrait ? 0.17 : 0.25, '#340A61');
    skyGrad.addColorStop(portrait ? 0.26 : 0.34, '#120424');
    skyGrad.addColorStop(1, '#05010E');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    // Crisp stars in upper space
    for (const s of stars) {
      const a = 0.28 + 0.65 * Math.sin(nowSec * 1.6 + s.phase);
      ctx.fillStyle = `rgba(248, 250, 252, ${a})`;
      ctx.beginPath();
      ctx.arc(s.x * viewW, s.y * horizonScreenY * 2.4, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Infinite Synthwave Perspective Floor Grid
    drawSynthwaveFloorGrid(viewW, viewH, horizonScreenY, nowSec);

    // Horizon ultraviolet flare line
    ctx.save();
    const flareGrad = ctx.createLinearGradient(0, horizonScreenY - 16, 0, horizonScreenY + 16);
    flareGrad.addColorStop(0, 'rgba(217, 70, 239, 0)');
    flareGrad.addColorStop(0.5, 'rgba(255, 46, 196, 0.62)');
    flareGrad.addColorStop(1, 'rgba(147, 51, 234, 0)');
    ctx.fillStyle = flareGrad;
    ctx.fillRect(0, horizonScreenY - 16, viewW, 32);
    ctx.strokeStyle = '#F5D0FE';
    ctx.shadowColor = '#FF2EC4';
    ctx.shadowBlur = 14;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, horizonScreenY);
    ctx.lineTo(viewW, horizonScreenY);
    ctx.stroke();
    ctx.restore();

    ctx.translate(ox, oy);
    ctx.scale(scale, scale);

    // 3. Elevated curved winding neon bridges connecting sequential islands
    drawBridges(posMap, portrait, nowSec);

    // 4. Floating 3D Chrome Islands sorted back-to-front by Y
    const sortedSectors = [...visibleSectors].sort((a, b) => posMap[a.id].y - posMap[b.id].y);
    for (const sec of sortedSectors) {
      drawIsland(sec, posMap[sec.id], nowSec);
    }

    // Celebratory shockwave ring when returning after victory!
    if (celebrateSectorId && celebrateAge < 2.2 && posMap[celebrateSectorId]) {
      const cp = posMap[celebrateSectorId];
      const prog = celebrateAge / 2.2;
      ctx.save();
      ctx.strokeStyle = '#38E8FF';
      ctx.shadowColor = '#FF2EC4';
      ctx.shadowBlur = 18;
      ctx.globalAlpha = Math.max(0, 1 - prog);
      ctx.lineWidth = 4 * (1 - prog * 0.6);
      ctx.beginPath();
      ctx.ellipse(cp.x, cp.y, cp.rx * (1 + prog * 1.8), cp.ry * (1 + prog * 1.8), 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Footstep neon dust
    for (const d of heroMapState.dust) {
      const a = Math.max(0, 1 - d.age / d.life);
      ctx.fillStyle = d.color;
      ctx.globalAlpha = a * 0.72;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r * (1 + d.age), 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // 5. Clean crisp island names & stars (drawn BEFORE hero so upper "ЗАКРЫТО" badges never cover hero's head!)
    for (const sec of sortedSectors) {
      drawIslandLabel(sec, posMap[sec.id]);
    }

    // 6. Real 3D Hero Sprite physically walking along the curved winding bridges!
    const pa = posMap[heroMapState.fromId] || posMap.s1;
    const pb = posMap[heroMapState.toId] || posMap.s1;
    let hx = pa.x;
    let hy = pa.y;
    if (heroMapState.fromId !== heroMapState.toId) {
      const edgeIdx = activeEdges.findIndex(
        ([u, v]) => (u === heroMapState.fromId && v === heroMapState.toId) || (v === heroMapState.fromId && u === heroMapState.toId)
      );
      if (edgeIdx >= 0) {
        const isRev = activeEdges[edgeIdx][0] !== heroMapState.fromId;
        const aNode = posMap[activeEdges[edgeIdx][0]];
        const bNode = posMap[activeEdges[edgeIdx][1]];
        const ctrl = getBridgeCurve(aNode, bNode, edgeIdx, portrait);
        const pt = evalQuadBezier(aNode, ctrl, bNode, isRev ? 1 - heroMapState.legT : heroMapState.legT);
        hx = pt.x;
        hy = pt.y;
      } else {
        hx = pa.x + (pb.x - pa.x) * heroMapState.legT;
        hy = pa.y + (pb.y - pa.y) * heroMapState.legT;
      }
    }
    const standFloatY = walking ? 0 : Math.sin(nowSec * 1.7 + pa.x * 0.015) * 3.5;
    drawMapHero3D(hx, hy + 2 + standFloatY, walking, heroMapState.facing, getHeroById(save.heroId), nowSec);

    ctx.restore();
  }

  function drawSynthwaveFloorGrid(w, h, hy, nowSec) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, hy, w, h - hy);
    ctx.clip();

    const vpX = w * 0.5;
    const cols = 14;
    ctx.strokeStyle = 'rgba(217, 70, 239, 0.32)';
    ctx.lineWidth = 1;
    for (let i = -cols; i <= cols; i++) {
      ctx.beginPath();
      ctx.moveTo(vpX + i * (w * 0.014), hy);
      ctx.lineTo(vpX + i * (w * 0.095), h);
      ctx.stroke();
    }

    const rows = 13;
    const drift = (nowSec * 0.25) % 1;
    for (let r = 0; r < rows; r++) {
      const t = Math.pow((r + drift) / rows, 2.1);
      const y = hy + t * (h - hy);
      const alpha = 0.12 + t * 0.36;
      ctx.strokeStyle = r % 2 === 0 ? `rgba(255, 46, 196, ${alpha})` : `rgba(168, 85, 247, ${alpha})`;
      ctx.lineWidth = 0.9 + t * 0.8;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawBridges(posMap, portrait, nowSec) {
    activeEdges.forEach(([aId, bId], idx) => {
      const a = posMap[aId];
      const b = posMap[bId];
      if (!a || !b) return;
      const ctrl = getBridgeCurve(a, b, idx, portrait);
      const aCleared = Boolean(save.cleared[aId]);
      const bCleared = Boolean(save.cleared[bId]);
      const secB = visibleSectors.find((s) => s.id === bId);
      const active = aCleared || isSectorUnlocked(save, secB);

      ctx.save();
      ctx.lineCap = 'round';
      // Neon reflection below curved bridge
      ctx.strokeStyle = bCleared ? 'rgba(56, 232, 255, 0.24)' : active ? 'rgba(255, 46, 196, 0.24)' : 'rgba(147, 51, 234, 0.08)';
      ctx.lineWidth = 22;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y + 16);
      ctx.quadraticCurveTo(ctrl.cx, ctrl.cy + 16, b.x, b.y + 16);
      ctx.stroke();

      // Solid curved bridge walkway deck
      ctx.strokeStyle = active ? '#1C0E3A' : '#110824';
      ctx.lineWidth = 16;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(ctrl.cx, ctrl.cy, b.x, b.y);
      ctx.stroke();

      // Glowing fiber center rail along the curve
      ctx.strokeStyle = bCleared ? '#38E8FF' : active ? '#FF2EC4' : 'rgba(168, 85, 247, 0.25)';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([10, 9]);
      ctx.lineDashOffset = active ? -nowSec * 28 : 0;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(ctrl.cx, ctrl.cy, b.x, b.y);
      ctx.stroke();
      ctx.setLineDash([]);

      if (aCleared) {
        const t = (nowSec * 0.48 + idx * 0.17) % 1;
        const pt = evalQuadBezier(a, ctrl, b, t);
        ctx.fillStyle = bCleared ? '#38E8FF' : '#FF2EC4';
        ctx.shadowColor = ctx.fillStyle;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    });
  }

  function drawIsland(sec, p, nowSec) {
    const unlocked = isSectorUnlocked(save, sec);
    const cleared = Boolean(save.cleared[sec.id]);
    const isSelected = sec.id === save.selectedSector;
    const isHover = sec.id === hoveredSectorId;
    const floatY = Math.sin(nowSec * 1.7 + p.x * 0.015) * 3.5;
    const cy = p.y + floatY;

    ctx.save();

    // Neon floor reflection beneath floating 3D island
    const refl = ctx.createRadialGradient(p.x, p.y + 42, 6, p.x, p.y + 42, p.rx * 1.28);
    refl.addColorStop(0, cleared ? 'rgba(56, 232, 255, 0.42)' : unlocked ? 'rgba(255, 46, 196, 0.36)' : 'rgba(147, 51, 234, 0.14)');
    refl.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = refl;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 42, p.rx * 1.22, p.ry * 0.85, 0, 0, Math.PI * 2);
    ctx.fill();

    // Selection / hover luminous ring
    if (isSelected || isHover) {
      const pulse = 1 + Math.sin(nowSec * 5) * 0.04;
      ctx.strokeStyle = isSelected ? '#FFFFFF' : '#FF2EC4';
      ctx.shadowColor = isSelected ? '#38E8FF' : '#FF2EC4';
      ctx.shadowBlur = 16;
      ctx.lineWidth = isSelected ? 2.8 : 2;
      ctx.beginPath();
      ctx.ellipse(p.x, cy + 4, p.rx * 1.14 * pulse, p.ry * 1.16 * pulse, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    // REAL 3D RENDERED OBSIDIAN-CHROME FLOATING ISLAND PLATFORM!
    const platImg = getSprite('island_platform');
    if (platImg) {
      const drawW = p.rx * 2.18;
      const drawH = drawW * (platImg.naturalHeight / platImg.naturalWidth);
      ctx.globalAlpha = unlocked ? 1.0 : 0.45;
      ctx.drawImage(platImg, p.x - drawW * 0.5, cy - drawH * 0.38, drawW, drawH);
      ctx.globalAlpha = 1.0;
    } else {
      ctx.fillStyle = '#1B0E38';
      ctx.beginPath();
      ctx.ellipse(p.x, cy, p.rx, p.ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle colored status rim on deck
    ctx.strokeStyle = cleared ? '#38E8FF' : unlocked ? sec.accent : 'rgba(168, 85, 247, 0.25)';
    ctx.globalAlpha = isSelected ? 0.9 : 0.45;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(p.x, cy - 2, p.rx * 0.86, p.ry * 0.82, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Show actual custom 3D Boss sprite on uncleared unlocked islands
    const portrait = isPortrait();
    if (!unlocked) {
      drawHoloFog(p.x, cy - 12, nowSec, portrait);
    } else if (!cleared) {
      const bossImg = getSprite(sec.boss.sprite || 'boss_mech') || getSprite('boss_mech');
      if (bossImg && heroMapState.sectorId !== sec.id) {
        const bh = sec.id === 's7' ? (portrait ? 112 : 94) : (portrait ? 92 : 76);
        const bw = bh * (bossImg.naturalWidth / bossImg.naturalHeight);
        ctx.globalAlpha = 0.94;
        ctx.drawImage(bossImg, p.x - bw * 0.5, cy - bh - 4 + Math.sin(nowSec * 3.2 + p.x) * 3, bw, bh);
        ctx.globalAlpha = 1;
      }
    } else {
      // Cleared cyan checkmark badge
      ctx.fillStyle = '#38E8FF';
      ctx.shadowColor = '#38E8FF';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(p.x + p.rx * 0.62, cy - p.ry * 0.52, 11.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#04020B';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(p.x + p.rx * 0.62 - 4.5, cy - p.ry * 0.52);
      ctx.lineTo(p.x + p.rx * 0.62 - 1.5, cy - p.ry * 0.52 + 3.2);
      ctx.lineTo(p.x + p.rx * 0.62 + 5, cy - p.ry * 0.52 - 3.4);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawHoloFog(cx, cy, nowSec, portrait = false) {
    const drift = Math.sin(nowSec * 1.1 + cx * 0.01) * 5;
    ctx.save();
    ctx.fillStyle = 'rgba(147, 51, 234, 0.26)';
    const puffs = [
      [-28 + drift, 2, 24],
      [0 + drift * 0.6, -10, 30],
      [28 + drift, 2, 24],
      [-12 - drift * 0.5, 10, 22],
      [14 - drift * 0.5, 10, 22],
    ];
    for (const [dx, dy, r] of puffs) {
      ctx.beginPath();
      ctx.arc(cx + dx, cy + dy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(245, 208, 254, 0.9)';
    ctx.font = `700 ${portrait ? 23 : 18}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🔒', cx, cy - 2);
    ctx.restore();
  }

  function drawMapHero3D(x, y, walking, facing, hero, nowSec) {
    const portrait = isPortrait();
    const stride = walking ? Math.sin(nowSec * 16) : 0;
    const bounce = walking ? Math.abs(stride) * 7 : Math.sin(nowSec * 3.2) * 2;
    const hopY = Math.sin(heroMapState.hop * Math.PI) * 16;
    const tilt = walking ? stride * 0.075 : 0;

    // 3D perspective hero scale: prominent in foreground (s1 = 268), smoothly scaling toward horizon (s7 = 158) so top platforms never clip!
    const depthT = portrait
      ? Math.max(0, Math.min(1, (y - 96) / (678 - 96)))
      : Math.max(0, Math.min(1, (y - 186) / (405 - 186)));
    const drawH = portrait ? (158 + depthT * 110) : (157 + depthT * 64);
    const shadRx = Math.min(50, drawH * 0.165);
    const shadRy = Math.min(18, drawH * 0.06);
    const ringRx = Math.min(56, drawH * 0.185);
    const ringRy = Math.min(21, drawH * 0.068);

    ctx.save();
    ctx.translate(x, y);

    ctx.fillStyle = 'rgba(2, 1, 8, 0.72)';
    ctx.beginPath();
    ctx.ellipse(0, 8, shadRx, shadRy, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = hero.accent || '#FF2EC4';
    ctx.shadowColor = hero.accent || '#FF2EC4';
    ctx.shadowBlur = 16;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(0, 8, ringRx, ringRy, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = 0;

    const heroImg = getSprite(hero.frontSprite) || getSprite('hero_dima_front');
    if (heroImg) {
      const drawW = drawH * (heroImg.naturalWidth / heroImg.naturalHeight);
      ctx.translate(0, 6 - bounce - hopY);
      ctx.rotate(tilt);
      ctx.scale(facing, 1);
      ctx.drawImage(heroImg, -drawW * 0.5, -drawH, drawW, drawH);
    }

    ctx.restore();
  }

  function drawIslandLabel(sec, p) {
    const portrait = isPortrait();
    const unlocked = isSectorUnlocked(save, sec);
    const starsCount = save.cleared[sec.id] || 0;
    const isSelected = sec.id === save.selectedSector;
    const ly = p.y + p.ry + (portrait ? 24 : 40);

    ctx.save();
    const labelText = unlocked
      ? sec.isBonus
        ? '🥃 Алкобуфет'
        : sec.name
      : sec.isBonus
        ? '🥃 БОНУС'
        : 'ЗАКРЫТО';
    ctx.font = `800 ${portrait ? 15.5 : 13.5}px "Rubik", system-ui, sans-serif`;
    const textW = ctx.measureText(labelText).width;
    const pillW = Math.max(portrait ? 110 : 96, textW + (portrait ? 26 : 24));
    const pillH = portrait ? 29 : 26;

    ctx.fillStyle = isSelected ? 'rgba(20, 8, 46, 0.96)' : sec.isBonus ? 'rgba(42, 14, 14, 0.94)' : 'rgba(7, 3, 18, 0.9)';
    ctx.strokeStyle = isSelected ? '#FF2EC4' : sec.isBonus ? '#F59E0B' : 'rgba(226, 214, 255, 0.28)';
    ctx.lineWidth = isSelected ? 2.2 : sec.isBonus ? 1.8 : 1.2;
    ctx.beginPath();
    ctx.roundRect(p.x - pillW * 0.5, ly - pillH * 0.5, pillW, pillH, 999);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = unlocked ? (sec.isBonus ? '#FDE68A' : '#F5F3FF') : sec.isBonus ? '#F59E0B' : '#9687BA';
    ctx.fillText(labelText, p.x, ly + 0.5);

    if (starsCount > 0) {
      ctx.font = `700 ${portrait ? 16 : 13}px system-ui, sans-serif`;
      ctx.fillStyle = '#FDE047';
      ctx.fillText('★'.repeat(starsCount) + '☆'.repeat(3 - starsCount), p.x, ly + (portrait ? 25 : 21));
    }
    ctx.restore();
  }

  let lastTs = performance.now();
  const loop = (ts) => {
    if (destroyed) return;
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    drawWorld(ts / 1000, dt);
    rafId = requestAnimationFrame(loop);
  };
  rafId = requestAnimationFrame(loop);

  window.addEventListener('resize', resizeCanvas);

  return {
    destroy() {
      destroyed = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resizeCanvas);
    },
    syncSave() {
      if (destroyed) return;
      const c1 = container.querySelector('#map-credits');
      const c2 = container.querySelector('#drawer-credits');
      if (c1) c1.textContent = String(save.credits);
      if (c2) c2.textContent = String(save.credits);
      const list = container.querySelector('#hq-drawer-list');
      if (list) {
        list.innerHTML = renderUpgradeCardsHtml();
        bindUpgradeCards();
      }
      const dot = container.querySelector('#hq-notif-dot');
      if (dot) dot.classList.toggle('hidden', !hasAffordableUpgrade());
      const muteBtn = container.querySelector('#map-btn-mute');
      if (muteBtn) muteBtn.textContent = save.muted ? '🔇' : '🔊';
      updateBottomBar();
    },
  };
}
