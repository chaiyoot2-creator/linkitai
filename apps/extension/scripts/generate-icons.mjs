import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(__dirname, '../public/icons');
mkdirSync(outDir, { recursive: true });

// CRC32 lookup table for PNG chunks
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + width * 4);
    raw[rowStart] = 0; // filter: None
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function drawIcon(size) {
  const buf = Buffer.alloc(size * size * 4);
  const radius = size * 0.24;

  const insideRoundedRect = (x, y) => {
    const rx = Math.max(radius - x, 0, x - (size - 1 - radius));
    const ry = Math.max(radius - y, 0, y - (size - 1 - radius));
    return rx * rx + ry * ry <= radius * radius;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      if (!insideRoundedRect(x, y)) {
        buf[idx + 3] = 0;
        continue;
      }

      // Smooth emerald-to-indigo diagonal gradient
      const t = (x + y) / (2 * (size - 1));
      let r = Math.round(16 + t * (79 - 16));
      let g = Math.round(185 + t * (70 - 185));
      let b = Math.round(129 + t * (229 - 129));

      // Crisp geometric white "L" nib mark normalized to [0..1]
      const nx = (x + 0.5) / size;
      const ny = (y + 0.5) / size;

      const stem = nx >= 0.30 && nx <= 0.44 && ny >= 0.22 && ny <= 0.76;
      const foot = nx >= 0.30 && nx <= 0.72 && ny >= 0.62 && ny <= 0.76;
      const sparkDist = Math.hypot(nx - 0.68, ny - 0.31);
      const spark = sparkDist <= 0.085;

      if (stem || foot || spark) {
        r = 255;
        g = 255;
        b = 255;
      }

      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = 255;
    }
  }

  return encodePng(size, size, buf);
}

for (const size of [16, 32, 48, 128]) {
  writeFileSync(resolve(outDir, `icon${size}.png`), drawIcon(size));
}

console.log('Generated Likit AI icons (16, 32, 48, 128).');
