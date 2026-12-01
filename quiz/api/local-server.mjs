// ローカル試作用サーバー（AWS なしで動作確認する）
//   node quiz/api/local-server.mjs            → http://localhost:8124/day1/  など
//   PORT=8124 ADMIN_KEY=local-admin（既定値）
// slides/ をそのまま配信し、/api/* を core.mjs で処理する（AWS 版と同じ「同一オリジン」構成）。
// 回答は quiz/local-data.json に保存する（再起動しても残る。消せば初期化）。
import http from 'node:http';
import { readFileSync, writeFileSync, existsSync, statSync, createReadStream } from 'node:fs';
import { join, normalize, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp, memoryStore } from './core.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const SLIDES = join(here, '..', '..', 'slides');
const DATA = join(here, '..', 'local-data.json');
const PORT = Number(process.env.PORT || 8124);
const ADMIN_KEY = process.env.ADMIN_KEY || 'local-admin';

const quizzes = JSON.parse(readFileSync(join(here, 'quizzes.json'), 'utf8'));
const store = memoryStore();
if (existsSync(DATA)) store.load(JSON.parse(readFileSync(DATA, 'utf8')));
const app = createApp({ store, quizzes, adminKey: ADMIN_KEY });

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.pdf': 'application/pdf' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.startsWith('/api/')) {
    let raw = '';
    for await (const c of req) raw += c;
    let body = null;
    try { body = raw ? JSON.parse(raw) : null; } catch { res.writeHead(400); return res.end('{"error":"JSON が不正です"}'); }
    const r = await app(req.method, url.pathname, Object.fromEntries(url.searchParams), body, req.headers);
    if (req.method === 'POST') writeFileSync(DATA, JSON.stringify(store.dump(), null, 1));
    res.writeHead(r.status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    return res.end(JSON.stringify(r.body));
  }
  // 静的ファイル（slides/ の外は出さない）
  let p = normalize(join(SLIDES, decodeURIComponent(url.pathname)));
  if (!p.startsWith(SLIDES)) { res.writeHead(403); return res.end(); }
  if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
  if (!existsSync(p)) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream', 'cache-control': 'no-cache' });
  createReadStream(p).pipe(res);
}).listen(PORT, '127.0.0.1', () => {
  console.log(`quiz local server: http://localhost:${PORT}/day1/  講師用集計: http://localhost:${PORT}/quiz-admin/ （講師キー: ${ADMIN_KEY}）`);
});
