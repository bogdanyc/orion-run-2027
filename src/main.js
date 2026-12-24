import { HQ_UPGRADES, SECTORS, hasAlkobufetBonus } from './config/sectors.js?v=202711';
import { getHeroById } from './config/heroes.js?v=202707';
import { BRIDGE_DIALOGUES } from './config/dialogues.js?v=202713';
import { sound } from './audio/sound.js';
import {
  getSquadStats,
  getUpgradeCost,
  getVisibleSectors,
  isSectorUnlocked,
  loadSave,
  persistSave,
  pickNextUnclearedSector,
  resetSave,
} from './state/storage.js?v=202711';
import { RoadProjection } from './engine/projection.js';
import { OrionGameEngine } from './engine/game.js?v=202715';
import { OrionRenderer } from './render/renderer.js?v=202715';
import { createClusterMapView } from './ui/mapView.js?v=202711';
import { renderHeroSelectScreen } from './ui/heroSelectView.js?v=202708';
import { renderIntroDialogue, showBridgeDialogueModal } from './ui/dialogueView.js?v=202713';
import { renderAlkobufetCutscene } from './ui/alkobufetView.js?v=202713';
import { renderEndingCutscene } from './ui/endingView.js?v=202713';
import { getAssetUrl, preloadAllSprites } from './assets/sprites.js';

preloadAllSprites();

const appRoot = document.getElementById('app');

let save = loadSave();
sound.setMuted(save.muted);

let currentScreen = 'intro'; // 'intro' | 'heroes' | 'map' | 'game' | 'ending'
let activeMapView = null;
let activeCutscene = null;
let activeEngine = null;
let activeRenderer = null;
let activeProjection = null;
let rafId = null;
let lastFrameTime = 0;

function cleanupViews() {
  stopLoop();
  if (activeMapView) {
    activeMapView.destroy();
    activeMapView = null;
  }
  if (activeCutscene) {
    activeCutscene.destroy();
    activeCutscene = null;
  }
  activeEngine = null;
}

function showIntroScreen() {
  cleanupViews();
  currentScreen = 'intro';
  activeCutscene = renderIntroDialogue({
    container: appRoot,
    save,
    onComplete() {
      save.introSeen = true;
      persistSave(save);
      showHeroSelectScreen();
    },
    onToggleMute() {
      save.muted = !save.muted;
      sound.setMuted(save.muted);
      persistSave(save);
      return save.muted;
    },
  });
}

function showHeroSelectScreen() {
  cleanupViews();
  currentScreen = 'heroes';

  activeCutscene = renderHeroSelectScreen({
    container: appRoot,
    save,
    onSelectHero(heroId) {
      sound.init();
      sound.playUiClick();
      save.heroId = heroId;
      persistSave(save);
    },
    onContinue() {
      sound.init();
      sound.playWeaponPickup();
      save.introSeen = true;
      persistSave(save);
      showMapScreen();
    },
    onToggleMute() {
      sound.init();
      save.muted = !save.muted;
      sound.setMuted(save.muted);
      persistSave(save);
      return save.muted;
    },
  });
}

function showEndingScreen(lastResult = null) {
  cleanupViews();
  currentScreen = 'ending';
  activeCutscene = renderEndingCutscene({
    container: appRoot,
    save,
    lastResult,
    onFinish() {
      save.selectedSector = 's7';
      persistSave(save);
      showMapScreen({ celebrateSectorId: 's7' });
    },
  });
}

function showAlkobufetCutscene(sector) {
  cleanupViews();
  currentScreen = 'bufet_intro';
  activeCutscene = renderAlkobufetCutscene({
    container: appRoot,
    save,
    onStartBonus() {
      startSectorRun(sector);
    },
    onToggleMute() {
      save.muted = !save.muted;
      sound.setMuted(save.muted);
      persistSave(save);
      return save.muted;
    },
  });
}

function showMapScreen(options = {}) {
  cleanupViews();
  currentScreen = 'map';

  activeMapView = createClusterMapView({
    container: appRoot,
    save,
    celebrateSectorId: options.celebrateSectorId || null,
    autoWalkToSectorId: options.autoWalkToSectorId || null,
    onSelectSector(sectorId) {
      sound.init();
      sound.playUiClick();
      save.selectedSector = sectorId;
      persistSave(save);
    },
    onLaunchSector(sectorId) {
      sound.init();
      sound.playUiClick();
      const sector = SECTORS.find((s) => s.id === sectorId);
      if (!sector || !isSectorUnlocked(save, sector)) return;
      if (sector.id === 's_bufet') {
        showAlkobufetCutscene(sector);
      } else {
        startSectorRun(sector);
      }
    },
    onOpenCustomizer() {
      sound.init();
      sound.playUiClick();
      showHeroSelectScreen();
    },
    onWatchEnding() {
      sound.init();
      sound.playUiClick();
      showEndingScreen(null);
    },
    onBuyUpgrade(upgradeId) {
      sound.init();
      const def = HQ_UPGRADES.find((u) => u.id === upgradeId);
      if (!def) return;
      const lvl = save.upgrades[upgradeId] || 0;
      if (lvl >= def.maxLevel) return;
      const cost = getUpgradeCost(def, lvl);
      if (save.credits < cost) return;
      save.credits -= cost;
      save.upgrades[upgradeId] = lvl + 1;
      persistSave(save);
      sound.playWeaponPickup();
      if (activeMapView) activeMapView.syncSave();
    },
    onToggleMute() {
      sound.init();
      save.muted = !save.muted;
      sound.setMuted(save.muted);
      persistSave(save);
      if (activeMapView) activeMapView.syncSave();
    },
    onResetSave() {
      save = resetSave();
      sound.setMuted(save.muted);
      showIntroScreen();
    },
  });
}

function startSectorRun(sector) {
  cleanupViews();
  currentScreen = 'game';
  save.selectedSector = sector.id;
  save.stats.runs += 1;
  persistSave(save);

  const hero = getHeroById(save.heroId);

  appRoot.innerHTML = `
    <div class="game-shell">
      <div class="game-hud-minimal">
        <div class="hud-mini-left">
          <span class="hud-weapon-chip" id="hud-weapon">⚡ PULSE</span>
          <span class="hud-cpu-chip">⚡<strong id="hud-credits">0</strong></span>
        </div>

        <div class="hud-mini-center">
          <div class="progress-track" id="hud-progress-wrap">
            <div class="progress-fill" id="hud-progress-fill"></div>
            <div class="progress-boss-icon">☠</div>
          </div>
          <div class="boss-hud-mini hidden" id="hud-boss-wrap">
            <div class="boss-hud-bar"><div class="boss-hud-fill" id="hud-boss-fill"></div></div>
            <div class="boss-hud-name" id="hud-boss-name">БОСС</div>
          </div>
        </div>

        <button class="hud-pause-btn" id="game-pause" title="Пауза">⏸</button>
      </div>

      <div class="canvas-stage" id="canvas-stage">
        <canvas id="game-canvas"></canvas>
        <div class="control-hint" id="control-hint">
          Веди пальцем или мышкой влево и вправо
        </div>
      </div>

      <div class="modal-overlay hidden" id="game-modal"></div>
    </div>
  `;

  const canvas = document.getElementById('game-canvas');
  const stage = document.getElementById('canvas-stage');
  const modal = document.getElementById('game-modal');
  const hint = document.getElementById('control-hint');

  setTimeout(() => {
    if (hint) hint.classList.add('fade-out');
  }, 4200);

  activeProjection = new RoadProjection();
  activeRenderer = new OrionRenderer(canvas, activeProjection);
  activeRenderer.resize();

  const hudCredits = document.getElementById('hud-credits');
  const hudWeapon = document.getElementById('hud-weapon');
  const hudProgressWrap = document.getElementById('hud-progress-wrap');
  const hudProgressFill = document.getElementById('hud-progress-fill');
  const hudBossWrap = document.getElementById('hud-boss-wrap');
  const hudBossName = document.getElementById('hud-boss-name');
  const hudBossFill = document.getElementById('hud-boss-fill');
  const btnPause = document.getElementById('game-pause');

  const squadStats = getSquadStats(save);

  activeEngine = new OrionGameEngine({
    sector,
    squadStats,
    hero,
    onStateChange(state) {
      if (hudCredits) hudCredits.textContent = String(state.credits);
      if (hudWeapon) {
        if (state.vipTimer > 0 && state.vip) {
          hudWeapon.textContent =
            state.vip.kind === 'snowboard'
              ? '🏂 СНОУБОРД'
              : `${state.vip.name} ${Math.ceil(state.vipTimer)}с`;
          hudWeapon.style.borderColor = state.vip.accent || '#FDE047';
          hudWeapon.style.color = state.vip.accent || '#FDE047';
        } else if (state.toastTimer > 0) {
          hudWeapon.textContent = `🥃 ТОСТ ${Math.ceil(state.toastTimer)}с`;
          hudWeapon.style.borderColor = '#FDE047';
          hudWeapon.style.color = '#FDE047';
        } else {
          const lvl = state.weaponLevel > 1 ? ` ×${state.weaponLevel}` : '';
          hudWeapon.textContent = `⚡ ${state.weapon.shortTag}${lvl}`;
          hudWeapon.style.borderColor = state.weapon.color;
          hudWeapon.style.color = state.weapon.color;
        }
      }
      if (state.boss && state.phase === 'boss') {
        hudProgressWrap.classList.add('hidden');
        hudBossWrap.classList.remove('hidden');
        hudBossName.textContent = state.boss.name;
        hudBossFill.style.width = `${Math.max(0, (state.boss.hp / state.boss.maxHp) * 100)}%`;
      } else {
        hudProgressWrap.classList.remove('hidden');
        hudBossWrap.classList.add('hidden');
        hudProgressFill.style.width = `${Math.round(state.progress * 100)}%`;
      }
      if (btnPause) btnPause.textContent = state.paused ? '▶' : '⏸';
    },
    onFinish(result) {
      save.credits += result.creditsEarned;
      save.stats.enemiesDestroyed += result.enemiesKilled;
      save.stats.maxArmy = Math.max(save.stats.maxArmy, result.maxArmy);
      save.stats.vipCaptured = (save.stats.vipCaptured || 0) + (result.vipCaptured || 0);
      if (result.victory) {
        const prevStars = save.cleared[result.sector.id] || 0;
        save.cleared[result.sector.id] = Math.max(prevStars, result.stars);
      }
      persistSave(save);
      if (result.victory && result.sector.id === 's7') {
        showEndingScreen(result);
      } else {
        showResultModal(modal, result);
      }
    },
  });

  const updateSteerFromClientX = (clientX) => {
    if (!activeEngine || !activeProjection) return;
    const rect = canvas.getBoundingClientRect();
    const localX = clientX - rect.left;
    activeEngine.setTargetX(activeProjection.screenXToRoadX(localX));
  };

  let pointerActive = false;
  let touchStartClientX = 0;
  let touchStartRoadX = 0;
  stage.addEventListener('pointerdown', (e) => {
    sound.init();
    if (appRoot && appRoot.focus) appRoot.focus();
    pointerActive = true;
    if (e.pointerType === 'touch' && activeEngine) {
      touchStartClientX = e.clientX;
      touchStartRoadX = activeEngine.targetX;
    } else {
      updateSteerFromClientX(e.clientX);
    }
  });
  window.addEventListener('pointerup', () => {
    pointerActive = false;
  });
  stage.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' && pointerActive && activeEngine && activeProjection) {
      const dxPx = e.clientX - touchStartClientX;
      const dxRoad = (dxPx / activeProjection.nearHalfWidth) * 1.35;
      activeEngine.setTargetX(touchStartRoadX + dxRoad);
    } else if (e.pointerType === 'mouse' || pointerActive) {
      updateSteerFromClientX(e.clientX);
    }
  });

  btnPause.addEventListener('click', () => {
    sound.init();
    sound.playUiClick();
    activeEngine.togglePause();
    if (activeEngine.paused) {
      showPauseModal(modal, sector);
    } else {
      modal.classList.add('hidden');
    }
  });

  // Check if this hero has a short story arc dialogue for this bridge (shown once per hero+bridge!)
  const bridgeKey = `${hero.id}_${sector.id}`;
  const arcLines = BRIDGE_DIALOGUES[hero.id] && BRIDGE_DIALOGUES[hero.id][sector.id];
  if (arcLines && !save.seenBridges[bridgeKey]) {
    save.seenBridges[bridgeKey] = true;
    persistSave(save);
    activeEngine.paused = true;
    showBridgeDialogueModal({
      modalEl: modal,
      sector,
      lines: arcLines,
      onDone() {
        if (activeEngine) {
          activeEngine.paused = false;
          lastFrameTime = performance.now();
        }
      },
    });
  }

  lastFrameTime = performance.now();
  const loop = (now) => {
    if (currentScreen !== 'game' || !activeEngine || !activeRenderer) return;
    const dt = (now - lastFrameTime) / 1000;
    lastFrameTime = now;
    activeEngine.update(dt);
    activeRenderer.render(activeEngine, now / 1000);
    rafId = requestAnimationFrame(loop);
  };
  rafId = requestAnimationFrame(loop);
}

function showPauseModal(modal, sector) {
  modal.classList.remove('hidden');
  modal.innerHTML = `
    <div class="modal-card">
      <div class="modal-tag">${sector.code} ${sector.name}</div>
      <h2>ПАУЗА</h2>
      <p class="modal-sub">Отряд ждёт команду</p>
      <div class="modal-actions">
        <button class="btn-chunky-primary" id="m-resume">▶ ПРОДОЛЖИТЬ</button>
        <button class="btn-secondary" id="m-mute">${save.muted ? '🔇 Звук выключен' : '🔊 Звук включён'}</button>
        <button class="btn-secondary" id="m-restart">↻ Начать заново</button>
        <button class="btn-secondary" id="m-map">🗺 На карту</button>
      </div>
    </div>
  `;
  modal.querySelector('#m-resume').addEventListener('click', () => {
    sound.playUiClick();
    modal.classList.add('hidden');
    if (activeEngine && activeEngine.paused) activeEngine.togglePause();
  });
  const muteBtn = modal.querySelector('#m-mute');
  muteBtn.addEventListener('click', () => {
    sound.init();
    save.muted = !save.muted;
    sound.setMuted(save.muted);
    persistSave(save);
    muteBtn.textContent = save.muted ? '🔇 Звук выключен' : '🔊 Звук включён';
  });
  modal.querySelector('#m-restart').addEventListener('click', () => {
    sound.playUiClick();
    startSectorRun(sector);
  });
  modal.querySelector('#m-map').addEventListener('click', () => {
    sound.playUiClick();
    showMapScreen();
  });
}

function showResultModal(modal, result) {
  const visible = getVisibleSectors(save);
  const newlyUnlocked = result.victory
    ? visible.filter((s) => s.id !== result.sector.id && isSectorUnlocked(save, s) && !save.cleared[s.id])
    : [];

  const starsHtml = result.victory
    ? `<div class="result-stars">${[1, 2, 3]
        .map((n) => `<span class="${n <= result.stars ? 'lit' : ''}">★</span>`)
        .join('')}</div>`
    : `<div class="result-fail-badge">ОТСТУПЛЕНИЕ</div>`;

  const unlockNote =
    result.victory && newlyUnlocked.length > 0
      ? `<div class="ferrari-trophy-pill" style="border-color:#38e8ff;color:#a5f3fc;background:rgba(56,232,255,0.12);">ОТКРЫТО: ${newlyUnlocked
          .map((s) => s.name)
          .join(', ')}</div>`
      : '';

  const hero = getHeroById(save.heroId);
  const avatarUrl = getAssetUrl(hero.avatarSprite);

  modal.classList.remove('hidden');
  modal.innerHTML = `
    <div class="modal-card ${result.victory ? 'victory' : 'defeat'}">
      <div class="modal-hero-row">
        <div class="modal-avatar"><img class="modal-avatar-img" src="${avatarUrl}" alt="${hero.name}" draggable="false" /></div>
        <div>
          <div class="modal-tag">${result.sector.code} ${result.sector.name}</div>
          <h2>${result.victory ? (result.sector.id === 's_bufet' ? 'ПОДКРЕПИЛИСЬ!' : 'МОСТ ПРОЙДЕН!') : 'ПОПРОБУЙ ЕЩЁ РАЗ'}</h2>
        </div>
      </div>

      ${starsHtml}
      ${unlockNote}
      ${result.victory && result.sector.id === 's_bufet' ? `<div class="ferrari-trophy-pill" style="border-color:#F59E0B;color:#FDE68A;background:rgba(245,158,11,0.14);">🥃 ХРАБРОСТЬ ИЗ АЛКОБУФЕТА: +15% УРОНА И +3 ЩИТА!</div>` : ''}
      ${result.vipCaptured > 0 && hero.vip && hero.vip.name !== 'Ничего' ? `<div class="ferrari-trophy-pill">⭐ ${hero.vip.name} ПОЙМАН!</div>` : ''}

      <div class="result-stats">
        <div class="res-box"><span>НАГРАДА</span><strong>+⚡ ${result.creditsEarned}</strong></div>
        <div class="res-box"><span>МАКС. ОТРЯД</span><strong>${result.maxArmy}</strong></div>
        <div class="res-box"><span>ВРАГОВ</span><strong>${result.enemiesKilled}</strong></div>
        <div class="res-box"><span>ВОРОТ</span><strong>${result.gatesFlipped}</strong></div>
      </div>

      <div class="modal-actions">
        ${
          result.victory
            ? `<button class="btn-chunky-primary" id="r-map">НА КАРТУ (⚡ ${save.credits})</button>`
            : `<button class="btn-chunky-primary" id="r-retry">↻ ЕЩЁ РАЗ</button>
               <button class="btn-secondary" id="r-map">🗺 На карту и в Штаб (⚡ ${save.credits})</button>`
        }
      </div>
    </div>
  `;

  const retryBtn = modal.querySelector('#r-retry');
  if (retryBtn) {
    retryBtn.addEventListener('click', () => {
      sound.playUiClick();
      startSectorRun(result.sector);
    });
  }
  modal.querySelector('#r-map').addEventListener('click', () => {
    sound.playUiClick();
    if (result.victory) {
      const nextSec = pickNextUnclearedSector(save, result.sector.id);
      save.selectedSector = nextSec.id;
      persistSave(save);
      showMapScreen({ celebrateSectorId: result.sector.id, autoWalkToSectorId: nextSec.id });
    } else {
      save.selectedSector = result.sector.id;
      persistSave(save);
      showMapScreen();
    }
  });
}

function stopLoop() {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
}

window.addEventListener('keydown', (e) => {
  if (!activeEngine || currentScreen !== 'game') return;
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A' || e.key === 'ф' || e.key === 'Ф') {
    activeEngine.setKey('left', true);
  } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D' || e.key === 'в' || e.key === 'В') {
    activeEngine.setKey('right', true);
  } else if (e.key === 'Escape' || e.key === ' ') {
    if (activeEngine.phase === 'running' || activeEngine.phase === 'boss') {
      e.preventDefault();
      activeEngine.togglePause();
      const modal = document.getElementById('game-modal');
      if (modal) {
        if (activeEngine.paused) showPauseModal(modal, activeEngine.sector);
        else modal.classList.add('hidden');
      }
    }
  }
});

window.addEventListener('keyup', (e) => {
  if (!activeEngine) return;
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A' || e.key === 'ф' || e.key === 'Ф') {
    activeEngine.setKey('left', false);
  } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D' || e.key === 'в' || e.key === 'В') {
    activeEngine.setKey('right', false);
  }
});

window.addEventListener('resize', () => {
  if (activeRenderer && currentScreen === 'game') {
    activeRenderer.resize();
  }
});

// Optional direct preview shortcut (?bonus=1) to jump straight into Alkobufet Shashlychnaya cutscene + bonus run!
const urlParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
if (urlParams && urlParams.get('bonus') === '1') {
  if (!hasAlkobufetBonus(save.heroId)) {
    save.heroId = 'dima';
  }
  const bufetSector = SECTORS.find((s) => s.id === 's_bufet');
  if (bufetSector) {
    showAlkobufetCutscene(bufetSector);
  } else {
    showMapScreen();
  }
} else if (!save.introSeen) {
  showIntroScreen();
} else {
  showMapScreen();
}
