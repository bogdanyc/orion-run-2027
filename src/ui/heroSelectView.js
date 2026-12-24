import { HEROES, getHeroById } from '../config/heroes.js?v=202707';
import { getAssetUrl } from '../assets/sprites.js';

function renderFactsHtml(facts) {
  return facts.map((f) => `<span class="fact-chip">${f}</span>`).join('');
}

export function renderHeroSelectScreen({ container, save, onSelectHero, onContinue, onToggleMute }) {
  let active = getHeroById(save.heroId);
  const chamberUrl = getAssetUrl('bg_chamber');

  container.innerHTML = `
    <div class="roster-shell" id="roster-shell" style="background-image: url('${chamberUrl}'); --hero-accent: ${active.accent};">
      <div class="roster-vignette"></div>
      <div class="roster-aura"></div>

      <header class="roster-top">
        <div class="brand-minimal">
          <span class="y2k-star">❄</span>
          <span class="brand-name">ORION 2027</span>
        </div>
        <div class="roster-top-actions">
          <button class="tactile-icon-btn" id="roster-mute" title="Звук">${save.muted ? '🔇' : '🔊'}</button>
        </div>
      </header>

      <main class="roster-stage-wrap" id="roster-stage-wrap">
        <div class="roster-quote-bubble" id="roster-quote">«${active.quote}»</div>

        <div class="roster-spotlight">
          <button class="roster-nav-arrow prev" id="roster-prev" aria-label="Предыдущий герой">‹</button>
          <div class="roster-hero-figure">
            <div class="roster-floor-glow"></div>
            <img class="roster-hero-img" id="roster-hero-img" src="${getAssetUrl(active.frontSprite)}" alt="${active.name}" draggable="false" />
          </div>
          <button class="roster-nav-arrow next" id="roster-next" aria-label="Следующий герой">›</button>
        </div>

        <div class="roster-info-overlay">
          <div class="roster-title-row">
            <h1 id="roster-name">${active.name}</h1>
            <span class="roster-role-pill" id="roster-role" style="border-color:${active.accent}; color:${active.accent};">${active.role}</span>
          </div>

          <p class="roster-bio" id="roster-bio">${active.bio}</p>

          <div class="roster-facts" id="roster-facts">
            ${renderFactsHtml(active.facts)}
          </div>

          <div class="roster-stats-bar">
            <div class="hstat-mini">
              <div class="hstat-mini-head">
                <span class="hstat-label">Урон</span>
                <span class="hstat-val" id="stat-val-dmg">${active.stats.damage}/5</span>
              </div>
              <div class="hstat-track">
                <div class="hstat-fill" id="stat-fill-dmg" style="width:${Math.round((active.stats.damage / 5) * 100)}%; background:#FF2EC4;"></div>
              </div>
            </div>
            <div class="hstat-mini">
              <div class="hstat-mini-head">
                <span class="hstat-label">Темп</span>
                <span class="hstat-val" id="stat-val-rate">${active.stats.fireRate}/5</span>
              </div>
              <div class="hstat-track">
                <div class="hstat-fill" id="stat-fill-rate" style="width:${Math.round((active.stats.fireRate / 5) * 100)}%; background:#38E8FF;"></div>
              </div>
            </div>
            <div class="hstat-mini">
              <div class="hstat-mini-head">
                <span class="hstat-label">Защита</span>
                <span class="hstat-val" id="stat-val-def">${active.stats.defense}/5</span>
              </div>
              <div class="hstat-track">
                <div class="hstat-fill" id="stat-fill-def" style="width:${Math.round((active.stats.defense / 5) * 100)}%; background:#FDE047;"></div>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer class="roster-dock">
        <div class="roster-strip" id="roster-strip" role="listbox" aria-label="Выбор героя">
          ${HEROES.map((h) => {
            const isSel = h.id === active.id;
            return `
              <button class="hero-chip ${isSel ? 'selected' : ''}" data-hero="${h.id}" style="--tile-accent:${h.accent};" role="option" aria-selected="${isSel}">
                <div class="hero-chip-frame">
                  <img class="hero-chip-avatar" src="${getAssetUrl(h.avatarSprite)}" alt="${h.name}" draggable="false" />
                </div>
                <span class="hero-chip-name">${h.name}</span>
              </button>
            `;
          }).join('')}
        </div>

        <button class="btn-chunky-primary roster-cta" id="roster-go">
          ИГРАТЬ ЗА ${(active.nameAcc || active.name).toUpperCase()} →
        </button>
      </footer>
    </div>
  `;

  const shellEl = container.querySelector('#roster-shell');
  const stageEl = container.querySelector('#roster-stage-wrap');
  const quoteEl = container.querySelector('#roster-quote');
  const heroImgEl = container.querySelector('#roster-hero-img');
  const nameEl = container.querySelector('#roster-name');
  const roleEl = container.querySelector('#roster-role');
  const bioEl = container.querySelector('#roster-bio');
  const factsEl = container.querySelector('#roster-facts');
  const statValDmg = container.querySelector('#stat-val-dmg');
  const statFillDmg = container.querySelector('#stat-fill-dmg');
  const statValRate = container.querySelector('#stat-val-rate');
  const statFillRate = container.querySelector('#stat-fill-rate');
  const statValDef = container.querySelector('#stat-val-def');
  const statFillDef = container.querySelector('#stat-fill-def');
  const ctaBtn = container.querySelector('#roster-go');
  const muteBtn = container.querySelector('#roster-mute');
  const prevBtn = container.querySelector('#roster-prev');
  const nextBtn = container.querySelector('#roster-next');
  const chipEls = Array.from(container.querySelectorAll('.hero-chip'));

  function selectHeroInPlace(heroId, notify = true) {
    const nextHero = getHeroById(heroId);
    if (!nextHero) return;
    const changed = nextHero.id !== active.id;
    active = nextHero;

    shellEl.style.setProperty('--hero-accent', active.accent);
    quoteEl.textContent = `«${active.quote}»`;
    nameEl.textContent = active.name;
    roleEl.textContent = active.role;
    roleEl.style.borderColor = active.accent;
    roleEl.style.color = active.accent;
    bioEl.textContent = active.bio;
    factsEl.innerHTML = renderFactsHtml(active.facts);

    statValDmg.textContent = `${active.stats.damage}/5`;
    statFillDmg.style.width = `${Math.round((active.stats.damage / 5) * 100)}%`;
    statValRate.textContent = `${active.stats.fireRate}/5`;
    statFillRate.style.width = `${Math.round((active.stats.fireRate / 5) * 100)}%`;
    statValDef.textContent = `${active.stats.defense}/5`;
    statFillDef.style.width = `${Math.round((active.stats.defense / 5) * 100)}%`;

    ctaBtn.textContent = `ИГРАТЬ ЗА ${(active.nameAcc || active.name).toUpperCase()} →`;

    if (changed) {
      heroImgEl.classList.remove('is-switching');
      void heroImgEl.offsetWidth;
      heroImgEl.src = getAssetUrl(active.frontSprite);
      heroImgEl.alt = active.name;
      heroImgEl.classList.add('is-switching');
    }

    chipEls.forEach((chip) => {
      const isSel = chip.dataset.hero === active.id;
      chip.classList.toggle('selected', isSel);
      chip.setAttribute('aria-selected', String(isSel));
      if (isSel) {
        chip.scrollIntoView({ behavior: notify ? 'smooth' : 'auto', inline: 'center', block: 'nearest' });
      }
    });

    if (notify) {
      onSelectHero(active.id);
    }
  }

  function stepHero(delta) {
    const idx = HEROES.findIndex((h) => h.id === active.id);
    const nextIdx = (idx + delta + HEROES.length) % HEROES.length;
    selectHeroInPlace(HEROES[nextIdx].id, true);
  }

  chipEls.forEach((chip) => {
    chip.addEventListener('click', () => selectHeroInPlace(chip.dataset.hero, true));
  });
  prevBtn.addEventListener('click', () => stepHero(-1));
  nextBtn.addEventListener('click', () => stepHero(1));
  ctaBtn.addEventListener('click', onContinue);

  muteBtn.addEventListener('click', () => {
    const nextMuted = onToggleMute ? onToggleMute() : !save.muted;
    muteBtn.textContent = nextMuted ? '🔇' : '🔊';
  });

  // Natural mobile horizontal swipe across the showcase to browse heroes
  let touchStartX = 0;
  let touchStartY = 0;
  function onTouchStart(e) {
    if (!e.touches || e.touches.length !== 1) return;
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  }
  function onTouchEnd(e) {
    if (!e.changedTouches || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = e.changedTouches[0].clientY - touchStartY;
    if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      stepHero(dx < 0 ? 1 : -1);
    }
  }
  stageEl.addEventListener('touchstart', onTouchStart, { passive: true });
  stageEl.addEventListener('touchend', onTouchEnd, { passive: true });

  function onKeyDown(e) {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      stepHero(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      stepHero(1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      onContinue();
    }
  }
  window.addEventListener('keydown', onKeyDown);

  // Center currently active portrait in strip on initial load
  requestAnimationFrame(() => {
    const sel = chipEls.find((c) => c.dataset.hero === active.id);
    if (sel) sel.scrollIntoView({ behavior: 'auto', inline: 'center', block: 'nearest' });
  });

  return {
    destroy() {
      window.removeEventListener('keydown', onKeyDown);
      stageEl.removeEventListener('touchstart', onTouchStart);
      stageEl.removeEventListener('touchend', onTouchEnd);
    },
  };
}
