// Bundles modular ES source files AND all optimized 3D WebP sprites into a single self-contained play.html
// suitable for BB inline-vis and offline distribution!
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));

const FILES_IN_ORDER = [
  'src/config/theme.js',
  'src/config/heroes.js',
  'src/config/dialogues.js',
  'src/config/weapons.js',
  'src/config/sectors.js',
  'src/assets/sprites.js',
  'src/audio/sound.js',
  'src/state/storage.js',
  'src/engine/projection.js',
  'src/engine/game.js',
  'src/render/renderer.js',
  'src/ui/dialogueView.js',
  'src/ui/alkobufetView.js',
  'src/ui/heroSelectView.js',
  'src/ui/endingView.js',
  'src/ui/mapView.js',
  'src/main.js',
];

function stripModuleSyntax(code) {
  return code
    .replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];\s*$/gm, '')
    .replace(/^\s*export\s+(?=(const|let|var|function|class)\b)/gm, '');
}

const spritesDir = path.join(ROOT, 'assets/sprites');
const spriteMap = {};
if (fs.existsSync(spritesDir)) {
  for (const file of fs.readdirSync(spritesDir)) {
    if (!file.endsWith('.webp')) continue;
    const key = file.replace(/\.webp$/, '');
    const b64 = fs.readFileSync(path.join(spritesDir, file)).toString('base64');
    spriteMap[key] = `data:image/webp;base64,${b64}`;
  }
}

const bundledJs = FILES_IN_ORDER.map((rel) => {
  const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  return `// ===== ${rel} =====\n${stripModuleSyntax(src)}`;
}).join('\n\n');

const baseCss = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');

const inlineOverrides = `
/* Inline-vis & embed overrides */
html, body {
  height: auto !important;
  background: transparent !important;
  overflow: visible !important;
  margin: 0 !important;
  padding: 0 !important;
}

#app {
  width: 100%;
  height: 700px;
  border-radius: var(--radius, 18px);
  overflow: hidden;
  background: #04020b;
  box-shadow: 0 14px 40px rgba(0, 0, 0, 0.6), 0 0 28px rgba(168, 85, 247, 0.16);
  border: 1px solid rgba(226, 214, 255, 0.18);
}

@media (max-width: 720px) {
  #app {
    height: 720px;
  }
}
`;

const html = `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
  <title>ORION RUN 2027</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500;700;800&family=Rubik:wght@600;700;800;900&family=Space+Grotesk:wght@500;700&display=swap" rel="stylesheet" />
  <style>
${baseCss}
${inlineOverrides}
  </style>
</head>
<body>
  <div id="app" tabindex="0"></div>
  <script>
window.__ORION_SPRITES__ = ${JSON.stringify(spriteMap)};
(() => {
'use strict';
${bundledJs}
})();
  </script>
</body>
</html>
`;

const outPath = path.join(ROOT, 'play.html');
fs.writeFileSync(outPath, html, 'utf8');
const kb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
console.log(`Built play.html (${kb} KB, ${Object.keys(spriteMap).length} 3D sprites embedded)`);
