import { getHeroById } from '../config/heroes.js?v=202707';
import { INTRO_DIALOGUE, INTRO_SCENE } from '../config/dialogues.js?v=202710';
import { getAssetUrl } from '../assets/sprites.js';
import { sound } from '../audio/sound.js';

// Spacious two-row staging across the wide New Year hall so nobody crowds or hides anyone,
// keeping the glowing Christmas tree framed in the background and Dima clearly separated on the right.
const TEAM_STAGE_SLOTS = [
  { id: 'valeria', x: 8, bottom: 13, z: 1, row: 'back' },
  { id: 'alena', x: 22.5, bottom: 14, z: 1, row: 'back' },
  { id: 'igor', x: 39, bottom: 14, z: 1, row: 'back' },
  { id: 'katya', x: 54, bottom: 13, z: 1, row: 'back' },
  { id: 'natasha', x: 15.5, bottom: 1.5, z: 3, row: 'front' },
  { id: 'katyaz', x: 30.5, bottom: 1.5, z: 3, row: 'front' },
  { id: 'vasilisa', x: 46.5, bottom: 1.5, z: 3, row: 'front' },
  // Dima stands clearly separated on the right foreground addressing everyone
  { id: 'dima', x: 84, bottom: 1, z: 5, leader: true, row: 'leader' },
];

export function renderIntroDialogue({ container, save, onComplete, onToggleMute }) {
  let stepIdx = 0;
  let charIdx = 0;
  let typingTimer = null;
  let snowRaf = null;

  const hallUrl = getAssetUrl('bg_newyear_hall');
  const firstHero = getHeroById(INTRO_DIALOGUE[0].speaker);
  const isMuted = Boolean(save && save.muted);

  container.innerHTML = `
    <div class="ny-scene-shell" style="background-image: url('${hallUrl}');">
      <canvas class="ending-confetti" id="intro-snow"></canvas>
      <div class="ny-hall-vignette"></div>

      <header class="ny-scene-top">
        <div class="brand-minimal ny-date-badge">
          <span class="y2k-star">🎄</span>
          <span class="brand-name">${INTRO_SCENE.badge}</span>
        </div>
        <button class="tactile-icon-btn ny-sound-btn" id="intro-mute" title="Музыка и звук">${isMuted ? '🔇' : '🔊'}</button>
      </header>

      <div class="ny-hall-stage intro-hall-stage" id="ny-hall-stage">
        ${TEAM_STAGE_SLOTS.map((slot) => {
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

      <section class="vn-box ny-vn-box" id="vn-box">
        <div class="vn-portrait-col">
          <img class="vn-portrait-img" id="vn-portrait" src="${getAssetUrl(firstHero.avatarSprite)}" alt="${firstHero.name}" draggable="false" />
        </div>
        <div class="vn-content">
          <div class="vn-header-row">
            <span class="vn-speaker" id="vn-speaker">${firstHero.name}</span>
            <span class="vn-mood" id="vn-role">${firstHero.role}</span>
            <span class="vn-step" id="vn-step">1 / ${INTRO_DIALOGUE.length}</span>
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
  const muteBtn = container.querySelector('#intro-mute');
  const vnBox = container.querySelector('#vn-box');
  const actorEls = container.querySelectorAll('.ny-actor');

  // Start soft festive synthwave ambient music (and unlock automatically on first touch/click on mobile!)
  sound.startSceneMusic('cozy');
  function unlockAudioOnce() {
    sound.init();
    if (!sound.muted && !sound.bgmActive) {
      sound.startSceneMusic(stepIdx >= 1 ? (stepIdx === INTRO_DIALOGUE.length - 1 ? 'celebration' : 'heroic') : 'cozy');
    }
  }
  window.addEventListener('pointerdown', unlockAudioOnce, { passive: true });
  window.addEventListener('keydown', unlockAudioOnce, { passive: true });

  // Festive gentle glowing snowfall / holiday sparkles
  const canvas = container.querySelector('#intro-snow');
  const ctx = canvas.getContext('2d');
  const flakes = Array.from({ length: 48 }, () => ({
    x: Math.random(),
    y: Math.random(),
    r: 1.3 + Math.random() * 2.4,
    vy: 0.04 + Math.random() * 0.08,
    phase: Math.random() * Math.PI * 2,
    gold: Math.random() > 0.72,
  }));

  function resizeSnow() {
    const r = canvas.getBoundingClientRect();
    canvas.width = Math.max(300, Math.floor(r.width));
    canvas.height = Math.max(300, Math.floor(r.height));
  }
  resizeSnow();

  let lastTs = performance.now();
  function drawSnow(ts) {
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const f of flakes) {
      f.y += f.vy * dt;
      f.x += Math.sin(ts * 0.001 + f.phase) * 0.012 * dt;
      if (f.y > 1.03) {
        f.y = -0.03;
        f.x = Math.random();
      }
      ctx.fillStyle = f.gold ? 'rgba(253, 224, 71, 0.75)' : 'rgba(224, 242, 254, 0.72)';
      ctx.beginPath();
      ctx.arc(f.x * canvas.width, f.y * canvas.height, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    snowRaf = requestAnimationFrame(drawSnow);
  }
  snowRaf = requestAnimationFrame(drawSnow);

  function cleanup() {
    clearInterval(typingTimer);
    if (snowRaf !== null) cancelAnimationFrame(snowRaf);
    window.removeEventListener('resize', resizeSnow);
    window.removeEventListener('pointerdown', unlockAudioOnce);
    window.removeEventListener('keydown', unlockAudioOnce);
    sound.stopSceneMusic();
  }

  function showLine(idx) {
    clearInterval(typingTimer);
    stepIdx = idx;
    charIdx = 0;
    const item = INTRO_DIALOGUE[stepIdx];
    const hero = getHeroById(item.speaker);

    // Subtle dynamic music shift matching story beats!
    if (stepIdx === 1) {
      sound.playStoryTwist();
      sound.setSceneMusicMood('heroic');
    } else if (stepIdx === INTRO_DIALOGUE.length - 1) {
      sound.setSceneMusicMood('celebration');
    } else if (stepIdx === 0) {
      sound.setSceneMusicMood('cozy');
    }

    portraitEl.src = getAssetUrl(hero.avatarSprite);
    portraitEl.alt = hero.name;
    speakerEl.textContent = hero.name;
    speakerEl.style.color = hero.accent;
    roleEl.textContent = hero.role;
    stepEl.textContent = `${stepIdx + 1} / ${INTRO_DIALOGUE.length}`;
    textEl.textContent = '';

    actorEls.forEach((el) => {
      const isActive = el.dataset.actor === hero.id;
      el.classList.toggle('is-speaking', isActive);
      el.classList.toggle('is-dimmed', !isActive);
    });

    const isLast = stepIdx === INTRO_DIALOGUE.length - 1;
    nextBtn.textContent = isLast ? 'ВЫБРАТЬ ГЕРОЯ →' : 'ДАЛЕЕ →';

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
    const item = INTRO_DIALOGUE[stepIdx];
    if (typingTimer) {
      clearInterval(typingTimer);
      typingTimer = null;
      textEl.textContent = item.text;
      return;
    }
    if (stepIdx < INTRO_DIALOGUE.length - 1) {
      showLine(stepIdx + 1);
    } else {
      cleanup();
      onComplete();
    }
  }

  if (muteBtn) {
    muteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      sound.init();
      const nextMuted = onToggleMute ? onToggleMute() : !sound.muted;
      muteBtn.textContent = nextMuted ? '🔇' : '🔊';
      if (!nextMuted && !sound.bgmActive) {
        sound.startSceneMusic(stepIdx >= 1 ? (stepIdx === INTRO_DIALOGUE.length - 1 ? 'celebration' : 'heroic') : 'cozy');
      }
    });
  }

  nextBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    advance();
  });
  vnBox.addEventListener('click', advance);
  window.addEventListener('resize', resizeSnow);

  showLine(0);
  return { destroy: cleanup };
}

// Quick 2-3 line pre-bridge hero story arc popup over the game stage
export function showBridgeDialogueModal({ modalEl, sector, lines, onDone }) {
  if (!lines || lines.length === 0) {
    onDone();
    return;
  }
  let idx = 0;

  function renderStep() {
    const line = lines[idx];
    const hero = getHeroById(line.speaker);
    const isLast = idx === lines.length - 1;
    modalEl.classList.remove('hidden');
    modalEl.innerHTML = `
      <div class="bridge-vn-card" id="bridge-vn-card">
        <div class="bridge-vn-top">
          <span class="bridge-vn-sector">${sector.code} ${sector.name}</span>
          <button class="bridge-vn-skip" id="bridge-vn-skip">Пропустить</button>
        </div>
        <div class="bridge-vn-body">
          <img class="bridge-vn-avatar" src="${getAssetUrl(hero.avatarSprite)}" alt="${hero.name}" draggable="false" />
          <div class="bridge-vn-text-col">
            <div class="bridge-vn-name" style="color:${hero.accent};">${hero.name} <span>${hero.role}</span></div>
            <p class="bridge-vn-line">${line.text}</p>
          </div>
        </div>
        <div class="bridge-vn-foot">
          <span class="bridge-vn-step">${idx + 1} / ${lines.length}</span>
          <button class="btn-chunky-primary bridge-vn-next" id="bridge-vn-next">${isLast ? 'В БОЙ ▶' : 'ДАЛЕЕ →'}</button>
        </div>
      </div>
    `;

    const goNext = () => {
      sound.init();
      sound.playUiClick();
      if (idx < lines.length - 1) {
        idx += 1;
        renderStep();
      } else {
        modalEl.classList.add('hidden');
        modalEl.innerHTML = '';
        onDone();
      }
    };

    modalEl.querySelector('#bridge-vn-next').addEventListener('click', (e) => {
      e.stopPropagation();
      goNext();
    });
    modalEl.querySelector('#bridge-vn-card').addEventListener('click', goNext);
    modalEl.querySelector('#bridge-vn-skip').addEventListener('click', (e) => {
      e.stopPropagation();
      sound.init();
      sound.playUiClick();
      modalEl.classList.add('hidden');
      modalEl.innerHTML = '';
      onDone();
    });
  }

  renderStep();
}
