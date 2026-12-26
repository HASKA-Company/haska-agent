#!/usr/bin/env node
/**
 * Deterministic, zero-dependency HASKA Agent Signal icon generator.
 * Produces crisp anti-aliased multi-resolution PNGs, a valid Windows multi-size .ico,
 * a valid macOS .icns, and a clean web SVG favicon.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const desktopRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const buildDir = path.join(desktopRoot, 'build');
const webPublicDir = path.resolve(desktopRoot, '../web/public');
fs.mkdirSync(buildDir, { recursive: true });
fs.mkdirSync(webPublicDir, { recursive: true });

// CRC32 table for PNG chunks
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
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

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0; // filter type 0
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function distSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const lenSq = vx * vx + vy * vy;
  const t = lenSq > 0 ? clamp((wx * vx + wy * vy) / lenSq, 0, 1) : 0;
  const dx = px - (ax + t * vx);
  const dy = py - (ay + t * vy);
  return Math.hypot(dx, dy);
}

// Signed distance to a chamfered square centered at (0.5, 0.5)
function sdChamferSquare(x, y, halfSize, chamfer) {
  const ax = Math.abs(x - 0.5);
  const ay = Math.abs(y - 0.5);
  const box = Math.max(ax - halfSize, ay - halfSize);
  const diag = (ax + ay - (2 * halfSize - chamfer)) / Math.SQRT2;
  return Math.max(box, diag);
}

function sampleSignalPixel(u, v) {
  // Outer rounded-chamfer badge
  const outer = sdChamferSquare(u, v, 0.44, 0.13);
  if (outer > 0.015) return [0, 0, 0, 0];

  const edgeAlpha = clamp((0.012 - outer) / 0.022, 0, 1);

  // Deep architectural obsidian gradient background
  const grad = clamp((u * 0.4 + v * 0.6), 0, 1);
  let r = 10 + grad * 9;
  let g = 16 + grad * 13;
  let b = 24 + grad * 17;

  // Subtle ambient teal glow in the center
  const centerDist = Math.hypot(u - 0.5, v - 0.5);
  const glow = Math.exp(-centerDist * centerDist * 7.5) * 0.24;
  r += 16 * glow;
  g += 170 * glow;
  b += 150 * glow;

  // Precision chamfered inner border stroke
  const ringDist = Math.abs(sdChamferSquare(u, v, 0.39, 0.11));
  const ringCov = clamp((0.018 - ringDist) / 0.012, 0, 1);
  if (ringCov > 0) {
    r = r * (1 - ringCov) + 28 * ringCov;
    g = g * (1 - ringCov) + 188 * ringCov;
    b = b * (1 - ringCov) + 162 * ringCov;
  }

  // HASKA SIGNAL geometric conduits forming the crisp architectural 'H' symbol
  const segments = [
    [0.33, 0.27, 0.33, 0.73], // Left vertical rail
    [0.67, 0.27, 0.67, 0.73], // Right vertical rail
    [0.33, 0.50, 0.67, 0.50], // Signal bridge
    [0.33, 0.27, 0.44, 0.27], // Top-left signal crown
    [0.56, 0.73, 0.67, 0.73], // Bottom-right signal anchor
  ];

  let minSeg = 999;
  for (const [ax, ay, bx, by] of segments) {
    const d = distSegment(u, v, ax, ay, bx, by);
    if (d < minSeg) minSeg = d;
  }

  // Soft conduit halo
  const halo = Math.exp(-minSeg * minSeg * 320) * 0.35;
  r += 32 * halo;
  g += 220 * halo;
  b += 195 * halo;

  // Crisp stroke
  const strokeCov = clamp((0.036 - minSeg) / 0.014, 0, 1);
  if (strokeCov > 0) {
    const t = clamp(1 - v, 0, 1);
    const sr = 26 + t * 44;
    const sg = 185 + t * 50;
    const sb = 160 + t * 48;
    r = r * (1 - strokeCov) + sr * strokeCov;
    g = g * (1 - strokeCov) + sg * strokeCov;
    b = b * (1 - strokeCov) + sb * strokeCov;
  }

  // Luminous constellation vertices (nodes)
  const nodes = [
    [0.33, 0.27],
    [0.67, 0.27],
    [0.33, 0.73],
    [0.67, 0.73],
    [0.50, 0.50],
  ];
  for (const [nx, ny] of nodes) {
    const nd = Math.hypot(u - nx, v - ny);
    const nCov = clamp((0.042 - nd) / 0.012, 0, 1);
    if (nCov > 0) {
      r = r * (1 - nCov) + 225 * nCov;
      g = g * (1 - nCov) + 252 * nCov;
      b = b * (1 - nCov) + 247 * nCov;
    }
  }

  return [
    Math.round(clamp(r, 0, 255)),
    Math.round(clamp(g, 0, 255)),
    Math.round(clamp(b, 0, 255)),
    Math.round(clamp(edgeAlpha * 255, 0, 255)),
  ];
}

function renderIconPng(size) {
  const rgba = Buffer.alloc(size * size * 4);
  // 2x2 supersampling for crisp anti-aliased edges across all sizes (16px to 512px)
  const offsets = [0.25, 0.75];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let rr = 0, gg = 0, bb = 0, aa = 0;
      for (const oy of offsets) {
        for (const ox of offsets) {
          const [r, g, b, a] = sampleSignalPixel((x + ox) / size, (y + oy) / size);
          rr += r;
          gg += g;
          bb += b;
          aa += a;
        }
      }
      const idx = (y * size + x) * 4;
      rgba[idx] = Math.round(rr / 4);
      rgba[idx + 1] = Math.round(gg / 4);
      rgba[idx + 2] = Math.round(bb / 4);
      rgba[idx + 3] = Math.round(aa / 4);
    }
  }
  return encodePng(size, size, rgba);
}

function buildIco(entries) {
  // ICONDIR header (6 bytes) + ICONDIRENTRY (16 bytes each) + embedded PNG payloads
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // icon type
  header.writeUInt16LE(entries.length, 4);

  let offset = 6 + entries.length * 16;
  const dirEntries = [];
  for (const { size, png } of entries) {
    const e = Buffer.alloc(16);
    e[0] = size >= 256 ? 0 : size;
    e[1] = size >= 256 ? 0 : size;
    e[2] = 0;
    e[3] = 0;
    e.writeUInt16LE(1, 4); // planes
    e.writeUInt16LE(32, 6); // bpp
    e.writeUInt32LE(png.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += png.length;
    dirEntries.push(e);
  }
  return Buffer.concat([header, ...dirEntries, ...entries.map((x) => x.png)]);
}

function buildIcns(entries) {
  const chunks = entries.map(({ type, png }) => {
    const hdr = Buffer.alloc(8);
    hdr.write(type, 0, 4, 'ascii');
    hdr.writeUInt32BE(png.length + 8, 4);
    return Buffer.concat([hdr, png]);
  });
  const body = Buffer.concat(chunks);
  const fileHdr = Buffer.alloc(8);
  fileHdr.write('icns', 0, 4, 'ascii');
  fileHdr.writeUInt32BE(body.length + 8, 4);
  return Buffer.concat([fileHdr, body]);
}

const sizes = [16, 32, 48, 64, 128, 256, 512];
const pngBySize = new Map();
for (const size of sizes) {
  pngBySize.set(size, renderIconPng(size));
}

fs.writeFileSync(path.join(buildDir, 'icon.png'), pngBySize.get(512));
fs.writeFileSync(
  path.join(buildDir, 'icon.ico'),
  buildIco([16, 32, 48, 64, 128, 256].map((size) => ({ size, png: pngBySize.get(size) }))),
);
fs.writeFileSync(
  path.join(buildDir, 'icon.icns'),
  buildIcns([
    { type: 'ic07', png: pngBySize.get(128) },
    { type: 'ic08', png: pngBySize.get(256) },
    { type: 'ic09', png: pngBySize.get(512) },
  ]),
);

const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
  <defs>
    <linearGradient id="hs-bg" x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#0d1520"/>
      <stop offset="100%" stop-color="#132132"/>
    </linearGradient>
    <linearGradient id="hs-stroke" x1="18" y1="14" x2="46" y2="50" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#48efd5"/>
      <stop offset="100%" stop-color="#149f88"/>
    </linearGradient>
  </defs>
  <polygon points="15,4 49,4 60,15 60,49 49,60 15,60 4,49 4,15" fill="url(#hs-bg)" stroke="#1bb99f" stroke-width="2.5"/>
  <path d="M21 17V47M43 17V47M21 32H43M21 17H28M36 47H43" stroke="url(#hs-stroke)" stroke-width="4.2" stroke-linecap="round"/>
  <circle cx="21" cy="17" r="2.8" fill="#e6fffb"/>
  <circle cx="43" cy="17" r="2.8" fill="#e6fffb"/>
  <circle cx="21" cy="47" r="2.8" fill="#e6fffb"/>
  <circle cx="43" cy="47" r="2.8" fill="#e6fffb"/>
  <circle cx="32" cy="32" r="3" fill="#e6fffb"/>
</svg>
`;
fs.writeFileSync(path.join(webPublicDir, 'favicon.svg'), faviconSvg, 'utf8');

console.log('Generated HASKA Agent icons: icon.png (512px), icon.ico (6 sizes), icon.icns (3 sizes), favicon.svg.');
