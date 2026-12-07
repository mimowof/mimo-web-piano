// 编曲页（/arrange/）入口：接上声音引擎、设置面板、右键菜单和编曲控制器。
// 界面骨架在 arrange/index.html，样式在 css/editor.css，逻辑都在 editor/ 下。

import { AudioEngine } from './audio.js';
import { Settings } from './settings.js';
import { Editor } from './editor/editor.js';
import { mountShell } from './shell.js';
import { open as openContextMenu } from './context-menu.js';

const $ = (id) => document.getElementById(id);

const settings = new Settings();

const audio = new AudioEngine({
  volume: settings.get('volume'),
  reverb: settings.get('reverb'),
});

mountShell({ route: 'arrange', audio, settings });

const editor = new Editor({ audio });
editor.init();
editor.show();

/* ---------------- 右键菜单 ---------------- */

document.addEventListener('contextmenu', (event) => {
  // 输入框里保留系统菜单，方便粘贴 / 全选文字
  const tag = event.target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;

  event.preventDefault();

  const items = editor.contextMenuItems(event);
  if (items && items.length) openContextMenu(event.clientX, event.clientY, items);
});
