// ============================================================================
//  eval.mjs — Hàm lượng giá thế cờ (góc nhìn bên sắp đi, negamax)
//
//  Thang điểm: 1 bước tiến ngắn nhất = 100 điểm ("race").
//
//  Các đặc trưng:
//    1. Chênh lệch đường đi ngắn nhất tới đích (BFS bitmask).
//    2. Giá trị kho tường còn lại (tường là "đạn" để cản đối thủ).
//    3. Cửa ngõ (gates): số cột còn thông qua đường cắt ngang giữa quân và
//       đích — ít cửa = dễ bị đối thủ chặn bằng 1 tường.
//    4. Đua thuần (cả hai hết tường): giải CHÍNH XÁC bằng tablebase
//       (src/race.mjs) — không dùng phép so `dm <= dO` vì hai quân cùng cột
//       nhảy qua nhau làm đảo người thắng (144/10242 thế cờ đo sai, 100% cùng
//       cột).
//
//  Lưu ý parity: KHÔNG cộng hằng số "tempo" cho bên được đi. Một hằng số như
//  vậy vào leaf eval khiến điểm ở gốc bị nhân với (-1)^depth — người thắng đảo
//  theo chẵn/lẻ độ sâu (thí nghiệm: depth 2->G, 3->R, 4->G, 5->R, 6->G).
//  Tempo thực tế được search xử lý qua thứ tự nước đi và nước thắng ngay.
// ============================================================================

import { bfsDist, GOAL_ROW } from './rules.mjs';
import { raceResult } from './race.mjs';

export const PARAMS = {
  race: 100,          // điểm cho 1 bước chênh lệch đường đi
  wallUnit: 90,       // giá trị 1 tường còn lại (chênh lệch kho tường)
  wallNear: 6,        // cộng thêm mỗi bậc khi quân gần đích (near < proxStart)
  proxStart: 6,
  wallUnitMin: 40,
  wallUnitMax: 160,
  gatesW: 6,          // trọng số chênh lệch số cửa ngõ (đã cap)
  gatesCap: 5,
  gatesMin: 0,        // chỉ tính phần vượt ngưỡng (0 = tính tất cả)
  raceWin: 9000,      // điểm khi đua thuần đã ngã ngũ (tablebase chính xác)
  jumpW: 0,           // (tùy chọn) thưởng khi có nước nhảy qua đầu đối thủ
};

const POP16 = new Uint8Array(1 << 16);
for (let i = 1; i < (1 << 16); i++) POP16[i] = POP16[i >> 1] + (i & 1);

function rowBits(hLo, hHi, rr) {
  // 8 bit tường ngang của hàng rr (0..7)
  const sh = rr * 8;
  if (sh === 0) return hLo & 0xff;
  if (sh < 32) return ((hLo >>> sh) | (sh > 24 ? (hHi << (32 - sh)) : 0)) & 0xff;
  return (hHi >>> (sh - 32)) & 0xff;
}

/**
 * Số cửa ngõ ít nhất giữa quân (ở `cell`) và hàng đích: với mỗi đường cắt
 * ngang trên đường tới đích, đếm số cột còn đi xuyên qua được (không bị tường
 * ngang chặn). Lấy giá trị nhỏ nhất. Bàn trống = 9.
 */
export function gatesFor(pos, cell, goalRow) {
  const r0 = (cell / 9) | 0;
  const hLo = pos.hLo, hHi = pos.hHi;
  let minG = 9;
  if (goalRow === 0) {
    for (let rr = r0 - 1; rr >= 0; rr--) {
      const bits = rowBits(hLo, hHi, rr);
      const covered = (bits | (bits << 1)) & 0x1ff;
      const open = 9 - POP16[covered];
      if (open < minG) { minG = open; if (minG === 0) break; }
    }
  } else {
    for (let rr = r0; rr <= 7; rr++) {
      const bits = rowBits(hLo, hHi, rr);
      const covered = (bits | (bits << 1)) & 0x1ff;
      const open = 9 - POP16[covered];
      if (open < minG) { minG = open; if (minG === 0) break; }
    }
  }
  return minG;
}

/** Lượng giá đầy đủ; d0, d1 là khoảng cách BFS đã biết (truyền vào để đỡ tính lại). */
export function evaluate(pos, d0, d1, P = PARAMS) {
  const me = pos.turn;
  const dm = me === 0 ? d0 : d1;
  const dO = me === 0 ? d1 : d0;
  const wm = me === 0 ? pos.w0 : pos.w1;
  const wO = me === 0 ? pos.w1 : pos.w0;

  // Đua thuần: không ai còn tường -> kết quả CHÍNH XÁC từ tablebase
  if (wm === 0 && wO === 0) {
    const rr = raceResult(pos);
    if (rr.win === 0) return 0;
    const k = Math.max(1, rr.d2w);
    return rr.win > 0 ? P.raceWin - k : -(P.raceWin - k);
  }

  let score = P.race * (dO - dm);

  // Kho tường: gần đích hơn -> tường càng đáng giá
  const near = Math.min(dm, dO);
  let unit = P.wallUnit + P.wallNear * Math.max(0, P.proxStart - near);
  if (unit < P.wallUnitMin) unit = P.wallUnitMin;
  if (unit > P.wallUnitMax) unit = P.wallUnitMax;
  score += unit * (wm - wO);

  // Cửa ngõ
  if (P.gatesW !== 0) {
    const myCell = me === 0 ? pos.p0 : pos.p1;
    const oppCell = me === 0 ? pos.p1 : pos.p0;
    let gm = gatesFor(pos, myCell, GOAL_ROW[me]);
    let go = gatesFor(pos, oppCell, GOAL_ROW[1 - me]);
    if (gm > P.gatesCap) gm = P.gatesCap;
    if (go > P.gatesCap) go = P.gatesCap;
    if (gm < P.gatesMin) gm = P.gatesMin;
    if (go < P.gatesMin) go = P.gatesMin;
    score += P.gatesW * (gm - go);
  }

  return score;
}

/** Tiện ích: tự tính khoảng cách rồi lượng giá. */
export function evaluatePos(pos, P = PARAMS) {
  return evaluate(pos, bfsDist(pos, pos.p0, 0), bfsDist(pos, pos.p1, 8), P);
}
