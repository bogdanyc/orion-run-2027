import { WEAPONS } from '../config/weapons.js';
import { sound } from '../audio/sound.js';
import { Z_MAX } from './projection.js';

const ENEMY_TYPES = {
  bug: {
    name: 'Memory Leak',
    hp: 3.2,
    speed: 17.5,
    radius: 0.11,
    damage: 1,
    credits: 3,
    color: '#FF2E63',
    accent: '#FFB020',
    size: 1.0,
  },
  swarm: {
    name: 'DDoS Bot',
    hp: 1.7,
    speed: 22.5,
    radius: 0.085,
    damage: 1,
    credits: 2,
    color: '#FF5E3A',
    accent: '#F43F8E',
    size: 0.78,
  },
  tank: {
    name: 'Legacy Server',
    hp: 15.0,
    speed: 12.2,
    radius: 0.165,
    damage: 3,
    credits: 9,
    color: '#EF4444',
    accent: '#F97316',
    size: 1.48,
  },
  brute: {
    name: 'Ransomware Brute',
    hp: 22.0,
    speed: 13.4,
    radius: 0.175,
    damage: 4,
    credits: 12,
    color: '#EC4899',
    accent: '#A855F7',
    size: 1.58,
  },
};

const ROAD_SPEED = 24; // world z units/sec for gates, crates, scenery

export class OrionGameEngine {
  constructor({ sector, squadStats, hero, onStateChange, onFinish }) {
    this.sector = sector;
    this.squadStats = squadStats;
    this.hero = hero;
    this.heroMods = (hero && hero.mods) || {};
    this.heroVip = (hero && hero.vip) || { kind: 'none' };
    this.onStateChange = onStateChange;
    this.onFinish = onFinish;

    this.time = 0;
    this.roadScroll = 0;
    this.phase = 'running'; // 'running' | 'boss_intro' | 'boss' | 'victory' | 'defeat'
    this.paused = false;
    this.bossIntroTimer = 0;
    this.finishTimer = 0;
    this.finishSent = false;

    // Player / Squad
    this.playerX = 0;
    this.targetX = 0;
    this.squadCount = squadStats.startSquad;
    this.maxSquadReached = squadStats.startSquad;
    this.shield = squadStats.startShield || 0;

    // Weapon & in-run buffs
    this.weaponId = 'pulse';
    this.weaponLevel = 1;
    this.runFireRateMult = 1.0;
    this.runDamageMult = 1.0;
    this.fireAccum = 0;
    this.muzzleFlash = 0;

    // Natasha's 6-kill Toast Boost!
    this.toastTimer = 0;
    this.toastKillCounter = 0;

    // Per-Hero Unique VIP Road Bonus state!
    this.vipKind = this.heroVip.kind || 'none';
    this.vipTimer = 0;
    this.vipMaxTimer = this.heroVip.duration || 15.0;
    this.vipFireAccum = 0;
    this.vipCaptured = 0;

    // Score & economy
    this.creditsEarned = 0;
    this.enemiesKilled = 0;
    this.gatesFlipped = 0;

    // Timeline spawning
    this.eventQueue = sector.events
      .map((e) => ({ ...e, spawned: false }))
      .sort((a, b) => a.t - b.t);

    // Entities
    this.gates = [];
    this.crates = [];
    this.enemies = [];
    this.bullets = [];
    this.boss = null;
    this.bossLasers = []; // { laneX, halfW, state: 'telegraph'|'firing', timer, duration, hitCooldown, color }
    this.bossBombs = []; // Shootable & dodgeable boss-thrown bombs/artifacts!
    this.particles = [];
    this.shockwaves = [];
    this.lightningArcs = [];
    this.floatingTexts = [];

    // Scenery roadside beacons + themed level artifacts scrolling along both shoulders
    this.racks = [];
    const artifacts = sector.roadArtifacts || [];
    for (let i = 0; i < 14; i++) {
      this.racks.push({
        z: (i / 14) * Z_MAX,
        seed: i * 17 + Math.random() * 10,
        height: 0.72 + (i % 3) * 0.24,
        artifact: artifacts.length > 0 && i % 2 === 0 ? artifacts[Math.floor(i / 2) % artifacts.length] : null,
      });
    }

    // Falling snowflakes for Termit frost level!
    this.snowflakes = sector.snowfall
      ? Array.from({ length: 58 }, () => ({
          x: Math.random(),
          y: Math.random(),
          r: 1.5 + Math.random() * 3.2,
          vy: 0.14 + Math.random() * 0.24,
          vx: (Math.random() - 0.5) * 0.08,
          phase: Math.random() * Math.PI * 2,
        }))
      : [];

    // Juice
    this.shake = 0;
    this.hitstop = 0;
    this.banner = null; // { text, sub, color, timer, maxTimer }

    // Input state
    this.keys = { left: false, right: false };

    // Notify initial HUD
    this._emitHud();
  }

  get weapon() {
    return WEAPONS[this.weaponId];
  }

  get progress() {
    if (this.phase === 'boss_intro' || this.phase === 'boss' || this.phase === 'victory') return 1;
    return Math.min(1, this.time / this.sector.duration);
  }

  setTargetX(roadX) {
    this.targetX = Math.max(-0.88, Math.min(0.88, roadX));
  }

  setKey(dir, pressed) {
    this.keys[dir] = pressed;
  }

  togglePause() {
    if (this.phase === 'victory' || this.phase === 'defeat') return;
    this.paused = !this.paused;
    this._emitHud();
  }

  showBanner(text, sub = '', color = '#00E5FF', duration = 1.6) {
    this.banner = { text, sub, color, timer: duration, maxTimer: duration };
  }

  addShake(amount) {
    this.shake = Math.min(18, Math.max(this.shake, amount));
  }

  spawnText(x, z, y, text, color = '#00F5D4', scale = 1.0) {
    this.floatingTexts.push({
      x,
      z,
      y,
      text,
      color,
      scale,
      age: 0,
      life: 0.95,
    });
  }

  spawnParticles(x, z, y, color, count = 10, spread = 1.0) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = (0.35 + Math.random() * 1.15) * spread;
      this.particles.push({
        x,
        z,
        y,
        vx: Math.cos(angle) * spd * 0.55,
        vz: (Math.random() - 0.5) * spd * 10,
        vy: (0.4 + Math.random() * 1.2) * spread,
        color,
        size: 2.2 + Math.random() * 3.8,
        age: 0,
        life: 0.35 + Math.random() * 0.35,
      });
    }
  }

  spawnShockwave(x, z, color, maxRadius = 0.75) {
    this.shockwaves.push({
      x,
      z,
      color,
      radius: 0.08,
      maxRadius,
      age: 0,
      life: 0.36,
    });
  }

  update(rawDt) {
    if (this.paused) return;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    if (this.hitstop > 0) {
      this.hitstop = Math.max(0, this.hitstop - dt);
      this._updateParticles(dt * 0.25);
      return;
    }

    this.shake = Math.max(0, this.shake - dt * 36);
    this.muzzleFlash = Math.max(0, this.muzzleFlash - dt * 14);
    if (this.banner) {
      this.banner.timer -= dt;
      if (this.banner.timer <= 0) this.banner = null;
    }

    // Handle victory / defeat cooldown animations
    if (this.phase === 'victory' || this.phase === 'defeat') {
      this.finishTimer += dt;
      this._updateParticles(dt);
      this._updateShockwaves(dt);
      this._updateFloatingTexts(dt);
      this._updateLightning(dt);
      if (!this.finishSent && this.finishTimer >= 1.05) {
        this.finishSent = true;
        this._triggerFinish();
      }
      return;
    }

    // Steering (even snappier carving when riding Dima's snowboard!)
    const boardBoost = this.vipTimer > 0 && this.vipKind === 'snowboard' ? 1.22 : 1.0;
    const steerBoost = (this.heroMods.steerSpeedMult || 1.0) * boardBoost;
    const keyDir = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0);
    if (keyDir !== 0) {
      this.targetX = Math.max(-0.88, Math.min(0.88, this.targetX + keyDir * dt * 2.2 * steerBoost));
    }
    const lerpSpeed = 16 * steerBoost;
    this.playerX += (this.targetX - this.playerX) * Math.min(1, dt * lerpSpeed);

    if (this.toastTimer > 0) {
      this.toastTimer = Math.max(0, this.toastTimer - dt);
    }

    // Road scrolling (slower during boss arena for dramatic tension)
    const scrollMul = this.phase === 'boss' ? 0.35 : 1.0;
    this.roadScroll += ROAD_SPEED * scrollMul * dt;
    for (const r of this.racks) {
      r.z -= ROAD_SPEED * scrollMul * dt;
      if (r.z < -6) r.z += Z_MAX + 6;
    }

    // Timeline progression
    if (this.phase === 'running') {
      this.time += dt;
      this._spawnScheduledEvents();
      if (this.time >= this.sector.duration) {
        this._startBossIntro();
      }
    } else if (this.phase === 'boss_intro') {
      this.bossIntroTimer -= dt;
      if (this.bossIntroTimer <= 0) {
        this.phase = 'boss';
        this._spawnBoss();
      }
    }

    // Auto-fire squad weapons (+ Active Hero VIP bonus turrets/companions!)
    this._updateFiring(dt);
    this._updateActiveVip(dt);

    // Entity updates
    this._updateBullets(dt);
    this._updateGates(dt);
    this._updateCrates(dt);
    this._updateEnemies(dt);
    this._updateBoss(dt);
    this._updateBossLasers(dt);
    this._updateBossBombs(dt);
    this._updateSnow(dt);
    this._updateParticles(dt);
    this._updateShockwaves(dt);
    this._updateFloatingTexts(dt);
    this._updateLightning(dt);

    // Lose check
    if (this.squadCount <= 0 && this.phase !== 'defeat') {
      this.squadCount = 0;
      this.phase = 'defeat';
      this.finishTimer = 0;
      this.addShake(14);
      sound.playDefeat();
      this.showBanner('КЛАСТЕР ОТКЛЮЧЁН', 'Попробуй усилить ноды в штабе', '#FF2E63', 2.0);
    }

    this._emitHud();
  }

  _spawnScheduledEvents() {
    for (const ev of this.eventQueue) {
      if (ev.spawned) continue;
      if (this.time >= ev.t) {
        ev.spawned = true;
        this._executeEvent(ev);
      }
    }
  }

  _executeEvent(ev) {
    if (ev.type === 'gate_pair') {
      const pairId = Math.random().toString(36).slice(2, 8);
      if (ev.left) this.gates.push(this._makeGate(ev.left, -0.5, pairId));
      if (ev.right) this.gates.push(this._makeGate(ev.right, 0.5, pairId));
    } else if (ev.type === 'crate') {
      this.crates.push({
        kind: 'crate',
        x: ev.lane,
        z: Z_MAX,
        halfW: 0.24,
        hp: ev.hp,
        maxHp: ev.hp,
        reward: ev.reward,
        flash: 0,
        bounce: 0,
      });
    } else if (ev.type === 'barrel') {
      this.crates.push({
        kind: 'barrel',
        x: ev.lane,
        z: Z_MAX,
        halfW: 0.17,
        hp: ev.hp,
        maxHp: ev.hp,
        flash: 0,
        bounce: 0,
      });
    } else if (ev.type === 'vip' || ev.type === 'ferrari') {
      if (this.vipKind !== 'none' && this.heroVip.sprite) {
        const vipHp = Math.max(40, Math.round(ev.hp * (this.heroMods.vipHpMult || 1.0)));
        this.crates.push({
          kind: 'vip',
          vip: this.heroVip,
          x: ev.lane,
          z: Z_MAX,
          halfW: 0.34,
          hp: vipHp,
          maxHp: vipHp,
          flash: 0,
          bounce: 0,
        });
      }
    } else if (ev.type === 'wave') {
      this._spawnEnemyWave(ev);
    }
  }

  _makeGate(cfg, centerX, pairId) {
    return {
      pairId,
      x: centerX,
      halfW: 0.48,
      z: Z_MAX,
      kind: cfg.kind, // 'add' | 'mul' | 'fireRate' | 'damage' | 'shield'
      value: cfg.value,
      initialValue: cfg.value,
      hitStep: cfg.hitStep || 2,
      hitProgress: 0,
      lockedHits: cfg.lockedHits || 0,
      maxLockedHits: cfg.lockedHits || 0,
      chargeLabel: cfg.chargeLabel || null,
      flash: 0,
      flipFlash: 0,
      consumed: false,
      dismissed: false,
    };
  }

  _spawnEnemyWave(ev) {
    const def = ENEMY_TYPES[ev.enemy] || ENEMY_TYPES.bug;
    const diffMult = 1 + (this.sector.difficulty - 1) * 0.26;
    const count = ev.count || 6;
    const center = ev.lane === 'left' ? -0.48 : ev.lane === 'right' ? 0.48 : 0;
    const spread = ev.spread || 0.7;

    for (let i = 0; i < count; i++) {
      const cols = Math.min(count, Math.max(2, Math.ceil(Math.sqrt(count * 1.4))));
      const col = i % cols;
      const row = Math.floor(i / cols);
      const frac = cols > 1 ? col / (cols - 1) - 0.5 : 0;
      const jitterX = (Math.random() - 0.5) * 0.12;
      const x = Math.max(-0.88, Math.min(0.88, center + frac * spread * 1.55 + jitterX));
      const z = Z_MAX + row * 3.8 + Math.random() * 1.8;
      const maxHp = def.hp * diffMult;

      this.enemies.push({
        type: ev.enemy,
        x,
        z,
        hp: maxHp,
        maxHp,
        speed: def.speed * (0.94 + Math.random() * 0.12),
        radius: def.radius,
        damage: def.damage,
        credits: def.credits,
        color: def.color,
        accent: def.accent,
        size: def.size,
        flash: 0,
        wobble: Math.random() * Math.PI * 2,
      });
    }
  }

  _startBossIntro() {
    this.phase = 'boss_intro';
    this.bossIntroTimer = 1.25;
    // Clear far gates so arena is clean
    for (const g of this.gates) {
      if (g.z > 40) g.dismissed = true;
    }
    sound.playBossWarning();
    this.addShake(7);
    this.showBanner('⚠ ВНИМАНИЕ: БОСС СЕКТОРА', this.sector.boss.name, '#FF2E63', 1.9);
  }

  _spawnBoss() {
    const b = this.sector.boss;
    this.boss = {
      ...b,
      x: 0,
      z: 62,
      targetZ: 30,
      hp: b.hp,
      maxHp: b.hp,
      halfW: 0.42 * b.size,
      flash: 0,
      attackTimer: 0.85,
      supportTimer: 6.0,
      giggleTimer: b.giggles ? 1.8 : 999,
      movePhase: 0,
      attackCount: 0,
      bombSeq: 0,
      phase2: false,
    };
    if (b.giggles) {
      sound.playHeeHee();
      this.spawnText(0, 42, 0.9, 'ХИ-ХИ! 🎵', '#FDE047', 1.45);
    }
  }

  getSquadVisualOffsets() {
    if (this.vipTimer > 0 && this.vipKind === 'snowboard') {
      // Stylish, natural horizontal heel-edge snowboarding crew (leader Dima centered, max 11 visual riders so no clone-wall!)
      const visible = Math.min(this.squadCount, 11);
      const halfSpan = Math.min(0.36, 0.06 + Math.min(visible, 11) * 0.028);
      const offsets = [{ dx: 0, dz: 0.14 }]; // idx 0: lead Dima centered cleanly in front!
      const frontExtras = Math.min(visible - 1, 4);
      const backCount = Math.max(0, visible - 1 - frontExtras);

      // Fill front row symmetrically left/right around lead Dima
      for (let i = 0; i < frontExtras; i++) {
        const pair = Math.floor(i / 2) + 1;
        const side = i % 2 === 0 ? -1 : 1;
        const step = halfSpan / Math.max(1, Math.ceil(frontExtras / 2));
        offsets.push({ dx: side * pair * step, dz: 0.1 + (pair % 2) * 0.03 });
      }
      // Fill staggered slightly-behind row neatly in the gaps between front riders
      for (let j = 0; j < backCount; j++) {
        const frac = backCount > 1 ? j / (backCount - 1) - 0.5 : 0;
        offsets.push({ dx: frac * halfSpan * 1.72, dz: -0.18 + (j % 2) * 0.04 });
      }
      return offsets;
    }

    const visible = Math.min(this.squadCount, 46);
    const offsets = [];
    for (let i = 0; i < visible; i++) {
      if (i === 0) {
        offsets.push({ dx: 0, dz: 0 });
        continue;
      }
      // Golden-angle compact organic pack centered on playerX
      const ring = Math.sqrt(i) * 0.102;
      const angle = i * 2.3999632;
      const dx = Math.cos(angle) * ring * 1.18;
      const dz = Math.sin(angle) * ring * 2.55;
      offsets.push({ dx, dz });
    }
    return offsets;
  }

  getSquadFootprintHalfW() {
    return Math.min(0.42, 0.095 + Math.sqrt(Math.min(this.squadCount, 60)) * 0.036);
  }

  _updateFiring(dt) {
    if (this.squadCount <= 0) return;
    const w = this.weapon;
    const levelRateBoost = 1 + (this.weaponLevel - 1) * 0.14;
    const levelDmgBoost = 1 + (this.weaponLevel - 1) * 0.28;
    const vipRateBoost =
      this.vipTimer > 0 &&
      (this.vipKind === 'car' || this.vipKind === 'bike' || this.vipKind === 'droplet' || this.vipKind === 'snowboard')
        ? 1.25
        : 1.0;
    const toastBoost = this.toastTimer > 0 ? (this.heroMods.toastFireRateMult || 1.35) : 1.0;
    const totalRate =
      w.fireRate * this.squadStats.fireRateMult * this.runFireRateMult * levelRateBoost * vipRateBoost * toastBoost;

    this.fireAccum += dt * totalRate;
    if (this.fireAccum < 1) return;
    const volleys = Math.min(2, Math.floor(this.fireAccum));
    this.fireAccum -= volleys;

    const isSnowflake = this.vipTimer > 0 && this.vipKind === 'droplet';
    const vipDmgBoost = isSnowflake ? 1.4 : 1.0;
    const unitDamage = w.damage * this.squadStats.damageMult * this.runDamageMult * levelDmgBoost * vipDmgBoost;

    // Cap simultaneous visual streams so 100 soldiers stay silky 60fps while preserving TRUE linear DPS!
    const maxStreams = w.pellets > 1 ? 8 : 22;
    const streams = Math.min(this.squadCount, maxStreams);
    const powerPerStream = this.squadCount / streams;
    const offsets = this.getSquadVisualOffsets();

    for (let v = 0; v < volleys; v++) {
      for (let s = 0; s < streams; s++) {
        const off = offsets[Math.floor((s / streams) * offsets.length)] || { dx: 0, dz: 0 };
        const originX = Math.max(-0.92, Math.min(0.92, this.playerX + off.dx));
        const originZ = Math.max(0.5, 1.8 + off.dz);

        for (let p = 0; p < w.pellets; p++) {
          const pelletFrac = w.pellets > 1 ? (p / (w.pellets - 1) - 0.5) : 0;
          const vx = pelletFrac * w.spread * 2.2 + (Math.random() - 0.5) * w.spread * 0.45;

          this.bullets.push({
            x: originX,
            z: originZ,
            vx,
            vz: w.speed,
            damage: unitDamage * powerPerStream,
            hitPower: powerPerStream,
            color: isSnowflake ? '#67E8F9' : w.color,
            glow: isSnowflake ? '#38E8FF' : w.glow,
            size: isSnowflake ? w.bulletSize * 1.35 : w.bulletSize,
            pierce: w.pierce,
            aoe: isSnowflake ? Math.max(w.aoe, 0.24) : w.aoe,
            chain: w.chain,
            isBeam: !isSnowflake && !!w.isBeam,
            isRocket: !isSnowflake && !!w.isRocket,
            isChain: !!w.isChain,
            projectileKind: isSnowflake ? 'snowflake' : 'bolt',
            hitIds: new Set(),
            alive: true,
          });
        }
      }
      this.muzzleFlash = 1.0;
      sound.playShot(w.sound);
    }
  }

  _updateBullets(dt) {
    for (const b of this.bullets) {
      if (!b.alive) continue;
      const prevZ = b.z;
      b.x += b.vx * dt;
      b.z += b.vz * dt;
      if (b.z > Z_MAX + 4 || b.x < -1.25 || b.x > 1.25) {
        b.alive = false;
        continue;
      }

      // 1. Check Enemies
      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i];
        if (e.hp <= 0 || b.hitIds.has(e)) continue;
        if (b.z >= e.z - 2.2 && prevZ <= e.z + 2.5 && Math.abs(b.x - e.x) <= e.radius + 0.085) {
          this._damageEnemy(e, b);
          b.hitIds.add(e);
          b.pierce -= 1;
          if (b.pierce <= 0) {
            b.alive = false;
            break;
          }
        }
      }
      if (!b.alive) continue;

      // 2. Check Crates & Barrels
      for (const c of this.crates) {
        if (c.hp <= 0) continue;
        if (b.z >= c.z - 2.0 && prevZ <= c.z + 2.4 && Math.abs(b.x - c.x) <= c.halfW + 0.05) {
          this._hitCrate(c, b);
          b.alive = false;
          break;
        }
      }
      if (!b.alive) continue;

      // 3. Check Gates (shooting gates upgrades their number!)
      for (const g of this.gates) {
        if (g.consumed || g.dismissed) continue;
        if (b.z >= g.z - 1.2 && prevZ <= g.z + 1.8 && Math.abs(b.x - g.x) <= g.halfW) {
          this._hitGate(g, b);
          b.alive = false;
          break;
        }
      }
      if (!b.alive) continue;

      // 4. Boss Bombs/Artifacts cannot be shot down — bullets pass straight through to the Boss
      // so every thrown artifact travels all the way down the road for the player to read & dodge!

      // 5. Check Boss
      if (this.boss && this.boss.hp > 0) {
        if (
          b.z >= this.boss.z - 3.2 &&
          prevZ <= this.boss.z + 4.5 &&
          Math.abs(b.x - this.boss.x) <= this.boss.halfW + 0.1
        ) {
          this._hitBoss(b);
          b.alive = false;
        }
      }
    }

    // Compact bullets
    if (this.bullets.length > 0) {
      this.bullets = this.bullets.filter((b) => b.alive);
    }
  }

  _damageEnemy(e, bullet) {
    e.hp -= bullet.damage;
    e.flash = 1.0;
    e.z += 0.22; // punchy micro-knockback
    this.spawnParticles(e.x, e.z, 0.16, bullet.color, 3, 0.55);

    if (bullet.aoe > 0) {
      this._triggerRocketSplash(e.x, e.z, bullet.damage * 0.72, bullet.aoe);
    }
    if (bullet.chain > 0) {
      this._triggerChainLightning(e, bullet.damage * 0.68, bullet.chain);
    }

    if (e.hp <= 0) {
      this._killEnemy(e);
    }
  }

  _triggerRocketSplash(x, z, splashDamage, radius) {
    this.spawnShockwave(x, z, '#F43F8E', radius * 1.15);
    this.spawnParticles(x, z, 0.18, '#FB7185', 8, 1.0);
    sound.playExplosion(false);
    this.addShake(3.2);
    for (const other of this.enemies) {
      if (other.hp <= 0) continue;
      const dx = other.x - x;
      const dz = (other.z - z) * 0.055;
      if (dx * dx + dz * dz <= radius * radius) {
        other.hp -= splashDamage;
        other.flash = 1.0;
        if (other.hp <= 0) this._killEnemy(other);
      }
    }
  }

  _triggerChainLightning(originEnemy, chainDamage, jumps) {
    let curr = originEnemy;
    const visited = new Set([originEnemy]);
    for (let j = 0; j < jumps; j++) {
      let best = null;
      let bestDist = 0.55;
      for (const cand of this.enemies) {
        if (cand.hp <= 0 || visited.has(cand)) continue;
        const dx = cand.x - curr.x;
        const dz = (cand.z - curr.z) * 0.05;
        const d = Math.hypot(dx, dz);
        if (d < bestDist) {
          bestDist = d;
          best = cand;
        }
      }
      if (!best) break;
      visited.add(best);
      this.lightningArcs.push({
        x1: curr.x,
        z1: curr.z,
        x2: best.x,
        z2: best.z,
        age: 0,
        life: 0.14,
      });
      best.hp -= chainDamage;
      best.flash = 1.0;
      if (best.hp <= 0) this._killEnemy(best);
      curr = best;
    }
  }

  _killEnemy(e) {
    this.enemiesKilled += 1;
    const gain = Math.round(e.credits * this.squadStats.scalingMult);
    this.creditsEarned += gain;
    this.spawnParticles(e.x, e.z, 0.18, e.color, e.size > 1.2 ? 14 : 7, e.size);
    if (e.size > 1.2) {
      this.spawnShockwave(e.x, e.z, e.accent, 0.34);
      this.addShake(3.5);
    }
    sound.playEnemyPop();

    // Natasha's 6-kill Toast Boost passive!
    if (this.heroMods.toastKillInterval) {
      this.toastKillCounter += 1;
      if (this.toastKillCounter >= this.heroMods.toastKillInterval) {
        this.toastKillCounter = 0;
        this.toastTimer = this.heroMods.toastBoostDur || 4.0;
        this.spawnShockwave(this.playerX, 0.8, '#D946EF', 0.65);
        this.spawnText(this.playerX, 1.5, 0.65, '🥃 6 ШОТОВ +35%!', '#FDE047', 1.25);
      }
    }
  }

  _updateActiveVip(dt) {
    if (this.vipTimer <= 0 || this.squadCount <= 0) return;
    // Dima stays on his snowboard all the way to & through the boss fight!
    if (this.vipKind !== 'snowboard') {
      this.vipTimer = Math.max(0, this.vipTimer - dt);
    }

    if (this.vipKind === 'snowboard') {
      // Crisp frosty snow spray kicked up across the entire horizontal heel edge!
      const spread = Math.max(0.28, this.getSquadFootprintHalfW() * 2.2);
      if (Math.random() < dt * 36) {
        this.spawnParticles(this.playerX + (Math.random() - 0.5) * spread, -0.42, 0.06, '#E0F2FE', 1, 0.42);
        this.spawnParticles(this.playerX + (Math.random() - 0.5) * spread, -0.42, 0.06, '#38E8FF', 1, 0.36);
      }
      return;
    }

    if (this.vipKind === 'car' || this.vipKind === 'bike') {
      const isBike = this.vipKind === 'bike';
      // Igor's Red Car / Vasilisa's Neon Bike: exhaust sparks + twin rapid heavy plasma cannons!
      if (Math.random() < dt * 28) {
        this.spawnParticles(this.playerX - (isBike ? 0.06 : 0.12), -0.4, 0.06, isBike ? '#FF2EC4' : '#F59E0B', 1, 0.35);
        this.spawnParticles(this.playerX + (isBike ? 0.06 : 0.12), -0.4, 0.06, isBike ? '#38E8FF' : '#EF4444', 1, 0.35);
      }
      this.vipFireAccum += dt * 7.8;
      if (this.vipFireAccum >= 1) {
        this.vipFireAccum -= 1;
        const dmg = 3.6 * this.squadStats.damageMult * this.runDamageMult;
        for (const side of isBike ? [-0.09, 0.09] : [-0.14, 0.14]) {
          this.bullets.push({
            x: Math.max(-0.92, Math.min(0.92, this.playerX + side)),
            z: 3.4,
            vx: 0,
            vz: 195,
            damage: dmg,
            hitPower: 2.2,
            color: isBike ? '#FF2EC4' : '#FBBF24',
            glow: isBike ? '#38E8FF' : '#EF4444',
            size: 1.55,
            pierce: 2,
            aoe: 0,
            chain: 0,
            isBeam: true,
            isRocket: false,
            isChain: false,
            projectileKind: 'bolt',
            hitIds: new Set(),
            alive: true,
          });
        }
      }
    } else if (this.vipKind === 'brad') {
      // Natasha's Companion: Brad Pitt runs beside her squad firing rapid golden star bolts!
      this.vipFireAccum += dt * 6.8;
      if (this.vipFireAccum >= 1) {
        this.vipFireAccum -= 1;
        const bradX = Math.max(-0.88, Math.min(0.88, this.playerX + (this.playerX > 0.45 ? -0.26 : 0.26)));
        const dmg = 5.4 * this.squadStats.damageMult * this.runDamageMult;
        this.bullets.push({
          x: bradX,
          z: 2.8,
          vx: 0,
          vz: 185,
          damage: dmg,
          hitPower: 2.6,
          color: '#FDE047',
          glow: '#EF4444',
          size: 1.75,
          pierce: 2,
          aoe: 0.22,
          chain: 0,
          isBeam: true,
          isRocket: false,
          isChain: false,
          projectileKind: 'bolt',
          hitIds: new Set(),
          alive: true,
        });
      }
    }
  }

  _hitCrate(c, bullet) {
    const exp = c.kind === 'vip' ? 0.52 : 0.72;
    const hitUnits = Math.max(0.65, Math.pow(bullet.damage, exp));
    c.hp = Math.max(0, c.hp - hitUnits);
    c.flash = 1.0;
    c.bounce = 1.0;
    this.spawnParticles(c.x, c.z, 0.24, c.kind === 'vip' ? '#FBBF24' : bullet.color, 3, 0.5);
    sound.playGateTick(Math.round(c.maxHp - c.hp));

    if (c.hp <= 0) {
      if (c.kind === 'barrel') {
        this._explodeBarrel(c);
      } else if (c.kind === 'vip') {
        this._unlockVip(c);
      } else {
        this._openCrate(c);
      }
    }
  }

  _unlockVip(c) {
    this.vipCaptured += 1;
    const bonusCpu = Math.round(220 * this.squadStats.scalingMult);
    this.creditsEarned += bonusCpu;
    this.addShake(10);
    this.hitstop = 0.05;
    this.spawnShockwave(c.x, c.z, this.heroVip.accent || '#FBBF24', 1.3);
    this.spawnParticles(c.x, c.z, 0.3, this.heroVip.accent || '#FBBF24', 28, 1.7);

    if (this.vipKind === 'mentor_badge') {
      this.vipTimer = this.vipMaxTimer;
      this.shield += 10;
      sound.playWeaponPickup();
      this.spawnText(c.x, c.z, 0.65, '🏅 НАСТАВНИК! +10 ЩИТ', '#FDE047', 1.45);
      this.showBanner('🏅 ЗНАЧОК НАСТАВНИК!', 'Щит над толпой активен', '#FDE047', 2.0);
    } else if (this.vipKind === 'bike') {
      this.vipTimer = this.vipMaxTimer;
      this.shield += 4;
      sound.playFerrariRoar();
      this.spawnText(c.x, c.z, 0.65, `🏍 БАЙК! +${bonusCpu}`, '#FF2EC4', 1.45);
      this.showBanner('🏍 БАЙК ЗАХВАЧЕН!', 'Таран и турбо-пушки!', '#FF2EC4', 2.0);
    } else if (this.vipKind === 'brad') {
      this.vipTimer = this.vipMaxTimer;
      sound.playWeaponPickup();
      this.spawnText(c.x, c.z, 0.65, '🎬 БРЭД ПИТТ С НАМИ!', '#EF4444', 1.45);
      this.showBanner('🎬 БРЭД ПИТТ В ОТРЯДЕ!', 'Бежит рядом и прикрывает огнём!', '#EF4444', 2.0);
    } else if (this.vipKind === 'droplet') {
      this.vipTimer = this.vipMaxTimer;
      sound.playIceBlast();
      this.spawnText(c.x, c.z, 0.65, '❄️ ЗАЛП СНЕЖИНКАМИ!', '#67E8F9', 1.45);
      this.showBanner('💧 КАПЕЛЬКА ПОЙМАНА!', 'Отряд стреляет снежинками!', '#67E8F9', 2.0);
    } else if (this.vipKind === 'snowboard') {
      this.vipTimer = 999; // rides it straight into the boss fight!
      this.shield += 4;
      sound.playIceBlast();
      this.spawnText(c.x, c.z, 0.65, '🏂 СНОУБОРД! НА БОССА!', '#38E8FF', 1.45);
      this.showBanner('🏂 СНОУБОРД ПОЙМАН!', 'Мчим на нём прямо к боссу!', '#38E8FF', 2.0);
    } else if (this.vipKind === 'car') {
      this.vipTimer = this.vipMaxTimer;
      this.shield += 4;
      sound.playFerrariRoar();
      this.spawnText(c.x, c.z, 0.65, `🏎 МАШИНА! +${bonusCpu}`, '#FBBF24', 1.45);
      this.showBanner('🏎 МАШИНА ЗАХВАЧЕНА!', 'Таран и турбо-пушки!', '#FBBF24', 2.0);
    } else if (this.vipKind === 'shield') {
      this.vipTimer = this.vipMaxTimer;
      this.shield += 14;
      sound.playWeaponPickup();
      this.spawnText(c.x, c.z, 0.65, '🛡️ СУПЕРЩИТ +14!', '#38E8FF', 1.45);
      this.showBanner('🛡️ ЭНЕРГОЩИТ АКТИВЕН!', 'Максимальная защита отряда!', '#38E8FF', 2.0);
    }
  }

  _explodeBarrel(c) {
    const isBufet = this.sector && this.sector.levelTheme === 'alkobufet';
    sound.playExplosion(true);
    this.addShake(9);
    this.hitstop = 0.035;
    this.spawnShockwave(c.x, c.z, isBufet ? '#F59E0B' : '#00E5FF', 1.25);
    this.spawnShockwave(c.x, c.z, isBufet ? '#EF4444' : '#D946EF', 0.88);
    this.spawnParticles(c.x, c.z, 0.25, isBufet ? '#FDE047' : '#00E5FF', 22, 1.5);
    this.spawnText(c.x, c.z, 0.5, isBufet ? '🥃 ЗАЛП НАСТОЙКИ!' : 'EMP РАЗРЯД!', isBufet ? '#FDE047' : '#00E5FF', 1.25);

    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      if (Math.abs(e.z - c.z) < 20) {
        e.hp -= 35 * this.squadStats.damageMult;
        e.flash = 1.0;
        if (e.hp <= 0) this._killEnemy(e);
      }
    }
    if (this.boss && this.boss.hp > 0 && Math.abs(this.boss.z - c.z) < 28) {
      const dmg = 45 * this.squadStats.damageMult;
      this.boss.hp = Math.max(0, this.boss.hp - dmg);
      this.boss.flash = 1.0;
      this.spawnText(this.boss.x, this.boss.z, 0.85, `-${Math.round(dmg)} EMP`, '#00E5FF', 1.2);
      if (this.boss.hp <= 0) this._killBoss();
    }
  }

  _openCrate(c) {
    this.addShake(5.5);
    this.spawnShockwave(c.x, c.z, '#00F5D4', 0.55);
    this.spawnParticles(c.x, c.z, 0.25, '#00F5D4', 18, 1.25);

    if (c.reward.kind === 'weapon') {
      const wId = c.reward.weapon;
      const wDef = WEAPONS[wId];
      if (this.weaponId === wId) {
        this.weaponLevel = Math.min(4, this.weaponLevel + 1);
        this.spawnText(c.x, c.z, 0.55, `${wDef.name} LVL ${this.weaponLevel}!`, wDef.color, 1.3);
        this.showBanner(`${wDef.label} ↑ LVL ${this.weaponLevel}`, 'Мощность оружия увеличена!', wDef.color, 1.35);
      } else {
        this.weaponId = wId;
        this.weaponLevel = 1;
        this.spawnText(c.x, c.z, 0.55, `${wDef.name}!`, wDef.color, 1.35);
        this.showBanner(`НОВАЯ ПУШКА: ${wDef.label}`, wDef.description, wDef.color, 1.55);
      }
      sound.playWeaponPickup();
    } else if (c.reward.kind === 'squad') {
      const gain = Math.max(1, Math.round(c.reward.amount * this.squadStats.scalingMult));
      this._modifySquad(gain);
      this.spawnText(c.x, c.z, 0.52, `+${gain} НОДОВ!`, '#00F5D4', 1.35);
      sound.playGatePass(true);
    }
  }

  _hitGate(g, bullet) {
    g.flash = 1.0;
    this.spawnParticles(bullet.x, g.z, 0.24, bullet.color, 2, 0.45);

    // Effective hit contribution — sublinear with army size so early shots feel snappy and late minigun stays balanced
    const effectiveHits = Math.max(0.5, Math.pow(bullet.hitPower, 0.42)) * (bullet.isRocket ? 1.5 : 1.0);

    if (g.kind === 'mul') {
      if (g.lockedHits > 0) {
        g.lockedHits = Math.max(0, g.lockedHits - effectiveHits * 0.72);
        sound.playGateTick(g.maxLockedHits - g.lockedHits);
        if (g.lockedHits <= 0) {
          g.flipFlash = 1.0;
          this.gatesFlipped += 1;
          this.addShake(5);
          sound.playGateFlip();
          this.spawnShockwave(g.x, g.z, '#00E5FF', 0.65);
          this.spawnText(g.x, g.z, 0.6, `×${g.value} РАЗБЛОКИРОВАНО!`, '#00F5D4', 1.25);
        }
      }
      return;
    }

    // Smoothly escalating step cost so negative gates flip cleanly and positive gates climb to exciting ~+10..+28 ranges
    const stepCost = g.hitStep + (g.value > 0 ? Math.floor(g.value * 0.65) : 0);
    g.hitProgress += effectiveHits;

    const maxAddValue = 22 + this.sector.difficulty * 6;
    while (g.hitProgress >= stepCost) {
      g.hitProgress -= stepCost;
      const prevVal = g.value;
      if (g.kind === 'add') {
        if (g.value >= maxAddValue) {
          g.hitProgress = 0;
          break;
        }
        g.value += 1;
      } else if (g.kind === 'fireRate' || g.kind === 'damage') {
        if (g.value >= 90) {
          g.hitProgress = 0;
          break;
        }
        g.value += 5;
      } else if (g.kind === 'shield') {
        if (g.value >= 18) {
          g.hitProgress = 0;
          break;
        }
        g.value += 1;
      }

      sound.playGateTick(g.value);

      // Epic red → blue flip!
      if (g.kind === 'add' && prevVal < 0 && g.value >= 0) {
        g.flipFlash = 1.0;
        this.gatesFlipped += 1;
        this.addShake(5.5);
        this.hitstop = 0.025;
        sound.playGateFlip();
        this.spawnShockwave(g.x, g.z, '#00E5FF', 0.72);
        this.spawnParticles(g.x, g.z, 0.35, '#00F5D4', 16, 1.15);
        this.spawnText(g.x, g.z, 0.62, 'ШЛЮЗ ЗАХВАЧЕН!', '#00F5D4', 1.25);
      }
    }
  }

  _updateGates(dt) {
    const moveZ = ROAD_SPEED * (this.phase === 'boss' ? 0.55 : 1.0) * dt;
    for (const g of this.gates) {
      g.z -= moveZ;
      g.flash = Math.max(0, g.flash - dt * 6);
      g.flipFlash = Math.max(0, g.flipFlash - dt * 2.4);

      if (!g.consumed && !g.dismissed && g.z <= 1.2 && g.z >= -2.0) {
        if (Math.abs(this.playerX - g.x) <= g.halfW + 0.08) {
          g.consumed = true;
          // Dismiss paired gate so you choose one lane per pair
          for (const sib of this.gates) {
            if (sib !== g && sib.pairId === g.pairId) sib.dismissed = true;
          }
          this._applyGate(g);
        }
      }
    }
    this.gates = this.gates.filter((g) => g.z > -6 && !g.consumed && !g.dismissed);
  }

  _applyGate(g) {
    if (g.kind === 'add') {
      let scaled;
      if (g.value > 0) {
        scaled = Math.max(1, Math.round(g.value * this.squadStats.scalingMult)) + (this.heroMods.blueGateBonus || 0);
      } else {
        const redMult = this.heroMods.redGateReduction || 1.0;
        scaled = Math.min(-1, Math.round(g.value * redMult));
      }
      this._modifySquad(scaled);
      const pos = scaled >= 0;
      sound.playGatePass(pos);
      this.spawnParticles(this.playerX, 0.5, 0.22, pos ? '#00F5D4' : '#FF2E63', 16, 1.1);
      this.spawnText(
        this.playerX,
        1.2,
        0.55,
        pos ? `+${scaled} НОДОВ` : `${scaled} НОДОВ`,
        pos ? '#00F5D4' : '#FF2E63',
        1.35
      );
      if (!pos) this.addShake(6);
    } else if (g.kind === 'mul') {
      if (g.lockedHits > 0) {
        sound.playGatePass(false);
        this.spawnText(this.playerX, 1.2, 0.55, 'ЗАБЛОКИРОВАНО', '#FF5E3A', 1.1);
      } else {
        const cap = 16 + this.sector.difficulty * 8;
        const added = Math.min(cap, Math.max(2, Math.round(this.squadCount * (g.value - 1))));
        this._modifySquad(added);
        sound.playGateFlip();
        this.addShake(6.5);
        this.spawnShockwave(this.playerX, 0.8, '#00F5D4', 0.75);
        this.spawnText(this.playerX, 1.2, 0.6, `×${g.value} СКЕЙЛ! (+${added})`, '#00F5D4', 1.45);
      }
    } else if (g.kind === 'fireRate') {
      this.runFireRateMult += g.value / 100;
      sound.playGatePass(true);
      this.spawnParticles(this.playerX, 0.5, 0.25, '#A855F7', 14, 1.0);
      this.spawnText(this.playerX, 1.2, 0.55, `RPM +${g.value}%`, '#D946EF', 1.3);
    } else if (g.kind === 'damage') {
      this.runDamageMult += g.value / 100;
      sound.playGatePass(true);
      this.spawnParticles(this.playerX, 0.5, 0.25, '#38BDF8', 14, 1.0);
      this.spawnText(this.playerX, 1.2, 0.55, `УРОН +${g.value}%`, '#38BDF8', 1.3);
    } else if (g.kind === 'shield') {
      this.shield += g.value;
      sound.playGatePass(true);
      this.spawnShockwave(this.playerX, 0.5, '#00E5FF', 0.55);
      this.spawnText(this.playerX, 1.2, 0.55, `ЩИТ +${g.value}`, '#00E5FF', 1.3);
    }
  }

  _modifySquad(delta) {
    if (delta < 0) {
      let loss = -delta;
      if (this.shield > 0) {
        const absorbed = Math.min(this.shield, loss);
        this.shield -= absorbed;
        loss -= absorbed;
        if (absorbed > 0) {
          this.spawnShockwave(this.playerX, 0.5, '#00E5FF', 0.45);
        }
      }
      this.squadCount = Math.max(0, this.squadCount - loss);
    } else {
      this.squadCount = Math.min(180, this.squadCount + delta);
      if (this.squadCount > this.maxSquadReached) {
        this.maxSquadReached = this.squadCount;
      }
    }
  }

  _updateCrates(dt) {
    const moveZ = ROAD_SPEED * (this.phase === 'boss' ? 0.55 : 1.0) * dt;
    const footW = this.getSquadFootprintHalfW();
    for (const c of this.crates) {
      c.z -= moveZ;
      c.flash = Math.max(0, c.flash - dt * 8);
      c.bounce = Math.max(0, c.bounce - dt * 7);

      if (c.hp > 0 && c.z <= 1.5 && c.z >= -1.5) {
        if (Math.abs(this.playerX - c.x) <= c.halfW + footW * 0.65) {
          c.hp = 0;
          if (c.kind === 'barrel') {
            this._explodeBarrel(c);
          } else if (c.kind === 'vip') {
            sound.playGatePass(false);
            this.spawnText(c.x, 1.2, 0.55, `${this.heroVip.name} ПРОПУЩЕН`, '#F59E0B', 1.15);
          } else {
            this._modifySquad(-2);
            this.addShake(7);
            sound.playGatePass(false);
            this.spawnParticles(c.x, 0.6, 0.2, '#FF5E3A', 12, 0.9);
            this.spawnText(c.x, 1.0, 0.45, '-2 СТОЛКНОВЕНИЕ', '#FF5E3A', 1.15);
          }
        }
      }
    }
    this.crates = this.crates.filter((c) => c.hp > 0 && c.z > -5);
  }

  _updateEnemies(dt) {
    const footW = this.getSquadFootprintHalfW();
    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      e.z -= e.speed * dt;
      e.flash = Math.max(0, e.flash - dt * 8);
      e.wobble += dt * 7;
      // Subtle homing towards player when close
      if (e.z < 24 && e.z > 2) {
        const pull = (this.playerX - e.x) * dt * 0.65;
        e.x = Math.max(-0.9, Math.min(0.9, e.x + pull));
      }

      if (e.z <= 1.8 && e.z >= -1.8) {
        if (Math.abs(e.x - this.playerX) <= footW + e.radius) {
          if (this.vipTimer > 0 && (this.vipKind === 'car' || this.vipKind === 'bike')) {
            const isBike = this.vipKind === 'bike';
            e.hp = 0;
            this._killEnemy(e);
            this.addShake(3.2);
            this.spawnParticles(e.x, 1.0, 0.25, isBike ? '#FF2EC4' : '#FBBF24', 10, 1.2);
            this.spawnText(e.x, 1.2, 0.5, isBike ? '🏍 ТАРАН!' : '🏎 ТАРАН!', isBike ? '#FF2EC4' : '#FBBF24', 1.05);
          } else if (this.vipTimer > 0 && (this.vipKind === 'mentor_badge' || this.vipKind === 'shield')) {
            e.hp = 0;
            this._killEnemy(e);
            this.spawnShockwave(e.x, 0.8, '#38E8FF', 0.45);
            this.spawnText(e.x, 1.2, 0.5, '🛡️ БЛОК!', '#38E8FF', 1.05);
          } else {
            e.hp = 0;
            this._modifySquad(-e.damage);
            this.addShake(e.damage > 1 ? 7.5 : 4.2);
            sound.playEnemyPop();
            this.spawnParticles(e.x, 0.5, 0.18, '#FF2E63', 10, 0.9);
            this.spawnText(e.x, 0.8, 0.45, `-${e.damage}`, '#FF2E63', 1.05);
          }
        }
      }
    }
    this.enemies = this.enemies.filter((e) => e.hp > 0 && e.z > -5);
  }

  _hitBoss(bullet) {
    const b = this.boss;
    const isFinal = b.pattern === 'final_overlord';
    const dpsSoftCap = b.maxHp / (isFinal ? 8.8 : 6.6);
    b.dpsBucket = b.dpsBucket || 0;
    let dmg = bullet.damage * (this.heroMods.bossDamageMult || 1.0);
    if (b.dpsBucket > dpsSoftCap) {
      dmg *= 0.18;
    } else if (b.dpsBucket + dmg > dpsSoftCap) {
      const over = b.dpsBucket + dmg - dpsSoftCap;
      dmg = (dpsSoftCap - b.dpsBucket) + over * 0.18;
    }
    b.dpsBucket += dmg;

    b.hp = Math.max(0, b.hp - dmg);
    b.flash = 1.0;
    this.spawnParticles(bullet.x, b.z - 1.5, 0.35 + Math.random() * 0.25, bullet.color, 3, 0.7);
    if (bullet.aoe > 0) {
      this.spawnShockwave(bullet.x, b.z - 1.0, '#F43F8E', 0.45);
    }
    if (b.hp <= 0) {
      this._killBoss();
    }
  }

  _killBoss() {
    const b = this.boss;
    this.phase = 'victory';
    this.finishTimer = 0;
    this.bossLasers = [];
    this.bossBombs = [];
    this.enemies = [];
    this.hitstop = 0.14;
    this.addShake(16);
    sound.playExplosion(true);
    sound.playVictory();
    this.spawnShockwave(b.x, b.z, '#00E5FF', 1.7);
    this.spawnShockwave(b.x, b.z, '#D946EF', 1.25);
    this.spawnParticles(b.x, b.z, 0.45, '#00F5D4', 44, 2.2);
    this.spawnParticles(b.x, b.z, 0.45, '#D946EF', 36, 1.9);
    this.showBanner('СЕКТОР ЗАХВАЧЕН!', `${this.sector.name} под контролем Orion soft`, '#00F5D4', 2.4);
  }

  _updateBoss(dt) {
    const b = this.boss;
    if (!b || b.hp <= 0 || this.phase !== 'boss') return;

    b.flash = Math.max(0, b.flash - dt * 9);
    const isFinal = b.pattern === 'final_overlord';
    const dpsSoftCap = b.maxHp / (isFinal ? 8.8 : 6.6);
    b.dpsBucket = Math.max(0, (b.dpsBucket || 0) - dpsSoftCap * dt);

    // Phase 2 Enrage at 50% HP
    if (!b.phase2 && b.hp <= b.maxHp * 0.5) {
      b.phase2 = true;
      b.attackInterval *= 0.86;
      this.addShake(9);
      sound.playBossWarning();
      this.spawnShockwave(b.x, b.z, b.color, 1.3);
      if (isFinal) {
        this.showBanner('⚡ ChatGPT: REGENERATING RESPONSE...', 'Фаза 2!', '#10A37F', 2.0);
        this.spawnText(b.x, b.z, 0.95, '429 OVERLOAD!', '#34D399', 1.45);
      } else {
        this.showBanner(`⚠ ${b.name}: ФАЗА 2!`, '', b.color, 1.6);
      }
    }

    const moveMul = b.phase2 ? 1.32 : 1.0;
    b.movePhase += dt * b.speed * moveMul;

    // Michael Jackson iconic rhythmic giggling during boss battle!
    if (b.giggles) {
      b.giggleTimer -= dt;
      if (b.giggleTimer <= 0) {
        b.giggleTimer = b.phase2 ? 2.4 : 3.2;
        sound.playHeeHee();
        const phrase = b.taunts[Math.floor(Math.random() * b.taunts.length)];
        this.spawnText(b.x, b.z, 0.95, phrase, '#FDE047', 1.35);
      }
    }

    // Descend to combat range then steadily press closer so player MUST deal high DPS & survive!
    if (b.z > b.targetZ) {
      b.z = Math.max(b.targetZ, b.z - dt * 16);
    } else {
      b.z -= dt * 0.36;
    }
    const swayAmp = b.pattern === 'alert_storm' ? 0.48 : 0.42;
    b.x = Math.sin(b.movePhase * 0.95) * swayAmp;

    if (b.z <= 3.0) {
      this._modifySquad(-999);
      return;
    }

    b.attackTimer -= dt;
    if (b.attackTimer <= 0) {
      b.attackTimer = b.attackInterval;
      b.attackCount += 1;
      this._triggerBossAttack(b);
    }

    // Periodic bonus crate / EMP barrel during long boss battles so skilled players can swing fights!
    b.supportTimer -= dt;
    if (b.supportTimer <= 0) {
      b.supportTimer = b.pattern === 'final_overlord' ? 6.4 : 7.0;
      const side = Math.random() < 0.5 ? -0.58 : 0.58;
      if (Math.random() < 0.45) {
        this.crates.push({
          kind: 'barrel',
          x: side,
          z: b.z + 4,
          halfW: 0.17,
          hp: 5,
          maxHp: 5,
          flash: 0,
          bounce: 0,
        });
      } else {
        this.crates.push({
          kind: 'crate',
          x: side,
          z: b.z + 5,
          halfW: 0.22,
          hp: 10,
          maxHp: 10,
          reward: { kind: 'squad', amount: 7 },
          flash: 0,
          bounce: 0,
        });
      }
    }
  }

  _spawnBossBomb(b, laneX, labelOverride = null) {
    const labels = b.bombLabels || ['BOMB'];
    const seq = b.bombSeq || 0;
    b.bombSeq = seq + 1;
    const label = labelOverride || labels[seq % labels.length];
    this.bossBombs.push({
      x: laneX,
      z: b.z - 2.5,
      speed: b.pattern === 'final_overlord' ? 16.2 : 14.6,
      hp: 1,
      maxHp: 1,
      radius: 0.18,
      damage: b.pattern === 'final_overlord' ? 3 : 2,
      style: b.bombStyle || 'plasma',
      label,
      color: b.color,
      coreColor: b.coreColor,
      spin: Math.random() * Math.PI * 2,
      flash: 0,
    });
  }

  _getLaneIdx(x, lanes) {
    let bestIdx = 0;
    let minD = 99;
    for (let i = 0; i < lanes.length; i++) {
      const d = Math.abs(lanes[i] - x);
      if (d < minD) {
        minD = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  _triggerBossAttack(b) {
    const lanes = [-0.64, 0, 0.64];

    // Check which lanes already have an active laser or incoming bomb so we NEVER block all 3 lanes across overlapping waves!
    const occupied = new Set();
    for (const l of this.bossLasers) {
      occupied.add(this._getLaneIdx(l.laneX, lanes));
    }
    for (const bm of this.bossBombs) {
      if (bm.hp > 0 && bm.z > -1 && bm.z < 36) {
        occupied.add(this._getLaneIdx(bm.x, lanes));
      }
    }

    // Always reserve at least ONE guaranteed empty safe lane (0, 1, or 2)!
    const freeIndices = [0, 1, 2].filter((idx) => !occupied.has(idx));
    let safeIdx;
    if (freeIndices.length > 0) {
      // Rotate safe lane nicely among currently free lanes so combat stays dynamic yet 100% fair
      const preferred = freeIndices.filter((idx) => idx !== b.lastSafeIdx);
      const pool = preferred.length > 0 ? preferred : freeIndices;
      safeIdx = pool[b.attackCount % pool.length];
    } else {
      // Fallback if all lanes somehow had old projectiles: pick the lane with the furthest bomb and clear no extra threat there
      safeIdx = (b.attackCount + 1) % 3;
    }
    b.lastSafeIdx = safeIdx;

    // Strictly at most 2 danger lanes — NEVER touch lanes[safeIdx]!
    const dangerIndices = [0, 1, 2].filter((idx) => idx !== safeIdx);
    const dangerLanes = dangerIndices.map((idx) => lanes[idx]);

    // Put the player's current lane first in dangerLanes if it isn't the safe lane
    const playerLaneIdx = this._getLaneIdx(this.playerX, lanes);
    const primaryDanger = dangerIndices.includes(playerLaneIdx) ? lanes[playerLaneIdx] : dangerLanes[0];
    const secondaryDanger = dangerLanes.find((lx) => lx !== primaryDanger) ?? dangerLanes[0];

    if (b.taunts && b.attackCount % 2 === 1 && !b.giggles) {
      const taunt = b.taunts[b.attackCount % b.taunts.length];
      this.spawnText(b.x, b.z, 0.92, taunt, b.coreColor, 1.2);
    }

    if (b.pattern === 'laser_single') {
      this._addBossLaser(primaryDanger, 0.24, 1.05, b.color);
      sound.playBombThrow();
      this._spawnBossBomb(b, secondaryDanger);
      if (b.attackCount % 2 === 0) this._spawnBossMinions(b, b.spawnMinions, dangerLanes);
    } else if (b.pattern === 'dual_artifacts') {
      sound.playBombThrow();
      this._spawnBossBomb(b, primaryDanger);
      if (b.phase2) this._spawnBossBomb(b, secondaryDanger);
      if (b.attackCount % 2 === 0) {
        this._addBossLaser(secondaryDanger, 0.24, 1.0, b.color);
        this._spawnBossMinions(b, b.spawnMinions, dangerLanes);
      }
    } else if (b.pattern === 'swarm_sweep') {
      sound.playBombThrow();
      if (b.attackCount % 2 === 1) {
        this._spawnBossBomb(b, dangerLanes[0]);
        this._spawnBossBomb(b, dangerLanes[1]);
      } else {
        this._addBossLaser(primaryDanger, 0.24, 0.98, b.color);
        this._spawnBossBomb(b, secondaryDanger);
        this._spawnBossMinions(b, b.spawnMinions, dangerLanes);
      }
    } else if (b.pattern === 'cloudlink_bombs') {
      sound.playBombThrow();
      const labels = b.bombLabels;
      const l1 = labels[(b.attackCount * 2) % labels.length];
      const l2 = labels[(b.attackCount * 2 + 1) % labels.length];
      this._spawnBossBomb(b, dangerLanes[0], l1);
      this._spawnBossBomb(b, dangerLanes[1], l2);
      if (b.attackCount % 2 === 0) {
        this._addBossLaser(primaryDanger, 0.24, 1.12, '#38E8FF');
      }
      if (b.phase2 && b.attackCount % 2 === 1) {
        this._spawnBossMinions(b, b.spawnMinions, dangerLanes);
      }
    } else if (b.pattern === 'ice_blizzard') {
      sound.playIceBlast();
      if (b.attackCount % 2 === 1) {
        this._addBossLaser(dangerLanes[0], 0.24, 1.05, '#38E8FF');
        this._addBossLaser(dangerLanes[1], 0.24, 1.05, '#38E8FF');
        this._spawnBossBomb(b, primaryDanger);
      } else {
        this._addBossLaser(primaryDanger, 0.24, 1.0, '#67E8F9');
        this._spawnBossBomb(b, secondaryDanger);
        this._spawnBossMinions(b, b.spawnMinions, dangerLanes);
      }
    } else if (b.pattern === 'alert_storm') {
      sound.playBombThrow();
      if (b.attackCount % 2 === 1) {
        this._addBossLaser(dangerLanes[0], 0.24, 1.0, '#EF4444');
        this._addBossLaser(dangerLanes[1], 0.24, 1.0, '#EF4444');
      } else {
        this._addBossLaser(primaryDanger, 0.24, 0.98, '#EF4444');
        this._spawnBossBomb(b, secondaryDanger);
        this._spawnBossMinions(b, b.spawnMinions, dangerLanes);
      }
    } else {
      // FINALE: ChatGPT Overlord — intense 2-lane pressure, ALWAYS leaving 1 clean empty escape lane!
      sound.playBombThrow();
      this._addBossLaser(dangerLanes[0], 0.24, b.phase2 ? 0.95 : 1.05, '#10A37F');
      this._addBossLaser(dangerLanes[1], 0.24, b.phase2 ? 0.95 : 1.05, '#10A37F');
      this._spawnBossBomb(b, primaryDanger);
      if (b.phase2 || b.attackCount % 2 === 0) {
        this._spawnBossBomb(b, secondaryDanger);
      }
      if (b.attackCount % 2 === 0) {
        this._spawnBossMinions(b, b.phase2 ? b.spawnMinions + 1 : b.spawnMinions, dangerLanes);
      }
    }
  }

  _addBossLaser(laneX, halfW, telegraphDur, color = '#FF2EC4') {
    const extraWarn = this.heroMods.laserTelegraphBonus || 0;
    const dur = telegraphDur + extraWarn;
    this.bossLasers.push({
      laneX,
      halfW,
      color,
      state: 'telegraph',
      timer: dur,
      duration: dur,
      fireDuration: 0.55,
      hitCooldown: 0,
    });
  }

  _updateBossBombs(dt) {
    const footW = this.getSquadFootprintHalfW();
    for (const bm of this.bossBombs) {
      if (bm.hp <= 0) continue;
      bm.z -= bm.speed * dt;
      bm.spin += dt * 5.2;
      bm.flash = Math.max(0, bm.flash - dt * 8);

      if (bm.z <= 1.6 && bm.z >= -1.6) {
        const hitHalfW = Math.min(0.2, footW * 0.5) + bm.radius;
        if (Math.abs(bm.x - this.playerX) <= hitHalfW) {
          bm.hp = 0;
          if (this.vipTimer > 0 && (this.vipKind === 'car' || this.vipKind === 'bike' || this.vipKind === 'mentor_badge' || this.vipKind === 'shield')) {
            this.spawnShockwave(bm.x, 1.0, '#FDE047', 0.55);
            this.spawnText(bm.x, 1.2, 0.55, this.vipKind === 'mentor_badge' ? '🏅 НАСТАВНИК!' : '🛡️ ЩИТ!', '#FDE047', 1.15);
          } else {
            this._modifySquad(-bm.damage);
            this.addShake(8.5);
            sound.playExplosion(false);
            this.spawnShockwave(bm.x, 0.8, bm.color, 0.55);
            this.spawnParticles(bm.x, 0.8, 0.25, bm.color, 16, 1.2);
            this.spawnText(bm.x, 1.0, 0.52, `-${bm.damage} ${bm.label}`, '#FF2EC4', 1.15);
          }
        }
      }
    }
    this.bossBombs = this.bossBombs.filter((bm) => bm.hp > 0 && bm.z > -4);
  }

  _updateSnow(dt) {
    for (const sf of this.snowflakes) {
      sf.y += sf.vy * dt;
      sf.x += (sf.vx + Math.sin(this.time * 2 + sf.phase) * 0.03) * dt;
      if (sf.y > 1.02) {
        sf.y = -0.02;
        sf.x = Math.random();
      }
      if (sf.x < 0) sf.x += 1;
      if (sf.x > 1) sf.x -= 1;
    }
  }

  _spawnBossMinions(b, count, allowedLanes = [-0.64, 0.64]) {
    const def = ENEMY_TYPES.swarm;
    const diffMult = 1 + (this.sector.difficulty - 1) * 0.22;
    const laneList = allowedLanes && allowedLanes.length > 0 ? allowedLanes : [-0.64, 0.64];
    for (let i = 0; i < count; i++) {
      const baseLane = laneList[i % laneList.length];
      const jitter = (Math.random() - 0.5) * 0.22;
      const x = Math.max(-0.85, Math.min(0.85, baseLane + jitter));
      const hp = def.hp * diffMult * 1.2;
      this.enemies.push({
        type: 'swarm',
        x,
        z: b.z - 2.5 + Math.random() * 2,
        hp,
        maxHp: hp,
        speed: def.speed * 0.9,
        radius: def.radius,
        damage: 1,
        credits: 2,
        color: b.color,
        accent: b.coreColor,
        size: 0.85,
        flash: 0,
        wobble: Math.random() * Math.PI * 2,
      });
    }
  }

  _updateBossLasers(dt) {
    const footW = this.getSquadFootprintHalfW();
    for (const l of this.bossLasers) {
      l.timer -= dt;
      if (l.state === 'telegraph' && l.timer <= 0) {
        l.state = 'firing';
        l.timer = l.fireDuration;
        sound.playExplosion(false);
        this.addShake(5.5);
      } else if (l.state === 'firing') {
        l.hitCooldown -= dt;
        if (l.hitCooldown <= 0 && Math.abs(this.playerX - l.laneX) <= l.halfW + Math.min(0.14, footW * 0.35)) {
          l.hitCooldown = 0.3;
          const loss = Math.max(1, Math.min(3, Math.ceil(this.squadCount * 0.08)));
          this._modifySquad(-loss);
          this.addShake(8);
          this.spawnParticles(this.playerX, 0.5, 0.25, '#FF2E63', 12, 1.1);
          this.spawnText(this.playerX, 1.0, 0.5, `-${loss} ЛАЗЕР`, '#FF2E63', 1.2);
        }
      }
    }
    this.bossLasers = this.bossLasers.filter((l) => !(l.state === 'firing' && l.timer <= 0));
  }

  _updateParticles(dt) {
    for (const p of this.particles) {
      p.age += dt;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.y = Math.max(0, p.y + p.vy * dt);
      p.vy -= 2.8 * dt;
    }
    this.particles = this.particles.filter((p) => p.age < p.life);
  }

  _updateShockwaves(dt) {
    for (const s of this.shockwaves) {
      s.age += dt;
      s.radius = s.maxRadius * (s.age / s.life);
    }
    this.shockwaves = this.shockwaves.filter((s) => s.age < s.life);
  }

  _updateFloatingTexts(dt) {
    for (const ft of this.floatingTexts) {
      ft.age += dt;
      ft.y += dt * 0.55;
    }
    this.floatingTexts = this.floatingTexts.filter((ft) => ft.age < ft.life);
  }

  _updateLightning(dt) {
    for (const a of this.lightningArcs) a.age += dt;
    this.lightningArcs = this.lightningArcs.filter((a) => a.age < a.life);
  }

  _triggerFinish() {
    const victory = this.phase === 'victory';
    const bonusBase = victory
      ? Math.round(this.sector.rewardBase * this.squadStats.scalingMult)
      : Math.round(this.sector.rewardBase * 0.28 * this.progress);
    const totalCredits = this.creditsEarned + bonusBase;

    let stars = 0;
    if (victory) {
      stars = this.squadCount >= 18 ? 3 : this.squadCount >= 8 ? 2 : 1;
    }

    if (this.onFinish) {
      this.onFinish({
        victory,
        sector: this.sector,
        stars,
        creditsEarned: totalCredits,
        enemiesKilled: this.enemiesKilled,
        squadSurvived: this.squadCount,
        maxArmy: this.maxSquadReached,
        gatesFlipped: this.gatesFlipped,
        vipCaptured: this.vipCaptured,
      });
    }
  }

  _emitHud() {
    if (!this.onStateChange) return;
    this.onStateChange({
      phase: this.phase,
      paused: this.paused,
      squadCount: this.squadCount,
      shield: this.shield,
      weapon: this.weapon,
      weaponLevel: this.weaponLevel,
      progress: this.progress,
      credits: this.creditsEarned,
      vipTimer: this.vipTimer,
      vipMaxTimer: this.vipMaxTimer,
      vip: this.heroVip,
      toastTimer: this.toastTimer,
      boss: this.boss ? { name: this.boss.name, hp: this.boss.hp, maxHp: this.boss.maxHp } : null,
    });
  }
}
