// 确认真实浏览器里 File System Access API 的可用性，
// 免得「另存为」在某些环境下静默退化成下载却没人发现。
// 用法：node scripts/check-picker-api.mjs <cdpPort> <origin>

const PORT = process.argv[2] || 9225;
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
await send('Page.navigate', { url: `${ORIGIN}/arrange/` });
await new Promise((resolve) => setTimeout(resolve, 1600));

const PROBE = `JSON.stringify({
  pickerType: typeof window.showSaveFilePicker,
  secureContext: window.isSecureContext,
  protocol: location.protocol,
  host: location.host,
  buttons: ['edSave', 'edExport', 'edAudio'].map((id) => {
    const el = document.getElementById(id);
    return { id, title: el?.title || '' };
  }),
})`;

const result = await send('Runtime.evaluate', { expression: PROBE, returnByValue: true });
const info = JSON.parse(result.result.value);

console.log(JSON.stringify(info, null, 2));

socket.close();

// 这份检查是「信息性」的：无头浏览器不支持 picker 属于正常，
// 真机上 Chrome / Edge 走 https 或 localhost 才会有。
const supported = info.pickerType === 'function';
console.log(
  supported
    ? '\n本环境支持另存为（showSaveFilePicker 可用）'
    : '\n本环境不支持另存为，导出会回退到下载目录（浏览器/环境限制）',
);
