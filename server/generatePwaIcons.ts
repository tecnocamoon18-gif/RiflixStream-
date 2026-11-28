import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

function createPng(
  width: number,
  height: number,
  drawFn: (x: number, y: number, w: number, h: number) => [number, number, number, number]
): Buffer {
  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);

  for (let y = 0; y < height; y++) {
    const rowOffset = y * stride;
    raw[rowOffset] = 0;
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = drawFn(x, y, width, height);
      const pxOffset = rowOffset + 1 + x * 4;
      raw[pxOffset] = r;
      raw[pxOffset + 1] = g;
      raw[pxOffset + 2] = b;
      raw[pxOffset + 3] = a;
    }
  }

  const compressed = zlib.deflateSync(raw);

  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c;
  }

  function crc32(buf: Buffer) {
    let crc = -1;
    for (let i = 0; i < buf.length; i++) {
      crc = (crc >>> 8) ^ table[(crc ^ buf[i]) & 0xff];
    }
    return (crc ^ -1) >>> 0;
  }

  function chunk(type: string, data: Buffer) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, 'ascii');
    const crcBuf = Buffer.alloc(4);
    const toCrc = Buffer.concat([typeBuf, data]);
    crcBuf.writeUInt32BE(crc32(toCrc), 0);
    return Buffer.concat([len, typeBuf, data, crcBuf]);
  }

  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', compressed),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function drawRiflixLogo(x: number, y: number, w: number, h: number, isMaskable = false): [number, number, number, number] {
  const nx = x / w;
  const ny = y / h;

  // Background
  const bgR = 10;
  const bgG = 11;
  const bgB = 16;

  // Check safe zone margin if maskable
  const margin = isMaskable ? 0.16 : 0.08;
  const minX = margin;
  const maxX = 1 - margin;
  const minY = margin;
  const maxY = 1 - margin;

  if (nx < minX || nx > maxX || ny < minY || ny > maxY) {
    return [bgR, bgG, bgB, 255];
  }

  // Inner normalized coordinates [0, 1]
  const ix = (nx - minX) / (maxX - minX);
  const iy = (ny - minY) / (maxY - minY);

  // Gradient badge background: deep red/crimson to dark violet
  const badgeRadius = 0.22;
  const distFromCenter = Math.hypot(ix - 0.5, iy - 0.5);

  // Red glow circle
  let r = bgR;
  let g = bgG;
  let b = bgB;

  if (distFromCenter < 0.48) {
    const t = 1 - distFromCenter / 0.48;
    r = Math.min(255, Math.floor(bgR + t * 45));
    g = Math.min(255, Math.floor(bgG + t * 12));
    b = Math.min(255, Math.floor(bgB + t * 20));
  }

  // Draw Letter "R" and Play symbol
  // Vertical stem of R: ix in [0.28, 0.40], iy in [0.22, 0.78]
  const inStem = ix >= 0.28 && ix <= 0.40 && iy >= 0.22 && iy <= 0.78;

  // Top loop of R: center (0.42, 0.38), outer radius ~0.22, inner radius ~0.10, ix >= 0.35
  const loopDx = ix - 0.40;
  const loopDy = iy - 0.37;
  const loopDist = Math.hypot(loopDx, loopDy);
  const inTopLoop = loopDist <= 0.20 && loopDist >= 0.08 && ix >= 0.35 && iy <= 0.52;

  // Diagonal leg of R: from (0.40, 0.50) to (0.68, 0.78)
  const legX = 0.40 + (iy - 0.50) * 1.0;
  const inLeg = iy >= 0.50 && iy <= 0.78 && Math.abs(ix - legX) <= 0.065;

  if (inStem || inTopLoop || inLeg) {
    // Red-to-white vibrant gradient
    const t = (ix + iy) / 1.5;
    return [
      Math.floor(255),
      Math.floor(220 + t * 35),
      Math.floor(220 + t * 35),
      255,
    ];
  }

  // Play triangle symbol in upper-right or inside: (0.64, 0.38)
  // Triangle pointing right: vertices (0.58, 0.28), (0.58, 0.46), (0.75, 0.37)
  const p1x = 0.60;
  const p1y = 0.29;
  const p2x = 0.60;
  const p2y = 0.45;
  const p3x = 0.74;
  const p3y = 0.37;

  // Triangle point check
  const d1 = (ix - p2x) * (p1y - p2y) - (p1x - p2x) * (iy - p2y);
  const d2 = (ix - p3x) * (p2y - p3y) - (p2x - p3x) * (iy - p3y);
  const d3 = (ix - p1x) * (p3y - p1y) - (p3x - p1x) * (iy - p1y);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  const inPlay = !(hasNeg && hasPos);

  if (inPlay) {
    return [229, 9, 20, 255]; // Netflix / streaming signature red
  }

  return [r, g, b, 255];
}

const pubDir = path.resolve(process.cwd(), 'public');
if (!fs.existsSync(pubDir)) {
  fs.mkdirSync(pubDir, { recursive: true });
}

fs.writeFileSync(path.join(pubDir, 'pwa-192x192.png'), createPng(192, 192, (x, y, w, h) => drawRiflixLogo(x, y, w, h, false)));
fs.writeFileSync(path.join(pubDir, 'pwa-512x512.png'), createPng(512, 512, (x, y, w, h) => drawRiflixLogo(x, y, w, h, false)));
fs.writeFileSync(path.join(pubDir, 'pwa-maskable-512x512.png'), createPng(512, 512, (x, y, w, h) => drawRiflixLogo(x, y, w, h, true)));
fs.writeFileSync(path.join(pubDir, 'apple-touch-icon.png'), createPng(180, 180, (x, y, w, h) => drawRiflixLogo(x, y, w, h, false)));

// Also create public/icon.svg
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="96" fill="#07070A"/>
  <circle cx="256" cy="256" r="180" fill="#E50914" opacity="0.15"/>
  <path d="M160 120 h100 c55 0 95 35 95 85 0 40 -25 70 -65 80 l75 107 h-55 l-68 -98 h-37 v98 h-45 z m45 42 v90 h50 c32 0 50 -18 50 -45 0 -28 -18 -45 -50 -45 z" fill="#FFFFFF"/>
  <polygon points="320,160 320,240 380,200" fill="#E50914"/>
</svg>`;
fs.writeFileSync(path.join(pubDir, 'icon.svg'), svg.trim());

console.log('Generated PWA icon assets in public/');
