// 零依赖本地服务器（仅本地 / 局域网开发用，不是部署方案）：静态文件 + /ws 联机房间（权威模拟）。
// 用法：npm start            → http://localhost:8080
//       PORT=9000 npm start
//       HOST=0.0.0.0 npm start  → 局域网手机测试（注意：非 HTTPS 时部分浏览器不提供重力感应）
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { attachWebSocket } from './server/ws.js';
import { handleConnection } from './server/rooms.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const PORT = +process.env.PORT || 8080;
const HOST = process.env.HOST || '127.0.0.1';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.md': 'text/markdown; charset=utf-8' };
const DENY = /(^|\/)\.(?!well-known)|node_modules|^server\/|^tools\/|^tests\//;

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.normalize(path.join(root, p));
  if (!file.startsWith(root) || DENY.test(path.relative(root, file))) { res.writeHead(403); return res.end('forbidden'); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});
attachWebSocket(server, '/ws', handleConnection);
server.listen(PORT, HOST, () => console.log(`晶石乱斗场: http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}/  （联机房间：同一地址的 /ws）`));
