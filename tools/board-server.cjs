// board-server.js — Bàn cờ local: nhập CSV nước đi -> engine 12s trả nước
//   node tools/board-server.js [port]
//   Mở http://localhost:8787
const http = require('http');
const fs = require('fs');
const { execFile } = require('child_process');
const path = require('path');
const oracle = require('./oracle.cjs');

const PORT = process.env.PORT || 8787;
const CLI = process.env.ENGINE_CLI || '/tmp/engine-cli';
const HTML = path.join(__dirname, 'board.html');

function run(args, cb) {
  execFile(CLI, args, { timeout: 60000, maxBuffer: 1 << 20 }, (err, stdout) => {
    cb(err, (stdout || '').toString().trim());
  });
}

const server = http.createServer((req, res) => {
  // CORS: web board (:8123) gọi engine C local (:8787) — cho phép mọi nguồn
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }
  if (req.method === 'GET' && (req.url === '/' || req.url.startsWith('/index'))) {
    fs.readFile(HTML, (e, data) => {
      if (e) { res.writeHead(500); return res.end('no html'); }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(data);
    });
    return;
  }
  let body = '';
  req.on('data', d => (body += d));
  req.on('end', () => {
    let j = {};
    try { j = JSON.parse(body || '{}'); } catch (e) {}
    const csv = typeof j.csv === 'string' ? j.csv : '';
    const ms = Math.max(0, parseInt(j.ms, 10) || 0);
    if (req.url.startsWith('/fen')) {
      run(['fen', csv], (err, out) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ fen: out }));
      });
    } else if (req.url.startsWith('/oracle')) {
      // Barricade cloud AI (Expert): {csv} -> {move (engine notation)}
      const diff = typeof j.difficulty === 'string' ? j.difficulty : 'expert';
      oracle.ask(csv, diff).then((r) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: r.ok, move: oracle.toEngine(r.move), raw: r.raw }));
      }).catch((e) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: String(e.message) }));
      });
    } else if (req.url.startsWith('/move')) {
      run(['move', csv, String(ms)], (err, out) => {
        const p = (out || '').split('|');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          raw: out,
          move: p[0] || '',
          score: p[1] !== undefined ? parseInt(p[1], 10) : null,
          depth: p[2] !== undefined ? parseInt(p[2], 10) : null,
          ok: p[3] === '1',
          turn: p[4] !== undefined ? parseInt(p[4], 10) : -1,
          fen: p[5] || '',
        }));
      });
    } else {
      res.writeHead(404);
      res.end('not found');
    }
  });
});

server.listen(PORT, '0.0.0.0', () => {
  const os = require('os');
  const nets = os.networkInterfaces();
  let ip = 'localhost';
  for (const k of Object.keys(nets)) for (const n of nets[k]) if (n.family === 'IPv4' && !n.internal) ip = n.address;
  console.log('Bàn cờ local: http://' + ip + ':' + PORT + '  (hoặc http://localhost:' + PORT + ')');
});
