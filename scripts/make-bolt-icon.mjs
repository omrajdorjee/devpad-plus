import { inflateSync, deflateSync } from 'node:zlib';
import fs from 'node:fs';

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePng(buf) {
  let off = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    }
    if (type === 'IDAT') idat.push(data);
    off += 12 + len;
    if (type === 'IEND') break;
  }
  if (bitDepth !== 8 || colorType !== 6) throw new Error(`expected 8-bit RGBA PNG`);
  const raw = inflateSync(Buffer.concat(idat));
  const bpp = 4;
  const stride = width * bpp;
  const pixels = Buffer.alloc(height * stride);
  let pos = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[pos];
    pos += 1;
    const rowStart = y * stride;
    const prevStart = (y - 1) * stride;
    for (let x = 0; x < stride; x += 1) {
      const value = raw[pos + x];
      const left = x >= bpp ? pixels[rowStart + x - bpp] : 0;
      const up = y > 0 ? pixels[prevStart + x] : 0;
      const upLeft = x >= bpp && y > 0 ? pixels[prevStart + x - bpp] : 0;
      let out;
      if (filter === 0) out = value;
      else if (filter === 1) out = value + left;
      else if (filter === 2) out = value + up;
      else if (filter === 3) out = value + Math.floor((left + up) / 2);
      else if (filter === 4) out = value + paeth(left, up, upLeft);
      else throw new Error(`unsupported PNG filter ${filter}`);
      pixels[rowStart + x] = out & 0xff;
    }
    pos += stride;
  }
  return { width, height, pixels };
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, pixels) {
  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0;
    pixels.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const src = decodePng(fs.readFileSync('build/icon.png'));
const W = src.width;
const H = src.height;
const SS = 3;
const sw = W * SS;
const sh = H * SS;

function insideRoundedRect(x, y, w, h, r) {
  const cx = Math.min(Math.max(x, r), w - r);
  const cy = Math.min(Math.max(y, r), h - r);
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= r * r;
}

function insidePolygon(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], yi = pts[i][1];
    const xj = pts[j][0], yj = pts[j][1];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function insideCapsule(x, y, x1, y1, x2, y2, radius) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const len2 = vx * vx + vy * vy;
  let t = len2 === 0 ? 0 : ((x - x1) * vx + (y - y1) * vy) / len2;
  t = Math.min(1, Math.max(0, t));
  const px = x1 + t * vx;
  const py = y1 + t * vy;
  const dx = x - px;
  const dy = y - py;
  return dx * dx + dy * dy <= radius * radius;
}

const S = (fx, fy) => [fx * sw, fy * sh];
// Classic filled bolt: wide top, zigzag waist, sharp bottom tip.
const bolt = [
  S(0.60, 0.10),
  S(0.33, 0.50),
  S(0.49, 0.50),
  S(0.40, 0.90),
  S(0.70, 0.46),
  S(0.53, 0.46),
];
// Prompt carved under the bolt in yellow: chevron arms + underscore bar.
const chevTop = [S(0.26, 0.64), S(0.325, 0.70)];
const chevBot = [S(0.325, 0.70), S(0.26, 0.76)];
const under1 = [S(0.39, 0.745), S(0.60, 0.745)];
const radius = 0.22 * sw;

const out = Buffer.alloc(W * H * 4);
for (let y = 0; y < H; y += 1) {
  for (let x = 0; x < W; x += 1) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let sy = 0; sy < SS; sy += 1) {
      for (let sx = 0; sx < SS; sx += 1) {
        const px = x * SS + sx + 0.5;
        const py = y * SS + sy + 0.5;
        let cr = 0, cg = 0, cb = 0, ca = 0;
        if (insideRoundedRect(px, py, sw, sh, radius)) {
          cr = 0; cg = 49; cb = 168; ca = 255;
          const inBolt = insidePolygon(px, py, bolt);
          const inChev =
            insideCapsule(px, py, chevTop[0][0], chevTop[0][1], chevTop[1][0], chevTop[1][1], 0.030 * sw) ||
            insideCapsule(px, py, chevBot[0][0], chevBot[0][1], chevBot[1][0], chevBot[1][1], 0.030 * sw);
          const inUnder = insideCapsule(px, py, under1[0][0], under1[0][1], under1[1][0], under1[1][1], 0.030 * sw);
          if (inChev || inUnder) {
            cr = 255; cg = 200; cb = 40;
          } else if (inBolt) {
            cr = 255; cg = 255; cb = 255;
          }
        }
        r += cr; g += cg; b += cb; a += ca;
      }
    }
    const n = SS * SS;
    const d = (y * W + x) * 4;
    out[d] = Math.round(r / n);
    out[d + 1] = Math.round(g / n);
    out[d + 2] = Math.round(b / n);
    out[d + 3] = Math.round(a / n);
  }
}

fs.writeFileSync('build/icon.png', encodePng(W, H, out));
console.log(`wrote bolt icon (${W}x${H})`);
