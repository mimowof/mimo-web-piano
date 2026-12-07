// 用 CDP 模拟设备，验证「横屏提示」在不同设备上的取舍：
//   1. 桌面（鼠标 + 悬停）         → 不出现按钮、不出现提示
//   2. 手机竖屏（触屏 + 无悬停）   → 出现按钮，并弹出提示
//   3. 手机横屏（触屏 + 无悬停）   → 不弹提示
// 需要先起 scripts/serve.mjs，并让 Edge 带 --remote-debugging-port 启动。

const PORT = process.argv[2] || 9222;
const ORIGIN = process.argv[3] || 'http://127.0.0.1:8123';

async function cdpTarget() {
  const response = await fetch(`http://127.0.0.1:${PORT}/json/list`);
  const list = await response.json();
  const page = list.find((item) => item.type === 'page');
  if (!page) throw new Error('没有可用的页面 target');
  return page.webSocketDebuggerUrl;
}

function connect(url) {
  const socket = new WebSocket(url);
  const pending = new Map();
  let nextId = 1;

  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    const resolver = pending.get(message.id);
    if (!resolver) return;
    pending.delete(message.id);
    if (message.error) resolver.reject(new Error(JSON.stringify(message.error)));
    else resolver.resolve(message.result);
  });

  const ready = new Promise((resolve, reject) => {
    socket.addEventListener('open', () => resolve());
    socket.addEventListener('error', reject);
  });

  return {
    ready,
    send(method, params = {}) {
      const id = nextId++;
      socket.send(JSON.stringify({ id, method, params }));
      return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
    },
    close: () => socket.close(),
  };
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function evaluate(client, expression) {
  const result = await client.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  return result.result.value;
}

async function load(client, url) {
  await client.send('Page.navigate', { url });
  await wait(1400);
}

/** 读页面上的真实状态：横屏按钮是否可见、提示层是否显示。 */
const PROBE = `(() => {
  const button = document.querySelector('#rotateBtn');
  const overlay = document.querySelector('#rotateHint');
  const visible = (el) => {
    if (!el) return false;
    if (el.hidden) return false;
    const style = getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden';
  };
  return {
    coarse: matchMedia('(pointer: coarse)').matches,
    noHover: matchMedia('(hover: none)').matches,
    touch: navigator.maxTouchPoints,
    buttonVisible: visible(button),
    hintVisible: visible(overlay),
  };
})()`;

const scenarios = [
  {
    name: '桌面（鼠标 + 悬停）',
    setup: async (client) => {
      await client.send('Emulation.setDeviceMetricsOverride', {
        width: 1280, height: 800, deviceScaleFactor: 1, mobile: false,
      });
      await client.send('Emulation.setTouchEmulationEnabled', { enabled: false });
      await client.send('Emulation.setEmitTouchEventsForMouse', { enabled: false });
    },
    expect: { buttonVisible: false, hintVisible: false },
  },
  {
    name: '手机竖屏（触屏 + 无悬停）',
    setup: async (client) => {
      await client.send('Emulation.setDeviceMetricsOverride', {
        width: 390, height: 760, deviceScaleFactor: 2, mobile: true,
      });
      await client.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      await client.send('Emulation.setEmitTouchEventsForMouse', { enabled: true, configuration: 'mobile' });
    },
    expect: { buttonVisible: true, hintVisible: true },
  },
  {
    name: '手机横屏（触屏 + 无悬停）',
    setup: async (client) => {
      await client.send('Emulation.setDeviceMetricsOverride', {
        width: 760, height: 390, deviceScaleFactor: 2, mobile: true,
      });
      await client.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      await client.send('Emulation.setEmitTouchEventsForMouse', { enabled: true, configuration: 'mobile' });
    },
    expect: { buttonVisible: true, hintVisible: false },
  },
];

const client = connect(await cdpTarget());
await client.ready;
await client.send('Page.enable');
await client.send('Runtime.enable');

let failed = 0;

for (const page of ['/piano/', '/arrange/']) {
  for (const scenario of scenarios) {
    await scenario.setup(client);
    // 每个场景都清掉「已看过提示」的标记，模拟第一次访问
    await load(client, 'about:blank');
    await client.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `try { if (location.origin === '${ORIGIN}') sessionStorage.clear(); } catch {}`,
    });
    await load(client, ORIGIN + page);
    await wait(1100);

    const state = await evaluate(client, PROBE);

    const checks = [
      ['横屏按钮', state.buttonVisible === scenario.expect.buttonVisible],
      ['横屏提示', state.hintVisible === scenario.expect.hintVisible],
    ];

    const bad = checks.filter(([, ok]) => !ok);
    failed += bad.length;

    console.log(
      `${bad.length ? 'FAIL' : '  ok'}  ${page.padEnd(10)} ${scenario.name.padEnd(24)} ` +
      `coarse=${String(state.coarse).padEnd(5)} noHover=${String(state.noHover).padEnd(5)} ` +
      `touch=${String(state.touch).padEnd(2)} 按钮=${state.buttonVisible} 提示=${state.hintVisible}`,
    );
  }
}

client.close();
console.log(failed ? `\n${failed} 项不符合预期` : '\n设备判断全部符合预期');
process.exitCode = failed ? 1 : 0;
