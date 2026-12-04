// アプリアイコン (PNG) を生成: node tools/make-icons.mjs
// 墨色の地に白いお椀と柿色の箸。外部ライブラリなし。
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = buf => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
}
function png(size, pixel) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b] = pixel(x, y, size);
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; raw[o + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const BG = [20, 20, 20], WHITE = [250, 250, 248], ACCENT = [217, 72, 15];
// 線分までの距離
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
// 座標 0..1 で色を返す (セーフゾーン内に収める)
function shade(u, v) {
  // 箸 2本
  if (segDist(u, v, 0.60, 0.20, 0.36, 0.50) < 0.022) return ACCENT;
  if (segDist(u, v, 0.70, 0.24, 0.43, 0.52) < 0.022) return ACCENT;
  // お椀: 中心 (0.5, 0.50) 半径 0.25 の下半分 + 縁
  const dx = u - 0.5, dy = v - 0.50;
  if (dy >= 0 && Math.hypot(dx, dy) < 0.25) return WHITE;
  if (Math.abs(dy) < 0.018 && Math.abs(dx) < 0.28) return WHITE;
  // 高台
  if (v > 0.76 && v < 0.79 && Math.abs(dx) < 0.09) return WHITE;
  return BG;
}
function pixel(x, y, size) {
  const S = 4; let r = 0, g = 0, b = 0;
  for (let i = 0; i < S; i++) for (let j = 0; j < S; j++) {
    const c = shade((x + (i + 0.5) / S) / size, (y + (j + 0.5) / S) / size);
    r += c[0]; g += c[1]; b += c[2];
  }
  return [r / S / S, g / S / S, b / S / S].map(Math.round);
}

const out = new URL('../docs/', import.meta.url);
for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]]) {
  writeFileSync(new URL(name, out), png(size, pixel));
  console.log('wrote', name);
}
