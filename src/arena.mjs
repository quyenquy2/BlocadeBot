// ============================================================================
//  arena.mjs — Đấu 2 cấu hình engine để đo xem config nào mạnh hơn
//
//  Cách dùng:
//    node src/arena.mjs --games 60 --a-time 1000 --a-depth 8 --b-time 200 --b-depth 4
//    node src/arena.mjs --a-preset hard --b-preset normal
//
//  Mỗi ván đấu sẽ đổi bên (A chơi G ở ván chẵn, R ở ván lẻ) để triệt tiêu
//  lợi thế đi trước. Báo cáo tỷ số theo màu và theo bên.
// ============================================================================

import * as R from './rules.mjs';
import { Searcher } from './search.mjs';

const PRESETS = {
  beginner:    { timeMs: 40,  maxDepth: 1 },
  easy:        { timeMs: 100, maxDepth: 2 },
  normal:      { timeMs: 300, maxDepth: 3 },
  hard:        { timeMs: 1200, maxDepth: 6 },
  master:      { timeMs: 3000, maxDepth: 10 },
  grandmaster: { timeMs: 8000, maxDepth: 14 },
};

function parseArgs(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (!k.startsWith('--')) continue;
    const key = k.slice(2);
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) a[key] = true;
    else { a[key] = v; i++; }
  }
  return a;
}

function resolve(prefix, a, fallback = {}) {
  if (a[`${prefix}-preset`]) {
    const p = PRESETS[a[`${prefix}-preset`]];
    if (!p) throw new Error(`Không biết preset ${a[`${prefix}-preset`]}`);
    return { ...p };
  }
  return {
    timeMs: a[`${prefix}-time`] !== undefined ? Number(a[`${prefix}-time`]) : (fallback.timeMs ?? 500),
    maxDepth: a[`${prefix}-depth`] !== undefined ? Number(a[`${prefix}-depth`]) : (fallback.maxDepth ?? 6),
  };
}

const a = parseArgs(process.argv.slice(2));
const games = Math.max(2, Number(a.games) || 60);
const maxPlies = Math.max(10, Number(a['max-plies']) || 300);
const optA = resolve('a', a);
const optB = resolve('b', a);

console.log(`Arena ${games} ván (đổi bên mỗi ván)`);
console.log(`  A: time=${optA.timeMs}ms depth≤${optA.maxDepth}`);
console.log(`  B: time=${optB.timeMs}ms depth≤${optB.maxDepth}`);

const sA = new Searcher(), sB = new Searcher();
let aw = 0, bw = 0, draw = 0;
let awAsG = 0, awAsR = 0, bwAsG = 0, bwAsR = 0;
let pliesSum = 0, tA = 0, tB = 0, nA = 0, nB = 0, mA = 0, mB = 0;
const wallUse = [0, 0];

for (let g = 1; g <= games; g++) {
  const pos = R.newGame();
  // A chơi G (bên 0) ở ván chẵn, R (bên 1) ở ván lẻ
  const aSide = g % 2 === 0 ? 0 : 1;
  const seen = new Map();
  let plies = 0;
  while (plies < maxPlies) {
    const w = R.winnerOf(pos);
    if (w >= 0) break;
    const side = pos.turn;
    const isA = side === aSide;
    const s = isA ? sA : sB;
    const opt = isA ? optA : optB;
    const t0 = performance.now();
    const r = s.search(pos, opt);
    const dt = performance.now() - t0;
    if (isA) { tA += dt; nA += r.nodes; mA++; } else { tB += dt; nB += r.nodes; mB++; }
    R.makeMove(pos, r.move);
    plies++;
    if (r.move >= 128) wallUse[side]++;
    // lặp 3 lần -> hoà (engine đánh giá lặp = 0 nên bên thua sẽ chủ động lặp)
    const key = `${pos.hashLo},${pos.hashHi}`;
    const cnt = (seen.get(key) || 0) + 1;
    seen.set(key, cnt);
    if (cnt >= 3) break;
  }
  const w = R.winnerOf(pos);
  pliesSum += plies;
  if (w === 0) {
    if (aSide === 0) { aw++; awAsG++; } else { bw++; bwAsG++; }
  } else if (w === 1) {
    if (aSide === 1) { aw++; awAsR++; } else { bw++; bwAsR++; }
  } else draw++;
  if (g % 20 === 0 || g === games) {
    console.log(`  sau ${g} ván: A thắng ${aw}, B thắng ${bw}, hoà ${draw}`);
  }
}

console.log('\n=== Kết quả ===');
console.log(`A thắng ${aw}/${games} (${(aw / games * 100).toFixed(1)}%) | B thắng ${bw}/${games} (${(bw / games * 100).toFixed(1)}%) | Hoà ${draw}`);
console.log(`  A: G=${awAsG} R=${awAsR} | B: G=${bwAsG} R=${bwAsR}`);
console.log(`Nước trung bình/ván: ${(pliesSum / games).toFixed(1)}`);
console.log(`A: ${(tA / Math.max(1, mA)).toFixed(0)}ms/nước, ${nA} nodes | B: ${(tB / Math.max(1, mB)).toFixed(0)}ms/nước, ${nB} nodes`);
console.log(`Tường trung bình/ván: G=${(wallUse[0] / games).toFixed(1)} R=${(wallUse[1] / games).toFixed(1)}`);
