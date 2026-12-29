// ============================================================================
//  perft.mjs — Đếm nút (node) theo độ sâu để kiểm tra move generator + đo tốc độ
//
//  Cách dùng:
//    node tools/perft.mjs            (mặc định: thế ban đầu, depth 1..5)
//    node tools/perft.mjs 6 "e3 e7 8 8 0 | d5h,f5h"
//    node tools/perft.mjs --bench 4  (chỉ đo thời gian depth 4)
// ============================================================================

import * as R from '../src/rules.mjs';

function perft(pos, depth) {
  if (depth === 0) return 1;
  const lm = R.legalMoves(pos);
  if (depth === 1) return lm.length;
  let n = 0;
  for (const m of lm) {
    const undo = R.makeMove(pos, m);
    if (R.isPawnWin(1 - pos.turn, m)) { R.unmakeMove(pos, m, undo); n += 1; continue; }
    n += perft(pos, depth - 1);
    R.unmakeMove(pos, m, undo);
  }
  return n;
}

function main() {
  const args = process.argv.slice(2);
  const fenIdx = args.findIndex(x => !x.startsWith('--'));
  const depthArg = fenIdx >= 0 ? Number(args[fenIdx]) : undefined;
  const fen = args[fenIdx + 1];
  const bench = args.includes('--bench');

  const depth = Number.isInteger(depthArg) ? depthArg : (bench ? 4 : 3);
  const pos = fen ? R.fenToPos(fen) : R.newGame();
  console.log(`Perft từ FEN: ${R.posToFen(pos)}`);

  const maxD = Math.min(depth, 7);
  for (let d = 1; d <= maxD; d++) {
    const t0 = performance.now();
    const n = perft(pos, d);
    const dt = performance.now() - t0;
    const nps = dt > 0 ? Math.round(n / (dt / 1000)) : 0;
    console.log(`depth ${d}: ${n.toString().padStart(12)} nút  ${dt.toFixed(0).padStart(6)}ms  (${nps.toLocaleString('en')} nút/s)`);
  }
}

main();
