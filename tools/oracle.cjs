// ============================================================================
//  tools/oracle.cjs — Gọi AI cloud Barricade (Expert) qua socket.io /ai
//  Dùng cho: board-server.cjs (/oracle), web board (preset Barricade cloud),
//  và làm chuẩn để port sang ObjC cho dylib.
//  Protocol (đã bắt từ traffic thật):
//    WS  -> wss://api.barricade.gg/socket.io/?EIO=4&transport=websocket
//    RX  "0{...}"                       (engine.IO open)
//    TX  "40/ai,{deviceId}"             (socket.io connect ns /ai)
//    RX  "40/ai,..."                    (connected)
//    TX  "42/ai,0[ai:get_move,{moves,difficulty,deviceId}]"
//    RX  "43/ai,0[{ok,move}]"           (trả nước, tường kiểu site: hc3/ve2)
// ============================================================================
const crypto = require('crypto');
let WebSocket;
try { ({ WebSocket } = require('ws')); }
catch (e) { ({ WebSocket } = require('/tmp/opencode/blocade/node_modules/ws')); }

const URL = 'wss://api.barricade.gg/socket.io/?EIO=4&transport=websocket';

function ask(moves, difficulty = 'expert', timeoutMs = 15000) {
  const deviceId = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(URL, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
        'Origin': 'https://barricade.gg',
      },
    });
    const to = setTimeout(() => { try { ws.close(); } catch (e) {} reject(new Error('timeout')); }, timeoutMs);
    ws.on('message', (data) => {
      let s;
      try { s = Buffer.from(data).toString('utf8'); } catch (e) { return; }
      if (!s) return;
      if (s.startsWith('0')) { ws.send('40/ai,{"deviceId":"' + deviceId + '"}'); return; }
      if (s.startsWith('40')) {
        ws.send('42/ai,0["ai:get_move",{"moves":"' + moves + '","difficulty":"' + difficulty + '","deviceId":"' + deviceId + '"}]');
        return;
      }
      if (s.startsWith('43')) {
        const json = s.slice(s.indexOf('[') + 1, s.lastIndexOf(']'));
        try {
          const o = JSON.parse(json);
          clearTimeout(to);
          try { ws.close(); } catch (e) {}
          resolve({ ok: !!o.ok, move: o.move || '', raw: s.slice(0, 200) });
        } catch (e) { reject(new Error('parse: ' + s.slice(0, 120))); }
      }
    });
    ws.on('error', (e) => { clearTimeout(to); reject(e); });
  });
}

// đổi ký hiệu tường site "hc3"/"ve2" -> engine "c3h"/"e2v"; pawn giữ nguyên
function toEngine(move) {
  if (!move) return move;
  const m = String(move).trim();
  if (m.length >= 3 && (m[0] === 'h' || m[0] === 'v')) return m.slice(1) + m[0];
  return m;
}

module.exports = { ask, toEngine, URL };
