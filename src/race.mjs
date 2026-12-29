// ============================================================================
//  race.mjs — Tablebase "đua thuần": cả hai bên đã hết tường (w0 = w1 = 0)
//
//  Khi không còn tường trong tay, ván chỉ còn là cuộc đua tới hàng đích trong
//  mê cung tường đã đặt. Người thắng KHÔNG đơn giản là bên có đường ngắn hơn:
//  hai quân cùng cột nhảy qua nhau (jump) làm đảo người thắng so với phép so
//  `dm <= dO` (thí nghiệm: 144/10242 thế cờ không tường bị eval cũ đo sai,
//  100% trong số đó là hai quân cùng cột).
//
//  Module này giải CHÍNH XÁC cuộc đua bằng retrograde trên không gian trạng
//  thái (vị trí G, vị trí R, lượt) = 81*81*2 = 13122 ô nhớ, cho từng cấu hình
//  tường hiện tại, và cache theo cấu hình (mỗi ván chỉ có MỘT cấu hình "0 tường
//  trong tay" ở cuối ván nên chi phí một lần là rất rẻ).
//
//  Kết quả: win = +1 / 0 (hoà) / -1 theo góc nhìn bên được đi, kèm d2w = số
//  nước tối ưu tới khi thắng (để eval ưu tiên đường thắng nhanh hơn).
// ============================================================================

import { GOAL_ROW } from './rules.mjs';

const NS = 81 * 81 * 2;
const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]]; // lên, xuống, trái, phải

// bitmask chặn theo 4 hướng (3 word 27-bit) cho từng cấu hình tường
export function makeBlocked(hLo, hHi, vLo, vHi) {
  const bu = [0, 0, 0], bd = [0, 0, 0], bl = [0, 0, 0], br = [0, 0, 0];
  const set = (arr, cell) => { const w = (cell / 27) | 0; arr[w] |= 1 << (cell - 27 * w); };
  for (let i = 0; i < 64; i++) {
    const r = i >> 3, c = i & 7;
    const hBit = i < 32 ? ((hLo >>> i) & 1) : ((hHi >>> (i - 32)) & 1);
    const vBit = i < 32 ? ((vLo >>> i) & 1) : ((vHi >>> (i - 32)) & 1);
    if (hBit) {
      set(bu, (r + 1) * 9 + c); set(bu, (r + 1) * 9 + c + 1);
      set(bd, r * 9 + c); set(bd, r * 9 + c + 1);
    }
    if (vBit) {
      set(bl, r * 9 + c + 1); set(bl, (r + 1) * 9 + c + 1);
      set(br, r * 9 + c); set(br, (r + 1) * 9 + c);
    }
  }
  const has = (arr, cell) => (arr[(cell / 27) | 0] & (1 << (cell - ((cell / 27) | 0) * 27))) !== 0;
  const blocked = new Uint8Array(81 * 4);
  for (let cell = 0; cell < 81; cell++) {
    blocked[cell * 4 + 0] = has(bu, cell) ? 1 : 0;
    blocked[cell * 4 + 1] = has(bd, cell) ? 1 : 0;
    blocked[cell * 4 + 2] = has(bl, cell) ? 1 : 0;
    blocked[cell * 4 + 3] = has(br, cell) ? 1 : 0;
  }
  return blocked;
}

/**
 * Sinh nước đi quân của ô `my` khi quân kia ở ô `opp` (theo đúng luật Blocade,
 * kể cả nhảy thẳng/nhảy chéo). Ghi ô đích (0..80) vào `out`, trả về số nước.
 */
export function pawnTargets(my, opp, blocked, out) {
  let n = 0;
  const r = (my / 9) | 0, c = my - r * 9;
  for (let d = 0; d < 4; d++) {
    const dr = DIRS[d][0], dc = DIRS[d][1];
    const nr = r + dr, nc = c + dc;
    if (nr < 0 || nr > 8 || nc < 0 || nc > 8) continue;
    const cell = nr * 9 + nc;
    if (cell === opp) {
      if (!blocked[my * 4 + d]) {
        const br2 = nr + dr, bc = nc + dc;
        if (br2 >= 0 && br2 <= 8 && bc >= 0 && bc <= 8 && !blocked[opp * 4 + d]) {
          out[n++] = br2 * 9 + bc;
          continue;
        }
        // nhảy chéo
        const sides = d < 2 ? [[0, -1], [0, 1]] : [[-1, 0], [1, 0]];
        for (const [sdr, sdc] of sides) {
          const sr = nr + sdr, sc = nc + sdc;
          if (sr < 0 || sr > 8 || sc < 0 || sc > 8) continue;
          const s = sr * 9 + sc;
          if (s === my) continue;
          const sideDir = sdr !== 0 ? (sdr === -1 ? 0 : 1) : (sdc === -1 ? 2 : 3);
          if (!blocked[opp * 4 + sideDir]) out[n++] = s;
        }
      }
      continue;
    }
    if (!blocked[my * 4 + d]) out[n++] = cell;
  }
  return n;
}

/**
 * Các ô p mà một quân có thể đi TỚI ô `x` khi quân kia đứng ở `y`
 * (danh sách ứng viên nhỏ; gọi pawnTargets để kiểm tra chính xác).
 */
export function reverseCandidates(x, y, blocked, out) {
  let n = 0;
  const xr = (x / 9) | 0, xc = x - xr * 9;
  // 1) đi thường từ ô kề
  for (let d = 0; d < 4; d++) {
    const nr = xr + DIRS[d][0], nc = xc + DIRS[d][1];
    if (nr < 0 || nr > 8 || nc < 0 || nc > 8) continue;
    const p = nr * 9 + nc;
    if (p === y) continue;
    const rev = d ^ 1; // hướng từ p tới x
    if (!blocked[p * 4 + rev]) out[n++] = p;
  }
  // 2) nhảy thẳng qua y (y kề x): p = 2y - x
  if (Math.abs(xr - (y / 9 | 0)) + Math.abs(xc - (y % 9)) === 1) {
    const yr = (y / 9) | 0, yc = y % 9;
    const p = (2 * yr - xr) * 9 + (2 * yc - xc);
    if (p >= 0 && p < 81 && p !== y && p !== x) {
      // hướng từ p tới y, và từ y tới x
      const dirPY = p % 9 === y % 9 ? (p < y ? 1 : 0) : (p < y ? 3 : 2);
      const dirYX = x % 9 === y % 9 ? (x < y ? 0 : 1) : (x < y ? 2 : 3);
      if (!blocked[p * 4 + dirPY] && !blocked[y * 4 + dirYX]) out[n++] = p;
    }
  }
  // 3) nhảy chéo: quân ở p = y - d (kề y), nhảy chéo tới x = y + perp(d)
  {
    const yr = (y / 9) | 0, yc = y % 9;
    for (let d = 0; d < 4; d++) {
      const pr = yr - DIRS[d][0], pc = yc - DIRS[d][1];
      if (pr < 0 || pr > 8 || pc < 0 || pc > 8) continue;
      const p = pr * 9 + pc;
      if (p === y) continue;
      if (blocked[p * 4 + d]) continue; // cạnh p->y bị chặn thì không thể tiếp cận y
      // x phải là ô chéo kề y (vuông góc với d)
      const pd = d < 2 ? 1 : 0; // 0 = lên, 1 = xuống, 2 = trái, 3 = phải; vuông góc
      for (const sgn of [-1, 1]) {
        let sr, sc;
        if (d < 2) { sr = yr; sc = yc + sgn; }
        else { sr = yr + sgn; sc = yc; }
        if (sr < 0 || sr > 8 || sc < 0 || sc > 8) continue;
        const xcand = sr * 9 + sc;
        if (xcand !== x || xcand === p) continue;
        const sideDir = d < 2 ? (sgn === -1 ? 2 : 3) : (sgn === -1 ? 0 : 1);
        if (!blocked[y * 4 + sideDir]) out[n++] = p;
      }
      void pd;
    }
  }
  return n;
}

/**
 * Giải một cấu hình tường. Trả về { res, d2w } với:
 *   res[(g*81+r)*2+t]:  0 chưa biết/hoà, +1 = bên t thắng, -1 = bên t thua
 *   d2w[..]:            số nước tối ưu tới khi kết thúc (bên thắng thắng nhanh)
 */
export function solveRace(hLo, hHi, vLo, vHi) {
  const blocked = makeBlocked(hLo, hHi, vLo, vHi);
  const res = new Int8Array(NS);
  const d2w = new Int16Array(NS);
  const outdeg = new Uint8Array(NS);
  const maxWin = new Int16Array(NS);
  const queue = new Int32Array(NS);
  let qh = 0, qt = 0;
  const tmp = [];

  for (let g = 0; g < 81; g++) {
    const gr = (g / 9) | 0;
    if (gr === 0) continue;
    for (let r = 0; r < 81; r++) {
      const rr = (r / 9) | 0;
      if (rr === 8 || g === r) continue;
      for (let t = 0; t < 2; t++) {
        const id = (g * 81 + r) * 2 + t;
        const my = t === 0 ? g : r;
        const opp = t === 0 ? r : g;
        const k = pawnTargets(my, opp, blocked, tmp);
        let winNow = false;
        for (let i = 0; i < k; i++) {
          if (((tmp[i] / 9) | 0) === GOAL_ROW[t]) { winNow = true; break; }
        }
        if (winNow) { res[id] = 1; d2w[id] = 1; queue[qt++] = id; continue; }
        outdeg[id] = k;
        if (k === 0) { res[id] = -1; d2w[id] = 1; queue[qt++] = id; continue; }
      }
    }
  }

  const revTmp = [];
  const verTmp = [];
  while (qh < qt) {
    const cur = queue[qh++];
    const v = res[cur];
    const t = cur & 1;
    const rest = cur >> 1;
    const r = rest % 81, g = (rest / 81) | 0;
    if (t === 1) {
      // G vừa đi tới g; predecessor (p, r, 0): verify rằng từ p, G thực sự đi được tới g
      const n = reverseCandidates(g, r, blocked, revTmp);
      for (let i = 0; i < n; i++) {
        const p = revTmp[i];
        if (p === r || ((p / 9) | 0) === 0) continue;
        const pid = (p * 81 + r) * 2;
        if (res[pid] !== 0) continue;
        const k = pawnTargets(p, r, blocked, verTmp);
        let ok = false;
        for (let j = 0; j < k; j++) if (verTmp[j] === g) { ok = true; break; }
        if (!ok) continue;
        if (v < 0) { res[pid] = 1; d2w[pid] = d2w[cur] + 1; queue[qt++] = pid; }
        else if (v > 0) {
          if (d2w[cur] > maxWin[pid]) maxWin[pid] = d2w[cur];
          if (--outdeg[pid] === 0) { res[pid] = -1; d2w[pid] = maxWin[pid] + 1; queue[qt++] = pid; }
        }
      }
    } else {
      // R vừa đi tới r; predecessor (g, p, 1): verify rằng từ p, R thực sự đi được tới r
      const n = reverseCandidates(r, g, blocked, revTmp);
      for (let i = 0; i < n; i++) {
        const p = revTmp[i];
        if (p === g || ((p / 9) | 0) === 8) continue;
        const pid = (g * 81 + p) * 2 + 1;
        if (res[pid] !== 0) continue;
        const k = pawnTargets(p, g, blocked, verTmp);
        let ok = false;
        for (let j = 0; j < k; j++) if (verTmp[j] === r) { ok = true; break; }
        if (!ok) continue;
        if (v < 0) { res[pid] = 1; d2w[pid] = d2w[cur] + 1; queue[qt++] = pid; }
        else if (v > 0) {
          if (d2w[cur] > maxWin[pid]) maxWin[pid] = d2w[cur];
          if (--outdeg[pid] === 0) { res[pid] = -1; d2w[pid] = maxWin[pid] + 1; queue[qt++] = pid; }
        }
      }
    }
  }
  return { res, d2w };
}

// ---------------------------------------------------------------------------
// Cache theo cấu hình tường + API cho eval
// ---------------------------------------------------------------------------
const cache = new Map();
const CACHE_MAX = 16;

export function raceTableKey(hLo, hHi, vLo, vHi) {
  return `${hLo>>>0},${hHi>>>0},${vLo>>>0},${vHi>>>0}`;
}

export function raceFor(hLo, hHi, vLo, vHi) {
  const key = raceTableKey(hLo, hHi, vLo, vHi);
  let tbl = cache.get(key);
  if (!tbl) {
    tbl = solveRace(hLo, hHi, vLo, vHi);
    cache.set(key, tbl);
    if (cache.size > CACHE_MAX) {
      const first = cache.keys().next().value;
      cache.delete(first);
    }
  }
  return tbl;
}

/**
 * Kết quả đua thuần từ một Position (giả định w0 = w1 = 0).
 * Trả về { win, d2w }: win = +1 / 0 / -1 theo góc nhìn bên được đi.
 */
export function raceResult(pos) {
  const tbl = raceFor(pos.hLo, pos.hHi, pos.vLo, pos.vHi);
  const id = (pos.p0 * 81 + pos.p1) * 2 + pos.turn;
  const v = tbl.res[id];
  return { win: v, d2w: v === 0 ? 0 : tbl.d2w[id] };
}

// giữ NS export cho test
export const RACE_NS = NS;
