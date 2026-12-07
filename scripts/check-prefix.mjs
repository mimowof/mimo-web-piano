// 验证「项目站子路径」下也成立：把站点挂到 /mimo-web-piano/ 再跑一遍。
// GitHub Pages 的项目站就是这个形态，相对路径一旦写错，样式和模块会全 404。
// 用法：node scripts/check-prefix.mjs [端口]

import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const PORT = Number(process.argv[2] || 8124);
const PREFIX = '/mimo-web-piano/';
const SOURCE = resolve(process.cwd());
const ROOT = join(tmpdir(), `wp-prefix-${Date.now()}`);

const SKIP = new Set(['.git', 'node_modules', 'scripts']);

async function copyTree(from, to) {
  await mkdir(to, { recursive: true });
  for (const entry of await (await import('node:fs/promises')).readdir(from, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const src = join(from, entry.name);
    const dst = join(to, entry.name);
    if (entry.isDirectory()) await copyTree(src, dst);
    else await cp(src, dst);
  }
}

await copyTree(SOURCE, join(ROOT, 'mimo-web-piano'));

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
};

async function fileAt(path) {
  try {
    return (await stat(path)).isFile() ? path : null;
  } catch {
    return null;
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  let pathname = decodeURIComponent(url.pathname);

  // 站点只挂在 PREFIX 下；其余路径当作站点根之外的 404
  if (!pathname.startsWith(PREFIX)) {
    res.writeHead(404).end('outside prefix');
    return;
  }

  pathname = pathname.slice(PREFIX.length - 1);
  const target = normalize(join(ROOT, 'mimo-web-piano', pathname));

  if (await fileAt(target)) {
    res.writeHead(200, {
      'content-type': TYPES[extname(target)] || 'application/octet-stream',
      'cache-control': 'no-store',
    });
    createReadStream(target).pipe(res);
    return;
  }

  const index = join(ROOT, 'mimo-web-piano', pathname, 'index.html');
  if (await fileAt(index)) {
    res.writeHead(200, { 'content-type': TYPES['.html'], 'cache-control': 'no-store' });
    createReadStream(index).pipe(res);
    return;
  }

  const notFound = join(ROOT, 'mimo-web-piano', '404.html');
  res.writeHead(404, { 'content-type': TYPES['.html'] });
  createReadStream(notFound).pipe(res);
});

await new Promise((resolve) => server.listen(PORT, resolve));

/* ---------------- 用无头浏览器检查 ---------------- */

const results = [];

async function fetchOk(path) {
  const response = await fetch(`http://127.0.0.1:${PORT}${path}`);
  const text = await response.text();
  return { status: response.status, text };
}

// 1. 静态资源可达
for (const path of ['/css/style.css', '/js/shell.js', '/js/piano.js', '/js/arrange.js', '/favicon.svg']) {
  const { status } = await fetchOk(PREFIX + path.slice(1));
  results.push([`资源 ${path}`, status === 200, `status=${status}`]);
}

// 2. 三个页面可达，并且引用的都是相对路径（不能出现以 / 开头的资源引用）
for (const page of ['', 'piano/', 'arrange/']) {
  const { status, text } = await fetchOk(PREFIX + page);
  const absoluteRefs = [...text.matchAll(/(?:src|href)="(\/[^"]*)"/g)].map((m) => m[1]);
  results.push([
    `页面 /${page} 可达`,
    status === 200,
    `status=${status}`,
  ]);
  results.push([
    `页面 /${page} 无绝对资源引用`,
    absoluteRefs.length === 0,
    absoluteRefs.join(', '),
  ]);
}

// 3. 404 回退在深处也能回到正确根
{
  const { status, text } = await fetchOk(PREFIX + 'deep/nope');
  results.push(['深处 404 回退生效', status === 404 && text.includes('这个页面不存在'), `status=${status}`]);
  results.push([
    '404 页内联样式（不依赖外部文件）',
    !/<link[^>]+stylesheet/i.test(text),
    '',
  ]);
}

server.close();
await rm(ROOT, { recursive: true, force: true });

let failed = 0;
for (const [name, ok, detail] of results) {
  if (!ok) failed += 1;
  console.log(`${ok ? '  ok' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}
console.log(failed ? `\n${failed} 项失败` : '\n子路径部署检查全部通过');
process.exitCode = failed ? 1 : 0;
