// ============================================================================
//  search.mjs — Alpha-beta negamax cho Blocade
//
//  Đặc điểm:
//    - Iterative deepening + PVS (principal variation search) + LMR nhẹ.
//    - Transposition table (bảng băm tĩnh, 2 khóa 32-bit, cờ EXACT/LOWER/UPPER).
//    - Sinh nước tường thông minh 2 tầng:
//        Tier A: mọi tường chặn một cạnh trên đường ngắn nhất của đối thủ
//                (bao trùm TOÀN BỘ tường có thể làm chậm đối thủ ngay lập tức),
//                kèm mức thiệt hại thực tế (damage = dist mới - dist cũ).
//        Tier B: tường cấu trúc (chặn ngõ vào hàng đích, quanh quân đối thủ,
//                nối dài/tiếp giáp tường đã có gần đường đi của đối thủ).
//    - Khoảng cách BFS của hai bên được truyền xuống con (không tính lại ở eval).
//    - Kiểm tra thắng ngay bằng nước đi quân; gia hạn khi gần đích.
//    - Chống lặp thế cờ (repetition) bằng băm đường đi.
// ============================================================================

import {
  Position, clonePos, bfsDist, bfsPath, blockingSlots, genPawnMoves,
  makeMove, unmakeMove, toggleH, toggleV, fitsH, fitsV, hasH, hasV,
  GOAL_ROW, M27, NC0, NC8, cellName, moveToText,
} from './rules.mjs';
import { evaluate, PARAMS } from './eval.mjs';

export const MATE = 100000;
const MATE_BOUND = 90000;
const INF = 1e9;
const MAX_PLY = 72;
const MAX_MOVES = 128;
const STOP = { stop: true };

// Hình học ô 2x2 của từng slot tường (để lọc theo vùng gần đường đi)
// slot 0..63: H(r,c); 64..127: V(r,c). 4 ô: (r,c),(r,c+1),(r+1,c),(r+1,c+1)

export const SEARCH_DEFAULTS = {
  maxDepth: 20,
  timeMs: 1500,
  nodeLimit: 0,
  extDist: 2,
  maxExt: 6,
  tierBDeep: 14,     // số tường Tier B giữ lại khi depth >= 5
  tierBMid: 10,      // depth 3..4
  tierBShallow: 5,   // depth <= 2
  lmrStart: 4,
  lmrLate: 12,
  params: PARAMS,
  verbose: false,
};

export class Searcher {
  constructor(opts = {}) {
    this.opts = { ...SEARCH_DEFAULTS, ...opts };
    // --- bảng băm ---
    const bits = this.opts.ttBits ?? 20;
    this.ttMask = (1 << bits) - 1;
    const n = 1 << bits;
    this.ttKeyLo = new Uint32Array(n);
    this.ttKeyHi = new Uint32Array(n);
    this.ttMove = new Int32Array(n);
    this.ttScore = new Int32Array(n);
    this.ttDepth = new Int8Array(n);
    this.ttFlag = new Uint8Array(n);
    this.ttGen = new Uint8Array(n);
    this.gen = 1;

    // --- pool theo ply ---
    const poolSize = MAX_PLY * MAX_MOVES;
    this.poolMoves = new Int32Array(poolSize);
    this.poolScores = new Int32Array(poolSize);
    this.poolOwn = new Int16Array(poolSize);
    this.poolOpp = new Int16Array(poolSize);
    this.poolKind = new Int8Array(poolSize); // 0 quân, 1 Tier A, 2 Tier B
    this.pawnPool = new Int32Array(MAX_PLY * 8);
    this.pathLo = new Int32Array(MAX_PLY + 2);
    this.pathHi = new Int32Array(MAX_PLY + 2);

    // --- lịch sử / killer ---
    this.hist = new Int32Array(2 * 256);
    this.killer = new Int32Array(MAX_PLY * 2 * 2); // [ply][2][2 hướng]? đơn giản: (ply*2+idx)*2 + side
    this.histScale = 10;

    // --- scratch ---
    this.pawnTmp = [];
    this.slotTmp = new Int32Array(4);
    this.pathTmpA = new Int16Array(81);
    this.pathTmpB = new Int16Array(81);
    this.seen = new Uint32Array(128);
    this.seenGen = 0;
    this.tierAList = new Int32Array(128);
    this.tierBList = new Int32Array(128);
    this.tierBScore = new Int32Array(128);
    this.near = new Uint8Array(81);
    this.nearGen = 0;
    this.bbTmp = new Int32Array(8);

    this.nodes = 0;
    this.deadline = Infinity;
    this.nodeLimit = 0;
    this.stopped = false;
  }

  resetHeuristics() {
    this.hist.fill(0);
    this.killer.fill(0);
  }

  /** Đặt lại thời gian/ngân sách cho một lần tìm kiếm. */
  startClock(timeMs, nodeLimit) {
    this.startTime = performance.now();
    this.deadline = timeMs > 0 ? this.startTime + timeMs : Infinity;
    this.nodeLimit = nodeLimit > 0 ? nodeLimit : 0;
    this.nodes = 0;
    this.stopped = false;
    this.gen = (this.gen + 1) & 0xff;
    if (this.gen === 0) { this.ttGen.fill(0); this.gen = 1; }
  }

  checkTime() {
    if ((this.nodes & 511) === 0) {
      if (this.nodes >= this.nodeLimit && this.nodeLimit > 0) { this.stopped = true; throw STOP; }
      if (performance.now() > this.deadline) { this.stopped = true; throw STOP; }
    }
  }

  // --------------------------------------------------------------------------
  // Sinh nước tường (ghi vào pool tại offset `off`), trả về số nước đã thêm.
  // kb: số tường Tier B tối đa; kb < 0 nghĩa là thêm cả các tường còn lại.
  // --------------------------------------------------------------------------
  genWalls(pos, side, dm, dO, off, cnt, kb, depth, ply = 0) {
    const wLeft = side === 0 ? pos.w0 : pos.w1;
    if (wLeft <= 0) return cnt;
    const opp = 1 - side;
    const ownPawn = side === 0 ? pos.p0 : pos.p1;
    const oppPawn = side === 0 ? pos.p1 : pos.p0;
    const oppGoalRow = GOAL_ROW[opp];
    const ownGoalRow = GOAL_ROW[side];
    const poolMoves = this.poolMoves, poolScores = this.poolScores, poolOwn = this.poolOwn, poolOpp = this.poolOpp, poolKind = this.poolKind;
    const slotTmp = this.slotTmp;
    const histBase = side * 256;
    const kBase = (ply * 2 + side) * 2;
    const k0 = this.killer[kBase], k1 = this.killer[kBase + 1];

    // ---- đường đi ngắn nhất của đối thủ (từ quân đối thủ tới đích của họ)
    const oppLen = bfsPath(pos, oppPawn, oppGoalRow, this.pathTmpA);
    const gen = ++this.seenGen;
    const seen = this.seen;
    const tierA = this.tierAList;
    let nA = 0;
    for (let i = 1; i < oppLen; i++) {
      const k = blockingSlots(this.pathTmpA[i - 1], this.pathTmpA[i], slotTmp);
      for (let j = 0; j < k; j++) {
        const w = slotTmp[j];
        if (seen[w] !== gen) { seen[w] = gen; tierA[nA++] = w; }
      }
    }

    // ---- đường đi ngắn nhất của mình: đánh dấu slot chặn cạnh trên đường này
    let ownHLo = 0, ownHHi = 0, ownVLo = 0, ownVHi = 0;
    const ownLen = bfsPath(pos, ownPawn, ownGoalRow, this.pathTmpB);
    for (let i = 1; i < ownLen; i++) {
      const k = blockingSlots(this.pathTmpB[i - 1], this.pathTmpB[i], slotTmp);
      for (let j = 0; j < k; j++) {
        const w = slotTmp[j];
        if (w < 64) { if (w < 32) ownHLo |= (1 << w); else ownHHi |= (1 << (w - 32)); }
        else { const s = w - 64; if (s < 32) ownVLo |= (1 << s); else ownVHi |= (1 << (s - 32)); }
      }
    }

    // ---- Tier A
    for (let i = 0; i < nA; i++) {
      const w = tierA[i];
      let nd, nod = dm, fits;
      if (w < 64) {
        fits = fitsH(pos, w);
        if (!fits) continue;
        toggleH(pos, w);
        nd = bfsDist(pos, oppPawn, oppGoalRow);
        if (nd < 0) { toggleH(pos, w); continue; }
        if ((w < 32 ? (ownHLo & (1 << w)) : (ownHHi & (1 << (w - 32)))) !== 0) {
          nod = bfsDist(pos, ownPawn, ownGoalRow);
          if (nod < 0) { toggleH(pos, w); continue; }
        }
        toggleH(pos, w);
      } else {
        const s = w - 64;
        fits = fitsV(pos, s);
        if (!fits) continue;
        toggleV(pos, s);
        nd = bfsDist(pos, oppPawn, oppGoalRow);
        if (nd < 0) { toggleV(pos, s); continue; }
        if ((s < 32 ? (ownVLo & (1 << s)) : (ownVHi & (1 << (s - 32)))) !== 0) {
          nod = bfsDist(pos, ownPawn, ownGoalRow);
          if (nod < 0) { toggleV(pos, s); continue; }
        }
        toggleV(pos, s);
      }
      const mv = 128 + w;
      const dmg = nd - dO;
      poolMoves[off + cnt] = mv;
      poolOwn[off + cnt] = nod;
      poolOpp[off + cnt] = nd;
      poolKind[off + cnt] = 1;
      let hs = this.hist[histBase + mv] * this.histScale;
      if (hs > 6000) hs = 6000;
      poolScores[off + cnt] = 20000 * dmg + hs + (mv === k0 ? 15000 : mv === k1 ? 8000 : 0);
      cnt++;
    }

    if (kb === 0) return cnt;

    // ---- Tier B: chuẩn bị danh sách ứng viên cấu trúc
    // (a) ô gần đường đi của đối thủ
    const nearGen = ++this.nearGen;
    const near = this.near;
    for (let i = 0; i < oppLen; i++) {
      const c = this.pathTmpA[i];
      const r = (c / 9) | 0, cc = c - r * 9;
      for (let dr = -1; dr <= 1; dr++) {
        const rr = r + dr;
        if (rr < 0 || rr > 8) continue;
        for (let dc = -1; dc <= 1; dc++) {
          const c2 = cc + dc;
          if (c2 < 0 || c2 > 8) continue;
          near[rr * 9 + c2] = nearGen & 0xff;
        }
      }
    }
    const nearOk = (r, c) => {
      const g = nearGen & 0xff;
      return near[r * 9 + c] === g || near[r * 9 + c + 1] === g || near[(r + 1) * 9 + c] === g || near[(r + 1) * 9 + c + 1] === g;
    };

    const tierB = this.tierBList, tierBS = this.tierBScore;
    let nB = 0;
    const addB = (w, base) => {
      if (w < 0 || w >= 128) return;
      if (seen[w] === gen) return;
      seen[w] = gen;
      tierB[nB] = w; tierBS[nB] = base; nB++;
    };
    // Chỉ số ô 2x2 của slot: r = (w&63)>>3, c = w&7
    // (1) tường chặn ngõ vào hàng đích của đối thủ, quanh cột quân địch và ô đích
    const oppR = (oppPawn / 9) | 0, oppC = oppPawn - oppR * 9;
    const goalRowWall = oppGoalRow === 0 ? 0 : 7;
    const goalCellC = this.pathTmpA[oppLen - 1] % 9;
    for (let dc = -2; dc <= 1; dc++) {
      let c = goalCellC + dc;
      if (c >= 0 && c <= 7) addB(goalRowWall * 8 + c, 80 - Math.abs(dc) * 5);
    }
    for (let dc = -1; dc <= 0; dc++) {
      let c = oppC + dc;
      if (c >= 0 && c <= 7) addB(goalRowWall * 8 + c, 70);
    }
    // (2) tường quanh quân đối thủ (4 ô kề + chéo)
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const rr = oppR + dr, cc = oppC + dc;
        if (rr >= 0 && rr <= 7 && cc >= 0 && cc <= 7) {
          addB(rr * 8 + cc, 60 - (Math.abs(dr) + Math.abs(dc)) * 5);
        }
      }
    }
    // (3) tường nối dài / chữ T từ tường đã có, gần đường đi đối thủ
    let bits = pos.hLo >>> 0;
    while (bits) {
      const lsb = bits & -bits;
      const idx = 31 - Math.clz32(lsb);
      bits ^= lsb;
      const r = idx >> 3, c = idx & 7;
      if (c >= 2 && nearOk(r, c - 2)) addB(r * 8 + c - 2, 55);
      if (c <= 5 && nearOk(r, c + 2)) addB(r * 8 + c + 2, 55);
      for (let rr = r - 1; rr <= r; rr++) {
        if (rr < 0 || rr > 7) continue;
        for (let cc = c - 1; cc <= c + 1; cc++) {
          if (cc < 0 || cc > 7) continue;
          if (rr === r && cc === c) continue; // cắt chéo -> không hợp lệ
          if (nearOk(rr, cc)) addB(64 + rr * 8 + cc, 65);
        }
      }
    }
    bits = pos.hHi >>> 0;
    while (bits) {
      const lsb = bits & -bits;
      const idx = 32 + (31 - Math.clz32(lsb));
      bits ^= lsb;
      const r = idx >> 3, c = idx & 7;
      if (c >= 2 && nearOk(r, c - 2)) addB(r * 8 + c - 2, 55);
      if (c <= 5 && nearOk(r, c + 2)) addB(r * 8 + c + 2, 55);
      for (let rr = r - 1; rr <= r; rr++) {
        if (rr < 0 || rr > 7) continue;
        for (let cc = c - 1; cc <= c + 1; cc++) {
          if (cc < 0 || cc > 7) continue;
          if (rr === r && cc === c) continue;
          if (nearOk(rr, cc)) addB(64 + rr * 8 + cc, 65);
        }
      }
    }
    bits = pos.vLo >>> 0;
    while (bits) {
      const lsb = bits & -bits;
      const idx = 31 - Math.clz32(lsb);
      bits ^= lsb;
      const r = idx >> 3, c = idx & 7;
      if (r >= 2 && nearOk(r - 2, c)) addB(64 + (r - 2) * 8 + c, 55);
      if (r <= 5 && nearOk(r + 2, c)) addB(64 + (r + 2) * 8 + c, 55);
      for (let rr = r - 1; rr <= r + 1; rr++) {
        if (rr < 0 || rr > 7) continue;
        for (let cc = c - 1; cc <= c + 1; cc++) {
          if (cc < 0 || cc > 7) continue;
          if (rr === r && cc === c) continue; // cắt chéo
          if (nearOk(rr, cc)) addB(rr * 8 + cc, 65);
        }
      }
    }
    bits = pos.vHi >>> 0;
    while (bits) {
      const lsb = bits & -bits;
      const idx = 32 + (31 - Math.clz32(lsb));
      bits ^= lsb;
      const r = idx >> 3, c = idx & 7;
      if (r >= 2 && nearOk(r - 2, c)) addB(64 + (r - 2) * 8 + c, 55);
      if (r <= 5 && nearOk(r + 2, c)) addB(64 + (r + 2) * 8 + c, 55);
      for (let rr = r - 1; rr <= r + 1; rr++) {
        if (rr < 0 || rr > 7) continue;
        for (let cc = c - 1; cc <= c + 1; cc++) {
          if (cc < 0 || cc > 7) continue;
          if (rr === r && cc === c) continue;
          if (nearOk(rr, cc)) addB(rr * 8 + cc, 65);
        }
      }
    }

    // Sắp xếp Tier B theo điểm cấu trúc giảm dần (insertion sort)
    for (let i = 1; i < nB; i++) {
      const w = tierB[i], s = tierBS[i];
      let j = i - 1;
      while (j >= 0 && tierBS[j] < s) { tierB[j + 1] = tierB[j]; tierBS[j + 1] = tierBS[j]; j--; }
      tierB[j + 1] = w; tierBS[j + 1] = s;
    }

    // Chọn tối đa kb ứng viên hợp lệ
    let added = 0;
    for (let i = 0; i < nB && added < kb; i++) {
      const w = tierB[i];
      let nod = dm, ok = true;
      if (w < 64) {
        if (!fitsH(pos, w)) continue;
        if ((w < 32 ? (ownHLo & (1 << w)) : (ownHHi & (1 << (w - 32)))) !== 0) {
          toggleH(pos, w);
          nod = bfsDist(pos, ownPawn, ownGoalRow);
          toggleH(pos, w);
          if (nod < 0) ok = false;
        }
      } else {
        const s = w - 64;
        if (!fitsV(pos, s)) continue;
        if ((s < 32 ? (ownVLo & (1 << s)) : (ownVHi & (1 << (s - 32)))) !== 0) {
          toggleV(pos, s);
          nod = bfsDist(pos, ownPawn, ownGoalRow);
          toggleV(pos, s);
          if (nod < 0) ok = false;
        }
      }
      if (!ok) continue;
      const mv = 128 + w;
      poolMoves[off + cnt] = mv;
      poolOwn[off + cnt] = nod;
      poolOpp[off + cnt] = dO;
      poolKind[off + cnt] = 2;
      let h = this.hist[histBase + mv] * this.histScale;
      if (h > 6000) h = 6000;
      poolScores[off + cnt] = 5000 + tierBS[i] + h + (mv === k0 ? 15000 : mv === k1 ? 8000 : 0);
      cnt++;
      added++;
    }

    // (kb < 0) thêm mọi tường hợp lệ còn lại — dùng ở gốc
    if (kb < 0) {
      for (let w = 0; w < 128; w++) {
        if (seen[w] === gen) continue;
        let nod = dm, ok = true;
        if (w < 64) {
          if (!fitsH(pos, w)) continue;
          if ((w < 32 ? (ownHLo & (1 << w)) : (ownHHi & (1 << (w - 32)))) !== 0) {
            toggleH(pos, w);
            nod = bfsDist(pos, ownPawn, ownGoalRow);
            toggleH(pos, w);
            if (nod < 0) ok = false;
          }
        } else {
          const s = w - 64;
          if (!fitsV(pos, s)) continue;
          if ((s < 32 ? (ownVLo & (1 << s)) : (ownVHi & (1 << (s - 32)))) !== 0) {
            toggleV(pos, s);
            nod = bfsDist(pos, ownPawn, ownGoalRow);
            toggleV(pos, s);
            if (nod < 0) ok = false;
          }
        }
        if (!ok) continue;
        const mv = 128 + w;
        poolMoves[off + cnt] = mv;
        poolOwn[off + cnt] = nod;
        poolOpp[off + cnt] = dO;
        poolKind[off + cnt] = 3;
        poolScores[off + cnt] = 1000;
        cnt++;
      }
    }
    return cnt;
  }

  // --------------------------------------------------------------------------
  // Sắp xếp insertion (giảm dần theo điểm) trên các mảng pool
  // --------------------------------------------------------------------------
  sortPool(off, cnt) {
    const mv = this.poolMoves, sc = this.poolScores, own = this.poolOwn, opp = this.poolOpp, kind = this.poolKind;
    for (let i = 1; i < cnt; i++) {
      const m = mv[off + i], s = sc[off + i], o = own[off + i], p = opp[off + i], k = kind[off + i];
      let j = i - 1;
      while (j >= 0 && sc[off + j] < s) {
        mv[off + j + 1] = mv[off + j]; sc[off + j + 1] = sc[off + j];
        own[off + j + 1] = own[off + j]; opp[off + j + 1] = opp[off + j];
        kind[off + j + 1] = kind[off + j];
        j--;
      }
      mv[off + j + 1] = m; sc[off + j + 1] = s; own[off + j + 1] = o; opp[off + j + 1] = p; kind[off + j + 1] = k;
    }
  }

  // --------------------------------------------------------------------------
  // Negamax
  // --------------------------------------------------------------------------
  negamax(pos, depth, alpha, beta, ply, d0, d1, ext) {
    this.nodes++;
    if ((this.nodes & 511) === 0) this.checkTime();
    const side = pos.turn;
    const dm = side === 0 ? d0 : d1;
    const dO = side === 0 ? d1 : d0;
    const P = this.opts.params;

    // --- nước thắng ngay
    const pawnTmp = this.pawnTmp;
    pawnTmp.length = 0;
    genPawnMoves(pos, side, pawnTmp);
    const goalRow = GOAL_ROW[side];
    for (let i = 0; i < pawnTmp.length; i++) {
      const m = pawnTmp[i];
      if ((((m - 1) / 9) | 0) === goalRow) return MATE - ply;
    }

    // --- lặp thế cờ
    const hLo = pos.hashLo, hHi = pos.hashHi;
    for (let i = 0; i < ply; i++) {
      if (this.pathLo[i] === hLo && this.pathHi[i] === hHi) return 0;
    }
    this.pathLo[ply] = hLo; this.pathHi[ply] = hHi;

    // --- bảng băm
    const ttIdx = ((hLo ^ Math.imul(hHi, 0x85ebca6b)) >>> 0) & this.ttMask;
    let ttMove = 0;
    if (this.ttFlag[ttIdx] !== 0 && this.ttKeyLo[ttIdx] === (hLo >>> 0) && this.ttKeyHi[ttIdx] === (hHi >>> 0)) {
      ttMove = this.ttMove[ttIdx];
      if (ply > 0 && this.ttDepth[ttIdx] >= depth) {
        let s = this.ttScore[ttIdx];
        if (s > MATE_BOUND) s -= ply; else if (s < -MATE_BOUND) s += ply;
        const f = this.ttFlag[ttIdx];
        if (f === 1) return s;
        if (f === 2 && s >= beta) return s;
        if (f === 3 && s <= alpha) return s;
      }
    }

    // --- lá
    if (depth <= 0) {
      if (ext < this.opts.maxExt && this.opts.extDist > 0 && (d0 <= this.opts.extDist || d1 <= this.opts.extDist) && (pos.w0 + pos.w1) > 0) {
        depth = 1; ext++;
      } else {
        return evaluate(pos, d0, d1, P);
      }
    }

    // --- sinh nước đi
    const off = ply * MAX_MOVES;
    let cnt = 0;
    const poolMoves = this.poolMoves, poolScores = this.poolScores, poolOwn = this.poolOwn, poolOpp = this.poolOpp, poolKind = this.poolKind;
    const histBase = side * 256;
    for (let i = 0; i < pawnTmp.length; i++) {
      const m = pawnTmp[i];
      const nod = bfsDist(pos, m - 1, goalRow);
      poolMoves[off + cnt] = m;
      poolOwn[off + cnt] = nod;
      poolOpp[off + cnt] = dO;
      poolKind[off + cnt] = 0;
      poolScores[off + cnt] = 60000 + (dm - nod) * 3000 + this.hist[histBase + m] * 4;
      cnt++;
    }
    let kb;
    if (depth >= 5) kb = this.opts.tierBDeep;
    else if (depth >= 3) kb = this.opts.tierBMid;
    else kb = this.opts.tierBShallow;
    cnt = this.genWalls(pos, side, dm, dO, off, cnt, kb, depth, ply);
    this.sortPool(off, cnt);

    // --- đưa nước TT lên đầu nếu chưa có trong danh sách
    if (ttMove !== 0) {
      let found = -1;
      for (let i = 0; i < cnt; i++) if (poolMoves[off + i] === ttMove) { found = i; break; }
      if (found < 0) {
        // thử bổ sung nước TT (tường không nằm trong danh sách ứng viên)
        if (ttMove >= 128) {
          const w = ttMove - 128;
          const ownPawn = side === 0 ? pos.p0 : pos.p1;
          let ok = w < 64 ? fitsH(pos, w) : fitsV(pos, w - 64);
          if (ok) {
            if (w < 64) toggleH(pos, w); else toggleV(pos, w - 64);
            const nd = bfsDist(pos, side === 0 ? pos.p1 : pos.p0, GOAL_ROW[1 - side]);
            const nod = bfsDist(pos, ownPawn, goalRow);
            if (w < 64) toggleH(pos, w); else toggleV(pos, w - 64);
            if (nd >= 0 && nod >= 0) {
              poolMoves[off + cnt] = ttMove; poolOwn[off + cnt] = nod; poolOpp[off + cnt] = nd;
              poolScores[off + cnt] = 30000 + 20000 * (nd - dO); poolKind[off + cnt] = 1;
              cnt++;
              found = cnt - 1;
            }
          }
        }
      }
      if (found > 0) {
        const m = poolMoves[off + found], s = poolScores[off + found], o = poolOwn[off + found], p = poolOpp[off + found], k = poolKind[off + found];
        for (let i = found; i > 0; i--) {
          poolMoves[off + i] = poolMoves[off + i - 1]; poolScores[off + i] = poolScores[off + i - 1];
          poolOwn[off + i] = poolOwn[off + i - 1]; poolOpp[off + i] = poolOpp[off + i - 1]; poolKind[off + i] = poolKind[off + i - 1];
        }
        poolMoves[off] = m; poolScores[off] = s; poolOwn[off] = o; poolOpp[off] = p; poolKind[off] = k;
      }
      // tăng điểm nước TT để không bị giảm độ sâu
      if (found >= 0) poolScores[off] = Math.max(poolScores[off], 100000);
    }

    if (cnt === 0) {
      // không có nước nào (cực hiếm): lượng giá tĩnh
      return evaluate(pos, d0, d1, P);
    }

    const alphaOrig = alpha;
    let best = -INF, bestMove = 0, flag = 3;
    let searched = 0;
    const lmrStart = this.opts.lmrStart, lmrLate = this.opts.lmrLate;

    for (let i = 0; i < cnt; i++) {
      const mv = poolMoves[off + i];
      const kind = poolKind[off + i];
      const sc = poolScores[off + i];
      // cắt tỉa nước Tier B muộn ở độ sâu thấp
      if (kind === 2 && searched >= 4 && depth <= 2) continue;
      if (kind === 2 && searched >= 9 && depth <= 4) continue;
      if (kind === 3 && searched >= 2) continue;

      let newDepth = depth - 1;
      let reduction = 0;
      if (depth >= 3 && searched >= lmrStart && kind !== 0 && poolScores[off + i] < 100000) {
        reduction = searched >= lmrLate ? 2 : 1;
        if (kind === 2 && reduction < 2) reduction++;
        if (newDepth - reduction < 1) reduction = newDepth - 1;
      }

      const ownNew = poolOwn[off + i], oppNew = poolOpp[off + i];
      const undo = makeMove(pos, mv);
      const cD0 = side === 0 ? ownNew : oppNew;
      const cD1 = side === 0 ? oppNew : ownNew;
      let val;
      if (searched === 0) {
        val = -this.negamax(pos, newDepth, -beta, -alpha, ply + 1, cD0, cD1, ext);
      } else {
        const rd = newDepth - reduction;
        val = -this.negamax(pos, rd, -alpha - 1, -alpha, ply + 1, cD0, cD1, ext);
        if (val > alpha && rd < newDepth) {
          val = -this.negamax(pos, newDepth, -alpha - 1, -alpha, ply + 1, cD0, cD1, ext);
        }
        if (val > alpha && val < beta) {
          val = -this.negamax(pos, newDepth, -beta, -alpha, ply + 1, cD0, cD1, ext);
        }
      }
      unmakeMove(pos, mv, undo);
      searched++;

      if (val > best) {
        best = val; bestMove = mv;
        if (val > alpha) {
          alpha = val; flag = 1;
          if (alpha >= beta) {
            flag = 2;
            // killer + history cho nước "im"
            if (kind !== 0 || mv >= 128) {
              const kidx = (ply * 2 + side) * 2;
              if (this.killer[kidx] !== mv) { this.killer[kidx + 1] = this.killer[kidx]; this.killer[kidx] = mv; }
              const hv = this.hist[histBase + mv] + depth * depth;
              this.hist[histBase + mv] = hv > 30000 ? 30000 : hv;
            }
            break;
          }
        }
      }
    }

    if (searched === 0) {
      // mọi nước bị lọc (hiếm): thử lại không lọc? trả về lượng giá
      return evaluate(pos, d0, d1, P);
    }

    // --- ghi bảng băm
    if (!this.stopped) {
      let st = best;
      if (st > MATE_BOUND) st += ply; else if (st < -MATE_BOUND) st -= ply;
      if (this.ttFlag[ttIdx] === 0 || this.ttGen[ttIdx] !== this.gen || depth >= this.ttDepth[ttIdx]) {
        this.ttKeyLo[ttIdx] = hLo >>> 0; this.ttKeyHi[ttIdx] = hHi >>> 0;
        this.ttMove[ttIdx] = bestMove; this.ttScore[ttIdx] = st;
        this.ttDepth[ttIdx] = depth; this.ttFlag[ttIdx] = flag; this.ttGen[ttIdx] = this.gen;
      }
    }
    return best;
  }

  // --------------------------------------------------------------------------
  // Tìm kiếm gốc
  // --------------------------------------------------------------------------
  search(inputPos, opts = {}) {
    const o = { ...this.opts, ...opts };
    this.opts = o; // dùng chung tham số cho negamax
    const pos = clonePos(inputPos);
    this.startClock(o.timeMs, o.nodeLimit);
    const side = pos.turn;
    const goalRow = GOAL_ROW[side];
    const d0 = bfsDist(pos, pos.p0, 0);
    const d1 = bfsDist(pos, pos.p1, 8);
    const dm = side === 0 ? d0 : d1;
    const dO = side === 0 ? d1 : d0;

    // --- thắng ngay?
    this.pawnTmp.length = 0;
    genPawnMoves(pos, side, this.pawnTmp);
    for (let i = 0; i < this.pawnTmp.length; i++) {
      const m = this.pawnTmp[i];
      if ((((m - 1) / 9) | 0) === goalRow) {
        return { move: m, score: MATE, depth: 1, nodes: 0, timeMs: 0, pv: [m], mate: true };
      }
    }

    // --- danh sách nước gốc: mọi nước quân + mọi tường hợp lệ
    const poolMoves = this.poolMoves, poolScores = this.poolScores, poolOwn = this.poolOwn, poolOpp = this.poolOpp, poolKind = this.poolKind;
    let cnt = 0;
    const histBase = side * 256;
    for (let i = 0; i < this.pawnTmp.length; i++) {
      const m = this.pawnTmp[i];
      const nod = bfsDist(pos, m - 1, goalRow);
      poolMoves[cnt] = m; poolOwn[cnt] = nod; poolOpp[cnt] = dO; poolKind[cnt] = 0;
      poolScores[cnt] = 60000 + (dm - nod) * 3000;
      cnt++;
    }
    cnt = this.genWalls(pos, side, dm, dO, 0, cnt, -1, 99);
    this.sortPool(0, cnt);

    const nRoot = cnt;
    const rootMoves = new Int32Array(nRoot);
    const rootOwn = new Int16Array(nRoot);
    const rootOpp = new Int16Array(nRoot);
    const rootKind = new Int8Array(nRoot);
    const rootStatic = new Int32Array(nRoot);
    const rootScore = new Int32Array(nRoot);
    const rootSearched = new Uint8Array(nRoot);
    for (let i = 0; i < nRoot; i++) {
      rootMoves[i] = poolMoves[i]; rootOwn[i] = poolOwn[i]; rootOpp[i] = poolOpp[i];
      rootKind[i] = poolKind[i]; rootStatic[i] = poolScores[i]; rootScore[i] = -INF;
    }
    const order = new Int32Array(nRoot);
    for (let i = 0; i < nRoot; i++) order[i] = i;

    let bestMove = rootMoves[0], bestScore = -INF, completedDepth = 0;
    let totalNodes = 0;
    const t0 = performance.now();
    const maxDepth = o.maxDepth;
    let pvMoves = [bestMove];
    // theo dõi độ ổn định để dừng sớm ở thế cờ yên tĩnh (nhanh mà vẫn mạnh)
    let prevMove = -1, prevScore = -INF, stableIters = 0;

    for (let depth = 1; depth <= maxDepth; depth++) {
      let alpha = -INF;
      let iterBest = -1, iterScore = -INF;
      let aborted = false;
      try {
        for (let oi = 0; oi < nRoot; oi++) {
          const ri = order[oi];
          const mv = rootMoves[ri];
          const newOwn = rootOwn[ri], newOpp = rootOpp[ri];
          const cD0 = side === 0 ? newOwn : newOpp;
          const cD1 = side === 0 ? newOpp : newOwn;
          // giảm độ sâu cho nước gốc xếp hạng thấp
          let reduction = 0;
          if (depth >= 3 && oi >= 6) {
            if (oi >= 20) reduction = 2; else reduction = 1;
            if (rootKind[ri] === 2) reduction++;
            if (rootKind[ri] === 3) reduction++;
            const rMax = Math.max(0, depth - 2 - (rootKind[ri] === 3 ? 0 : 0));
            if (reduction > rMax) reduction = rMax;
            if (oi < 2) reduction = 0;
          }
          const undo = makeMove(pos, mv);
          let val;
          if (oi === 0 && depth > 1) {
            // nước tốt nhất vòng trước: tìm kiếm đầy đủ
            val = -this.negamax(pos, depth - 1, -INF, INF, 1, cD0, cD1, 0);
          } else if (oi === 0) {
            val = -this.negamax(pos, depth - 1, -INF, INF, 1, cD0, cD1, 0);
          } else {
            // PVS: null window (có giảm độ sâu nếu hạng thấp)
            const rd = depth - 1 - reduction;
            val = -this.negamax(pos, rd, -alpha - 1, -alpha, 1, cD0, cD1, 0);
            if (val > alpha && rd < depth - 1) {
              val = -this.negamax(pos, depth - 1, -alpha - 1, -alpha, 1, cD0, cD1, 0);
            }
            if (val > alpha) {
              val = -this.negamax(pos, depth - 1, -INF, -alpha, 1, cD0, cD1, 0);
            }
          }
          unmakeMove(pos, mv, undo);
          rootScore[ri] = val;
          rootSearched[ri] = 1;
          if (val > iterScore) { iterScore = val; iterBest = ri; }
          if (val > alpha) alpha = val;
        }
      } catch (e) {
        if (e !== STOP) throw e;
        aborted = true;
      }
      totalNodes = this.nodes;
      if (aborted) {
        // hết giờ giữa chừng: giữ kết quả vòng trước; nếu vòng 1 dở thì dùng nước đầu
        break;
      }
      completedDepth = depth;
      bestMove = rootMoves[iterBest];
      bestScore = iterScore;
      // dừng sớm khi thế cờ đã ổn định: cùng nước + điểm gần như không đổi
      // qua 2 vòng ở độ sâu khá — không có đòn chiến thuật gần (ngoài vùng mate)
      if (depth >= 10 && bestScore < MATE - 200 && bestScore > -MATE + 200) {
        if (bestMove === prevMove && Math.abs(bestScore - prevScore) <= 10) stableIters++;
        else stableIters = 0;
        if (stableIters >= 2) break;
      } else {
        stableIters = 0;
      }
      prevMove = bestMove; prevScore = bestScore;
      if (o.verbose) {
        const dt = performance.now() - t0;
        console.log(`  depth ${depth}: best ${moveToText(bestMove)} score ${bestScore} nodes ${this.nodes} time ${dt.toFixed(0)}ms`);
      }
      // nếu đã thắng chắc chắn, dừng sớm khi depth đủ
      if (bestScore >= MATE - 100) {
        // vẫn có thể tìm nước thắng nhanh hơn ở độ sâu cao hơn? dừng nếu đã thấy mate trong ≤ depth
        if (depth >= 2) break;
      }
      // sắp xếp lại thứ tự nước gốc: nước tốt nhất lên đầu, còn lại theo điểm
      const idxs = Array.from(order.subarray(0, nRoot));
      idxs.sort((a, b) => rootScore[b] - rootScore[a]);
      for (let i = 0; i < nRoot; i++) order[i] = idxs[i];
      // dùng TRỌN ngân sách: chỉ dừng khi vòng sau gần như chắc chắn không kịp;
      // nếu vòng đang chạy vượt hạn thì negamax tự ném STOP và giữ kết quả vòng trước
      if (o.timeMs > 0 && performance.now() - t0 > o.timeMs * 0.9) break;
      if (o.nodeLimit > 0 && this.nodes > o.nodeLimit * 0.6) break;
    }

    // trích PV đơn giản từ bảng băm
    pvMoves = [bestMove];
    try {
      const p2 = clonePos(inputPos);
      for (let i = 0; i < 16; i++) {
        const idx = ((p2.hashLo ^ Math.imul(p2.hashHi, 0x85ebca6b)) >>> 0) & this.ttMask;
        if (this.ttFlag[idx] === 0 || this.ttKeyLo[idx] !== (p2.hashLo >>> 0) || this.ttKeyHi[idx] !== (p2.hashHi >>> 0)) break;
        const m = this.ttMove[idx];
        if (m === 0) break;
        if (i === 0) { if (m !== bestMove) break; }
        // kiểm tra nước hợp lệ cơ bản
        if (m < 128) {
          const cur = p2.turn;
          const from = cur === 0 ? p2.p0 : p2.p1;
          const test = [];
          genPawnMoves(p2, cur, test);
          if (!test.includes(m)) break;
          makeMove(p2, m);
          if ((((m - 1) / 9) | 0) === GOAL_ROW[cur]) { pvMoves.push(m); break; }
          pvMoves.push(m);
        } else {
          const w = m - 128;
          const cur = p2.turn;
          if (!(cur === 0 ? p2.w0 : p2.w1)) break;
          const okFits = w < 64 ? fitsH(p2, w) : fitsV(p2, w - 64);
          if (!okFits) break;
          if (w < 64) toggleH(p2, w); else toggleV(p2, w - 64);
          const a = bfsDist(p2, p2.p0, 0), b = bfsDist(p2, p2.p1, 8);
          if (w < 64) toggleH(p2, w); else toggleV(p2, w - 64);
          if (a < 0 || b < 0) break;
          makeMove(p2, m);
          pvMoves.push(m);
        }
      }
    } catch (e) { /* bỏ qua lỗi PV */ }

    const timeMs = performance.now() - t0;
    const rootList = [];
    if (o.verbose) {
      for (let i = 0; i < nRoot; i++) rootList.push([rootMoves[i], rootScore[i], rootKind[i]]);
      rootList.sort((a, b) => b[1] - a[1]);
    }
    return {
      move: bestMove,
      score: bestScore,
      depth: completedDepth,
      nodes: totalNodes,
      timeMs,
      pv: pvMoves,
      rootList,
    };
  }
}

/** Tiện ích: tìm nước đi tốt nhất với thời gian/độ sâu cho trước. */
export function findBestMove(pos, opts = {}) {
  const s = new Searcher({ ...opts });
  return s.search(pos, opts);
}
