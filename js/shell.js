// 共享外壳：图标 sprite、顶栏、设置面板、横屏提示。
//
// 站点分成三个真实页面：
//   /            首页，选「钢琴」还是「编曲」
//   /piano/      弹奏
//   /arrange/    编曲（钢琴卷帘）
// 页面各自的 HTML 只写自己的主体，通用的一圈界面由这里生成，改一处三页都变。
//
// 因为页面在子目录里，所有链接都用 base 前缀拼，GitHub Pages 挂在
// /<仓库名>/ 这种子路径下也不会断。

/* ---------------- 自绘图标 ---------------- */
// 全部手写 24×24 网格，统一线宽和圆角，颜色走 currentColor。
// 刻意不用 emoji：emoji 的字体、字宽、彩色都跟着系统走，和这套深色界面对不上。
const ICONS = `
<symbol id="i-piano" viewBox="0 0 24 24">
  <g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
    <rect x="2.6" y="6.4" width="18.8" height="11.2" rx="2.2" />
    <path d="M6.35 6.4v11.2M10.1 6.4v11.2M13.85 6.4v11.2M17.6 6.4v11.2" />
  </g>
  <g fill="currentColor">
    <rect x="5.35" y="6.4" width="2" height="6.6" rx="1" />
    <rect x="9.1" y="6.4" width="2" height="6.6" rx="1" />
    <rect x="16.6" y="6.4" width="2" height="6.6" rx="1" />
  </g>
</symbol>

<symbol id="i-roll" viewBox="0 0 24 24">
  <g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
    <rect x="3.2" y="4.6" width="17.6" height="14.8" rx="2.2" />
    <path d="M3.2 9.2h17.6M9.3 4.6v4.6" />
  </g>
  <g fill="currentColor">
    <rect x="5.6" y="11.6" width="4.6" height="2.9" rx="1.2" />
    <rect x="13.2" y="15.9" width="4.6" height="2.9" rx="1.2" opacity=".55" />
  </g>
</symbol>

<symbol id="i-arrow-right" viewBox="0 0 24 24">
  <g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    <path d="M4.4 12h15.2" />
    <path d="M13.8 6.2 19.6 12l-5.8 5.8" />
  </g>
</symbol>

<symbol id="i-home" viewBox="0 0 24 24">
  <g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    <path d="M3.6 10.6 12 3.9l8.4 6.7" />
    <path d="M5.7 9.4v9.4a1.4 1.4 0 0 0 1.4 1.4h9.8a1.4 1.4 0 0 0 1.4-1.4V9.4" />
    <path d="M9.6 20.2v-5.4h4.8v5.4" />
  </g>
</symbol>

<symbol id="i-settings" viewBox="0 0 24 24">
  <g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">
    <path d="M3.4 7.3h8.3M16.4 7.3h4.2M3.4 12h4.4M12.5 12h8.1M3.4 16.7h7.9M15.9 16.7h4.7" />
  </g>
  <g fill="currentColor">
    <circle cx="14.1" cy="7.3" r="2.1" />
    <circle cx="9.9" cy="12" r="2.1" />
    <circle cx="13.3" cy="16.7" r="2.1" />
  </g>
</symbol>

<symbol id="i-close" viewBox="0 0 24 24">
  <path d="M6.2 6.2 17.8 17.8M17.8 6.2 6.2 17.8" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" />
</symbol>

<symbol id="i-rotate" viewBox="0 0 24 24">
  <g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    <path d="M21.6 4.6v5.6h-5.6" />
    <path d="M19.6 14.6a8.4 8.4 0 1 1-2-8.7l4 3.9" />
  </g>
</symbol>

<symbol id="i-chevron-left" viewBox="0 0 24 24">
  <path d="M14.6 5.8 8.4 12l6.2 6.2" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" />
</symbol>

<symbol id="i-chevron-right" viewBox="0 0 24 24">
  <path d="M9.4 5.8 15.6 12l-6.2 6.2" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" />
</symbol>

<symbol id="i-row-taller" viewBox="0 0 24 24">
  <g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    <path d="M5 8.4 12 3.9l7 4.5M5 15.6 12 20.1l7-4.5" />
    <path d="M12 8.8v6.4" />
  </g>
</symbol>

<symbol id="i-row-shorter" viewBox="0 0 24 24">
  <g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    <path d="M5 10.6 12 6.1l7 4.5M5 13.4 12 17.9l7-4.5" />
    <path d="M8.4 12h7.2" />
  </g>
</symbol>

<symbol id="i-plus" viewBox="0 0 24 24">
  <path d="M12 5.2v13.6M5.2 12h13.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" />
</symbol>

<symbol id="i-minus" viewBox="0 0 24 24">
  <path d="M5.2 12h13.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" />
</symbol>

<symbol id="i-play" viewBox="0 0 24 24">
  <path d="M8.4 5.4 18.8 12 8.4 18.6Z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" />
</symbol>

<symbol id="i-stop" viewBox="0 0 24 24">
  <rect x="6.4" y="6.4" width="11.2" height="11.2" rx="2" fill="currentColor" />
</symbol>

<symbol id="i-lock" viewBox="0 0 24 24">
  <g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
    <rect x="4.9" y="10.3" width="14.2" height="9.6" rx="2.7" />
    <path d="M8.5 10.3V8.1a3.5 3.5 0 0 1 7 0v2.2" />
    <path d="M12 14.2v1.8" />
  </g>
</symbol>

<symbol id="i-slide" viewBox="0 0 24 24">
  <g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    <path d="M4.2 12h15.6" />
    <path d="M7.8 8.4 4.2 12l3.6 3.6M16.2 8.4 19.8 12l-3.6 3.6" />
  </g>
</symbol>

<symbol id="i-volume" viewBox="0 0 24 24">
  <g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
    <path d="M4.2 9.4h3.1l4.4-3.7v12.6l-4.4-3.7H4.2z" />
    <path d="M15.1 9.3a4.2 4.2 0 0 1 0 5.4" />
    <path d="M17.7 6.6a8 8 0 0 1 0 10.8" />
  </g>
</symbol>

<symbol id="i-pedal" viewBox="0 0 24 24">
  <g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
    <path d="M8.4 16.8 9.7 8.6a2.1 2.1 0 0 1 2.1-1.8h.4a2.1 2.1 0 0 1 2.1 1.8l1.3 8.2" />
    <path d="M5.6 16.8h12.8M7.2 20h9.6" />
  </g>
</symbol>

<symbol id="i-waves" viewBox="0 0 24 24">
  <g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
    <path d="M3.2 9.4q2.2-2.6 4.4 0t4.4 0t4.4 0t4.4 0" />
    <path d="M3.2 15q2.2-2.6 4.4 0t4.4 0t4.4 0t4.4 0" />
  </g>
</symbol>

<symbol id="i-tag" viewBox="0 0 24 24">
  <path d="M12.9 3.4h4.9a2.4 2.4 0 0 1 2.4 2.4v4.9a2.4 2.4 0 0 1-.7 1.7l-7.2 7.2a2.4 2.4 0 0 1-3.4 0l-4.9-4.9a2.4 2.4 0 0 1 0-3.4l7.2-7.2a2.4 2.4 0 0 1 1.7-.7z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
  <circle cx="16.3" cy="7.7" r="1.25" fill="currentColor" />
</symbol>

<symbol id="i-zoom" viewBox="0 0 24 24">
  <g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
    <circle cx="10.7" cy="10.7" r="6.3" />
    <path d="M15.4 15.4 20.7 20.7" />
    <path d="M8.2 10.7h5M10.7 8.2v5" />
  </g>
</symbol>

<symbol id="i-target" viewBox="0 0 24 24">
  <g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">
    <circle cx="12" cy="12" r="7.2" />
    <circle cx="12" cy="12" r="2.3" />
    <path d="M12 2.6v3.1M12 18.3v3.1M2.6 12h3.1M18.3 12h3.1" />
  </g>
</symbol>

<symbol id="i-folder" viewBox="0 0 24 24">
  <g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
    <path d="M3.6 8.3V7a1.9 1.9 0 0 1 1.9-1.9h3.4l2 2.2h6.6a1.9 1.9 0 0 1 1.9 1.9v1.1" />
    <path d="M4.6 20.4h13.5a1.9 1.9 0 0 0 1.8-1.3l1.9-6.1a1.6 1.6 0 0 0-1.5-2.1H6.2a1.9 1.9 0 0 0-1.8 1.3L2.7 18.3a1.6 1.6 0 0 0 1.5 2.1z" />
  </g>
</symbol>

<symbol id="i-download" viewBox="0 0 24 24">
  <g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
    <path d="M12 3.6v10.6" />
    <path d="M7.9 10.4 12 14.5l4.1-4.1" />
    <path d="M4.6 16.4v2.2a2 2 0 0 0 2 2h10.8a2 2 0 0 0 2-2v-2.2" />
  </g>
</symbol>

<symbol id="i-midi" viewBox="0 0 24 24">
  <g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
    <path d="M6.2 3.6h7.2l4.4 4.4v11.4a1.6 1.6 0 0 1-1.6 1.6H6.2a1.6 1.6 0 0 1-1.6-1.6V5.2a1.6 1.6 0 0 1 1.6-1.6z" />
    <path d="M13.2 3.9v4.4h4.4" />
    <path d="M8.6 16.8v-4.6l3.4 2.7v-2.7" />
  </g>
</symbol>

<symbol id="i-headset" viewBox="0 0 24 24">
  <g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
    <path d="M4.7 15.2v-3a7.3 7.3 0 0 1 14.6 0v3" />
    <rect x="2.7" y="13.4" width="4.1" height="6.3" rx="1.7" />
    <rect x="17.2" y="13.4" width="4.1" height="6.3" rx="1.7" />
  </g>
</symbol>

<symbol id="i-copy" viewBox="0 0 24 24">
  <g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
    <rect x="8.4" y="8.4" width="11.2" height="11.2" rx="2.3" />
    <path d="M15.6 5.4H7a2.3 2.3 0 0 0-2.3 2.3v8.6" />
  </g>
</symbol>

<symbol id="i-paste" viewBox="0 0 24 24">
  <g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
    <path d="M9.4 5.4H7.8A1.9 1.9 0 0 0 5.9 7.3v12.3a1.9 1.9 0 0 0 1.9 1.9h8.4a1.9 1.9 0 0 0 1.9-1.9V7.3a1.9 1.9 0 0 0-1.9-1.9h-1.6" />
    <rect x="9.1" y="2.6" width="5.8" height="3.8" rx="1.4" />
  </g>
</symbol>

<symbol id="i-trash" viewBox="0 0 24 24">
  <g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
    <path d="M4.4 6.9h15.2" />
    <path d="M9.4 6.9V5.4a1.5 1.5 0 0 1 1.5-1.5h2.2a1.5 1.5 0 0 1 1.5 1.5v1.5" />
    <path d="M6.5 6.9l.9 11.4a2 2 0 0 0 2 1.9h5.2a2 2 0 0 0 2-1.9l.9-11.4" />
    <path d="M10.5 10.8v5.6M13.5 10.8v5.6" />
  </g>
</symbol>

<symbol id="i-hand" viewBox="0 0 24 24">
  <g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
    <path d="M8.3 12.6V6.2a1.7 1.7 0 0 1 3.4 0v4.9" />
    <path d="M11.7 11V5.3a1.7 1.7 0 0 1 3.4 0v5.7" />
    <path d="M15.1 11.4V7.2a1.7 1.7 0 0 1 3.4 0v6.9a6.2 6.2 0 0 1-6.2 6.2h-.8a5.2 5.2 0 0 1-3.7-1.6l-3.2-3.2a1.8 1.8 0 0 1 2.5-2.5l1.9 1.9" />
  </g>
</symbol>

<symbol id="i-select" viewBox="0 0 24 24">
  <rect x="3.9" y="5.4" width="16.2" height="13.2" rx="2.4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-dasharray="3.2 2.6" stroke-linecap="round" />
</symbol>

<symbol id="i-pencil" viewBox="0 0 24 24">
  <g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
    <path d="M4.4 19.9l.8-3.9a2 2 0 0 1 .5-1L15.9 4.8a2 2 0 0 1 2.8 0l.8.8a2 2 0 0 1 0 2.8L9.3 18.6a2 2 0 0 1-1 .5z" />
    <path d="M14.6 6.1l3.3 3.3" />
  </g>
</symbol>

<symbol id="i-mute" viewBox="0 0 24 24">
  <g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
    <path d="M11.2 4.6 6.6 8.4H3.7v7.2h2.9l4.6 3.8z" />
    <path d="M15.4 9.3 20 14.7M20 9.3l-4.6 5.4" />
  </g>
</symbol>
`;

/** 引用一个图标：<svg class="i"><use href="#i-play"></use></svg> */
export function icon(name, className = 'i') {
  return `<svg class="${className}" aria-hidden="true"><use href="#${name}"></use></svg>`;
}

/* ---------------- 路由 ---------------- */

/** 页面之间怎么走。相对当前页算，子目录部署也成立。 */
const LINKS = {
  home: { from: { home: './', piano: 'piano/', arrange: 'arrange/' } },
  sub: { from: { home: '../', piano: '../piano/', arrange: '../arrange/' } },
};

export function currentRoute() {
  const route = document.body?.dataset?.route;
  return route === 'piano' || route === 'arrange' ? route : 'home';
}

function linksFor(route) {
  const table = route === 'home' ? LINKS.home.from : LINKS.sub.from;
  // 当前页指向自己时，用带斜杠的规范地址，避免多一次跳转
  return table;
}

/* ---------------- 挂载 ---------------- */

/**
 * 装好共享外壳。
 * @param {object} options
 * @param {'home'|'piano'|'arrange'} options.route
 * @param {object} [options.audio]     声音引擎（有设置面板就要）
 * @param {object} [options.settings]  设置读写
 * @param {object} [options.piano]     钢琴页专属：setLabels / setZoom / describeZoom
 */
export function mountShell({ route, audio, settings, piano } = {}) {
  mountIcons();

  const app = document.getElementById('app');
  if (app) app.insertAdjacentHTML('afterbegin', headerHTML(route));

  if (route === 'home') return { header: document.getElementById('top') };

  if (audio && settings) mountSettingsSheet({ route, audio, settings, piano });
  mountRotateHint();

  return { header: document.getElementById('top') };
}

function mountIcons() {
  if (document.getElementById('icon-sprite')) return;
  const holder = document.createElement('div');
  holder.innerHTML = `<svg id="icon-sprite" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">${ICONS}</svg>`;
  document.body.insertBefore(holder.firstElementChild, document.body.firstChild);
}

/**
 * 路由到图标名的映射。
 * 这里刻意写死，不让图标名跟着路由名拼：路由叫 arrange，图标叫 roll，
 * 之前用 `i-${key}` 拼就拼出了不存在的 i-arrange，那个按钮的图标直接是空的。
 */
const ROUTE_ICONS = {
  piano: 'i-piano',
  arrange: 'i-roll',
};

function headerHTML(route) {
  const links = linksFor(route);

  // 首页不需要工具栏：两张卡片本身就是入口，顶栏只留个品牌
  if (route === 'home') {
    return `
    <header id="top" class="top-home">
      <div class="brand">
        ${icon('i-piano', 'i brand-icon')}<span>网页钢琴</span>
      </div>
    </header>`;
  }

  const navLink = (key, name) => `
        <a class="chip route-chip" data-route="${key}" href="${links[key]}"${
          route === key ? ' aria-current="page"' : ''
        }>${icon(ROUTE_ICONS[key])}<span>${name}</span></a>`;

  // 二级页面不再放 logo + 站名：导航里已经有「钢琴 / 编曲」，
  // 再来一个「钢琴」只会让人以为点错了。品牌感留给首页大标题。
  const hint = route === 'arrange'
    ? '空格 播放 · Ctrl+C/V 复制粘贴 · Delete 删除'
    : 'A–K 弹奏 · Z/X 换八度';

  const readout = `
      <div id="readout" class="readout">${route === 'arrange' ? '点空白处新建音符' : '轻点琴键开始'}</div>`;

  return `
    <header id="top">
      <a class="icon top-icon" href="${links.home}" aria-label="回到首页" title="首页">${icon('i-home')}</a>
      <button id="settings" class="chip" type="button" aria-haspopup="dialog">
        ${icon('i-settings')}<span>设置</span>
      </button>

      <nav class="route-nav" aria-label="切换页面">
        ${navLink('piano', '钢琴')}${navLink('arrange', '编曲')}
      </nav>

      <button id="rotateBtn" class="icon top-icon" type="button" aria-label="横屏显示" hidden>
        ${icon('i-rotate')}
      </button>

      ${readout}
      <span class="kbdhint">${hint}</span>
    </header>`;
}

/* ---------------- 设置面板 ---------------- */

function mountSettingsSheet({ route, audio, settings, piano }) {
  const onPiano = route === 'piano';

  const sheet = document.createElement('div');
  sheet.id = 'sheetMask';
  sheet.className = 'sheet-mask';
  sheet.hidden = true;
  sheet.innerHTML = `
    <div class="sheet" role="dialog" aria-modal="true" aria-label="设置">
      <header class="sheet-head">
        <span class="t">${icon('i-settings')}设置</span>
        <button id="sheetClose" class="icon" type="button" aria-label="关闭">${icon('i-close')}</button>
      </header>

      <div class="sheet-body">
        <div class="row">
          <span class="k">${icon('i-volume')}音量</span>
          <input id="volume" type="range" min="0" max="100" value="80" aria-label="音量" />
        </div>

        <div class="row">
          <span class="k">${icon('i-pedal')}延音</span>
          <button id="sustain" class="toggle" type="button" role="switch" aria-pressed="false" aria-label="延音"><i></i></button>
        </div>

        <div class="row">
          <span class="k">${icon('i-waves')}混响</span>
          <button id="reverb" class="toggle" type="button" role="switch" aria-pressed="true" aria-label="混响"><i></i></button>
        </div>

        ${onPiano ? `
        <div class="row">
          <span class="k">${icon('i-tag')}音名</span>
          <button id="labels" class="toggle" type="button" role="switch" aria-pressed="false" aria-label="显示音名"><i></i></button>
        </div>

        <div class="row">
          <span class="k">${icon('i-zoom')}键盘大小</span>
          <input id="zoom" type="range" min="0" max="100" value="0" aria-label="键盘大小" />
          <span id="zoomVal" class="val">自动</span>
        </div>

        <div class="divider"></div>
        <div class="section-title">MIDI 自动演奏</div>

        <div class="row">
          <span class="k">${icon('i-target')}跟随琴键</span>
          <button id="midiFollow" class="toggle" type="button" role="switch" aria-pressed="false" aria-label="播放时跟随琴键"><i></i></button>
        </div>

        <button id="importMidi" class="chip block" type="button">
          ${icon('i-folder')}<span>导入 MIDI 文件</span>
        </button>
        <input id="midiFile" type="file" accept=".mid,.midi,audio/midi,audio/x-midi,application/x-midi" hidden />
        <div id="midiStatus" class="midi-status" hidden></div>

        <p class="hint">钢琴页里导入 MIDI 会直接弹奏；要编辑、多轨编曲请去「编曲」。</p>
        ` : `
        <p class="hint">设置记在这台设备上。音符、音轨和速度请用工具栏的「打开 / 导出工程」保存成 .mmp。</p>
        `}
      </div>
    </div>`;

  document.body.appendChild(sheet);

  const $ = (id) => document.getElementById(id);
  const openSheet = () => { sheet.hidden = false; };
  const closeSheet = () => { sheet.hidden = true; };

  $('settings')?.addEventListener('click', openSheet);
  $('sheetClose').addEventListener('click', closeSheet);
  sheet.addEventListener('click', (event) => {
    if (event.target === sheet) closeSheet();
  });
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeSheet();
  });

  /* 音量 */
  const volumeInput = $('volume');
  const applyVolume = (value) => {
    volumeInput.value = String(value);
    volumeInput.style.setProperty('--fill', `${value}%`);
    audio.setVolume(value);
    settings.set('volume', value);
  };
  volumeInput.addEventListener('input', () => applyVolume(Number(volumeInput.value)));
  applyVolume(settings.get('volume'));

  /* 开关 */
  function bindToggle(id, initial, onChange) {
    const button = $(id);
    if (!button) return;
    button.setAttribute('aria-pressed', String(initial));
    button.addEventListener('click', (event) => {
      event.preventDefault();
      const next = button.getAttribute('aria-pressed') !== 'true';
      button.setAttribute('aria-pressed', String(next));
      onChange(next);
    });
  }

  bindToggle('sustain', settings.get('sustain'), (on) => {
    audio.setSustain(on);
    settings.set('sustain', on);
  });

  bindToggle('reverb', settings.get('reverb'), (on) => {
    audio.setReverb(on);
    settings.set('reverb', on);
  });

  audio.setSustain(settings.get('sustain'));

  if (!onPiano) return;

  bindToggle('labels', settings.get('labels'), (on) => {
    piano?.setLabels?.(on);
    settings.set('labels', on);
  });

  bindToggle('midiFollow', settings.get('follow'), (on) => {
    settings.set('follow', on);
  });

  const zoomInput = $('zoom');
  const zoomValue = $('zoomVal');
  const applyZoom = (value) => {
    zoomInput.value = String(value);
    zoomInput.style.setProperty('--fill', `${value}%`);
    if (piano?.describeZoom) zoomValue.textContent = piano.describeZoom(value);
    piano?.setZoom?.(value);
    settings.set('zoom', value);
  };
  zoomInput.addEventListener('input', () => applyZoom(Number(zoomInput.value)));
  applyZoom(settings.get('zoom'));
  piano?.setLabels?.(settings.get('labels'));

  return { openSheet, closeSheet };
}

/* ---------------- 横屏提示 ---------------- */

const ROTATE_KEY = 'web-piano:rotate-hint';

/**
 * 只有「手指为主、不能悬停的竖屏设备」才算手机。
 * 电脑（鼠标 / 触控板，哪怕带触摸屏）一律不算，所以电脑端既不会有横屏按钮，
 * 也不会弹出「把手机横过来」的提示。
 */
export function isPortraitPhone() {
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const noHover = window.matchMedia?.('(hover: none)').matches ?? false;
  const touch = (navigator.maxTouchPoints ?? 0) > 0;
  return coarse && noHover && touch && window.innerHeight > window.innerWidth;
}

export function showStatus(text) {
  const readout = document.getElementById('readout');
  if (!readout) return;
  readout.textContent = text;
  readout.classList.remove('live');
}

function mountRotateHint() {
  const rotateButton = document.getElementById('rotateBtn');

  // 非触屏（也就是电脑）：按钮直接不出现
  const phoneLike = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  if (rotateButton) rotateButton.hidden = !phoneLike;

  const overlay = document.createElement('div');
  overlay.id = 'rotateHint';
  overlay.className = 'rotate-hint';
  overlay.hidden = true;
  overlay.innerHTML = `
    <div class="rotate-card">
      <div class="rotate-icon">${icon('i-rotate')}</div>
      <p class="rotate-title">横屏体验更好</p>
      <p class="rotate-desc">编曲和弹奏都更宽敞</p>
      <button id="rotateGo" class="chip block" type="button">横屏显示</button>
      <button id="rotateSkip" class="chip block ghost" type="button">继续竖屏</button>
    </div>`;
  document.body.appendChild(overlay);

  const markSeen = () => {
    try {
      sessionStorage.setItem(ROTATE_KEY, '1');
    } catch {
      // 隐私模式下忽略
    }
  };

  async function goLandscape() {
    overlay.hidden = true;
    markSeen();

    try {
      if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // 全屏被拒绝就算了，下面再尝试锁定方向
    }

    try {
      await screen.orientation?.lock?.('landscape');
      return true;
    } catch {
      // 浏览器不支持方向锁（iOS 常见），提示用户手动转
      showStatus('请把手机横过来');
      return false;
    }
  }

  rotateButton?.addEventListener('click', goLandscape);
  document.getElementById('rotateGo').addEventListener('click', goLandscape);
  document.getElementById('rotateSkip').addEventListener('click', () => {
    overlay.hidden = true;
    markSeen();
  });

  window.addEventListener('orientationchange', () => {
    if (!isPortraitPhone()) overlay.hidden = true;
  });

  // 电脑端连这个定时器都不必起：既不显示按钮，也不弹提示
  if (!phoneLike) return;

  setTimeout(() => {
    if (!isPortraitPhone()) return;
    try {
      if (sessionStorage.getItem(ROTATE_KEY)) return;
    } catch {
      // 读不到就直接显示
    }
    overlay.hidden = false;
  }, 700);
}

export { mountRotateHint };
