#!/usr/bin/env node
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { deflateSync } from 'node:zlib';

const root = process.cwd();
const size = 1024;
const pngTargets = [
  'src-tauri/icons/icon.png',
  'templates/tauri-scaffold/src-tauri/icons/icon.png',
];
const svgTarget = 'public/favicon.svg';
const desktopIconOutputs = [
  '32x32.png',
  '128x128.png',
  '128x128@2x.png',
  'icon.icns',
  'icon.png',
];
const tauriIconOutputsToPrune = [
  '64x64.png',
  'icon.ico',
  'StoreLogo.png',
  'Square30x30Logo.png',
  'Square44x44Logo.png',
  'Square71x71Logo.png',
  'Square89x89Logo.png',
  'Square107x107Logo.png',
  'Square142x142Logo.png',
  'Square150x150Logo.png',
  'Square284x284Logo.png',
  'Square310x310Logo.png',
  'android',
  'ios',
  'mipmap-hdpi',
  'mipmap-mdpi',
  'mipmap-xhdpi',
  'mipmap-xxhdpi',
  'mipmap-xxxhdpi',
];

const transparent = [0, 0, 0, 0];
const ink = [18, 24, 38, 255];
const slate = [58, 70, 91, 255];
const teal = [20, 184, 166, 255];
const amber = [245, 158, 11, 255];
const red = [239, 68, 68, 255];
const white = [255, 255, 255, 255];

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function mix(a, b, t) {
  const u = clamp(t, 0, 1);
  return a.map((channel, index) => Math.round(channel + (b[index] - channel) * u));
}

function blendPixel(pixels, width, x, y, color, alpha = 1) {
  if (x < 0 || y < 0 || x >= width || y >= width) return;

  const index = (y * width + x) * 4;
  const sourceAlpha = clamp((color[3] / 255) * alpha, 0, 1);
  const destAlpha = pixels[index + 3] / 255;
  const outAlpha = sourceAlpha + destAlpha * (1 - sourceAlpha);

  if (outAlpha <= 0) {
    pixels.set(transparent, index);
    return;
  }

  for (let channel = 0; channel < 3; channel += 1) {
    const source = color[channel] / 255;
    const dest = pixels[index + channel] / 255;
    pixels[index + channel] = Math.round(((source * sourceAlpha) + (dest * destAlpha * (1 - sourceAlpha))) / outAlpha * 255);
  }
  pixels[index + 3] = Math.round(outAlpha * 255);
}

function roundRectDistance(x, y, left, top, width, height, radius) {
  const cx = left + width / 2;
  const cy = top + height / 2;
  const qx = Math.abs(x - cx) - width / 2 + radius;
  const qy = Math.abs(y - cy) - height / 2 + radius;
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  return outside + inside - radius;
}

function fillRoundedRect(pixels, left, top, width, height, radius, color) {
  const x0 = Math.floor(left - 2);
  const y0 = Math.floor(top - 2);
  const x1 = Math.ceil(left + width + 2);
  const y1 = Math.ceil(top + height + 2);
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const d = roundRectDistance(x + 0.5, y + 0.5, left, top, width, height, radius);
      const alpha = clamp(0.5 - d, 0, 1);
      if (alpha > 0) blendPixel(pixels, size, x, y, color, alpha);
    }
  }
}

function strokeRoundedRect(pixels, left, top, width, height, radius, color, strokeWidth) {
  const x0 = Math.floor(left - strokeWidth - 2);
  const y0 = Math.floor(top - strokeWidth - 2);
  const x1 = Math.ceil(left + width + strokeWidth + 2);
  const y1 = Math.ceil(top + height + strokeWidth + 2);
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const d = Math.abs(roundRectDistance(x + 0.5, y + 0.5, left, top, width, height, radius)) - strokeWidth / 2;
      const alpha = clamp(0.5 - d, 0, 1);
      if (alpha > 0) blendPixel(pixels, size, x, y, color, alpha);
    }
  }
}

function fillCircle(pixels, cx, cy, radius, color) {
  const x0 = Math.floor(cx - radius - 2);
  const y0 = Math.floor(cy - radius - 2);
  const x1 = Math.ceil(cx + radius + 2);
  const y1 = Math.ceil(cy + radius + 2);
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) - radius;
      const alpha = clamp(0.5 - d, 0, 1);
      if (alpha > 0) blendPixel(pixels, size, x, y, color, alpha);
    }
  }
}

function strokeLine(pixels, x1, y1, x2, y2, width, color) {
  const half = width / 2;
  const minX = Math.floor(Math.min(x1, x2) - half - 2);
  const maxX = Math.ceil(Math.max(x1, x2) + half + 2);
  const minY = Math.floor(Math.min(y1, y2) - half - 2);
  const maxY = Math.ceil(Math.max(y1, y2) + half + 2);
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;

  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const px = x + 0.5;
      const py = y + 0.5;
      const t = clamp(((px - x1) * dx + (py - y1) * dy) / len2, 0, 1);
      const nx = x1 + t * dx;
      const ny = y1 + t * dy;
      const d = Math.hypot(px - nx, py - ny) - half;
      const alpha = clamp(0.5 - d, 0, 1);
      if (alpha > 0) blendPixel(pixels, size, x, y, color, alpha);
    }
  }
}

function fillPolygon(pixels, points, color) {
  const minX = Math.floor(Math.min(...points.map((point) => point[0])) - 2);
  const maxX = Math.ceil(Math.max(...points.map((point) => point[0])) + 2);
  const minY = Math.floor(Math.min(...points.map((point) => point[1])) - 2);
  const maxY = Math.ceil(Math.max(...points.map((point) => point[1])) + 2);

  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      if (pointInPolygon(x + 0.5, y + 0.5, points)) {
        blendPixel(pixels, size, x, y, color, 1);
      }
    }
  }
}

function pointInPolygon(x, y, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const xi = points[i][0];
    const yi = points[i][1];
    const xj = points[j][0];
    const yj = points[j][1];
    const intersects = ((yi > y) !== (yj > y)) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function drawBase(pixels) {
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const d = roundRectDistance(x + 0.5, y + 0.5, 52, 52, 920, 920, 210);
      const alpha = clamp(0.5 - d, 0, 1);
      if (alpha <= 0) continue;

      const diagonal = (x + y) / (size * 2);
      const radial = Math.hypot(x - 760, y - 260) / 760;
      const base = mix([249, 251, 255, 255], [223, 248, 243, 255], diagonal * 0.75);
      const glow = mix(base, [255, 247, 224, 255], clamp(1 - radial, 0, 1) * 0.28);
      blendPixel(pixels, size, x, y, glow, alpha);
    }
  }

  strokeRoundedRect(pixels, 52, 52, 920, 920, 210, [255, 255, 255, 180], 18);
  strokeRoundedRect(pixels, 70, 70, 884, 884, 192, [71, 85, 105, 42], 4);
}

function drawGrid(pixels) {
  for (let y = 214; y <= 810; y += 96) {
    for (let x = 214; x <= 810; x += 96) {
      fillCircle(pixels, x, y, 5, [100, 116, 139, 42]);
    }
  }
}

function drawTextCard(pixels) {
  fillRoundedRect(pixels, 196, 246, 316, 238, 34, [15, 23, 42, 24]);
  fillRoundedRect(pixels, 184, 232, 316, 238, 34, [255, 255, 255, 232]);
  strokeRoundedRect(pixels, 184, 232, 316, 238, 34, [51, 65, 85, 70], 4);
  fillRoundedRect(pixels, 230, 282, 140, 22, 11, ink);
  fillRoundedRect(pixels, 230, 330, 222, 18, 9, slate);
  fillRoundedRect(pixels, 230, 372, 184, 18, 9, slate);
  fillRoundedRect(pixels, 230, 414, 236, 18, 9, slate);
}

function drawFormulaCard(pixels) {
  fillRoundedRect(pixels, 548, 364, 296, 232, 36, [15, 23, 42, 22]);
  fillRoundedRect(pixels, 536, 350, 296, 232, 36, [255, 255, 255, 226]);
  strokeRoundedRect(pixels, 536, 350, 296, 232, 36, [20, 184, 166, 100], 5);
  strokeLine(pixels, 618, 408, 704, 408, 16, ink);
  strokeLine(pixels, 618, 408, 676, 466, 16, ink);
  strokeLine(pixels, 676, 466, 620, 526, 16, ink);
  strokeLine(pixels, 620, 526, 718, 526, 16, ink);
  strokeLine(pixels, 742, 432, 782, 510, 12, teal);
  strokeLine(pixels, 784, 432, 742, 510, 12, teal);
  fillCircle(pixels, 795, 416, 12, amber);
}

function drawConnector(pixels) {
  strokeLine(pixels, 350, 690, 724, 610, 20, [239, 68, 68, 210]);
  fillPolygon(pixels, [[722, 610], [676, 582], [688, 642]], [239, 68, 68, 220]);
  fillCircle(pixels, 350, 690, 18, white);
  strokeRoundedRect(pixels, 332, 672, 36, 36, 10, red, 6);
}

function drawSelection(pixels) {
  strokeRoundedRect(pixels, 574, 622, 252, 164, 34, [37, 99, 235, 210], 6);
  fillRoundedRect(pixels, 578, 626, 244, 156, 30, [20, 184, 166, 34]);
  for (const [x, y] of [[574, 622], [826, 622], [574, 786], [826, 786]]) {
    fillRoundedRect(pixels, x - 16, y - 16, 32, 32, 8, white);
    strokeRoundedRect(pixels, x - 16, y - 16, 32, 32, 8, [37, 99, 235, 230], 5);
  }
}

function generateIconPng() {
  const pixels = new Uint8Array(size * size * 4);
  drawBase(pixels);
  drawGrid(pixels);
  drawConnector(pixels);
  drawSelection(pixels);
  drawTextCard(pixels);
  drawFormulaCard(pixels);
  return encodePng(size, size, pixels);
}

function encodePng(width, height, rgba) {
  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * stride] = 0;
    Buffer.from(rgba.buffer, y * width * 4, width * 4).copy(raw, y * stride + 1);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function pngChunk(type, data) {
  const typeBuffer = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function writeFile(path, contents) {
  const absolutePath = resolve(root, path);
  mkdirSync(dirname(absolutePath), { recursive: true });
  writeFileSync(absolutePath, contents);
  console.log(`wrote ${path}`);
}

function copyFile(source, destination) {
  const absoluteDestination = resolve(root, destination);
  mkdirSync(dirname(absoluteDestination), { recursive: true });
  copyFileSync(resolve(root, source), absoluteDestination);
  console.log(`copied ${destination}`);
}

function generateTauriDesktopIconSet(sourcePath) {
  const outputDir = dirname(resolve(root, sourcePath));
  const result = spawnSync('npx', ['tauri', 'icon', sourcePath, '-o', outputDir], {
    cwd: root,
    encoding: 'utf8',
  });

  if (result.status !== 0 || result.error) {
    const detail = result.error instanceof Error
      ? result.error.message
      : `${result.stdout}${result.stderr}`.trim();
    throw new Error(`failed to generate Tauri icon set for ${sourcePath}: ${detail}`);
  }

  for (const relativePath of tauriIconOutputsToPrune) {
    rmSync(resolve(outputDir, relativePath), { recursive: true, force: true });
  }
  for (const relativePath of desktopIconOutputs) {
    console.log(`kept ${sourcePath.replace(/icon\.png$/, relativePath)}`);
  }
}

const png = generateIconPng();
for (const target of pngTargets) {
  writeFile(target, png);
}

for (const target of pngTargets) {
  generateTauriDesktopIconSet(target);
}

for (const target of pngTargets) {
  writeFile(target, png);
}

for (const relativePath of desktopIconOutputs) {
  copyFile(`src-tauri/icons/${relativePath}`, `templates/tauri-scaffold/src-tauri/icons/${relativePath}`);
}

writeFile(svgTarget, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" data-topos-icon="spatial-document-v1">
  <rect x="52" y="52" width="920" height="920" rx="210" fill="#f9fbff"/>
  <path d="M52 742C250 586 489 743 746 356c72-108 156-153 226-170v576c0 116-94 210-210 210H262c-116 0-210-94-210-210Z" fill="#dff8f3"/>
  <path d="M176 250h640M176 346h640M176 442h640M176 538h640M176 634h640M176 730h640M250 176v640M346 176v640M442 176v640M538 176v640M634 176v640M730 176v640" stroke="#64748b" stroke-opacity=".14" stroke-width="10" stroke-linecap="round"/>
  <path d="M350 690 724 610" stroke="#ef4444" stroke-width="20" stroke-linecap="round"/>
  <path d="m722 610-46-28 12 60Z" fill="#ef4444"/>
  <rect x="578" y="626" width="244" height="156" rx="30" fill="#14b8a6" fill-opacity=".14"/>
  <rect x="574" y="622" width="252" height="164" rx="34" fill="none" stroke="#2563eb" stroke-width="6"/>
  <g fill="#fff" stroke="#2563eb" stroke-width="5">
    <rect x="558" y="606" width="32" height="32" rx="8"/>
    <rect x="810" y="606" width="32" height="32" rx="8"/>
    <rect x="558" y="770" width="32" height="32" rx="8"/>
    <rect x="810" y="770" width="32" height="32" rx="8"/>
  </g>
  <rect x="184" y="232" width="316" height="238" rx="34" fill="#fff" fill-opacity=".92" stroke="#334155" stroke-opacity=".28" stroke-width="4"/>
  <rect x="230" y="282" width="140" height="22" rx="11" fill="#121826"/>
  <rect x="230" y="330" width="222" height="18" rx="9" fill="#3a465b"/>
  <rect x="230" y="372" width="184" height="18" rx="9" fill="#3a465b"/>
  <rect x="230" y="414" width="236" height="18" rx="9" fill="#3a465b"/>
  <rect x="536" y="350" width="296" height="232" rx="36" fill="#fff" fill-opacity=".9" stroke="#14b8a6" stroke-opacity=".44" stroke-width="5"/>
  <path d="M618 408h86l-86 118h100" fill="none" stroke="#121826" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="m742 432 40 78m2-78-42 78" fill="none" stroke="#14b8a6" stroke-width="12" stroke-linecap="round"/>
  <circle cx="795" cy="416" r="12" fill="#f59e0b"/>
</svg>
`);
