// Kiểm thử luật Blocade (đối chiếu các tình huống biên)
import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../src/rules.mjs';

const P = (fen) => R.fenToPos(fen);
const names = (cells) => cells.map(c => R.cellName(c - 1)).sort();

test('Thế cờ ban đầu: 3 nước quân + 128 tường hợp lệ', () => {
  const pos = R.newGame();
  const lm = R.legalMoves(pos);
  assert.equal(lm.length, 131);
  assert.deepEqual(lm.filter(m => m < 128).sort((a, b) => a - b), [R.parseMove('d1'), R.parseMove('e2'), R.parseMove('f1')].sort((a, b) => a - b));
  // p0 = e1 (hàng 8, cột e), p1 = e9 (hàng 0, cột e)
  assert.equal(R.cellName(pos.p0), 'e1');
  assert.equal(R.cellName(pos.p1), 'e9');
  assert.equal(pos.turn, 0);
  assert.equal(pos.w0, 10);
  assert.equal(pos.w1, 10);
});

test('Tường: cùng hướng lấn nhau khi lệch 1, cho phép lệch 2', () => {
  const pos = R.newGame();
  R.toggleH(pos, 2 * 8 + 3); // H(2,3)
  assert.equal(R.fitsH(pos, 2 * 8 + 2), false);
  assert.equal(R.fitsH(pos, 2 * 8 + 3), false);
  assert.equal(R.fitsH(pos, 2 * 8 + 4), false);
  assert.equal(R.fitsH(pos, 2 * 8 + 1), true);
  assert.equal(R.fitsH(pos, 2 * 8 + 5), true);
  // khác hàng cùng cột: không đụng chạm
  assert.equal(R.fitsH(pos, 1 * 8 + 3), true);
  assert.equal(R.fitsH(pos, 3 * 8 + 3), true);
  // chữ T: V(2,2) hoặc V(2,4) được phép; V(2,3) cắt chéo -> cấm
  assert.equal(R.fitsV(pos, 2 * 8 + 2), true);
  assert.equal(R.fitsV(pos, 2 * 8 + 4), true);
  assert.equal(R.fitsV(pos, 2 * 8 + 3), false);
});

test('Tường dọc: lấn khi lệch 1 hàng, tường ngang cắt chéo bị cấm', () => {
  const pos = R.newGame();
  R.toggleV(pos, 4 * 8 + 5); // V(4,5)
  assert.equal(R.fitsV(pos, 3 * 8 + 5), false);
  assert.equal(R.fitsV(pos, 5 * 8 + 5), false);
  assert.equal(R.fitsV(pos, 2 * 8 + 5), true);
  assert.equal(R.fitsV(pos, 6 * 8 + 5), true);
  assert.equal(R.fitsH(pos, 4 * 8 + 5), false);
  assert.equal(R.fitsH(pos, 4 * 8 + 4), true);
  assert.equal(R.fitsH(pos, 3 * 8 + 5), true);
});

test('Không được đặt tường chặn kín đường về đích của một bên', () => {
  // p0 đứng ở e5=(4,4). Ba tường d5h=H(3,3), e4h=H(4,4), d4v=V(4,3) đã bít
  // trên, dưới, trái của e5. Tường còn thiếu để nhốt kín là e5v=V(3,4) (bít phải).
  // Lưu ý: không dùng toggleH/toggleV để đặt các tường chồng lấn — trạng thái đó
  // không hợp lệ và làm bitmask bị XOR sai.
  const pos = P('e5 a9 10 10 0 | d5h,e4h,d4v');
  // Ba tường hiện có hợp lệ, không xung đột nhau
  assert.equal(R.wallLegal(pos, R.parseMove('e5v')), false);
  assert.equal(R.fitsV(pos, 3 * 8 + 4), true); // khớp rãnh, nhưng sẽ chặn kín p0
  R.toggleV(pos, 3 * 8 + 4);
  assert.equal(R.bfsDist(pos, pos.p0, 0), -1);
  R.toggleV(pos, 3 * 8 + 4);
  // Một tường không liên quan (ví dụ a8v = V(0,0)) vẫn hợp lệ
  assert.equal(R.wallLegal(pos, R.parseMove('a8v')), true);
  const lm = R.legalMoves(pos);
  assert.equal(lm.includes(R.parseMove('e5v')), false);
  assert.equal(lm.includes(R.parseMove('a8v')), true);

  // Luật kiểm tra CẢ HAI bên: nhốt đối thủ (p1) cũng bất hợp lệ
  const pos2 = P('e1 e5 10 10 0 | d5h,e4h,d4v');
  assert.equal(R.wallLegal(pos2, R.parseMove('e5v')), false);
  assert.equal(R.legalMoves(pos2).includes(R.parseMove('e5v')), false);
});

test('Nhảy thẳng khi hai quân đối mặt, không có nhảy chéo nếu nhảy thẳng mở', () => {
  // p0 ở (4,4)=e5 đi lên, p1 ở (3,4)=e6 đi xuống, p0 đi trước
  const pos = P('e5 e6 10 10 0 | ');
  const targets = names(R.genPawnMoves(pos, 0, []));
  // lên: nhảy thẳng tới (2,4)=e7. xuống e4, trái d5, phải f5
  assert.deepEqual(targets, ['d5', 'e4', 'e7', 'f5']);
});

test('Nhảy chéo khi nhảy thẳng bị tường chặn', () => {
  // p0 (4,4)=e5, p1 (3,4)=e6; tường H(2,3) = "d6h" chặn cạnh (3,4)-(2,4)
  // => p0 được nhảy chéo sang (3,3)=d6 và (3,5)=f6
  const pos = P('e5 e6 10 10 0 | d6h');
  assert.deepEqual(names(R.genPawnMoves(pos, 0, [])), ['d5', 'd6', 'e4', 'f5', 'f6']);
  // Chặn thêm cạnh từ ô đối thủ (3,4) sang (3,3) bằng V(3,3)="d5v".
  // V(3,3) phủ hàng 3 và 4 nên đồng thời chặn luôn lối đi trái (4,4)->(4,3)=d5.
  const pos2 = P('e5 e6 10 10 0 | d6h,d5v');
  assert.deepEqual(names(R.genPawnMoves(pos2, 0, [])), ['e4', 'f5', 'f6']);
  // Lưu ý: tường giữa p0 và ô bên cạnh (4,3)-(3,3) KHÔNG chặn nhảy chéo:
  // V(3,2)="c5v" chặn (3,2)-(3,3) chứ không chặn (3,3)-(3,4)
  const pos3 = P('e5 e6 10 10 0 | d6h,c5v');
  assert.deepEqual(names(R.genPawnMoves(pos3, 0, [])), ['d5', 'd6', 'e4', 'f5', 'f6']);
});

test('Nhảy chéo khi nhảy thẳng bị chặn bởi mép bàn', () => {
  // p0 ở (1,4)=e8, p1 ở (0,4)=e9: nhảy thẳng ra ngoài bàn -> nhảy chéo d9/f9
  const pos = P('e8 e9 10 10 0 | ');
  assert.deepEqual(names(R.genPawnMoves(pos, 0, [])), ['d8', 'd9', 'e7', 'f8', 'f9']);
});

test('Nước đi bình thường bị chặn bởi tường', () => {
  // V(0,4)="e8v" chặn đi ngang giữa cột 4-5 ở hàng 0,1
  const pos = P('e1 e9 10 10 1 | e8v');
  assert.deepEqual(names(R.genPawnMoves(pos, 1, [])), ['d9', 'e8']);
});

test('Nước thắng: bước vào hàng đích', () => {
  const pos = P('e8 d9 10 10 0 | '); // p0 ở (1,4), p1 ở (0,3)
  const moves = R.genPawnMoves(pos, 0, []);
  assert.ok(moves.some(m => R.cellName(m - 1) === 'e9' && R.isPawnWin(0, m)));
  // p1 đứng chắn ngay trên: thắng bằng nhảy chéo sang d9/f9
  const pos2 = P('e8 e9 10 10 0 | ');
  const wins = R.genPawnMoves(pos2, 0, []).filter(m => R.isPawnWin(0, m));
  assert.deepEqual(names(wins), ['d9', 'f9']);
});

test('Ký hiệu nước đi: chuyển đổi hai chiều', () => {
  for (const s of ['e1', 'a9', 'i1', 'e2', 'd1']) {
    const m = R.parseMove(s);
    assert.ok(m >= 1 && m < 128);
    assert.equal(R.moveToText(m), s);
  }
  for (let slot = 0; slot < 64; slot++) {
    const mh = 128 + slot, mv = 192 + slot;
    assert.equal(R.parseMove(R.moveToText(mh)), mh);
    assert.equal(R.parseMove(R.moveToText(mv)), mv);
  }
});

test('makeMove/unmakeMove khôi phục nguyên trạng (kể cả hash và bitmask)', () => {
  const pos = R.newGame();
  let seed = 987654321;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  for (let ply = 0; ply < 400; ply++) {
    const snap = {
      p0: pos.p0, p1: pos.p1, w0: pos.w0, w1: pos.w1, turn: pos.turn,
      hLo: pos.hLo, hHi: pos.hHi, vLo: pos.vLo, vHi: pos.vHi,
      bu: pos.bu.join(), bd: pos.bd.join(), bl: pos.bl.join(), br: pos.br.join(),
      hashLo: pos.hashLo, hashHi: pos.hashHi, moveCount: pos.moveCount,
    };
    const lm = R.legalMoves(pos);
    // ưu tiên nước quân để ván đấu kết thúc
    const mvList = rnd() < 0.7 ? lm.filter(m => m < 128) : lm;
    const m = mvList[Math.floor(rnd() * mvList.length)];
    const win = R.isPawnWin(pos.turn, m);
    const undo = R.makeMove(pos, m);
    // hash tăng dần khớp với tính lại từ đầu
    const hl = pos.hashLo, hh = pos.hashHi;
    pos.resetHash();
    assert.equal(pos.hashLo, hl);
    assert.equal(pos.hashHi, hh);
    R.unmakeMove(pos, m, undo);
    pos.resetHash();
    assert.deepEqual({
      p0: pos.p0, p1: pos.p1, w0: pos.w0, w1: pos.w1, turn: pos.turn,
      hLo: pos.hLo, hHi: pos.hHi, vLo: pos.vLo, vHi: pos.vHi,
      bu: pos.bu.join(), bd: pos.bd.join(), bl: pos.bl.join(), br: pos.br.join(),
      hashLo: pos.hashLo, hashHi: pos.hashHi, moveCount: pos.moveCount,
    }, snap);
    if (win) break;
  }
});

test('FEN: chuyển đổi hai chiều', () => {
  const pos = P('e3 e7 7 8 1 | e4h,b5v,c2h');
  const fen = R.posToFen(pos);
  const q = P(fen);
  assert.equal(q.p0, pos.p0);
  assert.equal(q.p1, pos.p1);
  assert.equal(q.w0, 7);
  assert.equal(q.w1, 8);
  assert.equal(q.turn, 1);
  assert.equal(q.hLo, pos.hLo);
  assert.equal(q.hHi, pos.hHi);
  assert.equal(q.vLo, pos.vLo);
  assert.equal(q.vHi, pos.vHi);
  assert.equal(q.hashLo, pos.hashLo);
  assert.equal(q.hashHi, pos.hashHi);
});

test('BFS: khoảng cách ban đầu và sau khi đặt tường', () => {
  const pos = R.newGame();
  assert.equal(R.bfsDist(pos, pos.p0, 0), 8);
  assert.equal(R.bfsDist(pos, pos.p1, 8), 8);
  // Tường H(0,3)="d8h" phủ cột 3,4 giữa hàng 0-1: p1 (0,4) phải bước ngang
  // sang cột 5 (hoặc vòng trái sang cột 2) rồi mới xuống được -> 1 + 8 = 9
  R.toggleH(pos, 0 * 8 + 3);
  assert.equal(R.bfsDist(pos, pos.p1, 8), 9);
  // p0 cũng bị ảnh hưởng vì tường phủ cột 4 ngay cửa vào hàng đích của p0
  assert.equal(R.bfsDist(pos, pos.p0, 0), 9);
  // Thêm H(0,5) phủ cột 5,6: bên phải chỉ còn cột 7 (3 bước ngang + 8 = 11),
  // bên trái còn cột 2 (2 bước ngang + 8 = 10) -> ngắn nhất 10 cho cả hai bên
  assert.equal(R.fitsH(pos, 0 * 8 + 5), true);
  R.toggleH(pos, 0 * 8 + 5);
  assert.equal(R.bfsDist(pos, pos.p1, 8), 10);
  assert.equal(R.bfsDist(pos, pos.p0, 0), 10);
});

test('Đường đi ngắn nhất (bfsPath) khớp độ dài BFS', () => {
  const pos = P('e3 e7 4 6 0 | e4h,d6v,f5v,b3h');
  for (const side of [0, 1]) {
    const cell = side === 0 ? pos.p0 : pos.p1;
    const goal = R.GOAL_ROW[side];
    const out = new Int16Array(81);
    const len = R.bfsPath(pos, cell, goal, out);
    assert.equal(len - 1, R.bfsDist(pos, cell, goal));
    assert.equal(out[0], cell);
    assert.equal(((out[len - 1] / 9) | 0), goal);
    // từng bước phải kề nhau và không bị chặn
    for (let i = 1; i < len; i++) {
      const a = out[i - 1], b = out[i];
      const d = b - a;
      assert.ok(Math.abs(d) === 1 || Math.abs(d) === 9);
      const dir = d === -9 ? 0 : d === 9 ? 1 : d === -1 ? 2 : 3;
      if (d === 1 && ((a / 9) | 0) !== ((b / 9) | 0)) assert.fail('vượt hàng');
      if (d === -1 && ((a / 9) | 0) !== ((b / 9) | 0)) assert.fail('vượt hàng');
      assert.equal(R.stepBlocked(pos, a, dir), false);
    }
  }
});
