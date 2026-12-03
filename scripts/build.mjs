import { build as viteBuild } from 'vite';
import { build as esbuild } from 'esbuild';
import { copyFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { deflateSync } from 'node:zlib';

const rootDir = resolve(import.meta.dirname, '..');
const distDir = resolve(rootDir, 'dist');

/**
 * Pure Node PNG generator so StudySync ships crisp vector-derived PNG icons
 * without requiring native image libraries.
 */
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function generateStudySyncIconPng(size) {
  const raw = Buffer.alloc(size * (1 + size * 4));
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.22;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0; // filter None
    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4;
      // Rounded square mask
      const dx = Math.max(0, Math.abs(x + 0.5 - cx) - (size / 2 - radius));
      const dy = Math.max(0, Math.abs(y + 0.5 - cy) - (size / 2 - radius));
      const dist = Math.hypot(dx, dy);

      if (dist > radius) {
        raw[idx] = 0;
        raw[idx + 1] = 0;
        raw[idx + 2] = 0;
        raw[idx + 3] = 0;
        continue;
      }

      // Charcoal -> Violet gradient background
      const t = (x + y) / (2 * size);
      let r = Math.round(18 + t * 18);
      let g = Math.round(20 + t * 14);
      let b = Math.round(30 + t * 28);
      let a = 255;

      // Violet ring border
      if (dist > radius - Math.max(1.2, size * 0.08)) {
        r = 139;
        g = 92;
        b = 246;
      }

      // Stylized "S" / sync node glyph in center
      const nx = (x + 0.5) / size;
      const ny = (y + 0.5) / size;
      const inTopBar = ny >= 0.26 && ny <= 0.36 && nx >= 0.30 && nx <= 0.70;
      const inMidBar = ny >= 0.45 && ny <= 0.55 && nx >= 0.30 && nx <= 0.70;
      const inBotBar = ny >= 0.64 && ny <= 0.74 && nx >= 0.30 && nx <= 0.70;
      const inUpperLeft = nx >= 0.30 && nx <= 0.41 && ny >= 0.26 && ny <= 0.55;
      const inLowerRight = nx >= 0.59 && nx <= 0.70 && ny >= 0.45 && ny <= 0.74;

      if (inTopBar || inMidBar || inBotBar || inUpperLeft || inLowerRight) {
        r = 245;
        g = 243;
        b = 255;
      }

      // Accent dot
      if (Math.hypot(nx - 0.72, ny - 0.28) <= 0.08) {
        r = 167;
        g = 139;
        b = 250;
      }

      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = a;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = deflateSync(raw);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

async function run() {
  console.log('1. Building React UI pages with Vite...');
  await viteBuild({ configFile: resolve(rootDir, 'vite.config.ts') });

  console.log('2. Bundling MV3 background service worker...');
  mkdirSync(resolve(distDir, 'background'), { recursive: true });
  await esbuild({
    entryPoints: [resolve(rootDir, 'src/background/service-worker.ts')],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'chrome120',
    outfile: resolve(distDir, 'background/service-worker.js'),
    sourcemap: false,
    minify: false
  });

  console.log('3. Bundling MV3 content scripts as self-contained IIFE bundles...');
  mkdirSync(resolve(distDir, 'content'), { recursive: true });
  const contentEntries = [
    ['src/content/adapters/leetcode/index.ts', 'content/leetcode.js'],
    ['src/content/adapters/chatgpt/index.ts', 'content/chatgpt.js'],
    ['src/content/adapters/gemini/index.ts', 'content/gemini.js']
  ];

  for (const [entry, out] of contentEntries) {
    await esbuild({
      entryPoints: [resolve(rootDir, entry)],
      bundle: true,
      format: 'iife',
      platform: 'browser',
      target: 'chrome120',
      outfile: resolve(distDir, out),
      sourcemap: false,
      minify: false
    });
  }

  console.log('4. Generating extension icons and copying manifest.json...');
  const iconsDir = resolve(distDir, 'icons');
  mkdirSync(iconsDir, { recursive: true });
  for (const size of [16, 32, 48, 128]) {
    writeFileSync(resolve(iconsDir, `icon${size}.png`), generateStudySyncIconPng(size));
  }

  const manifestSrc = resolve(rootDir, 'manifest.json');
  if (!existsSync(manifestSrc)) {
    throw new Error('manifest.json not found at workspace root');
  }
  copyFileSync(manifestSrc, resolve(distDir, 'manifest.json'));
  console.log('StudySync Brave extension built successfully into dist/');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
