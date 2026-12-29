// ============================================================================
//  cli.mjs — Chơi Blocade trong terminal
//
//  Lệnh:
//    node src/cli.mjs play      [--side G|R] [--preset <tên>] [--time <ms>]
//                                [--depth <n>] [--fen "<FEN>"] [--no-color]
//    node src/cli.mjs selfplay  [--games N] [--timeA <ms>] [--timeB <ms>]
//                                [--depthA <n>] [--depthB <n>] [--max-plies <n>]
//    node src/cli.mjs presets   (liệt kê độ khó)
//
//  Trong khi chơi, gõ:
//    e2 / d8h / e5v   nước đi (ô, hoặc ô + h/v cho tường)
//    hint             xem nước hay nhất (tìm kiếm nhanh)
//    eval             điểm số thế cờ (góc nhìn bên sắp đi)
//    moves            danh sách nước hợp lệ (rút gọn)
//    undo             lùi 1 nước (chơi lại nước đó của bot)
//    fen              in FEN hiện tại (để lưu/lấy lại thế cờ)
//    help             hướng dẫn này
//    quit             thoát
// ============================================================================

import { createInterface } from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import * as R from './rules.mjs';
import { Searcher, findBestMove } from './search.mjs';
import { evaluatePos, PARAMS } from './eval.mjs';

export const PRESETS = {
  beginner:    { label: 'Mới học',      timeMs: 40,  maxDepth: 1 },
  easy:        { label: 'Dễ',           timeMs: 100, maxDepth: 2 },
  normal:      { label: 'Trung bình',   timeMs: 300, maxDepth: 3 },
  hard:        { label: 'Khó',          timeMs: 1200, maxDepth: 6 },
  master:      { label: 'Cao thủ',      timeMs: 3000, maxDepth: 10 },
  grandmaster: { label: 'Đại kiện tướng', timeMs: 8000, maxDepth: 14 },
};

function parseArgs(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k.startsWith('--')) {
      const key = k.slice(2);
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) a[key] = true;
      else { a[key] = v; i++; }
    } else a._ = (a._ || []).concat(k);
  }
  return a;
}

function listPresets() {
  console.log('Độ khó (preset):');
  for (const [k, v] of Object.entries(PRESETS)) {
    console.log(`  ${k.padEnd(12)} ${v.label.padEnd(16)} time=${v.timeMs}ms depth=${v.maxDepth}`);
  }
}

function resolveOpts(a, base = {}) {
  const preset = PRESETS[a.preset] || PRESETS.normal;
  return {
    ...base,
    timeMs: a.time !== undefined ? Number(a.time) : preset.timeMs,
    maxDepth: a.depth !== undefined ? Number(a.depth) : preset.maxDepth,
  };
}

function ask(rl, iter, q) {
  output.write(q);
  return iter.next().then(r => ((r.value ?? '').trim()));
}

// Theo dõi lặp thế cờ: vị trí xuất hiện lần thứ 3 -> hoà (engine đánh giá lặp = 0
// nên nếu thua, bot sẽ chủ động lặp; vòng chơi phải chặn điều đó để ván kết thúc).
function makeRepeatGuard() {
  const seen = new Map();
  return (pos) => {
    const key = `${pos.hashLo},${pos.hashHi}`;
    const n = (seen.get(key) || 0) + 1;
    seen.set(key, n);
    return n >= 3;
  };
}

// ---------------------------------------------------------------------------
// play — người chơi vs bot
// ---------------------------------------------------------------------------
export async function play(a) {
  const humanSide = (a.side || 'G').toUpperCase() === 'R' ? 1 : 0;
  const botSide = 1 - humanSide;
  const useColor = a['no-color'] ? false : process.stdout.isTTY;
  const pos = a.fen ? R.fenToPos(a.fen) : R.newGame();
  const botOpts = resolveOpts(a);
  const searcher = new Searcher(botOpts);
  const moves = [];
  const rl = createInterface({ input, output });
  const iter = rl[Symbol.asyncIterator]();
  const repeat = makeRepeatGuard();
  const helpText = () => console.log([
    'Nước đi: e2 (đi quân) | d8h (tường ngang) | e5v (tường dọc)',
    'Lệnh: hint, eval, moves, undo, fen, help, quit',
  ].join('\n'));

  console.log(`Bạn: ${humanSide === 0 ? 'G (Xanh, đi lên, đích hàng 9)' : 'R (Đỏ, đi xuống, đích hàng 1)'}`);
  console.log(`Bot: ${botSide === 0 ? 'G' : 'R'}  |  preset=${a.preset || 'normal'}  |  time=${botOpts.timeMs}ms, depth≤${botOpts.maxDepth}`);
  helpText();

  const print = () => console.log('\n' + R.renderBoard(pos, { color: useColor }));

  const undo = () => {
    if (moves.length === 0) { console.log('Chưa có nước nào để lùi.'); return; }
    // lùi 2 nước (1 lượt): nước của bạn + nước bot; nếu chỉ còn nước của bạn thì lùi 1
    const back = moves.length >= 2 ? 2 : 1;
    moves.length -= back;
    const q = R.newGame();
    for (const m of moves) R.makeMove(q, m);
    Object.assign(pos, q);
    console.log(`Đã lùi ${back} nước.`);
  };

  while (true) {
    const w = R.winnerOf(pos);
    if (w >= 0) {
      print();
      console.log(w === 0 ? '🏆 G (Xanh) thắng!' : '🏆 R (Đỏ) thắng!');
      break;
    }
    print();
    if (pos.turn === humanSide) {
      const line = await ask(rl, iter, `\nBạn (${pos.turn === 0 ? 'G' : 'R'}) > `);
      const low = line.toLowerCase();
      if (low === 'quit' || low === 'exit') break;
      if (low === 'help') { helpText(); continue; }
      if (low === 'fen') { console.log(R.posToFen(pos)); continue; }
      if (low === 'undo') { undo(); continue; }
      if (low === 'eval') {
        const s = evaluatePos(pos, PARAMS);
        console.log(`Điểm thế cờ (bên ${pos.turn === 0 ? 'G' : 'R'} sắp đi): ${s > 0 ? '+' : ''}${s.toFixed(1)}`);
        continue;
      }
      if (low === 'moves') {
        const lm = R.legalMoves(pos);
        const pawns = lm.filter(m => m < 128).map(m => R.moveToText(m));
        const walls = lm.filter(m => m >= 128).map(m => R.moveToText(m));
        console.log(`Nước quân (${pawns.length}): ${pawns.join(' ')}`);
        console.log(`Nước tường (${walls.length}): ${walls.slice(0, 30).join(' ')}${walls.length > 30 ? ' …' : ''}`);
        continue;
      }
      if (low === 'hint') {
        const r = findBestMove(pos, { timeMs: 600, maxDepth: 8 });
        console.log(`Gợi ý: ${R.moveToText(r.move)}  (score ${r.score}, depth ${r.depth}, ${r.nodes} nodes, ${r.timeMs.toFixed(0)}ms)`);
        if (r.pv.length > 1) console.log(`  PV: ${r.pv.map(R.moveToText).join(' → ')}`);
        continue;
      }
      const mv = R.parseMove(low);
      if (mv < 0 || !R.legalMoves(pos).includes(mv)) {
        console.log('❌ Nước không hợp lệ. Gõ help để xem cách gõ nước.');
        continue;
      }
      R.makeMove(pos, mv);
      moves.push(mv);
      if (R.isPawnWin(humanSide, mv)) { print(); console.log('🏆 Bạn thắng!'); break; }
      if (repeat(pos)) { print(); console.log('🤝 Hoà (lặp thế cờ 3 lần).'); break; }
    } else {
      const t0 = performance.now();
      const r = searcher.search(pos, botOpts);
      const dt = performance.now() - t0;
      console.log(`\nBot (${pos.turn === 0 ? 'G' : 'R'}) nghĩ ${dt.toFixed(0)}ms → ${R.moveToText(r.move)}  (depth ${r.depth}, ${r.nodes} nodes, score ${r.score})`);
      R.makeMove(pos, r.move);
      moves.push(r.move);
      if (R.isPawnWin(botSide, r.move)) { print(); console.log('🤖 Bot thắng!'); break; }
      if (repeat(pos)) { print(); console.log('🤝 Hoà (lặp thế cờ 3 lần).'); break; }
    }
  }
  console.log(`\nVán kết thúc sau ${R.posToFen(pos).split('|')[0]} | nước: ${moves.map(R.moveToText).join(' ')}`);
  rl.close();
}

// ---------------------------------------------------------------------------
// selfplay — bot vs bot
// ---------------------------------------------------------------------------
export async function selfplay(a) {
  const games = Math.max(1, Number(a.games) || 40);
  const maxPlies = Math.max(10, Number(a['max-plies']) || 300);
  const optA = { timeMs: Number(a.timeA) || 500, maxDepth: Number(a.depthA) || 6 };
  const optB = { timeMs: Number(a.timeB) || 500, maxDepth: Number(a.depthB) || 6 };
  const sA = new Searcher(), sB = new Searcher();

  console.log(`Selfplay ${games} ván | A(G): ${JSON.stringify(optA)} | B(R): ${JSON.stringify(optB)} | max ${maxPlies} plies/ván`);
  let winA = 0, winB = 0, draws = 0, totalPlies = 0, wallUse = [0, 0];
  let tA = 0, tB = 0, nA = 0, nB = 0, movesA = 0, movesB = 0;

  for (let g = 1; g <= games; g++) {
    const pos = R.newGame();
    const repeat = makeRepeatGuard();
    let plies = 0;
    while (plies < maxPlies) {
      const w = R.winnerOf(pos);
      if (w >= 0) break;
      const side = pos.turn;
      const searcher = side === 0 ? sA : sB;
      const opt = side === 0 ? optA : optB;
      const t0 = performance.now();
      const r = searcher.search(pos, opt);
      const dt = performance.now() - t0;
      if (side === 0) { tA += dt; nA += r.nodes; movesA++; } else { tB += dt; nB += r.nodes; movesB++; }
      R.makeMove(pos, r.move);
      plies++;
      if (r.move >= 128) wallUse[side]++;
      if (repeat(pos)) break; // lặp 3 lần -> hoà
    }
    const w = R.winnerOf(pos);
    if (w === 0) winA++;
    else if (w === 1) winB++;
    else draws++;
    totalPlies += plies;
    if (g % 10 === 0 || g === games) {
      console.log(`  sau ${g} ván: A thắng ${winA}, B thắng ${winB}, hoà ${draws}`);
    }
  }

  console.log('\n=== Kết quả ===');
  console.log(`A (G): ${winA}/${games} (${(winA / games * 100).toFixed(1)}%) | B (R): ${winB}/${games} (${(winB / games * 100).toFixed(1)}%) | Hoà: ${draws}`);
  console.log(`Số nước trung bình/ván: ${(totalPlies / games).toFixed(1)}`);
  console.log(`Thời gian trung bình/nước: A=${(tA / Math.max(1, movesA)).toFixed(0)}ms (${nA} nodes) | B=${(tB / Math.max(1, movesB)).toFixed(0)}ms (${nB} nodes)`);
  console.log(`Tường đặt trung bình/ván: G=${(wallUse[0] / games).toFixed(1)}, R=${(wallUse[1] / games).toFixed(1)}`);
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------
const a = parseArgs(process.argv.slice(2));
const cmd = (a._ && a._[0]) || 'play';

if (cmd === 'presets') listPresets();
else if (cmd === 'play') await play(a);
else if (cmd === 'selfplay') await selfplay(a);
else {
  console.log('Lệnh không biết. Dùng: play | selfplay | presets');
  process.exit(1);
}
