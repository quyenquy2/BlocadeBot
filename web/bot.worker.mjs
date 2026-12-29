// ============================================================================
//  bot.worker.mjs — Web Worker chạy engine alpha-beta trong trình duyệt
//  (giữ transposition table xuyên suốt ván đấu; nhận vị trí qua FEN)
// ============================================================================

import { Searcher } from '../src/search.mjs';
import { fenToPos } from '../src/rules.mjs';

const searcher = new Searcher();

self.onmessage = (e) => {
  const { fen, opts } = e.data || {};
  const seq = e.data && e.data.seq;
  try {
    const pos = fenToPos(fen);
    const r = searcher.search(pos, opts || {});
    self.postMessage({
      ok: true,
      seq,
      move: r.move,
      score: r.score,
      depth: r.depth,
      nodes: r.nodes,
      timeMs: r.timeMs,
      pv: r.pv,
    });
  } catch (err) {
    self.postMessage({ ok: false, seq, error: String(err && err.stack || err) });
  }
};
