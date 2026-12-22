// Studio-grade border-connected chroma-key + edge despill + auto-trim + WebP optimizer
// Preserves interior neon-volt sneakers, prism visors & green alien lenses 100%!
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const sharp = require('/tmp/orion-imgtools/node_modules/sharp');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RAW_DIR = path.join(ROOT, 'assets/raw');
const OUT_DIR = path.join(ROOT, 'assets/sprites');
fs.mkdirSync(OUT_DIR, { recursive: true });

const SPRITE_SPECS = [
  // 8 Team Heroes (front + auto-cropped face-centered square avatar + dead-straight rear runner)
  { file: 'hero_valeria_front.jpg', out: 'hero_valeria_front.webp', chroma: true, maxH: 440, avatarOut: 'avatar_valeria.webp' },
  { file: 'hero_vasilisa_front.jpg', out: 'hero_vasilisa_front.webp', chroma: true, maxH: 440, avatarOut: 'avatar_vasilisa.webp' },
  { file: 'hero_natasha_front.jpg', out: 'hero_natasha_front.webp', chroma: true, maxH: 440, avatarOut: 'avatar_natasha.webp' },
  { file: 'hero_katyaz_front.jpg', out: 'hero_katyaz_front.webp', chroma: true, maxH: 440, avatarOut: 'avatar_katyaz.webp' },
  { file: 'hero_dima_front.jpg', out: 'hero_dima_front.webp', chroma: true, maxH: 440, avatarOut: 'avatar_dima.webp' },
  { file: 'hero_alena_front.jpg', out: 'hero_alena_front.webp', chroma: true, maxH: 440, avatarOut: 'avatar_alena.webp' },
  { file: 'hero_igor_front.jpg', out: 'hero_igor_front.webp', chroma: true, maxH: 440, avatarOut: 'avatar_igor.webp' },
  { file: 'hero_katya_front.jpg', out: 'hero_katya_front.webp', chroma: true, maxH: 440, avatarOut: 'avatar_katya.webp' },
  // 8 Team Heroes gun-free New Year corporate party poses
  { file: 'hero_valeria_party.jpg', out: 'hero_valeria_party.webp', chroma: true, maxH: 440 },
  { file: 'hero_vasilisa_party.jpg', out: 'hero_vasilisa_party.webp', chroma: true, maxH: 440 },
  { file: 'hero_natasha_party.jpg', out: 'hero_natasha_party.webp', chroma: true, maxH: 440 },
  { file: 'hero_katyaz_party.jpg', out: 'hero_katyaz_party.webp', chroma: true, maxH: 440 },
  { file: 'hero_dima_party.jpg', out: 'hero_dima_party.webp', chroma: true, maxH: 440 },
  { file: 'hero_alena_party.jpg', out: 'hero_alena_party.webp', chroma: true, maxH: 440 },
  { file: 'hero_igor_party.jpg', out: 'hero_igor_party.webp', chroma: true, maxH: 440 },
  { file: 'hero_katya_party.jpg', out: 'hero_katya_party.webp', chroma: true, maxH: 440 },
  { file: 'hero_valeria_back.jpg', out: 'hero_valeria_back.webp', chroma: true, maxH: 225 },
  { file: 'hero_vasilisa_back.jpg', out: 'hero_vasilisa_back.webp', chroma: true, maxH: 225 },
  { file: 'hero_natasha_back.jpg', out: 'hero_natasha_back.webp', chroma: true, maxH: 225 },
  { file: 'hero_katyaz_back.jpg', out: 'hero_katyaz_back.webp', chroma: true, maxH: 225 },
  { file: 'hero_dima_back.jpg', out: 'hero_dima_back.webp', chroma: true, maxH: 225 },
  { file: 'hero_alena_back.jpg', out: 'hero_alena_back.webp', chroma: true, maxH: 225 },
  { file: 'hero_igor_back.jpg', out: 'hero_igor_back.webp', chroma: true, maxH: 225 },
  { file: 'hero_katya_back.jpg', out: 'hero_katya_back.webp', chroma: true, maxH: 225 },
  // 6 Unique VIP Road Rewards
  { file: 'vip_mentor_badge.jpg', out: 'vip_mentor_badge.webp', chroma: true, maxH: 220 },
  { file: 'vip_coconut.jpg', out: 'vip_coconut.webp', chroma: true, maxH: 200 },
  { file: 'vip_brad_run.jpg', out: 'vip_brad_run.webp', chroma: true, maxH: 230 },
  { file: 'vip_droplet.jpg', out: 'vip_droplet.webp', chroma: true, maxH: 200 },
  { file: 'vip_snowboard.jpg', out: 'vip_snowboard.webp', chroma: true, maxH: 210 },
  { file: 'vip_shield.jpg', out: 'vip_shield.webp', chroma: true, maxH: 220 },
  // 6 Neutral Cyber-Bosses
  { file: 'boss_grinch_hv.jpg', out: 'boss_grinch_hv.webp', chroma: true, maxH: 360 },
  { file: 'boss_kraken_nova.jpg', out: 'boss_kraken_nova.webp', chroma: true, maxH: 360 },
  { file: 'boss_blocker.jpg', out: 'boss_blocker.webp', chroma: true, maxH: 360 },
  { file: 'boss_frost_golem.jpg', out: 'boss_frost_golem.webp', chroma: true, maxH: 360 },
  { file: 'boss_alert_titan.jpg', out: 'boss_alert_titan.webp', chroma: true, maxH: 360 },
  // Festive New Year Hall Backdrop
  { file: 'bg_newyear_hall.jpg', out: 'bg_newyear_hall.webp', chroma: false, maxW: 1120 },
];

function chromaKeyRGBA(data, width, height) {
  const total = width * height;
  const isBg = new Uint8Array(total);
  const visited = new Uint8Array(total);

  const isGreenBg = (idx) => {
    const o = idx * 4;
    const r = data[o];
    const g = data[o + 1];
    const b = data[o + 2];
    const maxRB = r > b ? r : b;
    const greenness = g - maxRB;
    return g > 85 && greenness > 34 && r < 155 && b < 155;
  };

  // Flood-fill BFS from all 4 image borders
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const tryPush = (idx) => {
    if (visited[idx]) return;
    visited[idx] = 1;
    if (isGreenBg(idx)) {
      isBg[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < width; x++) {
    tryPush(x);
    tryPush((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    tryPush(y * width);
    tryPush(y * width + (width - 1));
  }

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % width;
    const y = (idx - x) / width;
    if (x > 0) tryPush(idx - 1);
    if (x < width - 1) tryPush(idx + 1);
    if (y > 0) tryPush(idx - width);
    if (y < height - 1) tryPush(idx + width);
  }

  // Also clear pure chroma-green interior gaps (e.g. between arms/legs or under spoiler)
  for (let i = 0; i < total; i++) {
    if (isBg[i]) continue;
    const o = i * 4;
    const r = data[o];
    const g = data[o + 1];
    const b = data[o + 2];
    const maxRB = r > b ? r : b;
    if (g > 155 && g - maxRB > 88 && r < 95 && b < 95) {
      isBg[i] = 1;
    }
  }

  // 3-pass border distance map for silky anti-aliased edge feathering + green spill removal
  const distToBg = new Uint8Array(total);
  distToBg.fill(255);
  for (let i = 0; i < total; i++) {
    if (isBg[i]) {
      distToBg[i] = 0;
      data[i * 4 + 3] = 0;
    }
  }

  for (let pass = 1; pass <= 3; pass++) {
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = y * width + x;
        if (distToBg[idx] !== 255) continue;
        if (
          distToBg[idx - 1] === pass - 1 ||
          distToBg[idx + 1] === pass - 1 ||
          distToBg[idx - width] === pass - 1 ||
          distToBg[idx + width] === pass - 1
        ) {
          distToBg[idx] = pass;
        }
      }
    }
  }

  for (let i = 0; i < total; i++) {
    const d = distToBg[i];
    if (d >= 1 && d <= 3) {
      const o = i * 4;
      const r = data[o];
      const g = data[o + 1];
      const b = data[o + 2];
      const maxRB = r > b ? r : b;
      const greenExcess = g - maxRB;
      if (greenExcess > 8) {
        // Despill green fringe cleanly
        const keep = d === 1 ? 0.05 : d === 2 ? 0.22 : 0.45;
        data[o + 1] = Math.round(maxRB + greenExcess * keep);
        if (d === 1 && greenExcess > 18) {
          const alphaFactor = Math.max(0, Math.min(1, 1 - (greenExcess - 18) / 62));
          data[o + 3] = Math.round(data[o + 3] * alphaFactor);
        } else if (d === 2 && greenExcess > 40) {
          const alphaFactor = Math.max(0.25, Math.min(1, 1 - (greenExcess - 40) / 80));
          data[o + 3] = Math.round(data[o + 3] * alphaFactor);
        }
      }
    }
  }

  // Tight non-transparent bounding box
  let minX = width, minY = height, maxX = 0, maxY = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 20) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX <= minX || maxY <= minY) {
    return { left: 0, top: 0, width, height };
  }
  const pad = 4;
  const left = Math.max(0, minX - pad);
  const top = Math.max(0, minY - pad);
  const right = Math.min(width - 1, maxX + pad);
  const bottom = Math.min(height - 1, maxY + pad);
  return { left, top, width: right - left + 1, height: bottom - top + 1 };
}

async function processOne(spec) {
  const srcPath = path.join(RAW_DIR, spec.file);
  if (!fs.existsSync(srcPath)) {
    console.log(`SKIP (missing): ${spec.file}`);
    return;
  }

  const outPath = path.join(OUT_DIR, spec.out);
  if (!spec.chroma) {
    await sharp(srcPath)
      .resize({ width: spec.maxW, height: spec.maxH, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toFile(outPath);
    const sz = (fs.statSync(outPath).size / 1024).toFixed(1);
    console.log(`OK backdrop ${spec.out} (${sz} KB)`);
    return;
  }

  const { data, info } = await sharp(srcPath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const buf = Buffer.from(data);
  const box = chromaKeyRGBA(buf, info.width, info.height);

  const trimmedPng = await sharp(buf, { raw: { width: info.width, height: info.height, channels: 4 } })
    .extract(box)
    .png()
    .toBuffer();

  await sharp(trimmedPng)
    .resize({ width: spec.maxW, height: spec.maxH, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 80, alphaQuality: 92 })
    .toFile(outPath);

  const sz = (fs.statSync(outPath).size / 1024).toFixed(1);
  console.log(`OK sprite ${spec.out} (${box.width}x${box.height} -> ${sz} KB)`);

  // Generate crisp head-and-shoulders square avatar bust centered directly on the head!
  if (spec.avatarOut) {
    const headBandH = Math.max(10, Math.round(box.height * 0.22));
    let sumX = 0;
    let cnt = 0;
    for (let y = box.top; y < Math.min(info.height, box.top + headBandH); y++) {
      for (let x = box.left; x < box.left + box.width; x++) {
        if (buf[(y * info.width + x) * 4 + 3] > 60) {
          sumX += x - box.left;
          cnt++;
        }
      }
    }
    const headCx = cnt > 0 ? Math.round(sumX / cnt) : Math.round(box.width * 0.5);
    const bustSize = Math.min(box.width, Math.round(box.height * 0.38));
    const bustLeft = Math.max(0, Math.min(box.width - bustSize, Math.round(headCx - bustSize * 0.5)));
    const avatarPath = path.join(OUT_DIR, spec.avatarOut);
    await sharp(trimmedPng)
      .extract({ left: bustLeft, top: 0, width: bustSize, height: bustSize })
      .resize(136, 136, { fit: 'cover', position: 'top' })
      .webp({ quality: 80, alphaQuality: 92 })
      .toFile(avatarPath);
    const asz = (fs.statSync(avatarPath).size / 1024).toFixed(1);
    console.log(`OK avatar ${spec.avatarOut} (${asz} KB)`);
  }
}

for (const spec of SPRITE_SPECS) {
  await processOne(spec);
}
