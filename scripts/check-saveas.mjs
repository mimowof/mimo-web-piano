// 验证「导出走另存为」：
//   1. 支持 File System Access 时，三个导出都会调用 showSaveFilePicker
//   2. 内容真的是写进用户挑的那个 handle，而不是走下载
//   3. 用户在对话框点取消时，什么都不写、不下载
//   4. 不支持该 API 时，退回 <a download>，不会报错
//
// 用法：先起 node scripts/serve.mjs 8123 .，再 node scripts/check-saveas.mjs <cdpPort> <origin>

const PORT = process.argv[2] || 9224;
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

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function evaluate(expression) {
  const result = await send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  }
  return result.result.value;
}

/**
 * 在每个页面加载前注入一个假的 showSaveFilePicker，
 * 记录被调用时收到的参数、以及最终写进去的字节。
 */
const STUB = `
  (() => {
    window.__saveAs = { calls: [], written: [], downloaded: [] };

    // 记录所有 <a download> 的点击（回退路径）
    const realClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (this.hasAttribute('download')) {
        window.__saveAs.downloaded.push(this.getAttribute('download'));
        return; // 不要在无头浏览器里真的触发下载
      }
      return realClick.apply(this, arguments);
    };

    window.showSaveFilePicker = async (options) => {
      window.__saveAs.calls.push({
        suggestedName: options?.suggestedName,
        types: (options?.types || []).map((t) => t.description),
        accept: (options?.types || []).map((t) => t.accept),
      });

      if (window.__saveAs.cancel) {
        const error = new Error('user cancelled');
        error.name = 'AbortError';
        throw error;
      }

      return {
        kind: 'file',
        name: options?.suggestedName,
        createWritable: async () => ({
          write: async (blob) => {
            // 读一点内容确认不是空的
            const buffer = await blob.arrayBuffer();
            window.__saveAs.written.push({
              size: buffer.byteLength,
              type: blob.type,
            });
          },
          close: async () => {},
        }),
      };
    };
  })();
`;

await send('Page.enable');
await send('Runtime.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
}

/* ---------------- 场景 1：三个导出都弹另存为 ---------------- */

await send('Page.navigate', { url: `${ORIGIN}/arrange/` });
await wait(1600);

// 先在卷帘里造几个音符，否则导出音频会因为「工程里还没有音符」直接返回
await evaluate(`
  (() => {
    const canvas = document.querySelector('#rollCanvas');
    const rect = canvas.getBoundingClientRect();
    const fire = (type, x, y) => canvas.dispatchEvent(new PointerEvent(type, {
      bubbles: true, clientX: rect.left + x, clientY: rect.top + y,
      pointerId: 1, button: 0,
    }));
    fire('pointerdown', 40, 200);
    fire('pointerup', 40, 200);
    fire('pointerdown', 120, 240);
    fire('pointerup', 120, 240);
    return true;
  })()
`);

await wait(300);

// --- 导出工程 ---
await evaluate(`document.querySelector('#edSave').click()`);
await wait(500);
let state = await evaluate('window.__saveAs');
check('导出工程弹了另存为', state.calls.length === 1, JSON.stringify(state.calls[0] || null));
check(
  '工程文件名是 .mmp',
  (state.calls[0]?.suggestedName || '').endsWith('.mmp'),
  state.calls[0]?.suggestedName,
);
check('工程内容写进了 handle', state.written.length === 1 && state.written[0].size > 0,
  JSON.stringify(state.written[0] || null));
check('工程没有走下载回退', state.downloaded.length === 0, state.downloaded.join(','));

// --- 导出 MIDI ---
await evaluate('window.__saveAs = { calls: [], written: [], downloaded: [] }');
await evaluate(`document.querySelector('#edExport').click()`);
await wait(500);
state = await evaluate('window.__saveAs');
check('导出 MIDI 弹了另存为', state.calls.length === 1, JSON.stringify(state.calls[0] || null));
check(
  'MIDI 文件名是 .mid',
  (state.calls[0]?.suggestedName || '').endsWith('.mid'),
  state.calls[0]?.suggestedName,
);
check('MIDI 内容写进了 handle', state.written.length === 1 && state.written[0].size > 0,
  JSON.stringify(state.written[0] || null));
check('MIDI 没有走下载回退', state.downloaded.length === 0, state.downloaded.join(','));

// --- 导出音频 ---
await evaluate('window.__saveAs = { calls: [], written: [], downloaded: [] }');
await evaluate(`document.querySelector('#edAudio').click()`);
await wait(2500);
state = await evaluate('window.__saveAs');
check('导出音频弹了另存为', state.calls.length === 1, JSON.stringify(state.calls[0] || null));
check(
  '音频文件名是 .wav',
  (state.calls[0]?.suggestedName || '').endsWith('.wav'),
  state.calls[0]?.suggestedName,
);
check('音频内容写进了 handle（且不是空的）',
  state.written.length === 1 && state.written[0].size > 1000,
  JSON.stringify(state.written[0] || null));
check('音频没有走下载回退', state.downloaded.length === 0, state.downloaded.join(','));

/* ---------------- 场景 2：用户点取消 ---------------- */

await send('Page.navigate', { url: `${ORIGIN}/arrange/` });
await wait(1500);
await evaluate('window.__saveAs.cancel = true');

await evaluate(`document.querySelector('#edSave').click()`);
await wait(500);
state = await evaluate('window.__saveAs');
check('取消时什么都不写', state.written.length === 0, JSON.stringify(state.written));
check('取消时不走下载', state.downloaded.length === 0, state.downloaded.join(','));
check(
  '取消后提示说的是已取消',
  ((await evaluate(`document.querySelector('#edHint').textContent`)) || '').includes('取消'),
  await evaluate(`document.querySelector('#edHint').textContent`),
);

/* ---------------- 场景 3：不支持该 API，退回下载 ---------------- */

await send('Page.navigate', { url: `${ORIGIN}/arrange/` });
await wait(1500);
const fallback = await evaluate(`
  (() => {
    // 模拟 Firefox / Safari：没有 showSaveFilePicker
    delete window.showSaveFilePicker;
    window.__saveAs = { calls: [], written: [], downloaded: [] };
    document.querySelector('#edSave').click();
    return new Promise((resolve) => setTimeout(() => resolve(window.__saveAs), 600));
  })()
`);
check('不支持时停在下载回退', fallback.downloaded.length === 1, JSON.stringify(fallback.downloaded));
check(
  '回退时文件名正确',
  (fallback.downloaded[0] || '').endsWith('.mmp'),
  fallback.downloaded[0],
);

socket.close();

let failed = 0;
for (const item of results) {
  if (!item.ok) failed += 1;
  console.log(`${item.ok ? '  ok' : 'FAIL'}  ${item.name}${item.detail ? `  (${item.detail})` : ''}`);
}
console.log(failed ? `\n${failed} 项失败` : '\n另存为流程全部符合预期');
process.exitCode = failed ? 1 : 0;
