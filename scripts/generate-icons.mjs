import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'public/icons');
mkdirSync(outDir, { recursive: true });

const INDIGO = [79, 70, 229];
const WHITE = [255, 255, 255];
const LILAC = [167, 139, 250];

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let value = n;
    for (let k = 0; k < 8; k += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    table[n] = value >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBuffer = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function makeCanvas(size) {
  const pixels = Buffer.alloc(size * size * 4);

  function blend(px, py, color, alpha) {
    if (alpha <= 0 || px < 0 || py < 0 || px >= size || py >= size) return;
    const index = (py * size + px) * 4;
    const src = clamp(alpha, 0, 1);
    const dst = pixels[index + 3] / 255;
    const out = src + dst * (1 - src);
    if (out <= 0) return;
    for (let channel = 0; channel < 3; channel += 1) {
      const mixed = (color[channel] * src + pixels[index + channel] * dst * (1 - src)) / out;
      pixels[index + channel] = Math.round(mixed);
    }
    pixels[index + 3] = Math.round(out * 255);
  }

  function roundedRect(x, y, width, height, radius, color) {
    const centerX = x + width / 2;
    const centerY = y + height / 2;
    const halfW = width / 2 - radius;
    const halfH = height / 2 - radius;
    for (let py = Math.floor(y - 2); py <= Math.ceil(y + height + 2); py += 1) {
      for (let px = Math.floor(x - 2); px <= Math.ceil(x + width + 2); px += 1) {
        const qx = Math.abs(px + 0.5 - centerX) - halfW;
        const qy = Math.abs(py + 0.5 - centerY) - halfH;
        const distance = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
        blend(px, py, color, clamp(0.5 - distance, 0, 1));
      }
    }
  }

  function rect(x, y, width, height, color) {
    for (let py = Math.round(y); py < Math.round(y + height); py += 1) {
      for (let px = Math.round(x); px < Math.round(x + width); px += 1) {
        blend(px, py, color, 1);
      }
    }
  }

  function circle(cx, cy, radius, color) {
    for (let py = Math.floor(cy - radius - 2); py <= Math.ceil(cy + radius + 2); py += 1) {
      for (let px = Math.floor(cx - radius - 2); px <= Math.ceil(cx + radius + 2); px += 1) {
        const distance = Math.hypot(px + 0.5 - cx, py + 0.5 - cy) - radius;
        blend(px, py, color, clamp(0.5 - distance, 0, 1));
      }
    }
  }

  return { pixels, roundedRect, rect, circle };
}

function drawIcon(size, { maskable = false, square = false } = {}) {
  const canvas = makeCanvas(size);
  const { roundedRect, rect, circle } = canvas;
  if (square || maskable) {
    rect(0, 0, size, size, INDIGO);
  } else {
    roundedRect(0, 0, size, size, size * 0.23, INDIGO);
  }

  const scale = maskable ? 0.34 : 0.44;
  const width = size * scale;
  const height = size * scale;
  const bar = Math.max(2, size * (maskable ? 0.042 : 0.055));
  const left = (size - width) / 2;
  const top = (size - height) / 2;
  rect(left, top, bar, height, WHITE);
  rect(left, top, width, bar, WHITE);
  rect(left, top + height / 2 - bar / 2, width * 0.8, bar, WHITE);
  rect(left, top + height - bar, width, bar, WHITE);
  circle(size * 0.72, size * 0.29, size * (maskable ? 0.026 : 0.035), LILAC);

  return canvas.pixels;
}

function toPNG(size, pixels) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y += 1) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // no filter
    pixels.copy(raw, rowStart + 1, y * size * 4, (y + 1) * size * 4);
  }

  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const icons = [
  ['icon-192.png', 192, {}],
  ['icon-512.png', 512, {}],
  ['icon-maskable.png', 512, { maskable: true }],
  ['apple-touch-icon.png', 180, { square: true }],
];

for (const [name, size, options] of icons) {
  const png = toPNG(size, drawIcon(size, options));
  writeFileSync(resolve(outDir, name), png);
  console.log(`wrote ${name} (${size}×${size}, ${png.length} bytes)`);
}

writeFileSync(resolve(outDir, 'icon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="118" fill="#4f46e5"/>
  <g fill="#fff">
    <rect x="143" y="143" width="28" height="226" rx="6"/>
    <rect x="143" y="143" width="226" height="28" rx="6"/>
    <rect x="143" y="242" width="181" height="28" rx="6"/>
    <rect x="143" y="341" width="226" height="28" rx="6"/>
  </g>
  <circle cx="369" cy="148" r="18" fill="#a78bfa"/>
</svg>
`);
console.log('wrote icon.svg');
