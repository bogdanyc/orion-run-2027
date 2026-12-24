// Central 3D WebP asset registry & preloader for ORION RUN: НОВОГОДНИЙ ПРОРЫВ.
// Loads from window.__ORION_SPRITES__ (embedded data URIs in play.html)
// or relative ./assets/sprites/*.webp when hosted on HTTP / GitHub Pages.

export const ASSET_KEYS = [
  // 8 Team Heroes (front with blaster, gun-free party pose, rear-running, portrait avatars)
  'hero_valeria_front', 'hero_valeria_party', 'hero_valeria_back', 'avatar_valeria',
  'hero_vasilisa_front', 'hero_vasilisa_party', 'hero_vasilisa_back', 'avatar_vasilisa',
  'hero_natasha_front', 'hero_natasha_party', 'hero_natasha_back', 'avatar_natasha',
  'hero_katyaz_front', 'hero_katyaz_party', 'hero_katyaz_back', 'avatar_katyaz',
  'hero_dima_front', 'hero_dima_party', 'hero_dima_back', 'avatar_dima',
  'hero_alena_front', 'hero_alena_party', 'hero_alena_back', 'avatar_alena',
  'hero_igor_front', 'hero_igor_party', 'hero_igor_back', 'avatar_igor',
  'hero_katya_front', 'hero_katya_party', 'hero_katya_back', 'avatar_katya',
  // Per-hero VIP Road Rewards
  'vip_mentor_badge',
  'vip_bike_rear',
  'vip_brad_run',
  'boss_brad',
  'vip_droplet',
  'vip_snowboard',
  'snowboard_team_rear',
  'vip_shield',
  'ferrari_rear',
  // Enemies & Neutral Cyber-Bosses + Final ChatGPT Boss
  'enemy_bug',
  'enemy_tank',
  'enemy_bufet_pickles',
  'enemy_bufet_scales',
  'boss_mech',
  'boss_grinch_hv',
  'boss_kraken_nova',
  'boss_blocker',
  'boss_frost_golem',
  'boss_alert_titan',
  'boss_bufet_samovar',
  'boss_chatgpt',
  // World Props & Backdrops
  'crate_container',
  'crate_bufet_shashlik',
  'barrel_emp',
  'barrel_bufet_nastoyka',
  'island_platform',
  'bg_chamber',
  'bg_newyear_hall',
  'bg_alkobufet',
];

const imageCache = new Map();

export function getAssetUrl(key) {
  if (typeof window !== 'undefined' && window.__ORION_SPRITES__ && window.__ORION_SPRITES__[key]) {
    return window.__ORION_SPRITES__[key];
  }
  return `./assets/sprites/${key}.webp`;
}

export function getSprite(key) {
  let img = imageCache.get(key);
  if (!img && typeof Image !== 'undefined') {
    img = new Image();
    img.decoding = 'async';
    img.src = getAssetUrl(key);
    imageCache.set(key, img);
  }
  if (img && img.complete && img.naturalWidth > 0) {
    return img;
  }
  return null;
}

export function preloadAllSprites() {
  if (typeof Image === 'undefined') return Promise.resolve();
  return Promise.all(
    ASSET_KEYS.map(
      (key) =>
        new Promise((resolve) => {
          const existing = imageCache.get(key);
          if (existing && existing.complete) {
            resolve();
            return;
          }
          const img = existing || new Image();
          img.decoding = 'async';
          img.onload = () => resolve();
          img.onerror = () => resolve();
          img.src = getAssetUrl(key);
          imageCache.set(key, img);
        })
    )
  );
}
