// Adaptive 2.5D road perspective projection calibrated to mobile 9:16 & desktop standards:
// - Portrait mobile uses a gentler pseudo-isometric pitch (Z_CAMERA = 46, ~3.1x horizon convergence)
//   so mid-ground road occupies ~60-65% of screen width instead of extreme pinhole shrinking.
// - Player sits in the lower-third look-ahead zone (nearY = 80% H), keeping bottom 20% clear for thumb drag.
// - Viewport-proportional entityBoost guarantees enemies, crates, gates & boss labels meet mobile
//   legibility standards (>= 11-12px labels, >= 6-10% screen-height threats at mid-road).
//
// Road coordinates:
//   x in [-1, 1]  (road left edge = -1, right edge = +1)
//   z in [0, Z_MAX] (z = 0 at player squad near bottom, z = Z_MAX at horizon)
//   y >= 0        (vertical elevation above road in normalized road-half-width units)

export const Z_MAX = 96;
export const Z_CAMERA = 26;

export class RoadProjection {
  constructor() {
    this.width = 800;
    this.height = 600;
    this.isPortrait = false;
    this.zCamera = Z_CAMERA;
    this.horizonY = 140;
    this.nearY = 500;
    this.nearHalfWidth = 240;
    this.centerX = 400;
    this.camOffsetX = 0; // subtle camera lean following squad X
    this.scaleFar = this.zCamera / (this.zCamera + Z_MAX);
    this.entityBoost = 1.0;
    this.heroBoost = 1.0;
  }

  resize(width, height) {
    this.width = width;
    this.height = height;
    this.centerX = width * 0.5;
    this.isPortrait = width < height * 0.88 || width < 560;

    // Portrait 9:16 uses higher focal length / gentler convergence (Last War / Mob Control camera rule)
    // so mid-field entities & road width stay large and readable on phones.
    this.zCamera = this.isPortrait ? 46 : 26;
    this.scaleFar = this.zCamera / (this.zCamera + Z_MAX);

    // Top 18.5% reserved for HUD + cosmic sky; bottom 20% reserved as thumb-drag zone below squad.
    this.horizonY = height * (this.isPortrait ? 0.185 : 0.24);
    this.nearY = height * (this.isPortrait ? 0.80 : 0.855);

    // Wide playable corridor at near plane (~97% screen width on portrait -> ~62% at mid-ground Action Zone)
    const maxRoadHalf = this.isPortrait ? width * 0.485 : Math.min(width * 0.44, height * 0.37);
    this.nearHalfWidth = Math.max(135, maxRoadHalf);

    // Viewport-derived scaling factors so runners, enemies & crates stay consistently large (~16-18% screen height)
    // across every screen from 9:16 phones to 1080p/1440p desktop monitors.
    const aspect = height / Math.max(1, width);
    const hScale = Math.max(1.0, Math.min(1.62, height / 620));
    this.entityBoost = this.isPortrait
      ? Math.max(1.26, Math.min(1.48, aspect * 0.68)) * Math.min(1.24, hScale * 0.94)
      : 1.14 * Math.min(1.45, hScale);
    this.heroBoost = this.isPortrait
      ? Math.max(1.32, Math.min(1.52, aspect * 0.68)) * Math.min(1.24, hScale * 0.96)
      : 1.24 * hScale;
  }

  setCameraX(playerX) {
    this.camOffsetX = playerX * (this.isPortrait ? 0.11 : 0.16);
  }

  // Returns screen position and uniform depth scale (1.0 at z=0, ~0.32 portrait / ~0.21 desktop at z=Z_MAX)
  project(x, z, y = 0) {
    const clampedZ = Math.max(-8, z);
    const scale = this.zCamera / (this.zCamera + clampedZ);
    const t = (scale - this.scaleFar) / (1 - this.scaleFar);
    const sy = this.horizonY + (this.nearY - this.horizonY) * t - y * this.nearHalfWidth * scale;
    const sx = this.centerX + (x - this.camOffsetX * (1 - scale * 0.45)) * this.nearHalfWidth * scale;
    return { x: sx, y: sy, scale };
  }

  // Screen pixel width of the full road [-1, 1] at world depth z
  roadWidthAt(z) {
    const clampedZ = Math.max(-8, z);
    const scale = this.zCamera / (this.zCamera + clampedZ);
    return 2 * this.nearHalfWidth * scale;
  }

  // Convert screen X near player depth back to road X in [-1, 1]
  screenXToRoadX(screenX) {
    const raw = (screenX - this.centerX) / this.nearHalfWidth + this.camOffsetX * 0.55;
    return Math.max(-0.92, Math.min(0.92, raw));
  }
}
