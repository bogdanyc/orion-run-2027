import { getHeroById } from '../config/heroes.js?v=202707';
import { ALKOBUFET_DIALOGUE, ALKOBUFET_SCENE } from '../config/dialogues.js?v=202711';
import { getAssetUrl } from '../assets/sprites.js';
import { sound } from '../audio/sound.js';

// Only the 6 eligible heroes stop at Alkobufet Shashlychnaya (Igor & Katya P skip straight to final boss!)
const BUFET_STAGE_SLOTS = [
  { id: 'valeria', x: 11, bottom: 13, z: 1, row: 'back' },
  { id: 'alena', x: 28, bottom: 14, z: 1, row: 'back' },
  { id: 'vasilisa', x: 47, bottom: 13, z: 1, row: 'back' },
  { id: 'katyaz', x: 19, bottom: 2, z: 3, row: 'front' },
  { id: 'natasha', x: 38, bottom: 2, z: 4, row: 'front' },
  { id: 'dima', x: 82, bottom: 1, z: 5, leader: true, row: 'leader' },
];

export function renderAlkobufetCutscene({ container, save, onStartBonus, onToggleMute }) {
  let stepIdx = 0;
  let charIdx = 0;
  let typingTimer = null;
  let sparkRaf = null;

  const bgUrl = getAssetUrl('bg_alkobufet');
  const firstHero = getHeroById(ALKOBUFET_DIALOGUE[0].speaker);
  const isMuted = Boolean(save && save.muted);

  container.innerHTML = `
    <div class="ny-scene-shell bufet-scene-shell" style="background-image: url('${bgUrl}');">
      <canvas class="ending-confetti" id="bufet-sparks"></canvas>
      <div class="ny-hall-vignette bufet-vignette"></div>

      <header class="ny-scene-top">
        <div class="brand-minimal ny-date-badge bufet-badge">
          <span class="y2k-star">🥃</span>
          <span class="brand-name">${ALKOBUFET_SCENE.badge}</span>
        </div>
        <button class="tactile-icon-btn ny-sound-btn" id="bufet-mute" title="Музыка и звук">${isMuted ? '🔇' : '🔊'}</button>
      </header>

      <div class="ny-hall-stage bufet-hall-stage" id="bufet-hall-stage">
        ${BUFET_STAGE_SLOTS.map((slot) => {
          const h = getHeroById(slot.id);
          return `
            <div class="ny-actor ${slot.leader ? 'is-leader' : ''} is-row-${slot.row}" data-actor="${h.id}"
                 style="--slot-x:${slot.x}%; --slot-bottom:${slot.bottom}%; z-index:${slot.z}; --actor-accent:${h.accent};">
              <img class="ny-actor-img" src="${getAssetUrl(h.partySprite || h.frontSprite)}" alt="${h.name}" draggable="false" />
              <div class="ny-actor-shadow"></div>
            </div>
          `;
        }).join('')}
      </div>

      <section class="vn-box ny-vn-box bufet-vn-box" id="vn-box">
        <div class="vn-portrait-col">
          <img class="vn-portrait-img" id="vn-portrait" src="${getAssetUrl(firstHero.avatarSprite)}" alt="${firstHero.name}" draggable="false" />
        </div>
        <div class="vn-content">
          <div class="vn-header-row">
            <span class="vn-speaker" id="vn-speaker">${firstHero.name}</span>
            <span class="vn-mood" id="vn-role">${firstHero.role}</span>
            <span class="vn-step" id="vn-step">1 / ${ALKOBUFET_DIALOGUE.length}</span>
          </div>
          <p class="vn-text" id="vn-text"></p>
          <div class="vn-footer">
            <button class="btn-chunky-primary vn-next-btn" id="vn-next">ДАЛЕЕ →</button>
          </div>
        </div>
      </section>
    </div>
  `;

  const portraitEl = container.querySelector('#vn-portrait');
  const speakerEl = container.querySelector('#vn-speaker');
  const roleEl = container.querySelector('#vn-role');
  const stepEl = container.querySelector('#vn-step');
  const textEl = container.querySelector('#vn-text');
  const nextBtn = container.querySelector('#vn-next');
  const muteBtn = container.querySelector('#bufet-mute');
  const vnBox = container.querySelector('#vn-box');
  const actorEls = container.querySelectorAll('.ny-actor');

  sound.startSceneMusic('cozy');
  function unlockAudioOnce() {
    sound.init();
    if (!sound.muted && !sound.bgmActive) {
      sound.startSceneMusic('cozy');
    }
  }
  window.addEventListener('pointerdown', unlockAudioOnce, { passive: true });
  window.addEventListener('keydown', unlockAudioOnce, { passive: true });

  // Warm floating golden chandelier motes & cozy amber embers
  const canvas = container.querySelector('#bufet-sparks');
  const ctx = canvas.getContext('2d');
  const motes = Array.from({ length: 36 }, () => ({
    x: Math.random(),
    y: Math.random(),
    r: 1.4 + Math.random() * 2.4,
    vy: -0.02 - Math.random() * 0.035,
    phase: Math.random() * Math.PI * 2,
    ruby: Math.random() > 0.72,
  }));

  function resizeSparks() {
    const r = canvas.getBoundingClientRect();
    canvas.width = Math.max(300, Math.floor(r.width));
    canvas.height = Math.max(300, Math.floor(r.height));
  }
  resizeSparks();

  let lastTs = performance.now();
  function drawSparks(ts) {
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const m of motes) {
      m.y += m.vy * dt;
      m.x += Math.sin(ts * 0.0011 + m.phase) * 0.008 * dt;
      if (m.y < -0.03) {
        m.y = 1.03;
        m.x = Math.random();
      }
      ctx.fillStyle = m.ruby ? 'rgba(251, 113, 133, 0.55)' : 'rgba(253, 224, 71, 0.65)';
      ctx.beginPath();
      ctx.arc(m.x * canvas.width, m.y * canvas.height, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    sparkRaf = requestAnimationFrame(drawSparks);
  }
  sparkRaf = requestAnimationFrame(drawSparks);

  function cleanup() {
    clearInterval(typingTimer);
    if (sparkRaf !== null) cancelAnimationFrame(sparkRaf);
    window.removeEventListener('resize', resizeSparks);
    window.removeEventListener('pointerdown', unlockAudioOnce);
    window.removeEventListener('keydown', unlockAudioOnce);
    sound.stopSceneMusic();
  }

  function showLine(idx) {
    clearInterval(typingTimer);
    stepIdx = idx;
    charIdx = 0;
    const item = ALKOBUFET_DIALOGUE[stepIdx];
    const hero = getHeroById(item.speaker);

    portraitEl.src = getAssetUrl(hero.avatarSprite);
    portraitEl.alt = hero.name;
    speakerEl.textContent = hero.name;
    speakerEl.style.color = hero.accent;
    roleEl.textContent = hero.role;
    stepEl.textContent = `${stepIdx + 1} / ${ALKOBUFET_DIALOGUE.length}`;
    textEl.textContent = '';

    actorEls.forEach((el) => {
      const isActive = el.dataset.actor === hero.id;
      el.classList.toggle('is-speaking', isActive);
      el.classList.toggle('is-dimmed', !isActive);
    });

    const isLast = stepIdx === ALKOBUFET_DIALOGUE.length - 1;
    nextBtn.textContent = isLast ? 'В АЛКОБУФЕТ →' : 'ДАЛЕЕ →';

    typingTimer = setInterval(() => {
      charIdx += 2;
      if (charIdx >= item.text.length) {
        textEl.textContent = item.text;
        clearInterval(typingTimer);
        typingTimer = null;
      } else {
        textEl.textContent = item.text.slice(0, charIdx);
        if (charIdx % 6 === 0) {
          sound.playVoiceBlip(hero.id);
        }
      }
    }, 20);
  }

  function advance() {
    sound.init();
    sound.playDialogueAdvance();
    const item = ALKOBUFET_DIALOGUE[stepIdx];
    if (typingTimer) {
      clearInterval(typingTimer);
      typingTimer = null;
      textEl.textContent = item.text;
      return;
    }
    if (stepIdx < ALKOBUFET_DIALOGUE.length - 1) {
      showLine(stepIdx + 1);
    } else {
      cleanup();
      onStartBonus();
    }
  }

  if (muteBtn) {
    muteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      sound.init();
      const nextMuted = onToggleMute ? onToggleMute() : !sound.muted;
      muteBtn.textContent = nextMuted ? '🔇' : '🔊';
      if (!nextMuted && !sound.bgmActive) {
        sound.startSceneMusic('cozy');
      }
    });
  }

  nextBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    advance();
  });
  vnBox.addEventListener('click', advance);
  window.addEventListener('resize', resizeSparks);

  showLine(0);
  return { destroy: cleanup };
}
