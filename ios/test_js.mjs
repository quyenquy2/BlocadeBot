// Đối chiếu JS engine (engine.cjs) với C engine — perft + search
import { readFileSync } from 'node:fs';
const ctx = {};
new Function('globalThis', readFileSync('/home/quyen/Desktop/1214/blocade-bot/ios/engine.cjs', 'utf8'))(ctx);
const api = ctx.__BlocadeBot;

function perft(pos, depth) {
  if (depth === 0) return 1;
  const lms = api.legalMoves(pos);
  if (depth === 1) return lms.length;
  let total = 0;
  for (const m of lms) {
    const undo = api.makeMove(pos, m);
    total += perft(pos, depth - 1);
    api.unmakeMove(pos, m, undo);
  }
  return total;
}

console.log('PERFT d1=%d', api.legalMoves(api.newGame()).length);
let p = api.newGame();
console.log('PERFT d2=%d', perft(p, 2));
p = api.newGame();
console.log('PERFT d3=%d', perft(p, 3));
p = api.newGame();
console.log('PERFT d4=%d', perft(p, 4));

// FEN
const fp = api.fenToPos('c5 e6 10 8 1 | c6h,e6h');
console.log('FEN_ROUNDTRIP=%s', api.posToFen(fp));
console.log('LEGAL_FEN=%d', api.legalMoves(fp).length);

// sync + best (cùng tham số như C: 300ms depth 8)
const csv13 = 'e2,e8,e3,e7,e4,e6,e5h,d6,c5h,f4v,e3,f2v,e2';
const csv15 = 'e2,e8,e3,e7,e4,e6,e5h,d6,c5h,f4v,e3,f2v,e2,d2h,e1';
const pos13 = api.fenToPos(api.posToFen(api.newGame()));
// dùng lại bcSync của JS để y hệt pipeline (trích khối __bc từ .m)
import { readFileSync as rfs, writeFileSync as wfs } from 'node:fs';
const src = rfs('/home/quyen/Desktop/1214/blocade-bot/ios/BlocadeEngineBridge.m', 'utf8');
const st = src.indexOf('@"(function(){');
const en = src.indexOf('})();"];', st) + 4;
const segs = src.slice(st, en).split('"');
let bcjs = '';
for (let i = 1; i < segs.length; i += 2) bcjs += segs[i];
bcjs = bcjs.replace(/\\"/g, '"').replace(/\\\\/g, '\\');
wfs('/tmp/opencode/blocade/bcsync-real.js', bcjs);
const ctx2 = {};
new Function('globalThis', readFileSync('/home/quyen/Desktop/1214/blocade-bot/ios/engine.cjs', 'utf8'))(ctx2);
new Function('globalThis', bcjs)(ctx2);
console.log('SYNC1=%s', ctx2.__bcSync(csv13));
console.log('BEST1=%s', ctx2.__bcBest(300, 8));
console.log('SYNC2=%s', ctx2.__bcSync(csv15));
console.log('BEST2=%s', ctx2.__bcBest(300, 8));

// ván 2 csv20 (toàn bộ 80 nước)
const csv20 = 'e2,e8,d7v,e7,e6h,f7,g6h,g7,e3,e3h,e2,h7,h5h,i7,h6v,i6,e8v,i7,f7v,i8,d2,h8,b3h,g8,g8h,h8,d3,i8,d4,c4h,d3,i9,d2,h9,d3,g9,d2,f9,d3,f8,d2,f7,d3,e7,d2,e8,d3,e9,d2,d9,d3,d8,d2,d7,d3,d6,d4,c6,d3,c5,d4,b5,d3,b4,a4v,c4,d4,e4,c4,d4,b4,d3,b5,d2,b6,b6h,a6,a7h,a7,a6v';
console.log('SYNC_V2_CSV20=%s', ctx2.__bcSync(csv20));
console.log('BEST_V2_CSV20=%s', ctx2.__bcBest(500, 12));

// tốc độ khai cuộc 1s
const sp = api.newGame();
let t0 = Date.now();
const r = api.findBestMove(sp, { timeMs: 1000, maxDepth: 20 });
console.log('SPEED_START move=%s score=%d depth=%d nodes=%d time=%dms', api.moveToText(r.move), r.score, r.depth, r.nodes, Date.now() - t0);
