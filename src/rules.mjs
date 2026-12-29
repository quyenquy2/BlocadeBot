// ============================================================================
//  rules.mjs — Luật Blocade (Quoridor-style) 9x9, 10 tường mỗi bên
//
//  Quy ước toạ độ:
//    - Bàn 9x9, ô (r,c): r = 0..8 từ TRÊN xuống, c = 0..8 từ TRÁI sang PHẢI.
//    - Người chơi 0 ("G" - Green/Xanh) đứng ở (8,4) = e1, đích là hàng 0 (hàng 9).
//    - Người chơi 1 ("R" - Red/Đỏ)   đứng ở (0,4) = e9, đích là hàng 8 (hàng 1).
//    - Người chơi 0 đi trước.
//
//  Tường (theo đúng mô hình của Blocade):
//    - Tường ngang H(r,c) (r,c = 0..7): nằm giữa hàng r và r+1, phủ cột c và c+1.
//      Chặn đi lên/xuống giữa (r,c)-(r+1,c) và (r,c+1)-(r+1,c+1).
//    - Tường dọc  V(r,c) (r,c = 0..7): nằm giữa cột c và c+1, phủ hàng r và r+1.
//      Chặn đi trái/phải giữa (r,c)-(r,c+1) và (r+1,c)-(r+1,c+1).
//    - Không chồng/lấn cùng hướng: H(r,c) xung đột H(r,c-1..c+1);
//      V(r,c) xung đột V(r-1..r+1,c).
//    - Khác hướng: chỉ cấm cắt nhau tại đúng tâm (cùng r,c). Chạm đầu / chữ T được phép.
//    - Sau khi đặt, MỌI quân phải còn ít nhất một đường tới đích của mình.
//
//  Mã nước đi (move int):
//    - 1..81   : đi quân tới ô (move-1).
//    - 128..191: đặt tường ngang H, slot = move-128 = r*8+c.
//    - 192..255: đặt tường dọc  V, slot = move-192 = r*8+c.
// ============================================================================

export const N = 9;
export const CELLS = 81;
export const WALLS_PER_PLAYER = 10;
export const GOAL_ROW = [0, 8];
export const START_CELL = [76, 4]; // (8,4) và (0,4)
export const FILES = 'abcdefghi';

// Ba "word" 27-bit: word 0 = hàng 0..2, word 1 = hàng 3..5, word 2 = hàng 6..8.
export const M27 = 0x7ffffff;
const COL0 = (1 << 0) | (1 << 9) | (1 << 18);
const COL8 = (1 << 8) | (1 << 17) | (1 << 26);
export const NC0 = (M27 & ~COL0) | 0; // bỏ bit cột 0 (chống tràn khi dịch trái)
export const NC8 = (M27 & ~COL8) | 0; // bỏ bit cột 8 (chống tràn khi dịch phải)

// Hướng: 0 = lên (r-1), 1 = xuống (r+1), 2 = trái (c-1), 3 = phải (c+1)
export const DR = [-1, 1, 0, 0];
export const DC = [0, 0, -1, 1];

// ---------------------------------------------------------------------------
// Bảng bitmask cho tường: các ô bị chặn theo từng hướng
// ---------------------------------------------------------------------------
export const HU0 = new Uint32Array(64), HU1 = new Uint32Array(64), HU2 = new Uint32Array(64);
export const HD0 = new Uint32Array(64), HD1 = new Uint32Array(64), HD2 = new Uint32Array(64);
export const VL0 = new Uint32Array(64), VL1 = new Uint32Array(64), VL2 = new Uint32Array(64);
export const VR0 = new Uint32Array(64), VR1 = new Uint32Array(64), VR2 = new Uint32Array(64);

function setCellBit(a0, a1, a2, i, cell) {
  const w = (cell / 27) | 0;
  const bit = 1 << (cell - 27 * w);
  if (w === 0) a0[i] |= bit;
  else if (w === 1) a1[i] |= bit;
  else a2[i] |= bit;
}

for (let r = 0; r < 8; r++) {
  for (let c = 0; c < 8; c++) {
    const i = r * 8 + c;
    // H(r,c): chặn đi LÊN từ (r+1,c),(r+1,c+1); chặn đi XUỐNG từ (r,c),(r,c+1)
    setCellBit(HU0, HU1, HU2, i, (r + 1) * 9 + c);
    setCellBit(HU0, HU1, HU2, i, (r + 1) * 9 + c + 1);
    setCellBit(HD0, HD1, HD2, i, r * 9 + c);
    setCellBit(HD0, HD1, HD2, i, r * 9 + c + 1);
    // V(r,c): chặn đi TRÁI từ (r,c+1),(r+1,c+1); chặn đi PHẢI từ (r,c),(r+1,c)
    setCellBit(VL0, VL1, VL2, i, r * 9 + c + 1);
    setCellBit(VL0, VL1, VL2, i, (r + 1) * 9 + c + 1);
    setCellBit(VR0, VR1, VR2, i, r * 9 + c);
    setCellBit(VR0, VR1, VR2, i, (r + 1) * 9 + c);
  }
}

// Xung đột giữa các tường (bitmask 64-bit tách lo/hi)
export const HCONF_LO = new Uint32Array(64), HCONF_HI = new Uint32Array(64);
export const VCONF_LO = new Uint32Array(64), VCONF_HI = new Uint32Array(64);
export const CROSS_LO = new Uint32Array(64), CROSS_HI = new Uint32Array(64);

function addConf(lo, hi, i, j) {
  if (j < 32) lo[i] = (lo[i] | (1 << j)) >>> 0;
  else hi[i] = (hi[i] | (1 << (j - 32))) >>> 0;
}
for (let r = 0; r < 8; r++) {
  for (let c = 0; c < 8; c++) {
    const i = r * 8 + c;
    for (let dc = -1; dc <= 1; dc++) {
      const cc = c + dc;
      if (cc >= 0 && cc < 8) addConf(HCONF_LO, HCONF_HI, i, r * 8 + cc);
    }
    for (let dr = -1; dr <= 1; dr++) {
      const rr = r + dr;
      if (rr >= 0 && rr < 8) addConf(VCONF_LO, VCONF_HI, i, rr * 8 + c);
    }
    addConf(CROSS_LO, CROSS_HI, i, i);
  }
}

// ---------------------------------------------------------------------------
// Bảng tiện ích cho từng ô
// ---------------------------------------------------------------------------
// 8 vị trí tường chạm vào một ô (4 góc × 2 hướng)
export const CELL_SLOTS = [];
for (let cell = 0; cell < 81; cell++) {
  const r = (cell / 9) | 0, c = cell - r * 9;
  const list = [];
  for (const [dr, dc] of [[-1, -1], [-1, 0], [0, -1], [0, 0]]) {
    const rr = r + dr, cc = c + dc;
    if (rr < 0 || rr > 7 || cc < 0 || cc > 7) continue;
    list.push(128 + rr * 8 + cc);       // H
    list.push(192 + rr * 8 + cc);       // V
  }
  CELL_SLOTS.push(list);
}

// Các ô kề theo 4 hướng (chỉ số ô, -1 nếu ngoài bàn)
export const NEIGHBOR = [];
for (let cell = 0; cell < 81; cell++) {
  const r = (cell / 9) | 0, c = cell - r * 9;
  const nb = [-1, -1, -1, -1];
  for (let d = 0; d < 4; d++) {
    const nr = r + DR[d], nc = c + DC[d];
    if (nr >= 0 && nr < 9 && nc >= 0 && nc < 9) nb[d] = nr * 9 + nc;
  }
  NEIGHBOR.push(nb);
}

// Các slot "neo" quanh một tường đã có (để sinh tường nối dài / kề góc)
export const ANCHOR_NEIGHBORS = [[], []];
for (let i = 0; i < 64; i++) {
  const r = (i / 8) | 0, c = i & 7;
  // Tường ngang: nối dài cùng hướng tại (r,c±2); tường dọc kề quanh (r+dr,c+dc)
  const hList = [];
  for (const dc of [-2, 2]) {
    const cc = c + dc;
    if (cc >= 0 && cc < 8) hList.push(128 + r * 8 + cc);
  }
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const rr = r + dr, cc = c + dc;
      if (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) hList.push(192 + rr * 8 + cc);
    }
  }
  ANCHOR_NEIGHBORS[0].push(hList);
  // Tường dọc: nối dài cùng hướng tại (r±2,c); tường ngang kề quanh
  const vList = [];
  for (const dr of [-2, 2]) {
    const rr = r + dr;
    if (rr >= 0 && rr < 8) vList.push(192 + rr * 8 + c);
  }
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const rr = r + dr, cc = c + dc;
      if (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) vList.push(128 + rr * 8 + cc);
    }
  }
  ANCHOR_NEIGHBORS[1].push(vList);
}

// ---------------------------------------------------------------------------
// Zobrist hash (2 nửa 32-bit)
// ---------------------------------------------------------------------------
function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s | 0;
  };
}
const rng = makeRng(0x9e3779b9);
function fillRnd(n) {
  const a = new Int32Array(n);
  for (let i = 0; i < n; i++) a[i] = rng();
  return a;
}
const ZH_L = fillRnd(64), ZH_H = fillRnd(64);
const ZV_L = fillRnd(64), ZV_H = fillRnd(64);
const ZP0_L = fillRnd(81), ZP0_H = fillRnd(81);
const ZP1_L = fillRnd(81), ZP1_H = fillRnd(81);
const ZW0_L = fillRnd(11), ZW0_H = fillRnd(11);
const ZW1_L = fillRnd(11), ZW1_H = fillRnd(11);
const ZT_L = rng(), ZT_H = rng();

// ---------------------------------------------------------------------------
// Position
// ---------------------------------------------------------------------------
export class Position {
  constructor() {
    this.p0 = START_CELL[0];
    this.p1 = START_CELL[1];
    this.w0 = WALLS_PER_PLAYER;
    this.w1 = WALLS_PER_PLAYER;
    this.hLo = 0; this.hHi = 0; // tường ngang đã đặt (64-bit)
    this.vLo = 0; this.vHi = 0; // tường dọc đã đặt (64-bit)
    // Bitmask ô bị chặn theo 4 hướng, mỗi cái 3 word 27-bit
    this.bu = [0, 0, 0];
    this.bd = [0, 0, 0];
    this.bl = [0, 0, 0];
    this.br = [0, 0, 0];
    this.turn = 0;
    this.hashLo = 0;
    this.hashHi = 0;
    this.moveCount = 0;
    this.resetHash();
  }

  resetHash() {
    let lo = 0, hi = 0;
    lo ^= ZP0_L[this.p0]; hi ^= ZP0_H[this.p0];
    lo ^= ZP1_L[this.p1]; hi ^= ZP1_H[this.p1];
    lo ^= ZW0_L[this.w0]; hi ^= ZW0_H[this.w0];
    lo ^= ZW1_L[this.w1]; hi ^= ZW1_H[this.w1];
    for (let i = 0; i < 64; i++) {
      const loBit = i < 32 ? (1 << i) : 0;
      const hiBit = i >= 32 ? (1 << (i - 32)) : 0;
      if ((this.hLo & loBit) || (this.hHi & hiBit)) { lo ^= ZH_L[i]; hi ^= ZH_H[i]; }
      if ((this.vLo & loBit) || (this.vHi & hiBit)) { lo ^= ZV_L[i]; hi ^= ZV_H[i]; }
    }
    if (this.turn) { lo ^= ZT_L; hi ^= ZT_H; }
    this.hashLo = lo;
    this.hashHi = hi;
  }
}

export function newGame() {
  return new Position();
}

export function clonePos(pos) {
  const q = new Position();
  q.p0 = pos.p0; q.p1 = pos.p1;
  q.w0 = pos.w0; q.w1 = pos.w1;
  q.hLo = pos.hLo; q.hHi = pos.hHi; q.vLo = pos.vLo; q.vHi = pos.vHi;
  q.bu[0] = pos.bu[0]; q.bu[1] = pos.bu[1]; q.bu[2] = pos.bu[2];
  q.bd[0] = pos.bd[0]; q.bd[1] = pos.bd[1]; q.bd[2] = pos.bd[2];
  q.bl[0] = pos.bl[0]; q.bl[1] = pos.bl[1]; q.bl[2] = pos.bl[2];
  q.br[0] = pos.br[0]; q.br[1] = pos.br[1]; q.br[2] = pos.br[2];
  q.turn = pos.turn;
  q.hashLo = pos.hashLo; q.hashHi = pos.hashHi;
  q.moveCount = pos.moveCount;
  return q;
}

// ---------------------------------------------------------------------------
// Truy cập tường
// ---------------------------------------------------------------------------
export function fitsH(pos, slot) {
  return ((pos.hLo & HCONF_LO[slot]) | (pos.hHi & HCONF_HI[slot]) |
          (pos.vLo & CROSS_LO[slot]) | (pos.vHi & CROSS_HI[slot])) === 0;
}
export function fitsV(pos, slot) {
  return ((pos.vLo & VCONF_LO[slot]) | (pos.vHi & VCONF_HI[slot]) |
          (pos.hLo & CROSS_LO[slot]) | (pos.hHi & CROSS_HI[slot])) === 0;
}

export function hasH(pos, slot) {
  return slot < 32 ? (pos.hLo & (1 << slot)) !== 0 : (pos.hHi & (1 << (slot - 32))) !== 0;
}
export function hasV(pos, slot) {
  return slot < 32 ? (pos.vLo & (1 << slot)) !== 0 : (pos.vHi & (1 << (slot - 32))) !== 0;
}

export function toggleH(pos, slot) {
  if (slot < 32) pos.hLo ^= (1 << slot); else pos.hHi ^= (1 << (slot - 32));
  pos.bu[0] ^= HU0[slot]; pos.bu[1] ^= HU1[slot]; pos.bu[2] ^= HU2[slot];
  pos.bd[0] ^= HD0[slot]; pos.bd[1] ^= HD1[slot]; pos.bd[2] ^= HD2[slot];
}
export function toggleV(pos, slot) {
  if (slot < 32) pos.vLo ^= (1 << slot); else pos.vHi ^= (1 << (slot - 32));
  pos.bl[0] ^= VL0[slot]; pos.bl[1] ^= VL1[slot]; pos.bl[2] ^= VL2[slot];
  pos.br[0] ^= VR0[slot]; pos.br[1] ^= VR1[slot]; pos.br[2] ^= VR2[slot];
}

// ---------------------------------------------------------------------------
// BFS khoảng cách ngắn nhất tới hàng đích (bitmask 3 word) — hàm nóng nhất
// ---------------------------------------------------------------------------
export function bfsDist(pos, cell, goalRow) {
  const bu = pos.bu, bd = pos.bd, bl = pos.bl, br = pos.br;
  const w = (cell / 27) | 0;
  const off = cell - 27 * w;
  let f0 = 0, f1 = 0, f2 = 0;
  if (w === 0) f0 = 1 << off; else if (w === 1) f1 = 1 << off; else f2 = 1 << off;

  const goalMask = goalRow === 0 ? 0x1ff : (0x1ff << 18);
  let v0 = f0, v1 = f1, v2 = f2;
  let d = 0;

  // Kiểm tra đích: hàng 0 nằm ở word0 (bit 0..8), hàng 8 nằm ở word2 (bit 18..26)
  if (goalRow === 0) {
    while (true) {
      if (f0 & goalMask) return d;
      d++;
      const u0 = ((f0 & ~bu[0]) >> 9) | (((f1 & ~bu[1]) & 0x1ff) << 18);
      const u1 = ((f1 & ~bu[1]) >> 9) | (((f2 & ~bu[2]) & 0x1ff) << 18);
      const u2 = (f2 & ~bu[2]) >> 9;
      const dn0 = ((f0 & ~bd[0]) << 9) & M27;
      const dn1 = (((f1 & ~bd[1]) << 9) & M27) | ((f0 & ~bd[0]) >> 18);
      const dn2 = (((f2 & ~bd[2]) << 9) & M27) | ((f1 & ~bd[1]) >> 18);
      const l0 = ((f0 & ~bl[0]) >> 1) & NC8;
      const l1 = ((f1 & ~bl[1]) >> 1) & NC8;
      const l2 = ((f2 & ~bl[2]) >> 1) & NC8;
      const r0 = ((f0 & ~br[0]) << 1) & NC0;
      const r1 = ((f1 & ~br[1]) << 1) & NC0;
      const r2 = ((f2 & ~br[2]) << 1) & NC0;
      f0 = (u0 | dn0 | l0 | r0) & ~v0;
      f1 = (u1 | dn1 | l1 | r1) & ~v1;
      f2 = (u2 | dn2 | l2 | r2) & ~v2;
      if ((f0 | f1 | f2) === 0) return -1;
      v0 |= f0; v1 |= f1; v2 |= f2;
    }
  } else {
    while (true) {
      if (f2 & goalMask) return d;
      d++;
      const u0 = ((f0 & ~bu[0]) >> 9) | (((f1 & ~bu[1]) & 0x1ff) << 18);
      const u1 = ((f1 & ~bu[1]) >> 9) | (((f2 & ~bu[2]) & 0x1ff) << 18);
      const u2 = (f2 & ~bu[2]) >> 9;
      const dn0 = ((f0 & ~bd[0]) << 9) & M27;
      const dn1 = (((f1 & ~bd[1]) << 9) & M27) | ((f0 & ~bd[0]) >> 18);
      const dn2 = (((f2 & ~bd[2]) << 9) & M27) | ((f1 & ~bd[1]) >> 18);
      const l0 = ((f0 & ~bl[0]) >> 1) & NC8;
      const l1 = ((f1 & ~bl[1]) >> 1) & NC8;
      const l2 = ((f2 & ~bl[2]) >> 1) & NC8;
      const r0 = ((f0 & ~br[0]) << 1) & NC0;
      const r1 = ((f1 & ~br[1]) << 1) & NC0;
      const r2 = ((f2 & ~br[2]) << 1) & NC0;
      f0 = (u0 | dn0 | l0 | r0) & ~v0;
      f1 = (u1 | dn1 | l1 | r1) & ~v1;
      f2 = (u2 | dn2 | l2 | r2) & ~v2;
      if ((f0 | f1 | f2) === 0) return -1;
      v0 |= f0; v1 |= f1; v2 |= f2;
    }
  }
}

// ---------------------------------------------------------------------------
// Bước đi: kiểm tra ô kế tiếp theo hướng có bị tường chặn không
// ---------------------------------------------------------------------------
export function stepBlocked(pos, cell, dir) {
  const w = (cell / 27) | 0;
  const bit = 1 << (cell - 27 * w);
  if (dir === 0) return (pos.bu[w] & bit) !== 0;
  if (dir === 1) return (pos.bd[w] & bit) !== 0;
  if (dir === 2) return (pos.bl[w] & bit) !== 0;
  return (pos.br[w] & bit) !== 0;
}

// ---------------------------------------------------------------------------
// Sinh nước đi của quân
// ---------------------------------------------------------------------------
export function genPawnMoves(pos, side, out) {
  const from = side === 0 ? pos.p0 : pos.p1;
  const opp = side === 0 ? pos.p1 : pos.p0;
  const fr = (from / 9) | 0, fc = from - fr * 9;

  for (let d = 0; d < 4; d++) {
    const nr = fr + DR[d], nc = fc + DC[d];
    if (nr < 0 || nr > 8 || nc < 0 || nc > 8) continue;
    const n = nr * 9 + nc;
    if (n === opp) {
      // Đối mặt: thử nhảy thẳng
      if (!stepBlocked(pos, from, d)) {
        const br = nr + DR[d], bc = nc + DC[d];
        if (br >= 0 && br <= 8 && bc >= 0 && bc <= 8 && !stepBlocked(pos, opp, d)) {
          out.push(br * 9 + bc + 1);
          continue;
        }
        // Nhảy thẳng bị chặn (tường/cạnh bàn) -> nhảy chéo sang 2 ô bên cạnh đối thủ
        if (d < 2) {
          // cặp ô bên trái/phải của đối thủ
          for (let sd = 2; sd <= 3; sd++) {
            const sr = nr + DR[sd], sc = nc + DC[sd];
            if (sr < 0 || sr > 8 || sc < 0 || sc > 8) continue;
            const s = sr * 9 + sc;
            if (s === from) continue;
            if (!stepBlocked(pos, opp, sd)) out.push(s + 1);
          }
        } else {
          // cặp ô trên/dưới của đối thủ
          for (let sd = 0; sd <= 1; sd++) {
            const sr = nr + DR[sd], sc = nc + DC[sd];
            if (sr < 0 || sr > 8 || sc < 0 || sc > 8) continue;
            const s = sr * 9 + sc;
            if (s === from) continue;
            if (!stepBlocked(pos, opp, sd)) out.push(s + 1);
          }
        }
      }
      // Nếu có tường giữa mình và đối thủ thì không thể tới ô đối thủ -> bỏ qua hướng này
      continue;
    }
    if (!stepBlocked(pos, from, d)) out.push(n + 1);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Sinh tường: kiểm tra hợp lệ đầy đủ (đệ quy không dùng; dùng cho test/CLI)
// ---------------------------------------------------------------------------
export function wallLegal(pos, move) {
  const side = pos.turn;
  if ((side === 0 ? pos.w0 : pos.w1) <= 0) return false;
  if (move < 128) return false;
  const w = move - 128;
  const orient = w >> 6;
  const slot = w & 63;
  if (orient === 0) {
    if (!fitsH(pos, slot)) return false;
    toggleH(pos, slot);
    const ok = bfsDist(pos, pos.p0, 0) >= 0 && bfsDist(pos, pos.p1, 8) >= 0;
    toggleH(pos, slot);
    return ok;
  } else {
    if (!fitsV(pos, slot)) return false;
    toggleV(pos, slot);
    const ok = bfsDist(pos, pos.p0, 0) >= 0 && bfsDist(pos, pos.p1, 8) >= 0;
    toggleV(pos, slot);
    return ok;
  }
}

// Toàn bộ nước hợp lệ (chậm nhưng đầy đủ) — dùng cho perft, test, CLI
export function legalMoves(pos) {
  const side = pos.turn;
  const out = [];
  genPawnMoves(pos, side, out);
  if ((side === 0 ? pos.w0 : pos.w1) > 0) {
    for (let slot = 0; slot < 64; slot++) {
      if (fitsH(pos, slot)) {
        toggleH(pos, slot);
        const ok = bfsDist(pos, pos.p0, 0) >= 0 && bfsDist(pos, pos.p1, 8) >= 0;
        toggleH(pos, slot);
        if (ok) out.push(128 + slot);
      }
      if (fitsV(pos, slot)) {
        toggleV(pos, slot);
        const ok = bfsDist(pos, pos.p0, 0) >= 0 && bfsDist(pos, pos.p1, 8) >= 0;
        toggleV(pos, slot);
        if (ok) out.push(192 + slot);
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Áp dụng / hoàn tác nước đi (dùng chung cho search và game)
// makeMove trả về "undo token" (với nước đi quân: ô xuất phát; tường: 0)
// ---------------------------------------------------------------------------
export function makeMove(pos, move) {
  const side = pos.turn;
  if (move < 128) {
    const to = move - 1;
    const from = side === 0 ? pos.p0 : pos.p1;
    if (side === 0) {
      pos.p0 = to;
      pos.hashLo ^= ZP0_L[from] ^ ZP0_L[to];
      pos.hashHi ^= ZP0_H[from] ^ ZP0_H[to];
    } else {
      pos.p1 = to;
      pos.hashLo ^= ZP1_L[from] ^ ZP1_L[to];
      pos.hashHi ^= ZP1_H[from] ^ ZP1_H[to];
    }
    pos.turn = 1 - side;
    pos.hashLo ^= ZT_L; pos.hashHi ^= ZT_H;
    pos.moveCount++;
    return from;
  } else {
    const w = move - 128;
    const orient = w >> 6;
    const slot = w & 63;
    if (orient === 0) {
      toggleH(pos, slot);
      pos.hashLo ^= ZH_L[slot]; pos.hashHi ^= ZH_H[slot];
    } else {
      toggleV(pos, slot);
      pos.hashLo ^= ZV_L[slot]; pos.hashHi ^= ZV_H[slot];
    }
    if (side === 0) {
      pos.w0--;
      pos.hashLo ^= ZW0_L[pos.w0 + 1] ^ ZW0_L[pos.w0];
      pos.hashHi ^= ZW0_H[pos.w0 + 1] ^ ZW0_H[pos.w0];
    } else {
      pos.w1--;
      pos.hashLo ^= ZW1_L[pos.w1 + 1] ^ ZW1_L[pos.w1];
      pos.hashHi ^= ZW1_H[pos.w1 + 1] ^ ZW1_H[pos.w1];
    }
    pos.turn = 1 - side;
    pos.hashLo ^= ZT_L; pos.hashHi ^= ZT_H;
    pos.moveCount++;
    return 0;
  }
}

export function unmakeMove(pos, move, undo) {
  // Sau makeMove, pos.turn là đối thủ; bên vừa đi là 1 - pos.turn
  const side = 1 - pos.turn;
  pos.turn = side;
  pos.hashLo ^= ZT_L; pos.hashHi ^= ZT_H;
  pos.moveCount--;
  if (move < 128) {
    const to = move - 1;
    const from = undo;
    if (side === 0) {
      pos.p0 = from;
      pos.hashLo ^= ZP0_L[from] ^ ZP0_L[to];
      pos.hashHi ^= ZP0_H[from] ^ ZP0_H[to];
    } else {
      pos.p1 = from;
      pos.hashLo ^= ZP1_L[from] ^ ZP1_L[to];
      pos.hashHi ^= ZP1_H[from] ^ ZP1_H[to];
    }
  } else {
    const w = move - 128;
    const orient = w >> 6;
    const slot = w & 63;
    if (orient === 0) {
      toggleH(pos, slot);
      pos.hashLo ^= ZH_L[slot]; pos.hashHi ^= ZH_H[slot];
    } else {
      toggleV(pos, slot);
      pos.hashLo ^= ZV_L[slot]; pos.hashHi ^= ZV_H[slot];
    }
    if (side === 0) {
      pos.w0++;
      pos.hashLo ^= ZW0_L[pos.w0 - 1] ^ ZW0_L[pos.w0];
      pos.hashHi ^= ZW0_H[pos.w0 - 1] ^ ZW0_H[pos.w0];
    } else {
      pos.w1++;
      pos.hashLo ^= ZW1_L[pos.w1 - 1] ^ ZW1_L[pos.w1];
      pos.hashHi ^= ZW1_H[pos.w1 - 1] ^ ZW1_H[pos.w1];
    }
  }
}

export function isPawnWin(side, move) {
  if (move >= 128) return false;
  const to = move - 1;
  return (((to / 9) | 0) === GOAL_ROW[side]);
}

// ---------------------------------------------------------------------------
// Ký hiệu nước đi
// ---------------------------------------------------------------------------
export function cellName(cell) {
  const r = (cell / 9) | 0, c = cell - r * 9;
  return FILES[c] + (9 - r);
}
export function parseSquare(s) {
  if (!/^[a-i][1-9]$/.test(s)) return -1;
  const c = s.charCodeAt(0) - 97;
  const rank = s.charCodeAt(1) - 48;
  return (9 - rank) * 9 + c;
}
export function moveToText(move) {
  if (move < 128) return cellName(move - 1);
  const w = move - 128;
  const orient = w >> 6;
  const slot = w & 63;
  // Ô gần a1 nhất trong 4 ô mà tường chạm vào: (r+1, c)
  const anchor = (slot >> 3) + 1;
  const c = slot & 7;
  return cellName(anchor * 9 + c) + (orient === 0 ? 'h' : 'v');
}
export function parseMove(text) {
  const s = String(text).trim().toLowerCase();
  if (/^[a-i][1-9]$/.test(s)) return parseSquare(s) + 1;
  const m = /^([a-i])([1-9])([hv])$/.exec(s);
  if (!m) return -1;
  const c = m[1].charCodeAt(0) - 97;
  const rank = m[2].charCodeAt(0) - 48;
  let r = (9 - rank) - 1;
  if (r < 0 || r > 7) return -1;
  const orient = m[3] === 'h' ? 0 : 1;
  return 128 + orient * 64 + r * 8 + c;
}

// ---------------------------------------------------------------------------
// Đường đi ngắn nhất (dùng cho sinh nước tường & debug)
// Trả về mảng ô từ quân tới ô đích (gồm cả hai đầu), hoặc null nếu không có.
// ---------------------------------------------------------------------------
const _bfsDist = new Int16Array(81);
const _bfsParent = new Int16Array(81);
const _bfsQueue = new Int32Array(81);

export function shortestPath(pos, side, maxCells = 99) {
  const start = side === 0 ? pos.p0 : pos.p1;
  const goalRow = GOAL_ROW[side];
  if (((start / 9) | 0) === goalRow) return [start];

  const dist = _bfsDist, parent = _bfsParent, q = _bfsQueue;
  dist.fill(-1);
  let qh = 0, qt = 0;
  q[qt++] = start;
  dist[start] = 0;
  parent[start] = -1;
  let goalCell = -1;
  let capped = false;

  outer:
  while (qh < qt) {
    const cur = q[qh++];
    const r = (cur / 9) | 0, c = cur - r * 9;
    for (let d = 0; d < 4; d++) {
      const nr = r + DR[d], nc = c + DC[d];
      if (nr < 0 || nr > 8 || nc < 0 || nc > 8) continue;
      const n = nr * 9 + nc;
      if (dist[n] !== -1) continue;
      if (stepBlocked(pos, cur, d)) continue;
      dist[n] = dist[cur] + 1;
      parent[n] = cur;
      if (nr === goalRow) { goalCell = n; break outer; }
      q[qt++] = n;
    }
  }
  if (goalCell < 0) return null;

  const path = [];
  for (let x = goalCell; x !== -1; x = parent[x]) path.push(x);
  path.reverse();
  if (path.length > maxCells) path.length = maxCells;
  return path;
}

// Trường khoảng cách từ một ô nguồn (dùng cho vài tiện ích / test / eval mở rộng)
export function distanceField(pos, source, out) {
  const dist = out || new Int16Array(81);
  dist.fill(-1);
  const q = new Int32Array(81);
  let qh = 0, qt = 0;
  q[qt++] = source;
  dist[source] = 0;
  while (qh < qt) {
    const cur = q[qh++];
    const r = (cur / 9) | 0, c = cur - r * 9;
    for (let d = 0; d < 4; d++) {
      const nr = r + DR[d], nc = c + DC[d];
      if (nr < 0 || nr > 8 || nc < 0 || nc > 8) continue;
      const n = nr * 9 + nc;
      if (dist[n] !== -1 || stepBlocked(pos, cur, d)) continue;
      dist[n] = dist[cur] + 1;
      q[qt++] = n;
    }
  }
  return dist;
}

export function winnerOf(pos) {
  if (((pos.p0 / 9) | 0) === GOAL_ROW[0]) return 0;
  if (((pos.p1 / 9) | 0) === GOAL_ROW[1]) return 1;
  return -1;
}

// ---------------------------------------------------------------------------
// Đường đi ngắn nhất dạng danh sách ô (dùng cho sinh nước tường)
// Trả về độ dài (số ô) và ghi các ô vào out; 0 nếu không tới được.
// ---------------------------------------------------------------------------
const _pQ = new Int32Array(81);
const _pParent = new Int16Array(81);
const _pDist = new Int16Array(81);
const _pSeen = new Uint32Array(81);
let _pSeenGen = 0;

export function bfsPath(pos, cell, goalRow, out) {
  if (((cell / 9) | 0) === goalRow) { out[0] = cell; return 1; }
  _pSeenGen++;
  const seen = _pSeen, parent = _pParent, q = _pQ;
  let qh = 0, qt = 0;
  q[qt++] = cell; seen[cell] = _pSeenGen; parent[cell] = -1;
  let goalCell = -1;
  outer:
  while (qh < qt) {
    const cur = q[qh++];
    const r = (cur / 9) | 0, c = cur - r * 9;
    if (r === goalRow) { goalCell = cur; break; }
    // lên
    if (r > 0) {
      const n = cur - 9;
      if (seen[n] !== _pSeenGen && !stepBlocked(pos, cur, 0)) { seen[n] = _pSeenGen; parent[n] = cur; q[qt++] = n; }
    }
    // xuống
    if (r < 8) {
      const n = cur + 9;
      if (seen[n] !== _pSeenGen && !stepBlocked(pos, cur, 1)) { seen[n] = _pSeenGen; parent[n] = cur; q[qt++] = n; }
    }
    // trái
    if (c > 0) {
      const n = cur - 1;
      if (seen[n] !== _pSeenGen && !stepBlocked(pos, cur, 2)) { seen[n] = _pSeenGen; parent[n] = cur; q[qt++] = n; }
    }
    // phải
    if (c < 8) {
      const n = cur + 1;
      if (seen[n] !== _pSeenGen && !stepBlocked(pos, cur, 3)) { seen[n] = _pSeenGen; parent[n] = cur; q[qt++] = n; }
    }
  }
  if (goalCell < 0) return 0;
  let len = 0;
  for (let x = goalCell; x !== -1; x = parent[x]) len++;
  let x = goalCell;
  for (let i = len - 1; i >= 0; i--) { out[i] = x; x = parent[x]; }
  return len;
}

// Các slot tường (0..63 = H, 64..127 = V) chặn bước đi từ ô `a` sang ô kề `b`.
// Ghi tối đa 2 slot vào outSlots, trả về số slot.
export function blockingSlots(a, b, outSlots) {
  const ar = (a / 9) | 0, ac = a - ar * 9;
  let n = 0;
  if (b === a - 9) {            // đi lên: tường H tại hàng ar-1
    const r = ar - 1;
    if (ac <= 7) outSlots[n++] = r * 8 + ac;
    if (ac >= 1) outSlots[n++] = r * 8 + ac - 1;
  } else if (b === a + 9) {     // đi xuống: tường H tại hàng ar
    const r = ar;
    if (ac <= 7) outSlots[n++] = r * 8 + ac;
    if (ac >= 1) outSlots[n++] = r * 8 + ac - 1;
  } else if (b === a - 1) {     // đi trái: tường V tại cột ac-1
    const c = ac - 1;
    if (ar <= 7) outSlots[n++] = 64 + ar * 8 + c;
    if (ar >= 1) outSlots[n++] = 64 + (ar - 1) * 8 + c;
  } else {                      // đi phải: tường V tại cột ac
    const c = ac;
    if (ar <= 7) outSlots[n++] = 64 + ar * 8 + c;
    if (ar >= 1) outSlots[n++] = 64 + (ar - 1) * 8 + c;
  }
  return n;
}

// ---------------------------------------------------------------------------
// Hiển thị bàn cờ (ASCII/Unicode)
// ---------------------------------------------------------------------------
export function renderBoard(pos, opts = {}) {
  const ascii = !!opts.ascii;
  const color = !!opts.color;
  const H_CH = ascii ? '=' : '═';
  const V_CH = ascii ? '#' : '║';
  const lines = [];
  const files = '  ' + [...FILES].map(f => ` ${f} `).join(' ') + '  ';
  const pipe = ascii ? '|' : '│';
  const cross = ascii ? '+' : '┼';
  const dash = ascii ? '-' : '─';

  const wallHCovers = (r, c) => {
    // ô (r,c) có nằm dưới một tường ngang H(r, c') nào không (c' = c hoặc c-1)
    const row = r - 1; // tường nằm giữa hàng row và row+1
    if (row < 0 || row > 7) return false;
    if (c < 8 && hasH(pos, row * 8 + c)) return true;
    if (c > 0 && hasH(pos, row * 8 + c - 1)) return true;
    return false;
  };
  const wallVCovers = (r, c) => {
    // có tường dọc V(r', c) hoặc V(r', c-1) phủ hàng r không
    if (c < 8) {
      if (r < 8 && hasV(pos, r * 8 + c)) return true;
      if (r > 0 && hasV(pos, (r - 1) * 8 + c)) return true;
    }
    if (c > 0) {
      if (r < 8 && hasV(pos, r * 8 + c - 1)) return true;
      if (r > 0 && hasV(pos, (r - 1) * 8 + c - 1)) return true;
    }
    return false;
  };

  const paint = (s, code) => color ? `\x1b[${code}m${s}\x1b[0m` : s;

  lines.push(files);
  for (let r = 0; r < 9; r++) {
    // đường kẻ ngang phía trên hàng r (trừ hàng 0 đã có ở dưới)
    if (r === 0) {
      let top = '  +';
      for (let c = 0; c < 9; c++) top += dash.repeat(3) + '+';
      lines.push(top);
    }
    let rowLine = `${9 - r} ${pipe}`;
    for (let c = 0; c < 9; c++) {
      const cell = r * 9 + c;
      let content = '   ';
      if (pos.p0 === cell) content = ' G ';
      else if (pos.p1 === cell) content = ' R ';
      // tô màu hàng đích nhẹ (chỉ khi bật màu)
      if (color && (r === 0 || r === 8) && content === '   ') content = paint(' · ', r === 0 ? '90' : '90');
      else if (color && content === ' G ') content = paint(content, '1;32');
      else if (color && content === ' R ') content = paint(content, '1;31');
      rowLine += content;
      if (c === 8) rowLine += pipe;
      else {
        // tường dọc giữa cột c và c+1: V(r,c) hoặc V(r-1,c)
        const vw = (r < 8 && hasV(pos, r * 8 + c)) || (r > 0 && hasV(pos, (r - 1) * 8 + c));
        rowLine += vw ? paint(V_CH, '1;33') : pipe;
      }
    }
    lines.push(rowLine);

    // đường kẻ dưới hàng r (giữa r và r+1)
    if (r < 8) {
      let sep = '  +';
      for (let c = 0; c < 9; c++) {
        const h1 = c < 8 && hasH(pos, r * 8 + c);
        const h2 = c > 0 && hasH(pos, r * 8 + c - 1);
        const covered = h1 || h2;
        sep += (covered ? paint(H_CH.repeat(3), '1;33') : dash.repeat(3));
        // nút giao: '═' nếu hai bên đều thuộc cùng/dính tường ngang, còn lại '+'
        if (c < 8) {
          const nextH1 = hasH(pos, r * 8 + c);
          const nextH2 = c + 1 > 0 && hasH(pos, r * 8 + c);
          const junctionCovered = (covered && (nextH1 || nextH2)) || (covered && h1);
          sep += junctionCovered ? (ascii ? H_CH : paint(H_CH, '1;33')) : cross;
        } else sep += '+';
      }
      lines.push(sep);
    } else {
      let bottom = '  +';
      for (let c = 0; c < 9; c++) bottom += dash.repeat(3) + '+';
      lines.push(bottom);
    }
  }
  lines.push(files);
  const side = pos.turn === 0 ? 'G (Xanh, đi lên)' : 'R (Đỏ, đi xuống)';
  lines.push(`Lượt: ${side}  |  Tường còn lại: G=${pos.w0}, R=${pos.w1}  |  Nước thứ ${pos.moveCount + 1}`);
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// FEN-like đơn giản để lưu/tải thế cờ:
//   p0,p1,w0,w1,turn|walls (vd: "e3h,d6v,...")
// ---------------------------------------------------------------------------
export function posToFen(pos) {
  const walls = [];
  for (let i = 0; i < 64; i++) {
    if (hasH(pos, i)) walls.push(moveToText(128 + i));
    if (hasV(pos, i)) walls.push(moveToText(192 + i));
  }
  return `${cellName(pos.p0)} ${cellName(pos.p1)} ${pos.w0} ${pos.w1} ${pos.turn} | ${walls.join(',')}`;
}

export function fenToPos(fen) {
  const [left, right = ''] = fen.split('|');
  const parts = left.trim().split(/\s+/);
  if (parts.length < 5) throw new Error('FEN không hợp lệ: ' + fen);
  const pos = new Position();
  pos.p0 = parseSquare(parts[0]);
  pos.p1 = parseSquare(parts[1]);
  pos.w0 = parseInt(parts[2], 10);
  pos.w1 = parseInt(parts[3], 10);
  pos.turn = parseInt(parts[4], 10);
  pos.hLo = pos.hHi = pos.vLo = pos.vHi = 0;
  pos.bu.fill(0); pos.bd.fill(0); pos.bl.fill(0); pos.br.fill(0);
  for (const w of right.split(',').map(s => s.trim()).filter(Boolean)) {
    const mv = parseMove(w);
    if (mv < 128) throw new Error('Tường không hợp lệ: ' + w);
    if (mv < 192) toggleH(pos, mv - 128); else toggleV(pos, mv - 192);
  }
  pos.moveCount = pos.hLo || pos.hHi || pos.vLo || pos.vHi ? 2 : 0; // chỉ là ước lượng
  pos.resetHash();
  return pos;
}
