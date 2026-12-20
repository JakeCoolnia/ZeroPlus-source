'use strict';
/**
 * Draws Zero+'s icon (black rounded square with a blue lightning bolt outlined
 * in yellow) and encodes it as PNG or ICO, so the app needs no image files.
 */
const zlib = require('zlib');

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePng(size, rgba) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filter: none
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0; // 8-bit RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** The bolt, in units of the icon size (same shape as the in-app logo). */
const BOLT = [[0.556, 0.18], [0.3, 0.548], [0.476, 0.548], [0.412, 0.82], [0.7, 0.436], [0.524, 0.436], [0.628, 0.18]];

const segDist = (x, y, [ax, ay], [bx, by]) => {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
};
function insidePoly(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const mix = (a, b, k) => a + (b - a) * k;

/** RGBA pixels for one size, 4x supersampled. `badge` adds a red unread dot. */
function drawPixels(size, { badge = false } = {}) {
  const px = Buffer.alloc(size * size * 4);
  const r = size * 0.22; // corner radius
  const bolt = BOLT.map(([x, y]) => /** @type {[number, number]} */ ([x * size, y * size]));
  // Keep the yellow outline visible at tray sizes.
  const stroke = Math.max(size * 0.045, 1.5);
  const S = size <= 64 ? 10 : 6; // heavy supersampling for crisp, smooth edges
  const yTop = BOLT[0][1], yBot = BOLT[3][1];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let cov = 0, R = 0, G = 0, B = 0;
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const fx = x + (sx + 0.5) / S, fy = y + (sy + 0.5) / S;
          const qx = Math.max(Math.abs(fx - size / 2) - (size / 2 - r), 0);
          const qy = Math.max(Math.abs(fy - size / 2) - (size / 2 - r), 0);
          if (Math.hypot(qx, qy) > r) continue;
          cov++;
          let pr = 8, pg = 9, pb = 12; // flat black, no glow
          let d = Infinity;
          for (let i = 0; i < bolt.length; i++) d = Math.min(d, segDist(fx, fy, bolt[i], bolt[(i + 1) % bolt.length]));
          if (d <= stroke / 2) {
            pr = 255; pg = 210; pb = 63; // yellow outline
          } else if (insidePoly(fx, fy, bolt)) {
            const t = Math.min(1, Math.max(0, (fy / size - yTop) / (yBot - yTop))); // electric blue → deeper blue
            pr = mix(70, 20, t); pg = mix(170, 105, t); pb = 255;
          }
          if (badge && Math.hypot(fx - size * 0.8, fy - size * 0.2) <= size * 0.17) { pr = 248; pg = 113; pb = 113; }
          R += pr; G += pg; B += pb;
        }
      }
      if (!cov) continue;
      const i = (y * size + x) * 4;
      px[i] = Math.round(R / cov); px[i + 1] = Math.round(G / cov); px[i + 2] = Math.round(B / cov);
      px[i + 3] = Math.round((cov / (S * S)) * 255);
    }
  }
  return px;
}

function drawIcon(size, opts) {
  return encodePng(size, drawPixels(size, opts));
}

/** A Windows .ico holding PNG images at the usual sizes. */
function drawIco(sizes = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256]) {
  const pngs = sizes.map((s) => drawIcon(s));
  const head = Buffer.alloc(6);
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
  let offset = 6 + 16 * sizes.length;
  const dir = sizes.map((s, i) => {
    const e = Buffer.alloc(16);
    e[0] = s >= 256 ? 0 : s; e[1] = s >= 256 ? 0 : s;
    e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6);
    e.writeUInt32LE(pngs[i].length, 8); e.writeUInt32LE(offset, 12);
    offset += pngs[i].length;
    return e;
  });
  return Buffer.concat([head, ...dir, ...pngs]);
}

/** A small red dot with a white ring: the taskbar overlay shown when something is wrong. */
function drawDot(size = 16) {
  const px = Buffer.alloc(size * size * 4);
  const S = 8, c = size / 2, outer = size / 2 - 0.5, inner = outer - Math.max(1.5, size * 0.12);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let cov = 0, R = 0, G = 0, B = 0;
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const d = Math.hypot(x + (sx + 0.5) / S - c, y + (sy + 0.5) / S - c);
          if (d > outer) continue;
          cov++;
          if (d > inner) { R += 255; G += 255; B += 255; } else { R += 239; G += 68; B += 68; }
        }
      }
      if (!cov) continue;
      const i = (y * size + x) * 4;
      px[i] = Math.round(R / cov); px[i + 1] = Math.round(G / cov); px[i + 2] = Math.round(B / cov);
      px[i + 3] = Math.round((cov / (S * S)) * 255);
    }
  }
  return encodePng(size, px);
}

module.exports = { drawIcon, drawIco, drawDot };
