// 本地预览用的极简静态服务器，行为刻意贴近 GitHub Pages：
//   /            → index.html
//   /piano       → piano/ (302 到 /piano/)
//   /piano/      → piano/index.html
//   找不到的路径 → 404.html，状态码 404
// 只用来本地验证，不参与部署。

import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';

const ROOT = resolve(process.argv[3] || process.cwd());
const PORT = Number(process.argv[2] || 8000);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.md': 'text/markdown; charset=utf-8',
};

async function fileAt(path) {
  try {
    const info = await stat(path);
    return info.isDirectory() ? null : info;
  } catch {
    return null;
  }
}

async function dirExists(path) {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

function send(res, status, filePath, extraHeaders = {}) {
  res.writeHead(status, {
    'content-type': TYPES[extname(filePath)] || 'application/octet-stream',
    'cache-control': 'no-store',
    ...extraHeaders,
  });
  createReadStream(filePath).pipe(res);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  let pathname = decodeURIComponent(url.pathname);

  // 挡住 ../ 之类的越界
  const target = normalize(join(ROOT, pathname));
  if (!target.startsWith(ROOT)) {
    res.writeHead(403).end('forbidden');
    return;
  }

  // 目录 → 补斜杠
  if (await dirExists(target) && !pathname.endsWith('/')) {
    res.writeHead(301, { location: `${pathname}/${url.search}` }).end();
    return;
  }

  const candidates = pathname.endsWith('/') ? [join(target, 'index.html')] : [target];

  for (const candidate of candidates) {
    const info = await fileAt(candidate);
    if (info) {
      send(res, 200, candidate);
      return;
    }
  }

  // 404 回退：跟 GitHub Pages 一样，把 404.html 的内容当错误页
  const notFound = join(ROOT, '404.html');
  if (await fileAt(notFound)) {
    send(res, 404, notFound);
    return;
  }

  res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('404');
});

server.listen(PORT, () => {
  console.log(`serving ${ROOT}`);
  console.log(`http://127.0.0.1:${PORT}/`);
});
