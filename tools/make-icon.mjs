// ============================================================================
//  tools/make-icon.mjs — Sinh icon.png cho PWA (512x512) bằng Node thuần
//  (không dependency: vẽ pixel → encode PNG bằng zlib + CRC32 tự viết)
//  Chạy:  node tools/make-icon.mjs
// ============================================================================

import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

const S = 512;
const px = new Uint8Array(S * S * 4); // RGBA

function set(x, y, r, g, b, a = 255) {
  if (x < 0 || y < 0 || x >= S || y >= S) return;
  const i = (y * S + x) * 4;
  px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = a;
}

function fillRect(x0, y0, x1, y1, c) {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, c[0], c[1], c[2]);
}

function roundRect(x0, y0, x1, y1, rad, c) {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      // kiểm tra 4 góc bo
      let inR = true;
      const cx = x < x0 + rad ? x0 + rad : x > x1 - rad ? x1 - rad : x;
      const cy = y < y0 + rad ? y0 + rad : y > y1 - rad ? y1 - rad : y;
      const dx = x - cx, dy = y - cy;
      if ((x < x0 + rad || x > x1 - rad) && (y < y0 + rad || y > y1 - rad)) {
        inR = dx * dx + dy * dy <= rad * rad;
      }
      if (inR) set(x, y, c[0], c[1], c[2]);
    }
  }
}

function circle(cx, cy, rad, c, ring) {
  for (let y = cy - rad; y <= cy + rad; y++) {
    for (let x = cx - rad; x <= cx + rad; x++) {
      const d2 = (x - cx) ** 2 + (y - cy) ** 2;
      if (d2 <= rad * rad) {
        if (ring && d2 > (rad - ring) * (rad - ring)) set(x, y, ring[0], ring[1], ring[2]);
        else set(x, y, c[0], c[1], c[2]);
      }
    }
  }
}

// ---------- vẽ ----------
const bg = [248, 245, 238];
const frame = [122, 90, 51];
const board = [230, 220, 196];
const line = [185, 169, 127];
const green = [90, 167, 47];
const greenD = [54, 99, 28];
const red = [176, 74, 46];
const redD = [111, 40, 24];
const wood = [138, 98, 53];

fillRect(0, 0, S - 1, S - 1, bg);                     // nền
roundRect(24, 24, S - 25, S - 25, 96, frame);          // viền gỗ
roundRect(44, 44, S - 45, S - 45, 80, board);          // mặt bàn

// lưới 9x9
const m = 64, size = S - m * 2, cell = size / 9;
for (let i = 0; i <= 9; i++) {
  const p = Math.round(m + i * cell);
  fillRect(m, p, S - m - 1, p + 1, line);              // ngang
  fillRect(p, m, p + 1, S - m - 1, line);              // dọc
}

// hai quân (tròn) + tường giữa
circle(S * 0.38, S * 0.64, S * 0.13, green, greenD);   // quân xanh
circle(S * 0.62, S * 0.36, S * 0.13, red, redD);       // quân đỏ
fillRect(S * 0.36, S * 0.485, S * 0.64, S * 0.515, wood); // tường ngang

// ---------- encode PNG ----------
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(S, 0);
ihdr.writeUInt32BE(S, 4);
ihdr[8] = 8;   // bit depth
ihdr[9] = 6;   // RGBA
// 10,11,12 = 0

const raw = Buffer.alloc(S * (S * 4 + 1));
for (let y = 0; y < S; y++) {
  raw[y * (S * 4 + 1)] = 0; // filter none
  px.subarray(y * S * 4, (y + 1) * S * 4).forEach((v, i) => { raw[y * (S * 4 + 1) + 1 + i] = v; });
}

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw)),
  chunk('IEND', Buffer.alloc(0)),
]);

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'web', 'icon.png');
writeFileSync(out, png);
console.log(`Đã tạo ${out} (${S}x${S}, ${png.length} bytes)`);
