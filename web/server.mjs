// ============================================================================
//  web/server.mjs — Server tĩnh cực nhỏ cho bản web (không dependency)
//
//  Chạy:  node web/server.mjs   (hoặc npm run web)
//  Mở:    http://localhost:8123
//
//  Toàn bộ engine chạy trong trình duyệt (Web Worker) — server chỉ phục vụ file.
// ============================================================================

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..'); // blocade-bot/
const PORT = Number(process.env.PORT) || 8123;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

createServer(async (req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    // '/' hoặc '/web/' -> thêm index.html; web/index.html dùng đường dẫn tương đối
    // nên hoạt động đúng ở cả local lẫn GitHub Pages (subpath /BlocadeBot/).
    let file = normalize(join(ROOT, path));
    if (path.endsWith('/')) file = join(file, 'index.html');
    if (file !== ROOT && !file.startsWith(ROOT + sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Cấm truy cập ngoài thư mục');
      return;
    }
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[extname(file).toLowerCase()] || 'application/octet-stream' });
    res.end(data);
  } catch (e) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Không tìm thấy: ' + e.message);
  }
}).listen(PORT, () => {
  console.log(`🧱 Blocade web đang chạy tại:  http://localhost:${PORT}`);
  console.log('   (Engine chạy 100% local trong trình duyệt — không cần mạng)');
  console.log('   Mở trên điện thoại cùng Wi-Fi (một trong các địa chỉ sau):');
  for (const list of Object.values(networkInterfaces())) {
    for (const it of list || []) {
      if (it.family === 'IPv4' && !it.internal) {
        console.log(`     http://${it.address}:${PORT}`);
      }
    }
  }
});
