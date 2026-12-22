import { HEROES, getHeroById } from '../config/heroes.js?v=202707';
import { getAssetUrl } from '../assets/sprites.js';

function renderStatBar(label, value, color) {
  const pct = Math.round((value / 5) * 100);
  return `
    <div class="hstat-row">
      <span class="hstat-label">${label}</span>
      <div class="hstat-track">
        <div class="hstat-fill" style="width:${pct}%; background:${color};"></div>
      </div>
      <span class="hstat-val">${value}/5</span>
    </div>
  `;
}

export function renderHeroSelectScreen({ container, save, onSelectHero, onContinue, onWatchIntro, onToggleMute }) {
  const active = getHeroById(save.heroId);
  const heroUrl = getAssetUrl(active.frontSprite);
  const chamberUrl = getAssetUrl('bg_chamber');

  container.innerHTML = `
    <div class="roster-shell">
      <header class="roster-top">
        <div class="brand-minimal">
          <span class="y2k-star">❄</span>
          <span class="brand-name">ORION 2027</span>
        </div>
        <div class="roster-top-actions">
          <button class="tactile-icon-btn" id="roster-mute" title="Звук">${save.muted ? '🔇' : '🔊'}</button>
        </div>
      </header>

      <main class="roster-main">
        <section class="roster-hero-stage" style="background-image: url('${chamberUrl}'); --hero-accent: ${active.accent};">
          <div class="roster-quote-bubble">«${active.quote}»</div>
          <div class="roster-spotlight">
            <img class="roster-hero-img" src="${heroUrl}" alt="${active.name}" draggable="false" />
          </div>
          <div class="roster-hero-caption">
            <span class="roster-role-pill" style="border-color:${active.accent}; color:${active.accent};">${active.role}</span>
            <h1>${active.name}</h1>
          </div>
        </section>

        <section class="roster-info-panel" style="--hero-accent: ${active.accent};">
          <div class="roster-summary-card">
            <p class="roster-bio">${active.bio}</p>

            <div class="roster-facts">
              ${active.facts.map((f) => `<span class="fact-chip">${f}</span>`).join('')}
            </div>

            <div class="roster-stats">
              ${renderStatBar('Урон', active.stats.damage, '#FF2EC4')}
              ${renderStatBar('Темп', active.stats.fireRate, '#38E8FF')}
              ${renderStatBar('Защита', active.stats.defense, '#FDE047')}
            </div>
          </div>

          <div class="roster-grid-wrap">
            <div class="roster-grid-label">ВЫБЕРИ ГЕРОЯ (${HEROES.length})</div>
            <div class="roster-grid">
              ${HEROES.map((h) => {
                const isSel = h.id === active.id;
                return `
                  <button class="hero-tile ${isSel ? 'selected' : ''}" data-hero="${h.id}" style="--tile-accent:${h.accent};">
                    <div class="hero-tile-frame">
                      <img class="hero-tile-avatar" src="${getAssetUrl(h.avatarSprite)}" alt="${h.name}" draggable="false" />
                    </div>
                    <span class="hero-tile-name">${h.name}</span>
                  </button>
                `;
              }).join('')}
            </div>
          </div>

          <button class="btn-chunky-primary roster-cta" id="roster-go">
            ИГРАТЬ ЗА ${(active.nameAcc || active.name).toUpperCase()} →
          </button>
        </section>
      </main>
    </div>
  `;

  container.querySelectorAll('.hero-tile').forEach((btn) => {
    btn.addEventListener('click', () => onSelectHero(btn.dataset.hero));
  });
  container.querySelector('#roster-go').addEventListener('click', onContinue);
  container.querySelector('#roster-mute').addEventListener('click', onToggleMute);
}
