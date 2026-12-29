// ============================================================================
//  race.test.mjs — Kiểm thử tablebase "đua thuần" (src/race.mjs) + eval
//
//  Bối cảnh: eval cũ dùng `dm <= dO` để kết luận người thắng khi cả hai hết
//  tường — SAI trong 144/10242 thế cờ không tường, 100% trong số đó là hai quân
//  CÙNG CỘT (hiệu ứng nhảy qua nhau). race.mjs giải chính xác bằng retrograde
//  (đã đối chiếu 0 sai / 12960 trạng thái với solver tham chiếu độc lập).
// ============================================================================

import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame } from '../src/rules.mjs';
import { solveRace, raceResult, raceFor } from '../src/race.mjs';
import { evaluate } from '../src/eval.mjs';

const sidx = (g, r, t) => (g * 81 + r) * 2 + t;

function emptyPos(g, r, t) {
  const pos = newGame();
  pos.hLo = pos.hHi = pos.vLo = pos.vHi = 0;
  pos.bu.fill(0); pos.bd.fill(0); pos.bl.fill(0); pos.br.fill(0);
  pos.p0 = g; pos.p1 = r; pos.turn = t;
  pos.w0 = 0; pos.w1 = 0;
  return pos;
}

test('Các thế cờ then chốt: kết quả đua thuần (bàn trống)', () => {
  const { res } = solveRace(0, 0, 0, 0);
  const cases = [
    ['e1/e9, G đi -> R thắng', sidx(76, 4, 0), -1],
    ['a5/a6 kề nhau, R đi -> R thắng (nhảy)', sidx(36, 27, 1), 1],
    ['a4/a6 cách 2, G đi -> R thắng', sidx(45, 27, 0), -1],
    ['a4/a6 cách 2, R đi -> G thắng (non-mover)', sidx(45, 27, 1), -1],
    ['a4/a5 kề nhau, G đi -> G thắng (nhảy)', sidx(45, 36, 0), 1],
  ];
  for (const [name, id, want] of cases) {
    assert.equal(res[id], want, name);
  }
});

test('Không có trạng thái g===r bị "giải" (ô trống 0)', () => {
  const { res } = solveRace(0, 0, 0, 0);
  for (let g = 0; g < 81; g++) {
    assert.equal(res[sidx(g, g, 0)], 0);
    assert.equal(res[sidx(g, g, 1)], 0);
  }
});

// Bản tham chiếu độc lập (quét predecessor tuần tự) — để kiểm chứng chéo
// solver retrograde (race.mjs) trên các cấu hình tường NGẪU NHIÊN.
function referenceSolve(hLo, hHi, vLo, vHi) {
  const N9 = 81;
  const GOAL = [0, 8];
  const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const wIdx = (r, c) => 8 * r + c;
  // stepBlocked: xây bitmask như rules.mjs
  const HU = [0, 0, 0], HD = [0, 0, 0], VL = [0, 0, 0], VR = [0, 0, 0];
  const set = (a, cell) => { const w = (cell / 27) | 0; a[w] |= 1 << (cell - 27 * w); };
  const has = (a, cell) => (a[(cell / 27) | 0] & (1 << (cell - ((cell / 27) | 0) * 27))) !== 0;
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    const i = r * 8 + c;
    const h = i < 32 ? ((hLo >>> i) & 1) : ((hHi >>> (i - 32)) & 1);
    const v = i < 32 ? ((vLo >>> i) & 1) : ((vHi >>> (i - 32)) & 1);
    if (h) { set(HU, (r + 1) * 9 + c); set(HU, (r + 1) * 9 + c + 1); set(HD, r * 9 + c); set(HD, r * 9 + c + 1); }
    if (v) { set(VL, r * 9 + c + 1); set(VL, (r + 1) * 9 + c + 1); set(VR, r * 9 + c); set(VR, (r + 1) * 9 + c); }
  }
  const blocked = (cell, d) => d === 0 ? has(HU, cell) : d === 1 ? has(HD, cell) : d === 2 ? has(VL, cell) : has(VR, cell);
  function targets(my, opp, out) {
    out.length = 0;
    const r = (my / 9) | 0, c = my - r * 9;
    for (let d = 0; d < 4; d++) {
      const nr = r + DIRS[d][0], nc = c + DIRS[d][1];
      if (nr < 0 || nr > 8 || nc < 0 || nc > 8) continue;
      const n = nr * 9 + nc;
      if (n === opp) {
        if (!blocked(my, d)) {
          const br = nr + DIRS[d][0], bc = nc + DIRS[d][1];
          if (br >= 0 && br <= 8 && bc >= 0 && bc <= 8 && !blocked(opp, d)) { out.push(br * 9 + bc); continue; }
          const sides = d < 2 ? [[0, -1], [0, 1]] : [[-1, 0], [1, 0]];
          for (const [sdr, sdc] of sides) {
            const sr = nr + sdr, sc = nc + sdc;
            if (sr < 0 || sr > 8 || sc < 0 || sc > 8) continue;
            const s = sr * 9 + sc;
            if (s === my) continue;
            const sd = sdr !== 0 ? (sdr === -1 ? 0 : 1) : (sdc === -1 ? 2 : 3);
            if (!blocked(opp, sd)) out.push(s);
          }
        }
        continue;
      }
      if (!blocked(my, d)) out.push(n);
    }
    return out;
  }
  const sidx = (g, r, t) => (g * 81 + r) * 2 + t;
  const state = new Uint8Array(13122);
  const outdeg = new Uint16Array(13122);
  const q = new Int32Array(13122);
  let qh = 0, qt = 0;
  const tmp = [];
  for (let g = 0; g < 81; g++) {
    const gr = (g / 9) | 0;
    if (gr === 0) continue;
    for (let r = 0; r < 81; r++) {
      const rr = (r / 9) | 0;
      if (rr === 8 || g === r) continue;
      for (let t = 0; t < 2; t++) {
        const id = sidx(g, r, t);
        const my = t === 0 ? g : r;
        const opp = t === 0 ? r : g;
        targets(my, opp, tmp);
        const k = tmp.length;
        let winNow = false;
        for (let i = 0; i < k; i++) if (((tmp[i] / 9) | 0) === GOAL[t]) { winNow = true; break; }
        if (winNow) { state[id] = 1; q[qt++] = id; continue; }
        outdeg[id] = k;
        if (k === 0) { state[id] = 2; q[qt++] = id; continue; }
      }
    }
  }
  while (qh < qt) {
    const cur = q[qh++];
    const t = cur & 1, rest = cur >> 1, r = rest % 81, g = (rest / 81) | 0;
    // quân VỪA ĐI là bên 1-t (state cur có lượt t — bên t sắp đi)
    const curPos = t === 1 ? g : r;   // quân vừa di chuyển tới đây
    const other = t === 1 ? r : g;    // quân đứng yên
    for (let p = 0; p < 81; p++) {
      // predecessor pid = (p, r, 0) nếu G vừa đi (t=1): G ở p, hợp lệ khi p không ở hàng 0
      //              pid = (g, p, 1) nếu R vừa đi (t=0): R ở p, hợp lệ khi p không ở hàng 8
      if (p === other) continue;
      if (t === 1 && ((p / 9) | 0) === 0) continue;
      if (t === 0 && ((p / 9) | 0) === 8) continue;
      const pid = t === 1 ? sidx(p, r, 0) : sidx(g, p, 1);
      if (state[pid] !== 0) continue;
      const moves = targets(p, other, tmp);
      let ok = false;
      for (const m of moves) if (m === curPos) { ok = true; break; }
      if (!ok) continue;
      outdeg[pid]--;
      if (state[cur] === 2) { state[pid] = 1; q[qt++] = pid; }
      else if (state[cur] === 1 && outdeg[pid] === 0) { state[pid] = 2; q[qt++] = pid; }
    }
  }
  return { state, sidx };
}

test('Đối chiếu chéo solver với bản tham chiếu trên cấu hình tường ngẫu nhiên', () => {
  let seed = 0xB10C;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const fits = (walls, w) => {
    for (const t of walls) {
      if (t.o === w.o) {
        if (w.o === 'h' && t.r === w.r && Math.abs(t.c - w.c) <= 1) return false;
        if (w.o === 'v' && t.c === w.c && Math.abs(t.r - w.r) <= 1) return false;
      } else if (t.r === w.r && t.c === w.c) return false;
    }
    return true;
  };
  for (let iter = 0; iter < 5; iter++) {
    const walls = [];
    for (let i = 0; i < 64; i++) {
      const wh = { r: (i >> 3), c: i & 7, o: 'h' };
      if (fits(walls, wh) && rnd() < 0.1) walls.push(wh);
      const wv = { r: (i >> 3), c: i & 7, o: 'v' };
      if (fits(walls, wv) && rnd() < 0.1) walls.push(wv);
    }
    let hLo = 0, hHi = 0, vLo = 0, vHi = 0;
    for (const w of walls) {
      if (w.o === 'h') { if (w.r * 8 + w.c < 32) hLo |= 1 << (w.r * 8 + w.c); else hHi |= 1 << (w.r * 8 + w.c - 32); }
      else { if (w.r * 8 + w.c < 32) vLo |= 1 << (w.r * 8 + w.c); else vHi |= 1 << (w.r * 8 + w.c - 32); }
    }
    const ref = referenceSolve(hLo, hHi, vLo, vHi);
    const mine = solveRace(hLo, hHi, vLo, vHi);
    let mism = 0, valid = 0;
    for (let i = 0; i < 13122; i++) {
      const rest = i >> 1, r = rest % 81, g = (rest / 81) | 0;
      if (g === r || (g / 9 | 0) === 0 || (r / 9 | 0) === 8) continue;
      valid++;
      const refW = ref.state[i] === 1 ? 1 : ref.state[i] === 2 ? -1 : 0;
      if (refW !== mine.res[i]) mism++;
    }
    assert.equal(mism, 0, `config ${iter}: ${valid} trạng thái, sai ${mism}`);
  }
});

test('raceResult khớp solveRace và eval đua thuần cho dấu đúng', () => {
  const { res } = solveRace(0, 0, 0, 0);
  const list = [76, 4, 36, 27, 45, 5, 40, 50, 2, 78];
  for (const g of list) for (const r of list) {
    if (g === r) continue;
    for (const t of [0, 1]) {
      const pos = emptyPos(g, r, t);
      const rr = raceResult(pos);
      assert.equal(rr.win, res[sidx(g, r, t)]);
      // eval phải cho dấu khớp rr.win (bên được đi)
      const sc = evaluate(pos, 99, 99);
      if (rr.win > 0) assert.ok(sc > 0, `g=${g} r=${r} t=${t} sc=${sc}`);
      else if (rr.win < 0) assert.ok(sc < 0, `g=${g} r=${r} t=${t} sc=${sc}`);
      else assert.equal(sc, 0);
    }
  }
});

test('Cache: raceFor trả về cùng table cho cùng cấu hình tường', () => {
  const a = raceFor(0, 0, 0, 0);
  const b = raceFor(0, 0, 0, 0);
  assert.equal(a, b);
  // cấu hình khác phải tạo table riêng
  const c = raceFor(1, 0, 0, 0);
  assert.notEqual(a, c);
});

test('Tốc độ giải một cấu hình hợp lý (< 300ms)', () => {
  const t0 = performance.now();
  solveRace(0, 0, 0, 0);
  const dt = performance.now() - t0;
  assert.ok(dt < 300, `mất ${dt.toFixed(0)}ms`);
});
