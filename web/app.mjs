// ============================================================================
//  app.mjs — Giao diện web Blocade: chơi người vs bot (bot chạy trong Web Worker)
//
//  - Bàn cờ render bằng CSS, quân + tường là div.
//  - Click ô để đi quân; click rãnh để đặt tường (hover hiện bóng tường).
//  - Bạn chọn cầm G (Xanh, dưới, đi trước) hoặc R (Đỏ, trên) — nếu cầm R,
//    bàn được xoay 180° để quân bạn luôn ở phía dưới.
// ============================================================================

import * as R from '../src/rules.mjs';
import { evaluatePos } from '../src/eval.mjs';

const PRESETS = {
  beginner:    { label: 'Mới học',      timeMs: 40,   maxDepth: 1 },
  easy:        { label: 'Dễ',           timeMs: 100,  maxDepth: 2 },
  normal:      { label: 'Trung bình',   timeMs: 300,  maxDepth: 3 },
  hard:        { label: 'Khó',          timeMs: 1200, maxDepth: 6 },
  master:      { label: 'Cao thủ',      timeMs: 3000, maxDepth: 10 },
  grandmaster: { label: 'Đại kiện tướng', timeMs: 8000, maxDepth: 14 },
  cengine:     { label: 'Engine C local (12s)', timeMs: 12000, maxDepth: 20, cengine: true },
  barricade:   { label: 'Barricade cloud (Expert)', oracle: true },
};

// Engine C local: máy này phải chạy tools/board-server.cjs (./tools/board.sh)
const cEngineHost = () =>
  (['localhost', '127.0.0.1'].includes(location.hostname) ? 'localhost' : location.hostname) + ':8787';

async function cEngineMove(csv, ms) {
  const res = await fetch(`http://${cEngineHost()}/move`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ csv, ms }),
  });
  return res.json();
}

const $ = (id) => document.getElementById(id);
const U = 100 / 9;                       // % một ô
const WALL_T = U * 0.18;                 // % chiều dày vùng bấm của tường (thanh hiển thị mảnh hơn)

const state = {
  pos: R.newGame(),
  humanSide: 0,
  preset: 'normal',
  moves: [],          // mã nước đi (int) từ đầu ván
  over: false,
  legal: new Set(),   // nước hợp lệ của bên tới lượt (cache)
  repeat: new Map(),  // đếm lần xuất hiện vị trí (hoà khi ≥3)
  wallMode: null,     // (dự phòng) hướng đang chọn
  hoverSlot: null,    // { o, i } rãnh đang trỏ (để hiện bóng tường)
  draggingWall: false, // đang kéo một tường từ kho
  boardFlipped: false, // bàn có bị xoay 180° không (mặc định quân bạn ở dưới)
  botBusy: false,
  hintMove: null,
  worker: null,
  seq: 0,
};

const botSide = () => 1 - state.humanSide;
// Xoay toạ độ 180° khi cần (quân bạn ở dưới, hoặc theo nút "Xoay bàn")
const flipped = () => state.boardFlipped;
const dispOf = (r, c) => (flipped() ? [8 - r, 8 - c] : [r, c]);
// tường engine -> rãnh hiển thị: H/V đều (r_e,c_e) -> (7-r_e, 7-c_e) (rãnh 0..7)
const engSlotToDisp = (r, c) => (flipped() ? [7 - r, 7 - c] : [r, c]);

// ---------------------------------------------------------------------------
// Khởi tạo DOM bàn cờ
// ---------------------------------------------------------------------------
const boardEl = $('board');
const cellEls = [];
const slotEls = { h: [], v: [] };
let pawnG, pawnR;

function buildBoard() {
  boardEl.innerHTML = '';
  cellEls.length = 0;
  slotEls.h.length = 0;
  slotEls.v.length = 0;

  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const el = document.createElement('div');
      el.className = 'cell';
      el.dataset.r = r;   // toạ độ ENGINE (không đổi khi xoay bàn)
      el.dataset.c = c;
      const [dr, dc] = dispOf(r, c); // đặt ở vị trí HIỂN THỊ
      el.style.left = `${dc * U}%`;
      el.style.top = `${dr * U}%`;
      el.addEventListener('click', () => onCellClick(r, c));
      el.addEventListener('mouseenter', () => { if (state.hoverSlot) { state.hoverSlot = null; refreshGhost(); } });
      boardEl.appendChild(el);
      cellEls.push(el);
    }
  }

  const mkSlot = (o, r, c) => {
    const [dr, dc] = engSlotToDisp(r, c);
    const el = document.createElement('div');
    el.className = 'slot ' + o;
    el.dataset.o = o;
    el.dataset.i = r * 8 + c;
    if (o === 'h') {
      el.style.left = `${dc * U - U * 0.28}%`;
      el.style.top = `${(dr + 1) * U - WALL_T * 0.9}%`;
      el.style.width = `${2 * U + U * 0.56}%`;
      el.style.height = `${WALL_T * 1.8}%`;
    } else {
      el.style.left = `${(dc + 1) * U - WALL_T * 0.9}%`;
      el.style.top = `${dr * U - U * 0.28}%`;
      el.style.width = `${WALL_T * 1.8}%`;
      el.style.height = `${2 * U + U * 0.56}%`;
    }
    const bar = document.createElement('div');
    bar.className = 'bar';
    el.appendChild(bar);
    boardEl.appendChild(el);
    slotEls[o][r * 8 + c] = el;
  };
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) { mkSlot('h', r, c); mkSlot('v', r, c); }

  pawnG = document.createElement('div');
  pawnG.className = 'pawn pG';
  boardEl.appendChild(pawnG);
  pawnR = document.createElement('div');
  pawnR.className = 'pawn pR';
  boardEl.appendChild(pawnR);

  boardEl.addEventListener('mouseleave', () => {
    if (state.hoverSlot) { state.hoverSlot = null; refreshGhost(); }
  });
}

function movePawn(el, cell) {
  const r = (cell / 9) | 0, c = cell - r * 9;
  const [dr, dc] = dispOf(r, c);
  el.style.left = `${dc * U + U / 2}%`;
  el.style.top = `${dr * U + U / 2}%`;
}

// ---------------------------------------------------------------------------
// Tương tác
// ---------------------------------------------------------------------------
function onCellClick(er, ec) {
  if (state.over || state.botBusy) return;
  if (state.pos.turn !== state.humanSide) { flashMsg('Đang đến lượt bot.'); return; }
  // (er, ec) là toạ độ ENGINE — ô đã được đặt ở vị trí hiển thị tương ứng
  const cell = er * 9 + ec;
  const mv = cell + 1;
  if (state.legal.has(mv)) applyMove(mv);
  else if (cell !== state.pos.p0 && cell !== state.pos.p1) flashMsg('Không đi được tới ô đó.');
}

function onSlotClick(o, re, ce) {
  if (state.over || state.botBusy) return;
  if (state.pos.turn !== state.humanSide) { flashMsg('Đang đến lượt bot.'); return; }
  const mv = 128 + (o === 'h' ? 0 : 64) + re * 8 + ce;
  if (state.legal.has(mv)) { applyMove(mv); return; }
  const sideWalls = state.humanSide === 0 ? state.pos.w0 : state.pos.w1;
  if (sideWalls <= 0) flashMsg('Bạn đã hết tường.');
  else flashMsg('Không đặt được tường ở đó (chồng lấn hoặc chặn kín đường).');
}

// ---------------------------------------------------------------------------
// Đi nước / kết thúc ván
// ---------------------------------------------------------------------------
function applyMove(mv) {
  if (state.over) return;
  const mover = state.pos.turn;
  R.makeMove(state.pos, mv);
  state.moves.push(mv);
  appendMoveText(mover, mv);
  // hoà lặp 3 lần
  const key = `${state.pos.hashLo},${state.pos.hashHi}`;
  const n = (state.repeat.get(key) || 0) + 1;
  state.repeat.set(key, n);

  const w = R.winnerOf(state.pos);
  if (w >= 0) { endGame(w); return; }
  if (n >= 3) { endGame(-1); return; }

  state.legal = new Set(R.legalMoves(state.pos));
  render();
  if (state.pos.turn === botSide()) botMove();
}

function endGame(winner) {
  state.over = true;
  state.legal.clear();
  render();
  const humanWon = winner === state.humanSide;
  const banner = $('banner');
  banner.classList.remove('hidden');
  if (winner === -1) banner.textContent = '🤝 Hoà (lặp thế cờ 3 lần)';
  else if (humanWon) banner.textContent = '🎉 Bạn thắng!';
  else banner.textContent = '🤖 Bot thắng!';
}

function botMove() {
  if (state.over || state.botBusy) return;
  if (state.pos.turn !== botSide()) return;
  state.botBusy = true;
  renderStatus();
  const seq = ++state.seq;
  const preset = PRESETS[state.preset];
  if (preset.oracle) {
    // Barricade cloud AI (Expert) qua server local /oracle
    const csv = state.moves.map(mv => R.moveToText(mv)).join(',');
    const host = (['localhost', '127.0.0.1'].includes(location.hostname) ? 'localhost' : location.hostname) + ':8787';
    fetch(`http://${host}/oracle`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ csv, difficulty: 'expert' }) })
      .then(r => r.json())
      .then((j) => {
        state.botBusy = false;
        if (!j.ok || !j.move) { flashMsg('Lỗi Barricade cloud: ' + (j.error || '?')); render(); return; }
        if (state.over) { render(); return; }
        const mv = R.parseMove(j.move);
        if (mv < 0 || !R.legalMoves(state.pos).includes(mv)) { flashMsg('Barricade trả nước không hợp lệ: ' + j.move); render(); return; }
        applyMove(mv);
      }).catch((e) => {
        state.botBusy = false;
        flashMsg('Không kết nối được oracle local — chạy ./tools/board.sh');
        render();
      });
    return;
  }
  if (preset.cengine) {
    const csv = state.moves.map(mv => R.moveToText(mv)).join(',');
    cEngineMove(csv, preset.timeMs).then((j) => {
      state.botBusy = false;
      if (!j.ok || !j.move) { flashMsg('Lỗi engine C: ' + (j.raw || '?')); render(); return; }
      if (state.over) { render(); return; }
      const mv = R.parseMove(j.move);
      if (mv < 0 || !R.legalMoves(state.pos).includes(mv)) { flashMsg('Engine C trả nước không hợp lệ: ' + j.move); render(); return; }
      applyMove(mv);
    }).catch((e) => {
      state.botBusy = false;
      flashMsg('Không kết nối được engine C local — chạy: ./tools/board.sh');
      render();
    });
    return;
  }
  const opts = PRESETS[state.preset];
  state.worker.postMessage({ fen: R.posToFen(state.pos), opts, seq, mode: 'bot' });
  state.worker.onmessage = (e) => {
    if (e.data.seq !== seq) return;
    state.botBusy = false;
    if (!e.data.ok) { flashMsg('Lỗi bot: ' + e.data.error); return; }
    if (state.over) { render(); return; }
    const mv = e.data.move;
    if (!R.legalMoves(state.pos).includes(mv)) { flashMsg('Bot trả nước không hợp lệ!'); render(); return; }
    applyMove(mv);
  };
}

function hint() {
  if (state.over || state.botBusy || state.pos.turn !== state.humanSide) return;
  const seq = ++state.seq;
  const preset = PRESETS[state.preset];
  if (preset.cengine) {
    const csv = state.moves.map(mv => R.moveToText(mv)).join(',');
    cEngineMove(csv, 500).then((j) => {
      if (!j.ok || !j.move) return;
      const mv = R.parseMove(j.move);
      if (mv < 0) return;
      state.hintMove = mv;
      render();
      setTimeout(() => { state.hintMove = null; render(); }, 2500);
    }).catch(() => {});
    return;
  }
  state.worker.postMessage({ fen: R.posToFen(state.pos), opts: { timeMs: 500, maxDepth: 8 }, seq, mode: 'hint' });
  state.worker.onmessage = (e) => {
    if (e.data.seq !== seq) return;
    if (!e.data.ok || !e.data.move) return;
    state.hintMove = e.data.move;
    render();
    setTimeout(() => { state.hintMove = null; render(); }, 2500);
  };
}

function undo() {
  if (state.botBusy) return;
  state.over = false;
  $('banner').classList.add('hidden');
  if (!state.moves.length) return;
  state.moves.pop();
  // nếu sau khi bỏ 1 nước mà lại đến lượt bot, bỏ tiếp nước bot để về lượt người
  const pos2 = R.newGame();
  for (const m of state.moves) R.makeMove(pos2, m);
  if (pos2.turn === botSide()) state.moves.pop();
  replay();
}

function replay() {
  const pos = R.newGame();
  for (const m of state.moves) R.makeMove(pos, m);
  state.pos = pos;
  state.over = false;
  state.repeat = new Map();
  state.hintMove = null;
  state.legal = new Set(R.legalMoves(pos));
  renderMoves();
  render();
  if (!state.over && state.pos.turn === botSide()) botMove();
}

// ---------------------------------------------------------------------------
// Render
// ---------------------------------------------------------------------------
function render() {
  const pos = state.pos;
  // tô nước hợp lệ theo màu NGƯỜI ĐANG ĐI (Đỏ -> đỏ, Xanh -> xanh) để không
  // nhầm "hint của quân xanh" khi cầm Đỏ
  boardEl.classList.toggle('turnR', state.humanSide === 1);
  boardEl.classList.toggle('turnG', state.humanSide === 0);
  movePawn(pawnG, pos.p0);
  movePawn(pawnR, pos.p1);

  // tường đã đặt
  for (let i = 0; i < 64; i++) {
    const onH = R.hasH(pos, i);
    const onV = R.hasV(pos, i);
    const eh = slotEls.h[i], ev = slotEls.v[i];
    if (onH) eh.classList.add('on'); else eh.classList.remove('on');
    if (onV) ev.classList.add('on'); else ev.classList.remove('on');
  }

  // tô hàng đích (theo toạ độ hiển thị: G đi lên màn hình, R đi xuống)
  const gGoalDisp = flipped() ? 8 : 0;   // engine row 0
  const rGoalDisp = flipped() ? 0 : 8;   // engine row 8
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
    const el = cellEls[r * 9 + c];
    const [dr] = dispOf(r, c);
    el.classList.toggle('goalG', dr === gGoalDisp);
    el.classList.toggle('goalR', dr === rGoalDisp);
  }

  const myTurn = !state.over && !state.botBusy && pos.turn === state.humanSide;

  // ô đi hợp lệ
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
    const el = cellEls[r * 9 + c];
    const cell = r * 9 + c;
    const mv = cell + 1;
    el.classList.toggle('legal', myTurn && state.legal.has(mv));
    const [dr, dc] = dispOf(r, c);
    const isHint = state.hintMove < 128 && state.hintMove === mv;
    el.classList.toggle('hint', isHint);
    // đánh dấu quân
    el.classList.toggle('hasG', pos.p0 === cell);
    el.classList.toggle('hasR', pos.p1 === cell);
    void dr; void dc;
  }

  // rãnh tường hợp lệ + hint
  for (let i = 0; i < 64; i++) {
    for (const o of ['h', 'v']) {
      const el = slotEls[o][i];
      const mv = 128 + (o === 'h' ? 0 : 64) + i;
      el.classList.toggle('legal', myTurn && state.legal.has(mv));
      el.classList.toggle('hint', state.hintMove >= 128 && state.hintMove === mv);
    }
  }

  refreshGhost();
  renderStatus();
  renderMoves();
  renderTray();
}

function refreshGhost() {
  // bóng tường: hiện trên rãnh đang trỏ khi ĐANG KÉO — xanh nếu đặt được,
  // đỏ nếu không (đã có tường / không hợp lệ). Hướng do rãnh quyết định.
  const myTurn = !state.over && !state.botBusy && state.pos.turn === state.humanSide;
  const h = state.hoverSlot;
  for (let i = 0; i < 64; i++) {
    for (const o of ['h', 'v']) {
      const el = slotEls[o][i];
      const legalMv = 128 + (o === 'h' ? 0 : 64) + i;
      const on = el.classList.contains('on');
      const hit = state.draggingWall && !!h && h.o === o && h.i === i;
      const legal = myTurn && state.legal.has(legalMv);
      el.classList.toggle('ghost', hit && !on);
      if (!hit) { el.classList.remove('ghost'); el.classList.remove('bad'); }
      else el.classList.toggle('bad', !legal);
    }
  }
}

function renderStatus() {
  const pos = state.pos;
  const me = state.humanSide;
  const dG = R.bfsDist(pos, pos.p0, 0);
  const dR = R.bfsDist(pos, pos.p1, 8);
  let text;
  if (state.over) text = 'Ván đã kết thúc.';
  else if (state.botBusy) text = '🤖 Bot đang suy nghĩ…';
  else if (pos.turn === me) text = 'Lượt của bạn. Chọn ô để đi, hoặc click rãnh tường.';
  else text = 'Đang chờ bot…';
  $('turnText').textContent = text;
  $('wallsText').textContent = `Tường còn: Bạn ${me === 0 ? pos.w0 : pos.w1} · Bot ${me === 0 ? pos.w1 : pos.w0}`;
  $('distText').textContent = `Đường ngắn nhất: Bạn ${me === 0 ? dG : dR} · Bot ${me === 0 ? dR : dG}`;
  const ev = evaluatePos(pos);
  $('evalText').textContent = `Điểm thế cờ: ${ev > 0 ? '+' : ''}${ev.toFixed(0)} (góc bên được đi)`;
  const hBtn = $('hintBtn');
  hBtn.disabled = state.over || state.botBusy || pos.turn !== me;
  $('undoBtn').disabled = state.botBusy || !state.moves.length;
}

function appendMoveText(side, mv) {
  const li = document.createElement('div');
  const n = state.moves.length;
  li.className = 'mv ' + (side === 0 ? 'mvG' : 'mvR');
  li.textContent = `${n}. ${side === 0 ? 'G' : 'R'} ${R.moveToText(mv)}`;
  $('moveList').appendChild(li);
  $('moveList').scrollTop = $('moveList').scrollHeight;
}

function renderMoves() {
  const list = $('moveList');
  list.innerHTML = '';
  const pos2 = R.newGame();
  let side = 0;
  for (let i = 0; i < state.moves.length; i++) {
    const mv = state.moves[i];
    const li = document.createElement('div');
    li.className = 'mv ' + (side === 0 ? 'mvG' : 'mvR');
    li.textContent = `${i + 1}. ${side === 0 ? 'G' : 'R'} ${R.moveToText(mv)}`;
    list.appendChild(li);
    R.makeMove(pos2, mv);
    side = 1 - side;
  }
  list.scrollTop = list.scrollHeight;
}

function initTray() {
  // Kéo-thả bằng pointer events (chuột + cảm ứng) — HTML5 DnD không chạy trên mobile
  // Với cảm ứng: "điểm ngắm" dời lên trên ngón tay ~1.6 ô để không bị tay che rãnh.
  const aimPoint = (e) => {
    let x = e.clientX, y = e.clientY;
    if (e.pointerType === 'touch') {
      const b = boardEl.getBoundingClientRect();
      const cell = b.width / 9;
      y -= cell * 1.6;
      if (y < b.top) y = b.top;
      if (y > b.bottom) y = b.bottom;
      if (x < b.left) x = b.left;
      if (x > b.right) x = b.right;
    }
    return { x, y };
  };
  const hideDot = () => $('aimDot').classList.add('off');

  const bind = (p) => {
    const finish = () => {
      state.draggingWall = false;
      p.classList.remove('dragging');
      state.hoverSlot = null;
      hideDot();
      refreshGhost();
    };
    p.addEventListener('pointerdown', (e) => {
      if (state.over || state.botBusy || state.pos.turn !== state.humanSide) return;
      const n = state.humanSide === 0 ? state.pos.w0 : state.pos.w1;
      if (n <= 0) return;
      e.preventDefault();
      state.draggingWall = true;
      p.classList.add('dragging');
      try { p.setPointerCapture(e.pointerId); } catch { /* bỏ qua */ }
      refreshGhost();
    });
    p.addEventListener('pointermove', (e) => {
      if (!state.draggingWall) return;
      e.preventDefault();
      const pt = aimPoint(e);
      const el = document.elementFromPoint(pt.x, pt.y);
      const s = el && el.closest ? el.closest('.slot') : null;
      state.hoverSlot = s ? { o: s.dataset.o, i: Number(s.dataset.i) } : null;
      const dot = $('aimDot');
      dot.style.left = `${pt.x}px`;
      dot.style.top = `${pt.y}px`;
      dot.classList.remove('off');
      refreshGhost();
    });
    p.addEventListener('pointerup', (e) => {
      if (!state.draggingWall) return;
      state.draggingWall = false;
      p.classList.remove('dragging');
      const pt = aimPoint(e);
      const el = document.elementFromPoint(pt.x, pt.y);
      const s = el && el.closest ? el.closest('.slot') : null;
      if (s) {
        onSlotClick(s.dataset.o, (Number(s.dataset.i) / 8) | 0, Number(s.dataset.i) & 7);
      } else {
        flashMsg('Thả tường vào rãnh trên bàn (ngang hoặc dọc).');
      }
      state.hoverSlot = null;
      hideDot();
      refreshGhost();
    });
    p.addEventListener('pointercancel', finish);
  };
  bind($('pieceH'));
  bind($('pieceV'));
}

function renderTray() {
  const n = state.humanSide === 0 ? state.pos.w0 : state.pos.w1;
  $('trayTitle').textContent = `Kho tường của bạn (${n})`;
  const myTurn = !state.over && !state.botBusy && state.pos.turn === state.humanSide;
  const canDrag = myTurn && n > 0;
  $('trayBox').classList.toggle('disabled', !canDrag);
  $('trayEmpty').classList.toggle('hidden', n > 0);
  for (const id of ['pieceH', 'pieceV']) {
    $(id).classList.toggle('off', !canDrag);
  }
}

function flashMsg(t) {
  const el = $('flash');
  el.textContent = t;
  el.classList.remove('hidden');
  clearTimeout(flashMsg._t);
  flashMsg._t = setTimeout(() => el.classList.add('hidden'), 2200);
}

// ---------------------------------------------------------------------------
// Điều khiển
// ---------------------------------------------------------------------------
function spawnWorker() {
  if (state.worker) state.worker.terminate();
  state.worker = new Worker(new URL('./bot.worker.mjs', import.meta.url), { type: 'module' });
}

function newGame() {
  state.pos = R.newGame();
  state.moves = [];
  state.over = false;
  state.repeat = new Map();
  state.hintMove = null;
  state.botBusy = false;
  state.boardFlipped = state.humanSide === 1; // quân bạn ở phía dưới
  buildBoard();   // FIX: dựng bàn với đúng hướng (cells phải xoay theo flip)
  spawnWorker();
  $('banner').classList.add('hidden');
  state.legal = new Set(R.legalMoves(state.pos));
  render();
  if (state.pos.turn === botSide()) botMove();
}

function rotate() {
  if (state.botBusy) return;
  state.boardFlipped = !state.boardFlipped;
  buildBoard();
  render();
}

function onSideChange() {
  state.humanSide = Number($('side').value);
  // FIX: set boardFlipped TRƯỚC buildBoard — nếu không các ô cờ được dựng theo
  // hướng CŨ, chỉ quân/lớp đổi -> quân đỏ vẫn nằm trên khi chọn "Đỏ đi sau"
  state.boardFlipped = state.humanSide === 1;
  buildBoard();
  newGame();
}

function onPresetChange() {
  state.preset = $('preset').value;
}

function copyFen() {
  const fen = R.posToFen(state.pos);
  navigator.clipboard?.writeText(fen).then(
    () => flashMsg('Đã copy FEN.'),
    () => flashMsg(fen)
  );
}

function loadFen() {
  const v = $('fenInput').value.trim();
  if (!v) return;
  try {
    state.pos = R.fenToPos(v);
    state.moves = [];
    state.over = false;
    state.repeat = new Map();
    state.hintMove = null;
    state.legal = new Set(R.legalMoves(state.pos));
    $('banner').classList.add('hidden');
    render();
    if (!state.over && state.pos.turn === botSide()) botMove();
    flashMsg('Đã nạp thế cờ từ FEN.');
  } catch (e) {
    flashMsg('FEN không hợp lệ: ' + e.message);
  }
}

function sendTypedMove() {
  let v = $('moveInput').value.trim().toLowerCase();
  if (!v) return;
  // Chuẩn hoá tường site "hd7"/"vd8" -> engine "d7h"/"d8v", NHƯNG chỉ khi ký hiệu
  // engine chưa hợp lệ sẵn (vd "h2h" = tường ngang file h là hợp lệ, không đổi).
  let mv = R.parseMove(v);
  if (mv < 0 && v.length >= 3 && (v[0] === 'h' || v[0] === 'v')) {
    const nb = v.slice(1) + v[0];
    if (R.parseMove(nb) >= 0) { v = nb; mv = R.parseMove(v); }
  }
  if (mv < 0) { flashMsg('Không hiểu nước đi. Ví dụ: e2 / d8h / e5v'); return; }
  if (state.over || state.botBusy) return;
  if (state.pos.turn !== state.humanSide) { flashMsg('Đang đến lượt bot.'); return; }
  if (!state.legal.has(mv)) { flashMsg('Nước đi không hợp lệ.'); return; }
  applyMove(mv);
  $('moveInput').value = '';
}

// ---------------------------------------------------------------------------
// Khởi động
// ---------------------------------------------------------------------------
function init() {
  buildBoard();
  $('side').addEventListener('change', onSideChange);
  $('preset').addEventListener('change', onPresetChange);
  $('newGame').addEventListener('click', newGame);
  $('rotateBtn').addEventListener('click', rotate);
  $('undoBtn').addEventListener('click', undo);
  $('hintBtn').addEventListener('click', hint);
  $('fenCopy').addEventListener('click', copyFen);
  $('fenLoad').addEventListener('click', loadFen);
  $('fenInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') loadFen(); });
  $('moveGo').addEventListener('click', sendTypedMove);
  $('moveInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendTypedMove(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { state.wallMode = null; refreshGhost(); }
  });
  initTray();
  // Đăng ký PWA: chỉ khi https (hoặc localhost dev)
  if ('serviceWorker' in navigator) {
    const okOrigin = location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname);
    if (okOrigin) {
      navigator.serviceWorker.register('../sw.js').catch(() => { /* dev không có sw vẫn chơi được */ });
    }
  }
  newGame();
}

init();
