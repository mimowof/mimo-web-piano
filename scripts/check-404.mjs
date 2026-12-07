// 检查 404 页在「错误地址」上解析出的跳转链接是否正确。
// 404 页会被挂在任意深度的路径上，所以链接根目录要靠脚本探测。
// 用法：node scripts/check-404.mjs <cdpPort> <siteOrigin>

const PORT = process.argv[2] || 9223;
const ORIGIN = process.argv[3] || 'http://127.0.0.1:8123';

const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
const page = list.find((item) => item.type === 'page');
if (!page) throw new Error('没有可用的页面 target');

const socket = new WebSocket(page.webSocketDebuggerUrl);
const pending = new Map();
let nextId = 1;

socket.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  const resolver = pending.get(message.id);
  if (!resolver) return;
  pending.delete(message.id);
  resolver(message.result);
});

await new Promise((resolve) => socket.addEventListener('open', resolve));

const send = (method, params = {}) => {
  const id = nextId++;
  socket.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve) => pending.set(id, resolve));
};

await send('Page.enable');
await send('Runtime.enable');

const PROBE = `(() => {
  const links = [...document.querySelectorAll('[data-root-link]')];
  return {
    shown: document.querySelector('#nfPath')?.textContent || '',
    links: links.map((a) => ({ text: a.textContent.trim(), href: a.getAttribute('href'), resolved: a.href })),
    hasExternalCss: Boolean(document.querySelector('link[rel="stylesheet"]')),
  };
})()`;

const cases = [
  `${ORIGIN}/nope/deep`,
  `${ORIGIN}/css/missing.css`,
  `${ORIGIN}/piano/that/does/not/exist`,
];

let failed = 0;

for (const url of cases) {
  await send('Page.navigate', { url });
  await new Promise((resolve) => setTimeout(resolve, 1000));

  const result = await send('Runtime.evaluate', { expression: PROBE, returnByValue: true });
  const value = result.result.value;

  const home = value.links.find((link) => link.text.includes('回到首页'));
  const pointsToOrigin = home?.resolved === `${ORIGIN}/`;

  const ok = pointsToOrigin && !value.hasExternalCss;
  if (!ok) failed += 1;

  console.log(`${ok ? '  ok' : 'FAIL'}  ${url}`);
  console.log(`       显示路径 ${value.shown}`);
  console.log(`       首页链接 ${home?.resolved}`);
}

socket.close();
console.log(failed ? `\n${failed} 项失败` : '\n404 回退链接正确');
process.exitCode = failed ? 1 : 0;
