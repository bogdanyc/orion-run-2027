import { THEME } from '../config/theme.js';
import { WEAPONS } from '../config/weapons.js';
import { getSprite } from '../assets/sprites.js';
import { Z_MAX } from '../engine/projection.js';

export class OrionRenderer {
  constructor(canvas, projection) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.proj = projection;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);

    this.stars = Array.from({ length: 84 }, () => ({
      x: Math.random(),
      y: Math.random() * 0.28,
      r: 0.6 + Math.random() * 1.4,
      phase: Math.random() * Math.PI * 2,
      speed: 0.8 + Math.random() * 1.8,
    }));
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(300, Math.floor(rect.width));
    const h = Math.max(400, Math.floor(rect.height));
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.floor(w * this.dpr);
    this.canvas.height = Math.floor(h * this.dpr);
    this.proj.resize(w, h);
  }

  render(game, nowSec) {
    const ctx = this.ctx;
    const w = this.proj.width;
    const h = this.proj.height;

    this.proj.setCameraX(game.playerX);

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    if (game.shake > 0.1) {
      const sx = (Math.random() - 0.5) * game.shake * 1.15;
      const sy = (Math.random() - 0.5) * game.shake * 0.85;
      ctx.translate(sx, sy);
    }

    this._drawCosmicSky(ctx, w, h, game.sector, nowSec);
    this._drawRoad(ctx, w, h, game, nowSec);
    this._drawBossLaserZones(ctx, game, nowSec);

    const renderables = [];

    const theme = game.sector.levelTheme || 'gateway';

    // Subtle low roadside neon beacons strictly OUTSIDE highway rails (no side text labels)
    for (const r of game.racks) {
      if (r.z > 0 && r.z <= Z_MAX) {
        renderables.push({ z: r.z, fn: () => this._drawRoadsideBeacons(ctx, r, theme) });
      }
    }

    // Shockwaves on road
    for (const s of game.shockwaves) {
      renderables.push({ z: s.z + 0.1, fn: () => this._drawShockwave(ctx, s) });
    }

    // Gates
    for (const g of game.gates) {
      renderables.push({ z: g.z, fn: () => this._drawGate(ctx, g, nowSec, theme) });
    }

    // 3D Crates, EMP Barrels / Nastoykas, and VIP Road Rewards!
    for (const c of game.crates) {
      renderables.push({ z: c.z, fn: () => this._drawCrateBarrelOrFerrari(ctx, c, nowSec, theme) });
    }

    // 3D Enemies
    for (const e of game.enemies) {
      renderables.push({ z: e.z, fn: () => this._drawEnemy3D(ctx, e, nowSec, theme) });
    }

    // Shootable & dodgeable Boss Bombs / Thrown Artifacts!
    for (const bm of game.bossBombs) {
      renderables.push({ z: bm.z, fn: () => this._drawBossBomb(ctx, bm, nowSec) });
    }

    // 3D Sector Boss (custom per sector!)
    if (game.boss && game.boss.hp > 0 && game.phase === 'boss') {
      renderables.push({ z: game.boss.z, fn: () => this._drawBoss3D(ctx, game.boss, nowSec) });
    }

    // Bullets (normal energy bolts or Katya Z's crystal snowflakes!)
    for (const b of game.bullets) {
      renderables.push({ z: b.z, fn: () => this._drawBullet(ctx, b, nowSec) });
    }

    // Active Driven 3D Red Car (Igor), Neon Sportbike (Vasilisa), or Companion Brad Pitt (Natasha)!
    const hasCar = game.vipTimer > 0 && (game.vipKind === 'car' || game.vipKind === 'bike') && game.squadCount > 0;
    const hasBrad = game.vipTimer > 0 && game.vipKind === 'brad' && game.squadCount > 0;
    if (hasCar) {
      renderables.push({
        z: 2.4,
        fn: () => this._drawActiveFerrari3D(ctx, game.playerX, 2.4, game.vipTimer, game.vipMaxTimer, nowSec, game.vipKind),
      });
    }
    if (hasBrad) {
      const bradX = Math.max(-0.88, Math.min(0.88, game.playerX + (game.playerX > 0.45 ? -0.28 : 0.28)));
      renderables.push({
        z: 1.4,
        fn: () => this._drawActiveBrad3D(ctx, bradX, 1.4, game.vipTimer, game.vipMaxTimer, game.muzzleFlash, nowSec),
      });
    }

    // Squad soldiers (Chosen 3D Hero sprinting dead-straight down the road, OR whole team riding one wide horizontal snowboard!)
    const offsets = game.getSquadVisualOffsets();
    const weapon = game.weapon;
    const backKey = (game.hero && game.hero.backSprite) || 'hero_dima_back';
    const startIdx = hasCar ? 1 : 0;
    const onBoard = game.vipTimer > 0 && game.vipKind === 'snowboard' && game.squadCount > 0;
    const steerLean = Math.max(-1, Math.min(1, (game.targetX - game.playerX) * 2.5));

    if (onBoard) {
      // Wide horizontal twin-tip neon snowboard underneath the whole crowd (heel-edge carve!)
      renderables.push({
        z: 0.45,
        fn: () => this._drawTeamSnowboardDeck3D(ctx, game, offsets, steerLean, nowSec),
      });
      // Crisp glowing heel-edge snow-carve lip right in front of boots so board is ALWAYS unmistakably visible!
      renderables.push({
        z: -0.45,
        fn: () => this._drawTeamSnowboardEdge3D(ctx, game, offsets, steerLean, nowSec),
      });
    }

    for (let i = startIdx; i < offsets.length; i++) {
      const off = offsets[i];
      const wx = Math.max(-0.92, Math.min(0.92, game.playerX + off.dx));
      const wz = off.dz - (hasCar ? 1.6 : 0);
      renderables.push({
        z: wz,
        fn: () => this._drawWarrior3D(ctx, wx, wz, i, weapon, backKey, game.muzzleFlash, nowSec, onBoard, steerLean),
      });
    }

    renderables.sort((a, b) => b.z - a.z);
    for (const item of renderables) item.fn();

    // Valeria's floating "НАСТАВНИК" shield badge overhead & Katya's active 3D energy shield dome!
    if (game.vipTimer > 0 && game.squadCount > 0) {
      if (game.vipKind === 'mentor_badge') {
        this._drawActiveMentorOverhead(ctx, game.playerX, game.vipTimer, game.vipMaxTimer, nowSec);
      } else if (game.vipKind === 'shield') {
        this._drawActiveShieldDome(ctx, game.playerX, game.vipTimer, game.vipMaxTimer, nowSec);
      }
    }

    this._drawBossLaserBeams(ctx, game, nowSec);
    this._drawLightningArcs(ctx, game);
    this._drawParticles(ctx, game);
    if (game.snowflakes && game.snowflakes.length > 0) {
      this._drawSnowfall(ctx, w, h, game.snowflakes);
    }

    if (game.squadCount > 0) {
      this._drawSquadBadge(ctx, game, nowSec);
    }

    this._drawFloatingTexts(ctx, game);

    if (game.banner) {
      this._drawCompactToast(ctx, w, game.banner);
    }

    ctx.restore();
  }

  _drawCosmicSky(ctx, w, h, sector, nowSec) {
    const isBufet = sector && sector.levelTheme === 'alkobufet';
    const horizonY = this.proj.horizonY;
    const hr = Math.max(0.12, Math.min(0.4, horizonY / Math.max(1, h)));
    const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
    if (isBufet) {
      skyGrad.addColorStop(0, '#120308');
      skyGrad.addColorStop(Math.max(0.05, hr - 0.065), '#2C0A12');
      skyGrad.addColorStop(hr, '#6A1C16');
      skyGrad.addColorStop(Math.min(0.95, hr + 0.065), '#28090F');
      skyGrad.addColorStop(1, '#0F0307');
    } else {
      skyGrad.addColorStop(0, '#020108');
      skyGrad.addColorStop(Math.max(0.05, hr - 0.065), '#110428');
      skyGrad.addColorStop(hr, '#370B68');
      skyGrad.addColorStop(Math.min(0.95, hr + 0.065), '#140429');
      skyGrad.addColorStop(1, '#04010C');
    }
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, h);

    const nebL = ctx.createRadialGradient(w * 0.22, horizonY * 0.65, 10, w * 0.22, horizonY * 0.65, w * 0.42);
    nebL.addColorStop(0, isBufet ? 'rgba(245, 158, 11, 0.32)' : 'rgba(147, 51, 234, 0.28)');
    nebL.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = nebL;
    ctx.fillRect(0, 0, w, horizonY + 40);

    const nebR = ctx.createRadialGradient(w * 0.78, horizonY * 0.6, 10, w * 0.78, horizonY * 0.6, w * 0.38);
    nebR.addColorStop(0, isBufet ? 'rgba(239, 68, 68, 0.28)' : 'rgba(255, 46, 196, 0.24)');
    nebR.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = nebR;
    ctx.fillRect(0, 0, w, horizonY + 40);

    for (const s of this.stars) {
      const tw = 0.35 + 0.65 * Math.sin(nowSec * s.speed + s.phase);
      ctx.fillStyle = isBufet ? `rgba(253, 224, 71, ${tw * 0.78})` : `rgba(248, 250, 252, ${tw * 0.85})`;
      ctx.beginPath();
      ctx.arc(s.x * w, (s.y / 0.28) * horizonY * 0.96, isBufet ? s.r * 1.25 : s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Orion Constellation (or warm glowing tavern chandelier festoon lights in Alkobufet!)
    if (isBufet) {
      ctx.save();
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.32)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, horizonY * 0.22);
      ctx.quadraticCurveTo(w * 0.25, horizonY * 0.56, w * 0.5, horizonY * 0.26);
      ctx.quadraticCurveTo(w * 0.75, horizonY * 0.56, w, horizonY * 0.22);
      ctx.stroke();
      for (let i = 1; i <= 11; i++) {
        const t = i / 12;
        const bx = w * t;
        const arch = Math.sin(t * Math.PI * 2);
        const by = horizonY * (0.24 + Math.abs(arch) * 0.24);
        const glow = 0.65 + 0.35 * Math.sin(nowSec * 3.5 + i);
        ctx.fillStyle = i % 3 === 0 ? `rgba(255, 110, 150, ${glow})` : `rgba(253, 224, 71, ${glow})`;
        ctx.shadowColor = '#F59E0B';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(bx, by, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else {
      const orionScaleY = (horizonY * 0.86) / (0.24 * Math.max(1, h));
      ctx.save();
      ctx.strokeStyle = 'rgba(232, 121, 249, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const [a, b] of THEME.orionEdges) {
        const sa = THEME.orionStars[a];
        const sb = THEME.orionStars[b];
        ctx.moveTo(sa.x * w, sa.y * h * orionScaleY);
        ctx.lineTo(sb.x * w, sb.y * h * orionScaleY);
      }
      ctx.stroke();

      for (let i = 0; i < THEME.orionStars.length; i++) {
        const st = THEME.orionStars[i];
        ctx.fillStyle = st.color;
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.arc(st.x * w, st.y * h * orionScaleY, st.r * 0.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Infinite Perspective Floor Grid across entire screen width (warm retro tiles in Alkobufet!)
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, horizonY, w, h - horizonY);
    ctx.clip();

    const vpX = this.proj.centerX - this.proj.camOffsetX * 32;
    const cols = 16;
    ctx.strokeStyle = isBufet ? 'rgba(245, 158, 11, 0.26)' : 'rgba(217, 70, 239, 0.32)';
    ctx.lineWidth = 1.05;
    for (let i = -cols; i <= cols; i++) {
      ctx.beginPath();
      ctx.moveTo(vpX + i * (w * 0.015), horizonY);
      ctx.lineTo(vpX + i * (w * 0.115), h);
      ctx.stroke();
    }

    const spacing = 7;
    const gridOff = (nowSec * 18) % spacing;
    for (let z = Z_MAX - gridOff; z >= -2; z -= spacing) {
      const p = this.proj.project(0, z);
      const alpha = Math.max(0.08, Math.min(0.42, (1 - z / Z_MAX) * 0.44));
      ctx.strokeStyle = isBufet ? `rgba(239, 68, 68, ${alpha})` : `rgba(255, 46, 196, ${alpha})`;
      ctx.lineWidth = Math.max(0.8, p.scale * 1.35);
      ctx.beginPath();
      ctx.moveTo(0, p.y);
      ctx.lineTo(w, p.y);
      ctx.stroke();
    }
    ctx.restore();

    // Horizon Lens Flare
    ctx.save();
    const flare = ctx.createLinearGradient(0, horizonY - 22, 0, horizonY + 22);
    flare.addColorStop(0, isBufet ? 'rgba(245, 158, 11, 0)' : 'rgba(217, 70, 239, 0)');
    flare.addColorStop(0.5, isBufet ? 'rgba(245, 158, 11, 0.72)' : 'rgba(255, 46, 196, 0.72)');
    flare.addColorStop(1, isBufet ? 'rgba(185, 28, 28, 0)' : 'rgba(147, 51, 234, 0)');
    ctx.fillStyle = flare;
    ctx.fillRect(0, horizonY - 22, w, 44);

    ctx.strokeStyle = isBufet ? '#FEF3C7' : '#FAE8FF';
    ctx.shadowColor = isBufet ? '#F59E0B' : '#FF2EC4';
    ctx.shadowBlur = 18;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, horizonY);
    ctx.lineTo(w, horizonY);
    ctx.stroke();
    ctx.restore();
  }

  _drawRoad(ctx, w, h, game) {
    const isBufet = game.sector && game.sector.levelTheme === 'alkobufet';
    const pFL = this.proj.project(-1.06, Z_MAX);
    const pFR = this.proj.project(1.06, Z_MAX);
    const pNL = this.proj.project(-1.06, -6);
    const pNR = this.proj.project(1.06, -6);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pFL.x, pFL.y);
    ctx.lineTo(pFR.x, pFR.y);
    ctx.lineTo(pNR.x, pNR.y);
    ctx.lineTo(pNL.x, pNL.y);
    ctx.closePath();

    const roadGrad = ctx.createLinearGradient(0, pFL.y, 0, h);
    if (isBufet) {
      // Vintage Soviet Crimson-Burgundy Ornamental Carpet Runner!
      roadGrad.addColorStop(0, '#5A111D');
      roadGrad.addColorStop(0.32, '#3C0A14');
      roadGrad.addColorStop(1, '#21050B');
    } else {
      roadGrad.addColorStop(0, '#220944');
      roadGrad.addColorStop(0.28, '#120624');
      roadGrad.addColorStop(1, '#080314');
    }
    ctx.fillStyle = roadGrad;
    ctx.fill();

    ctx.clip();

    if (isBufet) {
      // Ornate gold border stripes along the vintage Soviet carpet runner!
      const carpetSheen = ctx.createLinearGradient(pNL.x, 0, pNR.x, 0);
      carpetSheen.addColorStop(0, 'rgba(245, 158, 11, 0.34)');
      carpetSheen.addColorStop(0.12, 'rgba(239, 68, 68, 0.16)');
      carpetSheen.addColorStop(0.5, 'rgba(253, 224, 71, 0.12)');
      carpetSheen.addColorStop(0.88, 'rgba(239, 68, 68, 0.16)');
      carpetSheen.addColorStop(1, 'rgba(245, 158, 11, 0.34)');
      ctx.fillStyle = carpetSheen;
      ctx.fillRect(pNL.x, pFL.y, pNR.x - pNL.x, h - pFL.y);

      for (const borderX of [-0.86, 0.86]) {
        const bf = this.proj.project(borderX, Z_MAX);
        const bn = this.proj.project(borderX, -6);
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(bf.x, bf.y);
        ctx.lineTo(bn.x, bn.y);
        ctx.stroke();
      }

      // Scrolling ornamental Soviet carpet diamond medallions down the runner!
      const spacing = 7.2;
      const offset = game.roadScroll % spacing;
      for (let z = Z_MAX - offset; z >= -4; z -= spacing) {
        const a = this.proj.project(-1.05, z);
        const b = this.proj.project(1.05, z);
        const alpha = Math.max(0.08, Math.min(0.45, (1 - z / Z_MAX) * 0.48));
        ctx.strokeStyle = `rgba(251, 191, 36, ${alpha * 0.75})`;
        ctx.lineWidth = Math.max(0.9, a.scale * 1.5);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();

        // Woven diamond motif in center of carpet
        const top = this.proj.project(0, z + 3.2);
        const bot = this.proj.project(0, z + 0.4);
        const left = this.proj.project(-0.34, z + 1.8);
        const right = this.proj.project(0.34, z + 1.8);
        ctx.strokeStyle = `rgba(253, 224, 71, ${alpha * 0.9})`;
        ctx.fillStyle = `rgba(185, 28, 28, ${alpha * 0.32})`;
        ctx.lineWidth = Math.max(1, top.scale * 2.0);
        ctx.beginPath();
        ctx.moveTo(top.x, top.y);
        ctx.lineTo(right.x, right.y);
        ctx.lineTo(bot.x, bot.y);
        ctx.lineTo(left.x, left.y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    } else {
      // Glossy pink/cyan reflective floor sheen
      const reflL = ctx.createLinearGradient(pNL.x, 0, pNR.x, 0);
      reflL.addColorStop(0, 'rgba(255, 46, 196, 0.28)');
      reflL.addColorStop(0.22, 'rgba(217, 70, 239, 0.14)');
      reflL.addColorStop(0.5, 'rgba(56, 232, 255, 0.17)');
      reflL.addColorStop(0.78, 'rgba(217, 70, 239, 0.14)');
      reflL.addColorStop(1, 'rgba(255, 46, 196, 0.28)');
      ctx.fillStyle = reflL;
      ctx.fillRect(pNL.x, pFL.y, pNR.x - pNL.x, h - pFL.y);

      const spacing = 6.5;
      const offset = game.roadScroll % spacing;
      for (let z = Z_MAX - offset; z >= -4; z -= spacing) {
        const a = this.proj.project(-1.05, z);
        const b = this.proj.project(1.05, z);
        const alpha = Math.max(0.08, Math.min(0.42, (1 - z / Z_MAX) * 0.46));
        ctx.strokeStyle = `rgba(232, 121, 249, ${alpha})`;
        ctx.lineWidth = Math.max(0.8, a.scale * 1.4);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();

        const d1 = this.proj.project(0, z + 2.8);
        const d2 = this.proj.project(0, z + 0.4);
        ctx.strokeStyle = `rgba(56, 232, 255, ${alpha * 1.1})`;
        ctx.lineWidth = Math.max(1.2, d1.scale * 2.8);
        ctx.beginPath();
        ctx.moveTo(d1.x, d1.y);
        ctx.lineTo(d2.x, d2.y);
        ctx.stroke();
      }
    }
    ctx.restore();

    const drawRail = (side) => {
      const f = this.proj.project(side * 1.06, Z_MAX);
      const n = this.proj.project(side * 1.06, -6);
      ctx.save();
      ctx.strokeStyle = isBufet ? '#F59E0B' : '#FF2EC4';
      ctx.shadowColor = isBufet ? '#EF4444' : '#FF2EC4';
      ctx.shadowBlur = 14;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(f.x, f.y);
      ctx.lineTo(n.x, n.y);
      ctx.stroke();
      ctx.strokeStyle = isBufet ? '#FEF3C7' : '#FFF5FB';
      ctx.shadowBlur = 0;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(f.x, f.y);
      ctx.lineTo(n.x, n.y);
      ctx.stroke();
      ctx.restore();
    };
    drawRail(-1);
    drawRail(1);
  }

  _drawRoadsideBeacons(ctx, rack, theme = 'gateway') {
    const isBufet = theme === 'alkobufet';
    const alpha = Math.min(0.85, Math.max(0.08, (1 - rack.z / Z_MAX) * 0.95));
    if (alpha <= 0.05) return;
    const isAlt = Math.floor(rack.seed) % 2 === 0;
    const col = isBufet ? (isAlt ? '#F59E0B' : '#EF4444') : (isAlt ? '#FF2EC4' : '#38E8FF');

    for (const side of [-1, 1]) {
      const base = this.proj.project(side * 1.24, rack.z, 0);
      const top = this.proj.project(side * 1.24, rack.z, 0.24);
      const s = base.scale;
      const pw = Math.max(2, 6 * s);
      const ph = Math.max(4, base.y - top.y);
      if (ph < 3) continue;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = isBufet ? '#2A0B0E' : '#180B33';
      ctx.fillRect(base.x - pw * 0.5, top.y, pw, ph);
      ctx.fillStyle = col;
      ctx.shadowColor = col;
      ctx.shadowBlur = 10 * s;
      ctx.fillRect(base.x - pw * 0.35, top.y, pw * 0.7, Math.max(2, ph * 0.36));
      ctx.restore();
    }
  }

  _drawGate(ctx, g, nowSec, theme = 'gateway') {
    const gateY = this.proj.isPortrait ? 0.86 : 0.72;
    const leftP = this.proj.project(g.x - g.halfW + 0.03, g.z, 0);
    const rightP = this.proj.project(g.x + g.halfW - 0.03, g.z, 0);
    const topL = this.proj.project(g.x - g.halfW + 0.03, g.z, gateY);
    const topR = this.proj.project(g.x + g.halfW - 0.03, g.z, gateY);
    const s = leftP.scale;
    const u = s * this.proj.entityBoost;
    const gw = rightP.x - leftP.x;
    const gh = leftP.y - topL.y;
    if (gw < 10) return;

    const isPositive =
      (g.kind === 'add' && g.value >= 0) ||
      (g.kind === 'mul' && g.lockedHits <= 0) ||
      g.kind === 'fireRate' ||
      g.kind === 'damage' ||
      g.kind === 'shield';

    let mainColor = isPositive ? '#38E8FF' : '#FF2EC4';
    let rimColor = isPositive ? '#A5F3FC' : '#F9A8D4';
    let bgFill = isPositive ? 'rgba(56, 232, 255, 0.24)' : 'rgba(255, 46, 196, 0.28)';
    if (g.kind === 'fireRate') {
      mainColor = '#C026D3';
      rimColor = '#F0ABFC';
      bgFill = 'rgba(192, 38, 211, 0.28)';
    } else if (g.kind === 'damage') {
      mainColor = '#8B5CF6';
      rimColor = '#DDD6FE';
      bgFill = 'rgba(139, 92, 246, 0.3)';
    } else if (g.kind === 'shield') {
      mainColor = '#2DD4BF';
      rimColor = '#99F6E4';
      bgFill = 'rgba(45, 212, 191, 0.26)';
    }

    ctx.save();
    const rad = Math.max(4, 10 * s);
    this._roundRect(ctx, topL.x, topL.y, gw, gh, rad);
    ctx.fillStyle = g.flipFlash > 0 ? 'rgba(255,255,255,0.88)' : g.flash > 0.2 ? 'rgba(255,255,255,0.45)' : bgFill;
    ctx.fill();

    const headerH = Math.max(6, gh * 0.25);
    ctx.fillStyle = mainColor;
    this._roundRect(ctx, topL.x, topL.y, gw, headerH, rad);
    ctx.fill();

    // Holographic scanlines
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    for (let k = 0; k < 5; k++) {
      const sy = topL.y + (((nowSec * 36 + k * 12) % 60) / 60) * gh;
      ctx.fillRect(topL.x + 2 * s, sy, gw - 4 * s, Math.max(1, gh * 0.035));
    }

    ctx.strokeStyle = g.flash > 0.2 ? '#FFFFFF' : rimColor;
    ctx.shadowColor = mainColor;
    ctx.shadowBlur = 12 * s;
    ctx.lineWidth = Math.max(1.6, 2.8 * s);
    this._roundRect(ctx, topL.x, topL.y, gw, gh, rad);
    ctx.stroke();
    ctx.shadowBlur = 0;

    const pillarW = Math.max(3.5, 9 * s);
    ctx.fillStyle = '#14092C';
    ctx.fillRect(topL.x - pillarW * 0.5, topL.y, pillarW, gh + 3 * s);
    ctx.fillRect(topR.x - pillarW * 0.5, topR.y, pillarW, gh + 3 * s);
    ctx.fillStyle = rimColor;
    ctx.fillRect(topL.x - pillarW * 0.2, topL.y + 2 * s, pillarW * 0.4, gh - 2 * s);
    ctx.fillRect(topR.x - pillarW * 0.2, topR.y + 2 * s, pillarW * 0.4, gh - 2 * s);

    if (g.kind === 'mul' && g.lockedHits > 0) {
      const pct = 1 - g.lockedHits / Math.max(1, g.maxLockedHits);
      ctx.fillStyle = 'rgba(15,23,42,0.78)';
      ctx.fillRect(topL.x + 6 * s, leftP.y - 9 * s, gw - 12 * s, 5 * s);
      ctx.fillStyle = '#38E8FF';
      ctx.fillRect(topL.x + 6 * s, leftP.y - 9 * s, (gw - 12 * s) * pct, 5 * s);
    } else if (g.kind !== 'mul') {
      const stepCost = g.hitStep + (g.value > 0 ? Math.floor(g.value * 0.65) : 0);
      const pct = Math.min(1, g.hitProgress / Math.max(1, stepCost));
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.fillRect(topL.x + 5 * s, leftP.y - 5 * s, (gw - 10 * s) * pct, Math.max(2, 3.2 * s));
    }

    const isBufet = theme === 'alkobufet';
    const cx = (topL.x + topR.x) * 0.5;
    let bigText = '';
    let headText = '';
    if (g.kind === 'add') {
      bigText = g.value >= 0 ? `+${g.value}` : `${g.value}`;
      headText = g.chargeLabel || (g.value >= 0 ? (isBufet ? 'НАСТОЙКИ' : 'НОДЫ') : 'СТРЕЛЯЙ!');
    } else if (g.kind === 'mul') {
      bigText = `×${g.value}`;
      headText = g.lockedHits > 0 ? `🔒 ${Math.ceil(g.lockedHits)}` : isBufet ? '6 ШОТОВ' : 'СКЕЙЛ';
    } else if (g.kind === 'fireRate') {
      bigText = `+${g.value}%`;
      headText = isBufet ? 'ХРЕНОВУХА' : 'ТЕМП';
    } else if (g.kind === 'damage') {
      bigText = `+${g.value}%`;
      headText = isBufet ? 'ШАШЛЫК' : 'УРОН';
    } else if (g.kind === 'shield') {
      bigText = `+${g.value}`;
      headText = isBufet ? 'ЗАКУСКА' : 'ЩИТ';
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (s > 0.22) {
      const headFont = Math.max(10, Math.min(Math.round(headerH * 0.74), Math.round(13.5 * u)));
      ctx.font = `800 ${headFont}px "Rubik", system-ui, sans-serif`;
      ctx.fillStyle = '#070312';
      ctx.fillText(headText, cx, topL.y + headerH * 0.52);
    }

    const bigFont = Math.max(15, Math.min(Math.round(gw * 0.44), Math.round(38 * u)));
    ctx.font = `900 ${bigFont}px "Rubik", system-ui, sans-serif`;
    ctx.lineWidth = Math.max(2.6, 4.8 * u);
    ctx.strokeStyle = 'rgba(5, 2, 16, 0.92)';
    ctx.strokeText(bigText, cx, topL.y + headerH + (gh - headerH) * 0.48);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(bigText, cx, topL.y + headerH + (gh - headerH) * 0.48);

    ctx.restore();
  }

  _drawCrateBarrelOrFerrari(ctx, c, nowSec, theme = 'gateway') {
    if (c.kind === 'vip' || c.kind === 'ferrari') {
      this._drawVipCrate3D(ctx, c, nowSec);
      return;
    }

    const isBufet = theme === 'alkobufet';
    const base = this.proj.project(c.x, c.z, 0);
    const s = base.scale;
    const u = s * this.proj.entityBoost;
    const roadW = this.proj.roadWidthAt(c.z);
    const cx = base.x;
    const cy = base.y;
    const bounce = c.bounce * 7 * u;

    ctx.save();
    // Contact shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.56)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 2 * u, Math.min((c.kind === 'barrel' ? 42 : 60) * u, roadW * 0.26), Math.max(4, 13 * u), 0, 0, Math.PI * 2);
    ctx.fill();

    if (c.kind === 'barrel') {
      const barrelImg = getSprite(isBufet ? 'barrel_bufet_nastoyka' : 'barrel_emp');
      const drawH = Math.max(26, Math.min((isBufet ? 116 : 108) * u, roadW * 0.48));
      const drawW = barrelImg ? drawH * (barrelImg.naturalWidth / barrelImg.naturalHeight) : drawH * 0.65;
      if (barrelImg) {
        if (c.flash > 0.25) ctx.filter = 'brightness(1.75)';
        ctx.drawImage(barrelImg, cx - drawW * 0.5, cy - drawH - bounce + 4 * u, drawW, drawH);
        ctx.filter = 'none';
      }

      // Crisp HP badge centered on barrel
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 ${Math.max(13, Math.round(24 * u))}px "Rubik", system-ui, sans-serif`;
      ctx.lineWidth = Math.max(2.8, 4.2 * u);
      ctx.strokeStyle = 'rgba(4, 2, 12, 0.94)';
      ctx.strokeText(`${Math.ceil(c.hp)}`, cx, cy - drawH * 0.46 - bounce);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(`${Math.ceil(c.hp)}`, cx, cy - drawH * 0.46 - bounce);

      if (s > 0.24) {
        const tagFont = Math.max(10, Math.round(13 * u));
        ctx.font = `800 ${tagFont}px "Rubik", system-ui, sans-serif`;
        ctx.strokeStyle = 'rgba(4, 2, 12, 0.9)';
        ctx.lineWidth = 3;
        const barrelTag = isBufet ? '🥃 НАСТОЙКА' : '⚡ EMP';
        ctx.strokeText(barrelTag, cx, cy - drawH - 11 * u - bounce);
        ctx.fillStyle = isBufet ? '#FDE047' : '#38E8FF';
        ctx.fillText(barrelTag, cx, cy - drawH - 11 * u - bounce);
      }
      ctx.restore();
      return;
    }

    // 3D Titanium Cyber Loot Crate (or Sizzling Shashlik & Sprat Tray in Alkobufet!)
    const isWeapon = c.reward.kind === 'weapon';
    const wDef = isWeapon ? WEAPONS[c.reward.weapon] : null;
    const accent = isBufet ? '#F59E0B' : isWeapon ? wDef.color : '#38E8FF';

    const crateImg = getSprite(isBufet ? 'crate_bufet_shashlik' : 'crate_container');
    const drawW = Math.max(32, Math.min((isBufet ? 148 : 132) * u, roadW * 0.5));
    const drawH = crateImg ? drawW * (crateImg.naturalHeight / crateImg.naturalWidth) : drawW * 0.78;
    if (crateImg) {
      if (c.flash > 0.25) ctx.filter = 'brightness(1.75)';
      ctx.drawImage(crateImg, cx - drawW * 0.5, cy - drawH - bounce + 6 * u, drawW, drawH);
      ctx.filter = 'none';
    }

    // Big crisp HP counter pill on front face of 3D crate
    const hpFont = Math.max(13, Math.round(23 * u));
    const pillW = Math.max(32, Math.min(drawW * 0.64, 58 * u));
    const pillH = Math.max(18, 32 * u);
    const py = cy - drawH * 0.42 - bounce;
    ctx.fillStyle = 'rgba(6, 2, 18, 0.9)';
    ctx.strokeStyle = accent;
    ctx.lineWidth = Math.max(1.4, 2.2 * u);
    this._roundRect(ctx, cx - pillW * 0.5, py - pillH * 0.5, pillW, pillH, Math.max(5, 8 * u));
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${hpFont}px "Rubik", system-ui, sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(`${Math.ceil(c.hp)}`, cx, py + 0.5 * u);

    // Floating holographic weapon/squad label above crate (auto-sized for mobile legibility >= 11px!)
    if (s > 0.22) {
      const floatY = cy - drawH - (15 + Math.sin(nowSec * 5 + c.x * 4) * 3) * u - bounce;
      const badgeLabel = isBufet
        ? isWeapon
          ? `🍢 ${wDef.shortTag}`
          : `🍢 +${c.reward.amount} ШАШЛЫК`
        : isWeapon
          ? `⚡ ${wDef.shortTag}`
          : `+${c.reward.amount} НОДОВ`;
      const badgeFont = Math.max(11, Math.round(13.5 * u));
      ctx.font = `800 ${badgeFont}px "Rubik", system-ui, sans-serif`;
      const tw = ctx.measureText(badgeLabel).width;
      const badgeW = Math.max(58, tw + 16);
      const badgeH = Math.max(20, badgeFont + 10);
      ctx.fillStyle = 'rgba(8, 3, 22, 0.94)';
      ctx.strokeStyle = accent;
      ctx.lineWidth = Math.max(1.4, 2 * u);
      this._roundRect(ctx, cx - badgeW * 0.5, floatY - badgeH * 0.5, badgeW, badgeH, Math.max(6, badgeH * 0.5));
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = accent;
      ctx.fillText(badgeLabel, cx, floatY + 0.5);
    }

    ctx.restore();
  }

  // PER-HERO UNIQUE 3D VIP ROAD REWARD (Mentor Badge, Coconut, Brad Pitt, Droplet, Puff Pastry, Car, Shield!)
  _drawVipCrate3D(ctx, c, nowSec) {
    const base = this.proj.project(c.x, c.z, 0);
    const s = base.scale;
    const u = s * this.proj.entityBoost;
    const roadW = this.proj.roadWidthAt(c.z);
    const cx = base.x;
    const cy = base.y;
    const bounce = c.bounce * 5 * u;
    const vip = c.vip || { name: 'БОНУС', sprite: 'ferrari_rear', accent: '#FDE047', kind: 'car' };
    const accent = vip.accent || '#FDE047';

    ctx.save();
    const isCar = vip.kind === 'car' || vip.kind === 'bike';
    const maxW = vip.kind === 'car' ? 168 : vip.kind === 'bike' ? 132 : 138;
    const drawW = Math.max(46, Math.min(maxW * u, roadW * (vip.kind === 'car' ? 0.62 : 0.5)));
    const pw = drawW * 1.06;

    // Golden/accent VIP glowing pedestal pad
    ctx.fillStyle = 'rgba(253, 224, 71, 0.24)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 3 * u, pw * 0.58, Math.max(7, 20 * u), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 16 * u;
    ctx.lineWidth = Math.max(1.6, 2.8 * u);
    ctx.beginPath();
    ctx.ellipse(cx, cy + 3 * u, pw * 0.52, Math.max(6, 17 * u), 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // REAL 3D VIP ITEM SPRITE!
    const img = getSprite(vip.sprite);
    const bob = isCar ? 0 : Math.sin(nowSec * 4.5) * 6 * u;
    let drawH = img ? drawW * (img.naturalHeight / img.naturalWidth) : drawW * 0.85;
    if (drawH > 165 * u) {
      drawH = 165 * u;
    }
    const finalW = img ? drawH * (img.naturalWidth / img.naturalHeight) : drawW;
    if (img) {
      if (c.flash > 0.25) ctx.filter = 'brightness(1.75)';
      ctx.drawImage(img, cx - finalW * 0.5, cy - drawH - bounce - bob + 6 * u, finalW, drawH);
      ctx.filter = 'none';
    }

    // Crisp VIP Counter Badge floating above reward
    const hpPct = c.hp / Math.max(1, c.maxHp);
    const badgeW = Math.max(92, Math.min(148 * u, roadW * 0.64));
    const badgeH = Math.max(32, 48 * u);
    const by = cy - drawH - 20 * u - bounce - bob;

    ctx.fillStyle = 'rgba(18, 6, 16, 0.94)';
    ctx.strokeStyle = accent;
    ctx.lineWidth = Math.max(1.8, 2.5 * u);
    this._roundRect(ctx, cx - badgeW * 0.5, by - badgeH * 0.5, badgeW, badgeH, Math.max(7, 10 * u));
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.fillRect(cx - badgeW * 0.44, by + badgeH * 0.25, badgeW * 0.88, Math.max(3.5, 5 * u));
    ctx.fillStyle = accent;
    ctx.fillRect(cx - badgeW * 0.44, by + badgeH * 0.25, badgeW * 0.88 * hpPct, Math.max(3.5, 5 * u));

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (s > 0.18) {
      ctx.font = `800 ${Math.max(10, Math.round(12 * u))}px "Rubik", system-ui, sans-serif`;
      ctx.fillStyle = accent;
      ctx.fillText(vip.name, cx, by - badgeH * 0.24);
    }
    ctx.font = `900 ${Math.max(14, Math.round(22 * u))}px "Rubik", system-ui, sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(`${Math.ceil(c.hp)}`, cx, by + badgeH * 0.05);

    ctx.restore();
  }

  // Natasha's Companion: 3D Brad Pitt sprinting beside her squad!
  _drawActiveBrad3D(ctx, x, z, timer, maxTimer, muzzleFlash, nowSec) {
    const p = this.proj.project(x, z, 0);
    const s = p.scale * this.proj.heroBoost * 1.24;
    const stride = Math.sin(nowSec * 16 + 0.8);
    const bob = Math.abs(stride) * 4.5 * s;
    const cx = p.x;
    const footY = p.y;

    ctx.save();
    // Golden star spotlight ring under Brad
    ctx.strokeStyle = '#FDE047';
    ctx.shadowColor = '#EF4444';
    ctx.shadowBlur = 14 * s;
    ctx.lineWidth = 2.2 * s;
    ctx.beginPath();
    ctx.ellipse(cx, footY + 3 * s, 24 * s, 8 * s, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = 0;

    const img = getSprite('vip_brad_run') || getSprite('boss_brad');
    const drawH = 86 * s;
    const drawW = img ? drawH * (img.naturalWidth / img.naturalHeight) : drawH * 0.65;
    if (img) {
      ctx.save();
      ctx.translate(cx, footY + 3 * s - bob);
      ctx.rotate(stride * 0.04);
      ctx.drawImage(img, -drawW * 0.5, -drawH, drawW, drawH);
      ctx.restore();
    }

    // Small golden tag + duration bar above Brad
    const bw = Math.max(54, 62 * s);
    const bh = Math.max(4, 5 * s);
    const ty = footY - drawH - 10 * s;
    ctx.fillStyle = 'rgba(6, 2, 18, 0.88)';
    ctx.fillRect(cx - bw * 0.5, ty, bw, bh);
    ctx.fillStyle = '#FDE047';
    ctx.fillRect(cx - bw * 0.5, ty, bw * Math.max(0, timer / maxTimer), bh);
    ctx.restore();
  }

  // Valeria's Floating "НАСТАВНИК" Shield Badge hovering above her entire squad!
  _drawActiveMentorOverhead(ctx, x, timer, maxTimer, nowSec) {
    const p = this.proj.project(x, 0.4, 0);
    const s = p.scale * this.proj.heroBoost;
    const bob = Math.sin(nowSec * 5) * 5 * s;
    const cx = p.x;
    const footY = p.y;

    ctx.save();
    // Golden protective shield dome around the squad
    const domeR = Math.max(48, 72 * s);
    const grad = ctx.createRadialGradient(cx, footY - 38 * s, domeR * 0.25, cx, footY - 38 * s, domeR);
    grad.addColorStop(0, 'rgba(253, 224, 71, 0.04)');
    grad.addColorStop(0.8, 'rgba(253, 224, 71, 0.16)');
    grad.addColorStop(1, 'rgba(56, 232, 255, 0.45)');
    ctx.fillStyle = grad;
    ctx.strokeStyle = '#FDE047';
    ctx.shadowColor = '#FDE047';
    ctx.shadowBlur = 16;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(cx, footY - 38 * s, domeR, Math.PI, Math.PI * 2);
    ctx.stroke();
    ctx.fill();
    ctx.shadowBlur = 0;

    // Floating 3D "НАСТАВНИК" badge hovering right above the dome!
    const badgeImg = getSprite('vip_mentor_badge');
    const drawH = Math.max(46, 62 * s);
    const drawW = badgeImg ? drawH * (badgeImg.naturalWidth / badgeImg.naturalHeight) : drawH;
    const by = footY - domeR - 36 * s - drawH * 0.5 + bob;
    if (badgeImg) {
      ctx.drawImage(badgeImg, cx - drawW * 0.5, by - drawH * 0.5, drawW, drawH);
    }

    // Duration bar beneath badge
    const bw = Math.max(58, 72 * s);
    ctx.fillStyle = 'rgba(6, 2, 18, 0.88)';
    ctx.fillRect(cx - bw * 0.5, by + drawH * 0.45, bw, 5);
    ctx.fillStyle = '#FDE047';
    ctx.fillRect(cx - bw * 0.5, by + drawH * 0.45, bw * Math.max(0, timer / maxTimer), 5);
    ctx.restore();
  }

  // Katya's Active 3D Holographic Energy Shield Dome!
  _drawActiveShieldDome(ctx, x, timer, maxTimer, nowSec) {
    const p = this.proj.project(x, 0.8, 0);
    const s = p.scale * this.proj.heroBoost;
    const pulse = 1 + Math.sin(nowSec * 7) * 0.03;
    const cx = p.x;
    const footY = p.y;

    ctx.save();
    const domeR = Math.max(54, 78 * s) * pulse;
    const grad = ctx.createRadialGradient(cx, footY - 36 * s, domeR * 0.2, cx, footY - 36 * s, domeR);
    grad.addColorStop(0, 'rgba(56, 232, 255, 0.04)');
    grad.addColorStop(0.78, 'rgba(56, 232, 255, 0.18)');
    grad.addColorStop(1, 'rgba(255, 46, 196, 0.45)');
    ctx.fillStyle = grad;
    ctx.strokeStyle = '#38E8FF';
    ctx.shadowColor = '#38E8FF';
    ctx.shadowBlur = 18;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.ellipse(cx, footY - 34 * s, domeR, domeR * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    // 3D Energy Shield crest at top of dome
    const shieldImg = getSprite('vip_shield');
    const drawH = Math.max(40, 52 * s);
    const drawW = shieldImg ? drawH * (shieldImg.naturalWidth / shieldImg.naturalHeight) : drawH * 0.85;
    const sy = footY - 34 * s - domeR * 0.72 - drawH * 0.28;
    if (shieldImg) {
      ctx.drawImage(shieldImg, cx - drawW * 0.5, sy - drawH * 0.5, drawW, drawH);
    }

    const bw = Math.max(58, 72 * s);
    ctx.fillStyle = 'rgba(6, 2, 18, 0.88)';
    ctx.fillRect(cx - bw * 0.5, sy + drawH * 0.45, bw, 5);
    ctx.fillStyle = '#38E8FF';
    ctx.fillRect(cx - bw * 0.5, sy + drawH * 0.45, bw * Math.max(0, timer / maxTimer), 5);
    ctx.restore();
  }

  _drawActiveFerrari3D(ctx, x, z, timer, maxTimer, nowSec, vipKind = 'car') {
    const isBike = vipKind === 'bike';
    const base = this.proj.project(x, z, 0);
    const s = base.scale * 1.16 * this.proj.heroBoost;
    const roadW = this.proj.roadWidthAt(z);
    const vib = Math.sin(nowSec * 42) * 1.2 * s;
    const cx = base.x;
    const cy = base.y + vib;

    ctx.save();
    const fImg = getSprite(isBike ? 'vip_bike_rear' : 'ferrari_rear');
    let drawW;
    let drawH;
    if (isBike) {
      drawH = Math.min(156 * s, roadW * 0.56);
      drawW = fImg ? drawH * (fImg.naturalWidth / fImg.naturalHeight) : drawH * 0.52;
    } else {
      drawW = Math.min(152 * s, roadW * 0.54);
      drawH = fImg ? drawW * (fImg.naturalHeight / fImg.naturalWidth) : drawW * 0.72;
    }

    // Ground contact shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 4 * s, drawW * (isBike ? 0.42 : 0.46), (isBike ? 12 : 15) * s, 0, 0, Math.PI * 2);
    ctx.fill();

    if (fImg) {
      ctx.drawImage(fImg, cx - drawW * 0.5, cy - drawH + 12 * s, drawW, drawH);
    }

    // Twin animated turbo exhaust flames aligned to actual exhaust pipes
    const fl = (8 + Math.sin(nowSec * 60) * 4) * s;
    ctx.fillStyle = isBike ? '#38E8FF' : '#FDE047';
    ctx.shadowColor = isBike ? '#FF2EC4' : '#EF4444';
    ctx.shadowBlur = 12 * s;
    const exSpread = isBike ? 0.24 : 0.16;
    const exY = isBike ? cy - drawH * 0.46 + 12 * s : cy + 2 * s;
    ctx.beginPath();
    ctx.ellipse(cx - drawW * exSpread, exY, (isBike ? 3.5 : 4.2) * s, fl * 0.55, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + drawW * exSpread, exY, (isBike ? 3.5 : 4.2) * s, fl * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Turbo duration bar
    const pct = Math.max(0, timer / maxTimer);
    const bw = Math.max(70, drawW * (isBike ? 0.92 : 0.52));
    const bh = Math.max(5, 5.5 * s);
    ctx.fillStyle = 'rgba(5, 2, 16, 0.85)';
    ctx.fillRect(cx - bw * 0.5, cy + 12 * s, bw, bh);
    ctx.fillStyle = isBike ? '#FF2EC4' : '#FDE047';
    ctx.fillRect(cx - bw * 0.5, cy + 12 * s, bw * pct, bh);
    ctx.restore();
  }

  // REAL 3D ENEMY SPRITES (Spider Bug & Tank Mech, or Soviet Pickle & Retro Scales Mech in Alkobufet!)
  _drawEnemy3D(ctx, e, nowSec, theme = 'gateway') {
    const isBufet = theme === 'alkobufet';
    const base = this.proj.project(e.x, e.z, 0);
    const isHeavy = e.type === 'tank' || e.type === 'brute';
    const visSize = isHeavy ? e.size : Math.max(0.88, e.size);
    const u = base.scale * this.proj.entityBoost * visSize;
    if (base.scale < 0.08) return;

    const bob = Math.abs(Math.sin(e.wobble)) * 5.5 * u;
    const tilt = Math.sin(e.wobble) * 0.06;
    const cx = base.x;
    const cy = base.y;

    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 2 * u, 30 * u, Math.max(3, 8.5 * u), 0, 0, Math.PI * 2);
    ctx.fill();

    const spriteKey = isBufet
      ? isHeavy
        ? 'enemy_bufet_scales'
        : 'enemy_bufet_pickles'
      : isHeavy
        ? 'enemy_tank'
        : 'enemy_bug';
    const img = getSprite(spriteKey);
    const drawH = (isHeavy ? (isBufet ? 94 : 88) : (isBufet ? 78 : 74)) * u;
    const drawW = img ? drawH * (img.naturalWidth / img.naturalHeight) : drawH;

    if (img) {
      ctx.save();
      ctx.translate(cx, cy - bob + 2 * u);
      ctx.rotate(tilt);
      if (e.flash > 0.25) ctx.filter = 'brightness(2.1)';
      ctx.drawImage(img, -drawW * 0.5, -drawH, drawW, drawH);
      ctx.restore();
    }

    if (e.hp < e.maxHp || isHeavy) {
      const bw = Math.max(26, drawW * 0.78);
      const bh = Math.max(4, 5 * u);
      const bx = cx - bw * 0.5;
      const by = cy - drawH - 8 * u - bob;
      ctx.fillStyle = 'rgba(5, 2, 16, 0.88)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = '#FF2EC4';
      ctx.fillRect(bx, by, bw * Math.max(0, e.hp / e.maxHp), bh);
    }

    ctx.restore();
  }

  // REAL 3D CUSTOM SECTOR BOSS (Brad Pitt, Michael Jackson, Cloudlink, Termit Ice Girl, Metrix, ChatGPT!)
  _drawBoss3D(ctx, b, nowSec) {
    const base = this.proj.project(b.x, b.z, 0);
    const u = base.scale * this.proj.entityBoost * b.size;
    const hover = Math.sin(nowSec * (b.phase2 ? 5.2 : 3.4)) * 7 * u;
    const cx = base.x;
    const cy = base.y;

    ctx.save();
    const bossImg = getSprite(b.sprite || 'boss_mech') || getSprite('boss_mech');
    const maxBossH = this.proj.height * (this.proj.isPortrait ? 0.31 : 0.36);
    const drawH = Math.min(220 * u, maxBossH);
    const drawW = bossImg ? drawH * (bossImg.naturalWidth / bossImg.naturalHeight) : drawH;

    // Glowing sector-colored boss floor aura (intensifies in Phase 2!)
    const auraR = Math.max(64, drawW * 0.64);
    const aura = ctx.createRadialGradient(cx, cy + 4 * u, 8, cx, cy + 4 * u, auraR);
    aura.addColorStop(0, `${b.color}${b.phase2 ? '99' : '66'}`);
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 4 * u, auraR, Math.max(16, auraR * 0.26), 0, 0, Math.PI * 2);
    ctx.fill();

    if (bossImg) {
      ctx.save();
      ctx.translate(cx, cy + hover + 8 * u);
      // Michael Jackson tilts smoothly into his moonwalk; Metrix leans dynamically!
      if (b.pattern === 'mj_moonwalk') {
        ctx.rotate(Math.cos(b.movePhase * 0.95) * 0.08);
      } else if (b.pattern === 'metrix_drift') {
        ctx.rotate(Math.cos(b.movePhase * 0.95) * 0.06);
      }
      if (b.flash > 0.22) ctx.filter = 'brightness(1.9)';
      ctx.drawImage(bossImg, -drawW * 0.5, -drawH, drawW, drawH);
      ctx.restore();
    }

    // Overhead segmented boss HP bar
    const barW = Math.max(108, Math.min(this.proj.width * 0.62, drawW * 0.8));
    const barH = Math.max(8, 10 * u);
    const bx = cx - barW * 0.5;
    const by = cy - drawH - 12 * u + hover;
    ctx.fillStyle = 'rgba(5, 2, 16, 0.92)';
    ctx.fillRect(bx, by, barW, barH);
    const hpRatio = Math.max(0, b.hp / b.maxHp);
    const hpGrad = ctx.createLinearGradient(bx, 0, bx + barW, 0);
    hpGrad.addColorStop(0, b.color || '#FF2EC4');
    hpGrad.addColorStop(1, b.coreColor || '#FDE047');
    ctx.fillStyle = hpGrad;
    ctx.fillRect(bx, by, barW * hpRatio, barH);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(bx, by, barW, barH);

    ctx.restore();
  }

  // Unshootable Boss Bombs & Thrown Artifacts — travel all the way down the road to the squad!
  _drawBossBomb(ctx, bm, nowSec) {
    const base = this.proj.project(bm.x, bm.z, 0);
    const u = base.scale * this.proj.entityBoost;
    const cx = base.x;
    const cy = base.y;
    const r = Math.max(16, 36 * u);
    const bob = Math.abs(Math.sin(bm.spin)) * 10 * u;
    const by = cy - r - 6 * u - bob;

    ctx.save();
    // Danger target shadow on road
    ctx.fillStyle = 'rgba(255, 46, 196, 0.28)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 2 * u, r * 1.1, Math.max(5, r * 0.36), 0, 0, Math.PI * 2);
    ctx.fill();

    if (bm.style === 'ice') {
      // Spinning crystalline 6-point glowing snowflake!
      ctx.save();
      ctx.translate(cx, by);
      ctx.rotate(bm.spin * 0.7);
      ctx.strokeStyle = bm.flash > 0.2 ? '#FFFFFF' : '#67E8F9';
      ctx.shadowColor = '#38E8FF';
      ctx.shadowBlur = 14 * u;
      ctx.lineWidth = Math.max(2.4, 4 * u);
      for (let k = 0; k < 3; k++) {
        const a = (k * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * -r, Math.sin(a) * -r);
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        ctx.stroke();
      }
      ctx.fillStyle = '#E0F2FE';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (bm.style === 'chatgpt') {
      // Glowing emerald ChatGPT AI Cube!
      ctx.fillStyle = bm.flash > 0.2 ? '#FFFFFF' : '#06261F';
      ctx.strokeStyle = '#34D399';
      ctx.shadowColor = '#10A37F';
      ctx.shadowBlur = 16 * u;
      ctx.lineWidth = Math.max(2, 3.2 * u);
      this._roundRect(ctx, cx - r * 1.2, by - r * 0.85, r * 2.4, r * 1.7, 8 * u);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;
    } else {
      // Ticking Neon Bomb / Themed Projectile Sphere (Cloudlink, Brad Pitt, MJ, Metrix!)
      const pulse = 1 + Math.sin(nowSec * 18) * 0.06;
      ctx.fillStyle = bm.flash > 0.2 ? '#FFFFFF' : '#1A082A';
      ctx.strokeStyle = bm.style === 'cloudlink' ? '#FF2EC4' : bm.color;
      ctx.shadowColor = bm.color;
      ctx.shadowBlur = 15 * u;
      ctx.lineWidth = Math.max(2, 3.2 * u);
      ctx.beginPath();
      ctx.arc(cx, by, r * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Glowing spark fuse on top of bomb
      ctx.fillStyle = '#FDE047';
      ctx.beginPath();
      ctx.arc(cx, by - r * 1.05, Math.max(3, 5.5 * u), 0, Math.PI * 2);
      ctx.fill();
    }

    // HUGE, RAZOR-SHARP LABEL BANNER RIGHT ON THE BOMB ("икн батн", "слоудлинк", "этолонный", "токины", etc.)!
    const fontSize = Math.max(12, Math.round(17.5 * u));
    ctx.font = `900 ${fontSize}px "Rubik", "JetBrains Mono", system-ui, sans-serif`;
    const tw = ctx.measureText(bm.label).width;
    const lw = Math.max(r * 1.85, tw + 18);
    const lh = Math.max(22, fontSize + 11);
    const ly = by - r * 0.1;

    ctx.fillStyle = 'rgba(6, 2, 18, 0.95)';
    ctx.strokeStyle = bm.style === 'chatgpt' ? '#34D399' : bm.style === 'ice' ? '#67E8F9' : '#FDE047';
    ctx.lineWidth = Math.max(1.5, 2.2 * u);
    this._roundRect(ctx, cx - lw * 0.5, ly - lh * 0.5, lw, lh, Math.max(6, 9 * u));
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(bm.label, cx, ly + 0.5);

    ctx.restore();
  }

  _drawSnowfall(ctx, w, h, flakes) {
    ctx.save();
    ctx.fillStyle = 'rgba(224, 242, 254, 0.78)';
    for (const sf of flakes) {
      ctx.beginPath();
      ctx.arc(sf.x * w, sf.y * h, sf.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawBossLaserZones(ctx, game, nowSec) {
    if (!game.boss || game.bossLasers.length === 0) return;
    for (const l of game.bossLasers) {
      const fL = this.proj.project(l.laneX - l.halfW, game.boss.z);
      const fR = this.proj.project(l.laneX + l.halfW, game.boss.z);
      const nL = this.proj.project(l.laneX - l.halfW, -4);
      const nR = this.proj.project(l.laneX + l.halfW, -4);

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(fL.x, fL.y);
      ctx.lineTo(fR.x, fR.y);
      ctx.lineTo(nR.x, nR.y);
      ctx.lineTo(nL.x, nL.y);
      ctx.closePath();

      const col = l.color || '#FF2EC4';
      if (l.state === 'telegraph') {
        const pulse = 0.2 + 0.24 * Math.abs(Math.sin(nowSec * 16));
        ctx.fillStyle = col;
        ctx.globalAlpha = pulse;
        ctx.fill();
        ctx.globalAlpha = 0.9;
        ctx.strokeStyle = col;
        ctx.lineWidth = 2;
        ctx.stroke();
      } else {
        ctx.fillStyle = col;
        ctx.globalAlpha = 0.52;
        ctx.fill();
      }
      ctx.restore();
    }
  }

  _drawBossLaserBeams(ctx, game, nowSec) {
    if (!game.boss || game.bossLasers.length === 0) return;
    for (const l of game.bossLasers) {
      if (l.state !== 'firing') continue;
      const src = this.proj.project(l.laneX, game.boss.z, 0.34);
      const dst = this.proj.project(l.laneX, -4, 0.08);
      const jitter = (Math.random() - 0.5) * 4;
      const col = l.color || '#FF2EC4';
      ctx.save();
      ctx.strokeStyle = col;
      ctx.shadowColor = col;
      ctx.shadowBlur = 24;
      ctx.lineWidth = 34 + Math.sin(nowSec * 50) * 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(src.x, src.y);
      ctx.lineTo(dst.x + jitter, dst.y);
      ctx.stroke();

      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.moveTo(src.x, src.y);
      ctx.lineTo(dst.x + jitter, dst.y);
      ctx.stroke();
      ctx.restore();
    }
  }

  // DIMA'S WIDE HORIZONTAL TEAM SNOWBOARD ("НА ЗАДНЕМ КАНТЕ" — whole crowd rides side-by-side!)
  _getTeamSnowboardMetrics(game, offsets) {
    let minDx = 0;
    let maxDx = 0;
    for (const o of offsets) {
      if (o.dx < minDx) minDx = o.dx;
      if (o.dx > maxDx) maxDx = o.dx;
    }
    const leftX = Math.max(-0.94, Math.min(0.94, game.playerX + minDx));
    const rightX = Math.max(-0.94, Math.min(0.94, game.playerX + maxDx));
    const pL = this.proj.project(leftX, 0, 0);
    const pR = this.proj.project(rightX, 0, 0);
    const pC = this.proj.project(game.playerX, 0, 0);
    const s = pC.scale * this.proj.heroBoost;
    const cx = (pL.x + pR.x) * 0.5;
    const cy = pC.y;
    // Extend rounded twin nose & tail tips boldly past leftmost and rightmost boots!
    const deckW = Math.max(132 * s, (pR.x - pL.x) + 84 * s);
    const deckH = Math.max(26 * s, 32 * s);
    return { cx, cy, s, deckW, deckH };
  }

  _drawTeamSnowboardDeck3D(ctx, game, offsets, steerLean, nowSec) {
    const { cx, cy, s, deckW, deckH } = this._getTeamSnowboardMetrics(game, offsets);
    const glideBob = Math.sin(nowSec * 7.5) * 2.2 * s;
    const tilt = steerLean * 0.065;
    const hw = deckW * 0.5;
    const hh = deckH * 0.5;

    ctx.save();
    ctx.translate(cx, cy + 4 * s - glideBob * 0.5);
    ctx.rotate(tilt);

    // 1. Deep ground contact shadow under the tilted board
    ctx.fillStyle = 'rgba(2, 1, 10, 0.72)';
    ctx.beginPath();
    ctx.ellipse(0, hh * 0.85, hw * 0.96, hh * 0.65, 0, 0, Math.PI * 2);
    ctx.fill();

    // 2. Frothy snow-carve wake kicking out behind the horizontal heel edge
    const wakeGrad = ctx.createRadialGradient(0, hh * 0.6, hw * 0.15, 0, hh * 0.7, hw * 1.12);
    wakeGrad.addColorStop(0, 'rgba(224, 242, 254, 0.55)');
    wakeGrad.addColorStop(0.6, 'rgba(56, 232, 255, 0.28)');
    wakeGrad.addColorStop(1, 'rgba(56, 232, 255, 0)');
    ctx.fillStyle = wakeGrad;
    ctx.beginPath();
    ctx.ellipse(0, hh * 0.75, hw * 1.08, hh * 0.82, 0, 0, Math.PI * 2);
    ctx.fill();

    // 3. Upturned twin-tip horizontal snowboard top deck (stadium shape with raised nose & tail)
    ctx.save();
    this._roundRect(ctx, -hw, -hh, deckW, deckH, hh);
    const deckGrad = ctx.createLinearGradient(0, -hh, 0, hh);
    deckGrad.addColorStop(0, '#1E1438');
    deckGrad.addColorStop(0.45, '#110A24');
    deckGrad.addColorStop(1, '#26184A');
    ctx.fillStyle = deckGrad;
    ctx.fill();

    ctx.clip();
    // Vibrant neon cyan & hot-pink cyber snowboard stripes across the horizontal deck!
    ctx.fillStyle = '#38E8FF';
    ctx.beginPath();
    ctx.moveTo(-hw * 0.94, -hh);
    ctx.lineTo(-hw * 0.68, -hh);
    ctx.lineTo(-hw * 0.78, hh);
    ctx.lineTo(-hw * 1.02, hh);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(hw * 0.68, -hh);
    ctx.lineTo(hw * 0.94, -hh);
    ctx.lineTo(hw * 1.02, hh);
    ctx.lineTo(hw * 0.78, hh);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#FF2EC4';
    ctx.beginPath();
    ctx.moveTo(-hw * 0.56, -hh);
    ctx.lineTo(-hw * 0.42, -hh);
    ctx.lineTo(-hw * 0.52, hh);
    ctx.lineTo(-hw * 0.66, hh);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(hw * 0.42, -hh);
    ctx.lineTo(hw * 0.56, -hh);
    ctx.lineTo(hw * 0.66, hh);
    ctx.lineTo(hw * 0.52, hh);
    ctx.closePath();
    ctx.fill();

    // Center neon racing chevron strip
    ctx.fillStyle = 'rgba(56, 232, 255, 0.28)';
    ctx.fillRect(-hw * 0.32, -hh * 0.35, hw * 0.64, deckH * 0.35);
    ctx.restore();

    // Glowing neon cyan outer deck rim
    ctx.strokeStyle = '#38E8FF';
    ctx.shadowColor = '#38E8FF';
    ctx.shadowBlur = 14 * s;
    ctx.lineWidth = Math.max(2, 2.8 * s);
    this._roundRect(ctx, -hw, -hh, deckW, deckH, hh);
    ctx.stroke();
    ctx.shadowBlur = 0;

    ctx.restore();
  }

  _drawTeamSnowboardEdge3D(ctx, game, offsets, steerLean, nowSec) {
    // Drawn IN FRONT of the crowd's heels so the tilted heel-edge sidewall & underside carving edge are ALWAYS clearly visible!
    const { cx, cy, s, deckW, deckH } = this._getTeamSnowboardMetrics(game, offsets);
    const glideBob = Math.sin(nowSec * 7.5) * 2.2 * s;
    const tilt = steerLean * 0.065;
    const hw = deckW * 0.5;
    const hh = deckH * 0.5;
    const edgeThick = Math.max(7, 9.5 * s);

    ctx.save();
    ctx.translate(cx, cy + 4 * s - glideBob * 0.5);
    ctx.rotate(tilt);

    // Tilted heel-edge board base/sidewall facing the camera (gives unmistakable "на заднем канте" 3D angle!)
    const sideGrad = ctx.createLinearGradient(-hw, 0, hw, 0);
    sideGrad.addColorStop(0, '#38E8FF');
    sideGrad.addColorStop(0.22, '#FF2EC4');
    sideGrad.addColorStop(0.5, '#E0F2FE');
    sideGrad.addColorStop(0.78, '#FF2EC4');
    sideGrad.addColorStop(1, '#38E8FF');

    ctx.fillStyle = '#0D0620';
    ctx.strokeStyle = sideGrad;
    ctx.shadowColor = '#38E8FF';
    ctx.shadowBlur = 12 * s;
    ctx.lineWidth = Math.max(2.2, 3 * s);
    this._roundRect(ctx, -hw * 0.98, hh * 0.25, deckW * 0.96, edgeThick, edgeThick * 0.5);
    ctx.fill();
    ctx.stroke();

    // Bright icy metal steel-edge highlight along the very bottom cutting edge
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = Math.max(1.2, 1.8 * s);
    ctx.beginPath();
    ctx.moveTo(-hw * 0.88, hh * 0.25 + edgeThick * 0.78);
    ctx.lineTo(hw * 0.88, hh * 0.25 + edgeThick * 0.78);
    ctx.stroke();

    // Animated crisp snow-spray puffs along the heel edge
    for (let k = -4; k <= 4; k++) {
      const px = (k / 4.4) * hw * 0.92 + Math.sin(nowSec * 14 + k * 2.1) * 5 * s;
      const py = hh * 0.25 + edgeThick + (1.5 + Math.abs(Math.sin(nowSec * 18 + k * 1.7)) * 4.5) * s;
      const pr = (3.2 + Math.abs(Math.cos(nowSec * 12 + k)) * 3.5) * s;
      ctx.fillStyle = k % 2 === 0 ? 'rgba(240, 249, 255, 0.85)' : 'rgba(56, 232, 255, 0.65)';
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  // REAL 3D CHOSEN HERO CHARGING DEAD-STRAIGHT FORWARD (OR ENTIRE SQUAD CARVING ON HORIZONTAL SNOWBOARD!)
  _drawWarrior3D(ctx, x, z, idx, weapon, backSpriteKey, muzzleFlash, nowSec, onSnowboard = false, steerLean = 0) {
    const p = this.proj.project(x, z, 0);
    const s = p.scale * this.proj.heroBoost * (idx === 0 ? 1.16 : 1.02);
    const stride = onSnowboard ? Math.sin(nowSec * 6) * 0.18 : Math.sin(nowSec * 15 + idx * 1.7);
    const bob = onSnowboard ? Math.sin(nowSec * 7.5) * 2.2 * s : Math.abs(stride) * 4.2 * s;
    const sway = onSnowboard ? steerLean * 0.14 : stride * 0.032;
    const cx = p.x;
    const footY = p.y;

    ctx.save();
    if (!onSnowboard) {
      // Contact shadow (team snowboard draws its own unified shadow when riding!)
      ctx.fillStyle = 'rgba(0, 0, 0, 0.56)';
      ctx.beginPath();
      ctx.ellipse(cx, footY + 2 * s, 16 * s, 5.5 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    const runnerImg = getSprite(backSpriteKey) || getSprite('hero_dima_back');
    const drawH = 76 * s;
    const drawW = runnerImg ? drawH * (runnerImg.naturalWidth / runnerImg.naturalHeight) : drawH * 0.65;
    const liftY = onSnowboard ? 4 * s : 0;

    if (runnerImg) {
      ctx.save();
      ctx.translate(cx, footY + 3 * s - bob - liftY);
      ctx.rotate(sway);
      const sx = 1 - Math.abs(stride) * 0.025;
      const sy = 1 + Math.abs(stride) * 0.025;
      ctx.scale(sx, sy);
      ctx.drawImage(runnerImg, -drawW * 0.5, -drawH, drawW, drawH);
      ctx.restore();
    }

    if (muzzleFlash > 0.25 && idx < 18) {
      ctx.save();
      ctx.fillStyle = weapon.color;
      ctx.shadowColor = weapon.color;
      ctx.shadowBlur = 12 * s;
      ctx.beginPath();
      ctx.arc(cx + drawW * 0.36, footY - drawH * 0.45 - bob - liftY, (3.4 + muzzleFlash * 4.0) * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  _drawSquadBadge(ctx, game, nowSec) {
    const p = this.proj.project(game.playerX, -1.6, 0);
    const pulse = 1 + Math.sin(nowSec * 6) * 0.03;
    const bx = p.x;
    const isP = this.proj.isPortrait;
    const bs = Math.max(1.0, Math.min(1.38, this.proj.height / 660));
    const by = Math.min(this.proj.height - Math.round(28 * bs), p.y + Math.round(22 * bs));

    ctx.save();
    ctx.translate(bx, by);
    ctx.scale(pulse, pulse);

    const hasVip = game.vipTimer > 0;
    const vipEmojiMap = {
      mentor_badge: '🏅',
      bike: '🏍',
      brad: '🎬',
      droplet: '❄️',
      snowboard: '🏂',
      car: '🏎',
      shield: '🛡️',
    };
    const vipIcon = hasVip ? (vipEmojiMap[game.vipKind] || '⭐') : '';
    const baseW = hasVip ? (isP ? 142 : 132) : game.shield > 0 ? (isP ? 124 : 114) : (isP ? 90 : 80);
    const pillW = Math.round(baseW * bs);
    const pillH = Math.round((isP ? 30 : 27) * bs);
    ctx.fillStyle = 'rgba(8, 3, 22, 0.94)';
    ctx.strokeStyle = hasVip ? '#FDE047' : '#38E8FF';
    ctx.lineWidth = 2;
    this._roundRect(ctx, -pillW * 0.5, -pillH * 0.5, pillW, pillH, pillH * 0.5);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${Math.round((isP ? 15 : 13.5) * bs)}px "JetBrains Mono", "Rubik", system-ui, sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    const label = hasVip
      ? `${vipIcon} ×${game.squadCount}`
      : game.shield > 0
      ? `×${game.squadCount}  🛡${game.shield}`
      : `×${game.squadCount}`;
    ctx.fillText(label, 0, 1);
    ctx.restore();
  }

  _drawBullet(ctx, b, nowSec = 0) {
    const head = this.proj.project(b.x, b.z, 0.24);
    const u = head.scale * this.proj.entityBoost;

    // Katya Z's Droplet VIP ammo: glowing spinning 6-point crystal snowflakes!
    if (b.projectileKind === 'snowflake') {
      const r = Math.max(8, 16 * u);
      ctx.save();
      ctx.translate(head.x, head.y);
      ctx.rotate(nowSec * 9 + b.z * 0.3);
      ctx.strokeStyle = '#E0F2FE';
      ctx.shadowColor = '#38E8FF';
      ctx.shadowBlur = 12 * u;
      ctx.lineWidth = Math.max(1.8, 2.8 * u);
      for (let k = 0; k < 3; k++) {
        const a = (k * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * -r, Math.sin(a) * -r);
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        ctx.stroke();
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    const tailLen = b.isBeam ? 7.5 : b.isRocket ? 4.4 : 3.4;
    const tail = this.proj.project(b.x - b.vx * 0.015, Math.max(0, b.z - tailLen), 0.24);

    ctx.save();
    ctx.strokeStyle = b.color;
    ctx.shadowColor = b.glow || b.color;
    ctx.shadowBlur = 10 * u;
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(2, (b.isBeam ? 5.6 : b.isRocket ? 5.8 : 3.6) * b.size * u);
    ctx.beginPath();
    ctx.moveTo(tail.x, tail.y);
    ctx.lineTo(head.x, head.y);
    ctx.stroke();

    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = Math.max(1, 1.8 * u);
    ctx.beginPath();
    ctx.moveTo(tail.x, tail.y);
    ctx.lineTo(head.x, head.y);
    ctx.stroke();
    ctx.restore();
  }

  _drawShockwave(ctx, sw) {
    const p = this.proj.project(sw.x, sw.z, 0.02);
    const alpha = Math.max(0, 1 - sw.age / sw.life);
    const rx = sw.radius * this.proj.nearHalfWidth * p.scale;
    const ry = rx * 0.38;

    ctx.save();
    ctx.strokeStyle = sw.color;
    ctx.globalAlpha = alpha * 0.9;
    ctx.lineWidth = Math.max(1.5, 4.5 * p.scale * alpha);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, Math.max(4, rx), Math.max(2, ry), 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  _drawLightningArcs(ctx, game) {
    for (const a of game.lightningArcs) {
      const p1 = this.proj.project(a.x1, a.z1, 0.22);
      const p2 = this.proj.project(a.x2, a.z2, 0.22);
      const alpha = Math.max(0, 1 - a.age / a.life);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = '#38E8FF';
      ctx.shadowColor = '#38E8FF';
      ctx.shadowBlur = 10;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      const mx = (p1.x + p2.x) * 0.5 + (Math.random() - 0.5) * 18;
      const my = (p1.y + p2.y) * 0.5 + (Math.random() - 0.5) * 14;
      ctx.lineTo(mx, my);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawParticles(ctx, game) {
    for (const pt of game.particles) {
      const p = this.proj.project(pt.x, pt.z, pt.y);
      const alpha = Math.max(0, 1 - pt.age / pt.life);
      const r = Math.max(1, pt.size * p.scale * alpha);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2);
      ctx.restore();
    }
  }

  _drawFloatingTexts(ctx, game) {
    for (const ft of game.floatingTexts) {
      const p = this.proj.project(ft.x, ft.z, ft.y);
      const u = p.scale * this.proj.entityBoost;
      const alpha = Math.max(0, 1 - Math.pow(ft.age / ft.life, 1.8));
      const fontSize = Math.max(14, Math.round(19 * ft.scale * (0.78 + 0.34 * u)));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 ${fontSize}px "Rubik", system-ui, sans-serif`;
      ctx.strokeStyle = 'rgba(5, 2, 16, 0.92)';
      ctx.lineWidth = 4;
      ctx.strokeText(ft.text, p.x, p.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, p.x, p.y);
      ctx.restore();
    }
  }

  _drawCompactToast(ctx, w, banner) {
    const progress = 1 - banner.timer / banner.maxTimer;
    const alpha = progress < 0.14 ? progress / 0.14 : banner.timer < 0.25 ? banner.timer / 0.25 : 1;
    const slideOffset = progress < 0.14 ? (1 - progress / 0.14) * -10 : 0;
    const ty = 52 + slideOffset;

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.font = '800 13px "Rubik", system-ui, sans-serif';
    const textW = ctx.measureText(banner.text).width;
    const pillW = Math.min(w - 28, textW + 42);
    const pillH = 32;
    const px = (w - pillW) * 0.5;
    const py = ty - pillH * 0.5;

    ctx.fillStyle = 'rgba(10, 4, 24, 0.94)';
    ctx.strokeStyle = banner.color;
    ctx.lineWidth = 1.6;
    this._roundRect(ctx, px, py, pillW, pillH, 16);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = banner.color;
    ctx.beginPath();
    ctx.arc(px + 14, ty, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText(banner.text, px + 24, ty + 0.5);
    ctx.restore();
  }

  _roundRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }
}
