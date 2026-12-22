import { getHeroById, HEROES } from '../config/heroes.js?v=202707';
import { HERO_ENDINGS, FINAL_TEAM_TOAST } from '../config/dialogues.js?v=202707';
import { getAssetUrl } from '../assets/sprites.js';
import { sound } from '../audio/sound.js';

export function renderEndingCutscene({ container, save, lastResult, onFinish }) {
  const activeHero = getHeroById(save.heroId);
  const dima = getHeroById('dima');

  const lines = [
    {
      speaker: activeHero,
      mood: 'ПОБЕДА 7 ИЗ 7',
      text: HERO_ENDINGS[activeHero.id] || HERO_ENDINGS.dima,
    },
    {
      speaker: dima,
      mood: 'С НОВЫМ ГОДОМ',
      text: FINAL_TEAM_TOAST,
    },
  ];

  let stepIdx = 0;
  let charIdx = 0;
  let typingTimer = null;
  let confettiRaf = null;

  const hallUrl = getAssetUrl('bg_newyear_hall');

  // Arrange all 8 heroes celebrating together with generous spacing around the active hero and glowing tree!
  const others = HEROES.filter((h) => h.id !== activeHero.id);
  const otherSlots = [
    { x: 9, bottom: 14, z: 1, row: 'back' },
    { x: 25, bottom: 14, z: 1, row: 'back' },
    { x: 74, bottom: 14, z: 1, row: 'back' },
    { x: 90, bottom: 14, z: 1, row: 'back' },
    { x: 17, bottom: 4, z: 3, row: 'front' },
    { x: 34, bottom: 4, z: 3, row: 'front' },
    { x: 82, bottom: 4, z: 3, row: 'front' },
  ];
  const partySlots = [
    ...others.map((h, i) => ({
      hero: h,
      ...otherSlots[i],
    })),
    { hero: activeHero, x: 52, bottom: 2, z: 6, isStar: true, row: 'leader' },
  ];

  container.innerHTML = `
    <div class="ny-scene-shell" style="background-image: url('${hallUrl}');">
      <canvas class="ending-confetti" id="ending-confetti"></canvas>
      <div class="ny-hall-vignette"></div>

      <header class="ny-scene-top">
        <div class="brand-minimal ny-date-badge">
          <span class="y2k-star">🎄</span>
          <span class="brand-name">С НОВЫМ 2027 ГОДОМ!</span>
        </div>
        <button class="tactile-pill-btn ny-skip-btn" id="end-skip">НА КАРТУ →</button>
      </header>

      <div class="ny-hall-stage ending-hall-stage">
        ${partySlots
          .map(
            (slot) => `
            <div class="ny-actor ${slot.isStar ? 'is-leader' : ''} is-row-${slot.row}" data-actor="${slot.hero.id}"
                 style="--slot-x:${slot.x}%; --slot-bottom:${slot.bottom}%; z-index:${slot.z}; --actor-accent:${slot.hero.accent};">
              <img class="ny-actor-img" src="${getAssetUrl(slot.hero.partySprite || slot.hero.frontSprite)}" alt="${slot.hero.name}" draggable="false" />
              <div class="ny-actor-shadow"></div>
            </div>
          `
          )
          .join('')}
      </div>

      <section class="vn-box ny-vn-box" id="vn-box">
        <div class="vn-portrait-col">
          <img class="vn-portrait-img" id="vn-portrait" src="${getAssetUrl(activeHero.avatarSprite)}" alt="${activeHero.name}" draggable="false" />
        </div>
        <div class="vn-content">
          <div class="vn-header-row">
            <span class="vn-speaker" id="vn-speaker">${activeHero.name}</span>
            <span class="vn-mood" id="vn-mood"></span>
            <span class="vn-step" id="vn-step">1 / ${lines.length}</span>
          </div>
          <p class="vn-text" id="vn-text"></p>
          <div class="vn-footer">
            <div class="vn-summary hidden" id="vn-summary">
              ${
                lastResult
                  ? `<span>⚡ +${lastResult.creditsEarned}</span><span>👥 ${lastResult.maxArmy}</span><span>🎄 7/7 МОСТОВ</span>`
                  : `<span>🎄 ОФИС СПАСЁН</span><span>✨ С НОВЫМ ГОДОМ</span>`
              }
            </div>
            <button class="btn-chunky-primary vn-next-btn" id="vn-next">ДАЛЕЕ →</button>
          </div>
        </div>
      </section>
    </div>
  `;

  const portraitEl = container.querySelector('#vn-portrait');
  const speakerEl = container.querySelector('#vn-speaker');
  const moodEl = container.querySelector('#vn-mood');
  const stepEl = container.querySelector('#vn-step');
  const textEl = container.querySelector('#vn-text');
  const nextBtn = container.querySelector('#vn-next');
  const skipBtn = container.querySelector('#end-skip');
  const summaryEl = container.querySelector('#vn-summary');
  const vnBox = container.querySelector('#vn-box');
  const actorEls = container.querySelectorAll('.ny-actor');

  const canvas = container.querySelector('#ending-confetti');
  const ctx = canvas.getContext('2d');
  const confetti = Array.from({ length: 75 }, () => ({
    x: Math.random(),
    y: Math.random(),
    vx: (Math.random() - 0.5) * 0.08,
    vy: 0.08 + Math.random() * 0.16,
    size: 4 + Math.random() * 6,
    rot: Math.random() * Math.PI * 2,
    vr: (Math.random() - 0.5) * 4,
    color: ['#FF2EC4', '#38E8FF', '#FDE047', '#A855F7', '#34D399'][Math.floor(Math.random() * 5)],
  }));

  function resizeConfetti() {
    const r = canvas.getBoundingClientRect();
    canvas.width = Math.max(300, Math.floor(r.width));
    canvas.height = Math.max(300, Math.floor(r.height));
  }
  resizeConfetti();

  let lastTs = performance.now();
  function drawConfetti(ts) {
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const c of confetti) {
      c.y += c.vy * dt;
      c.x += c.vx * dt;
      c.rot += c.vr * dt;
      if (c.y > 1.04) {
        c.y = -0.04;
        c.x = Math.random();
      }
      ctx.save();
      ctx.translate(c.x * canvas.width, c.y * canvas.height);
      ctx.rotate(c.rot);
      ctx.fillStyle = c.color;
      ctx.globalAlpha = 0.88;
      ctx.fillRect(-c.size * 0.5, -c.size * 0.25, c.size, c.size * 0.5);
      ctx.restore();
    }
    confettiRaf = requestAnimationFrame(drawConfetti);
  }
  confettiRaf = requestAnimationFrame(drawConfetti);

  function cleanup() {
    clearInterval(typingTimer);
    if (confettiRaf !== null) cancelAnimationFrame(confettiRaf);
    window.removeEventListener('resize', resizeConfetti);
    sound.stopSceneMusic();
  }

  function showLine(idx) {
    clearInterval(typingTimer);
    stepIdx = idx;
    charIdx = 0;
    const item = lines[stepIdx];
    const h = item.speaker;

    portraitEl.src = getAssetUrl(h.avatarSprite);
    speakerEl.textContent = h.name;
    speakerEl.style.color = h.accent;
    moodEl.textContent = item.mood;
    stepEl.textContent = `${stepIdx + 1} / ${lines.length}`;
    textEl.textContent = '';

    actorEls.forEach((el) => {
      el.classList.toggle('is-speaking', el.dataset.actor === h.id);
      el.classList.toggle('is-dimmed', el.dataset.actor !== h.id);
    });

    const isLast = stepIdx === lines.length - 1;
    summaryEl.classList.toggle('hidden', !isLast);
    nextBtn.textContent = isLast ? 'НА КАРТУ →' : 'ДАЛЕЕ →';

    typingTimer = setInterval(() => {
      charIdx += 2;
      if (charIdx >= item.text.length) {
        textEl.textContent = item.text;
        clearInterval(typingTimer);
        typingTimer = null;
      } else {
        textEl.textContent = item.text.slice(0, charIdx);
        if (charIdx % 6 === 0) {
          sound.playVoiceBlip(h.id);
        }
      }
    }, 22);
  }

  function advance() {
    sound.init();
    sound.playUiClick();
    const item = lines[stepIdx];
    if (typingTimer) {
      clearInterval(typingTimer);
      typingTimer = null;
      textEl.textContent = item.text;
      return;
    }
    if (stepIdx < lines.length - 1) {
      showLine(stepIdx + 1);
    } else {
      cleanup();
      onFinish();
    }
  }

  nextBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    advance();
  });
  vnBox.addEventListener('click', advance);
  skipBtn.addEventListener('click', () => {
    sound.init();
    sound.playUiClick();
    cleanup();
    onFinish();
  });
  window.addEventListener('resize', resizeConfetti);

  sound.playVictory();
  sound.startSceneMusic('celebration');
  showLine(0);

  return { destroy: cleanup };
}
