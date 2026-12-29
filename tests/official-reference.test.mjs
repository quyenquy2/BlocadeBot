// ============================================================================
//  official-reference.test.mjs — Đối chiếu rules.mjs với engine luật của Blocade
//
//  Bản tham chiếu bên dưới được chép lại từ module luật nhúng trong bundle web
//  playblocade.com (ENGINE_RULES_VERSION = 'r1'), các hàm:
//    createGame, wallSets, stepBlocked, legalMoveTargets, shortestDist,
//    wallFits, canPlaceWall, applyAction.
//
//  Mục đích: khoá hành vi của rules.mjs theo đúng luật Blocade (không phụ thuộc
//  vào cách cài đặt bitmask), gồm cả các trường hợp biên của nhảy và đặt tường.
// ============================================================================

import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../src/rules.mjs';

// --------------------------- Bản tham chiếu Blocade r1 ----------------------
const N = 9;
const GOAL = [0, 8];
const DIRS = [{ r: -1, c: 0 }, { r: 1, c: 0 }, { r: 0, c: -1 }, { r: 0, c: 1 }];
const wIdx = (r, c) => 8 * r + c;
const inBoard = (p) => p.r >= 0 && p.r < N && p.c >= 0 && p.c < N;
const samePos = (a, b) => a.r === b.r && a.c === b.c;

function wallSets(walls, extra) {
  const h = new Set(), v = new Set();
  for (const w of walls) (w.o === 'h' ? h : v).add(wIdx(w.r, w.c));
  if (extra) (extra.o === 'h' ? h : v).add(wIdx(extra.r, extra.c));
  return { h, v };
}

function stepBlockedRef(a, b, s) {
  if (b.r === a.r + 1) return (a.c < 8 && s.h.has(wIdx(a.r, a.c))) || (a.c > 0 && s.h.has(wIdx(a.r, a.c - 1)));
  if (b.r === a.r - 1) return (b.c < 8 && s.h.has(wIdx(b.r, b.c))) || (b.c > 0 && s.h.has(wIdx(b.r, b.c - 1)));
  if (b.c === a.c + 1) return (a.r < 8 && s.v.has(wIdx(a.r, a.c))) || (a.r > 0 && s.v.has(wIdx(a.r - 1, a.c)));
  if (b.c === a.c - 1) return (b.r < 8 && s.v.has(wIdx(b.r, b.c))) || (b.r > 0 && s.v.has(wIdx(b.r - 1, b.c)));
  return true;
}

function legalTargetsRef(players, side, s) {
  const t = players[side], o = players[1 - side];
  const out = [];
  for (const d of DIRS) {
    const n = { r: t.r + d.r, c: t.c + d.c };
    if (!inBoard(n) || stepBlockedRef(t, n, s)) continue;
    if (!samePos(n, o)) { out.push(n); continue; }
    const a = { r: n.r + d.r, c: n.c + d.c };
    if (inBoard(a) && !stepBlockedRef(n, a, s)) { out.push(a); continue; }
    const sideDirs = d.r !== 0 ? [{ r: 0, c: -1 }, { r: 0, c: 1 }] : [{ r: -1, c: 0 }, { r: 1, c: 0 }];
    for (const sd of sideDirs) {
      const q = { r: n.r + sd.r, c: n.c + sd.c };
      if (inBoard(q) && !stepBlockedRef(n, q, s) && !samePos(q, t)) out.push(q);
    }
  }
  return out;
}

function shortestDistRef(p, goalRow, s) {
  if (p.r === goalRow) return 0;
  const seen = new Uint8Array(81);
  const q = [{ r: p.r, c: p.c, d: 0 }];
  seen[p.r * 9 + p.c] = 1;
  for (let i = 0; i < q.length; i++) {
    const cur = q[i];
    for (const d of DIRS) {
      const nr = cur.r + d.r, nc = cur.c + d.c;
      if (nr < 0 || nr >= 9 || nc < 0 || nc >= 9) continue;
      if (seen[nr * 9 + nc] || stepBlockedRef(cur, { r: nr, c: nc }, s)) continue;
      if (nr === goalRow) return cur.d + 1;
      seen[nr * 9 + nc] = 1;
      q.push({ r: nr, c: nc, d: cur.d + 1 });
    }
  }
  return -1;
}

function wallFitsRef(walls, w) {
  if (w.r < 0 || w.r > 7 || w.c < 0 || w.c > 7) return false;
  for (const t of walls) {
    if (t.o === w.o) {
      if (w.o === 'h' && t.r === w.r && Math.abs(t.c - w.c) <= 1) return false;
      if (w.o === 'v' && t.c === w.c && Math.abs(t.r - w.r) <= 1) return false;
    } else if (t.r === w.r && t.c === w.c) return false;
  }
  return true;
}

function canPlaceRef(players, walls, wallsLeft, w) {
  if (wallsLeft <= 0 || !wallFitsRef(walls, w)) return false;
  const s = wallSets(walls, w);
  for (const side of [0, 1]) if (shortestDistRef(players[side], GOAL[side], s) < 0) return false;
  return true;
}

// Chuyển Position -> dạng dữ liệu của engine Blocade
function toRef(pos) {
  const walls = [];
  for (let i = 0; i < 64; i++) {
    if (R.hasH(pos, i)) walls.push({ r: (i / 8) | 0, c: i & 7, o: 'h' });
    if (R.hasV(pos, i)) walls.push({ r: (i / 8) | 0, c: i & 7, o: 'v' });
  }
  const players = [
    { r: (pos.p0 / 9) | 0, c: pos.p0 % 9 },
    { r: (pos.p1 / 9) | 0, c: pos.p1 % 9 },
  ];
  return { walls, players };
}

function makeRng(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

test('Hằng số luật khớp engine Blocade r1', () => {
  assert.equal(R.N, 9);
  assert.equal(R.WALLS_PER_PLAYER, 10);
  assert.deepEqual(R.GOAL_ROW, [0, 8]);
  assert.deepEqual(R.START_CELL, [76, 4]); // (8,4)=e1 và (0,4)=e9
  const pos = R.newGame();
  assert.equal(pos.turn, 0); // FIRST_TO_MOVE = 0
  assert.equal(R.cellName(pos.p0), 'e1');
  assert.equal(R.cellName(pos.p1), 'e9');
  assert.equal(pos.w0, 10);
  assert.equal(pos.w1, 10);
});

test('wallFits: fitsH/fitsV khớp bảng xung đột của Blocade', () => {
  const rnd = makeRng(0xC0FFEE);
  for (let iter = 0; iter < 80; iter++) {
    const pos = R.newGame();
    const walls = [];
    for (let i = 0; i < 64; i++) {
      const wh = { r: (i / 8) | 0, c: i & 7, o: 'h' };
      if (wallFitsRef(walls, wh)) {
        if (rnd() < 0.08) { R.toggleH(pos, i); walls.push(wh); }
      } else assert.equal(R.fitsH(pos, i), false);
      const wv = { r: (i / 8) | 0, c: i & 7, o: 'v' };
      if (wallFitsRef(walls, wv)) {
        if (rnd() < 0.08) { R.toggleV(pos, i); walls.push(wv); }
      } else assert.equal(R.fitsV(pos, i), false);
    }
    for (let i = 0; i < 64; i++) {
      assert.equal(R.fitsH(pos, i), wallFitsRef(walls, { r: (i / 8) | 0, c: i & 7, o: 'h' }), `H slot ${i}`);
      assert.equal(R.fitsV(pos, i), wallFitsRef(walls, { r: (i / 8) | 0, c: i & 7, o: 'v' }), `V slot ${i}`);
    }
  }
});

test('stepBlocked và bfsDist khớp bản tham chiếu trên thế cờ ngẫu nhiên', () => {
  const rnd = makeRng(0x1234567);
  for (let iter = 0; iter < 400; iter++) {
    const pos = R.newGame();
    pos.hLo = pos.hHi = pos.vLo = pos.vHi = 0;
    pos.bu.fill(0); pos.bd.fill(0); pos.bl.fill(0); pos.br.fill(0);
    const walls = [];
    for (let i = 0; i < 64; i++) {
      const wh = { r: (i / 8) | 0, c: i & 7, o: 'h' };
      if (wallFitsRef(walls, wh) && rnd() < 0.14) { R.toggleH(pos, i); walls.push(wh); }
      const wv = { r: (i / 8) | 0, c: i & 7, o: 'v' };
      if (wallFitsRef(walls, wv) && rnd() < 0.14) { R.toggleV(pos, i); walls.push(wv); }
    }
    const c0 = (rnd() * 81) | 0;
    let c1 = (rnd() * 81) | 0;
    if (c1 === c0) c1 = (c1 + 1) % 81;
    pos.p0 = c0; pos.p1 = c1;
    const s = wallSets(walls);
    // stepBlocked: kiểm tra mọi cạnh kề
    for (let cell = 0; cell < 81; cell++) {
      const r = (cell / 9) | 0, c = cell % 9;
      for (let d = 0; d < 4; d++) {
        const nr = r + R.DR[d], nc = c + R.DC[d];
        if (nr < 0 || nr > 8 || nc < 0 || nc > 8) continue;
        const ref = stepBlockedRef({ r, c }, { r: nr, c: nc }, s);
        assert.equal(R.stepBlocked(pos, cell, d), ref);
      }
    }
    // bfsDist: cả hai bên
    for (const side of [0, 1]) {
      const cell = side === 0 ? c0 : c1;
      const p = { r: (cell / 9) | 0, c: cell % 9 };
      assert.equal(R.bfsDist(pos, cell, GOAL[side]), shortestDistRef(p, GOAL[side], s));
    }
    // genPawnMoves: cả hai bên
    for (const side of [0, 1]) {
      const ref = legalTargetsRef([{ r: (c0 / 9) | 0, c: c0 % 9 }, { r: (c1 / 9) | 0, c: c1 % 9 }], side, s)
        .map(p => p.r * 9 + p.c + 1).sort((a, b) => a - b);
      const got = R.genPawnMoves(pos, side, []).sort((a, b) => a - b);
      assert.deepEqual(got, ref);
    }
  }
});

test('legalMoves khớp bản tham chiếu trong các ván đấu ngẫu nhiên', () => {
  const rnd = makeRng(0xB10CAD3);
  for (let game = 0; game < 12; game++) {
    const pos = R.newGame();
    for (let ply = 0; ply < 60; ply++) {
      const { walls, players } = toRef(pos);
      const side = pos.turn;
      const s = wallSets(walls);
      const refPawn = legalTargetsRef(players, side, s).map(p => p.r * 9 + p.c + 1);
      const refWalls = [];
      const wl = side === 0 ? pos.w0 : pos.w1;
      for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
        if (canPlaceRef(players, walls, wl, { r, c, o: 'h' })) refWalls.push(128 + r * 8 + c);
        if (canPlaceRef(players, walls, wl, { r, c, o: 'v' })) refWalls.push(192 + r * 8 + c);
      }
      const ref = [...refPawn, ...refWalls].sort((a, b) => a - b);
      const got = R.legalMoves(pos).sort((a, b) => a - b);
      assert.deepEqual(got, ref, `game ${game} ply ${ply}: ${R.posToFen(pos)}`);
      // wallLegal phải nhất quán với legalMoves cho mọi slot tường
      if (wl > 0) {
        for (let slot = 0; slot < 64; slot++) {
          assert.equal(R.wallLegal(pos, 128 + slot), ref.includes(128 + slot));
          assert.equal(R.wallLegal(pos, 192 + slot), ref.includes(192 + slot));
        }
      }
      if (got.length === 0) break;
      const pawnMoves = got.filter(m => m < 128);
      const wallMoves = got.filter(m => m >= 128);
      const mv = (rnd() < 0.55 || wallMoves.length === 0)
        ? pawnMoves[(rnd() * pawnMoves.length) | 0]
        : wallMoves[(rnd() * wallMoves.length) | 0];
      if (R.isPawnWin(side, mv)) {
        assert.equal(((mv - 1) / 9) | 0, GOAL[side]);
        break;
      }
      R.makeMove(pos, mv);
    }
  }
});
