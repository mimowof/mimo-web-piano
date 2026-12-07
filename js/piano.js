// 钢琴页（/piano/）入口：把键盘、声音、演奏、播放器接在一起。
// 这里只做接线，具体逻辑都在各自模块里。顶栏、设置面板由 shell.js 统一生成。

import { AudioEngine } from './audio.js';
import { Keybed } from './keyboard.js';
import { ComputerKeys } from './computer-keys.js';
import { Performer } from './performer.js';
import { MidiPlayer } from './player.js';
import { Settings } from './settings.js';
import { parseMidiFile } from './midi.js';
import { noteName, noteFreq } from './notes.js';
import { mountShell, showStatus, icon } from './shell.js';
import { open as openContextMenu } from './context-menu.js';

const ZOOM_MAX_KEYS = 18;
const ZOOM_MIN_KEYS = 5;

const $ = (id) => document.getElementById(id);

const settings = new Settings();

const audio = new AudioEngine({
  volume: settings.get('volume'),
  reverb: settings.get('reverb'),
});

const keybed = new Keybed($('keys'));
const performer = new Performer(audio, keybed);

/* ---------------- 共享外壳 ---------------- */

mountShell({
  route: 'piano',
  audio,
  settings,
  piano: {
    setLabels: (on) => keybed.setLabelsVisible(on),
    setZoom: (value) => keybed.setZoom(value),
    describeZoom,
  },
});

const readout = $('readout');

/* ---------------- 顶栏读数 ---------------- */

let readoutTimer = null;

function showNote(midi) {
  readout.textContent = `${noteName(midi)} · ${noteFreq(midi).toFixed(1)} Hz`;
  readout.classList.add('live');
  clearTimeout(readoutTimer);
  readoutTimer = setTimeout(() => readout.classList.remove('live'), 420);
}

/* ---------------- 演奏输入 ---------------- */

keybed.addEventListener('press', ({ detail }) => {
  audio.ensure();
  performer.press(detail.midi);
  showNote(detail.midi);
});

keybed.addEventListener('release', ({ detail }) => {
  performer.release(detail.midi);
});

const computerKeys = new ComputerKeys();

computerKeys.addEventListener('press', ({ detail }) => {
  audio.ensure();
  performer.press(detail.midi);
  showNote(detail.midi);
  keybed.scrollIntoView(detail.midi);
});

computerKeys.addEventListener('release', ({ detail }) => {
  performer.release(detail.midi);
});

computerKeys.addEventListener('octave', ({ detail }) => {
  showStatus(`键盘八度 · ${noteName(detail.baseMidi)}`);
  keybed.centerOn(detail.baseMidi, true);
});

computerKeys.attach();

/* ---------------- MIDI 播放 ---------------- */

const player = new MidiPlayer({
  performer,
  keybed,
  transport: {
    root: $('transport'),
    playBtn: $('midiPlay'),
    stopBtn: $('midiStop'),
    nameEl: $('midiName'),
    progressEl: $('midiProgress'),
    timeEl: $('midiTime'),
  },
  isFollowEnabled: () => settings.get('follow'),
  onStatus: showStatus,
});

$('importMidi').addEventListener('click', () => $('midiFile').click());

$('midiFile').addEventListener('change', async () => {
  const input = $('midiFile');
  const file = input.files?.[0];
  if (!file) return;

  // 打开新文件前先停下正在弹的那首，并松掉所有音
  player.stop();
  keybed.releasePointers();

  try {
    const events = parseMidiFile(await file.arrayBuffer());
    if (!events.length) throw new Error('没有解析到音符');

    player.load(events, file.name);
    const status = $('midiStatus');
    status.hidden = false;
    status.textContent = `${file.name} · ${events.length} 个音符，自动播放中`;
    player.play();
  } catch (error) {
    showStatus(`导入失败：${error.message || error}`);
  } finally {
    input.value = '';
  }
});

/* ---------------- 缩放描述 ---------------- */

function describeZoom(value) {
  if (value === 0) return '自动';
  const count = Math.max(
    ZOOM_MIN_KEYS,
    Math.min(ZOOM_MAX_KEYS, Math.round(ZOOM_MAX_KEYS - (value / 100) * (ZOOM_MAX_KEYS - ZOOM_MIN_KEYS))),
  );
  return `${count} 键`;
}

/* ---------------- 底栏滚动 ---------------- */

$('scrollL').addEventListener('click', () => keybed.scrollByOctave(-1));
$('scrollR').addEventListener('click', () => keybed.scrollByOctave(1));

/* ---------------- 滑奏锁 ---------------- */

const glideLock = $('glideLock');

function applyGlide(on) {
  glideLock.setAttribute('aria-pressed', String(on));
  glideLock.innerHTML = `${icon(on ? 'i-lock' : 'i-slide')}<span>${on ? '滑奏' : '滑动'}</span>`;
  glideLock.setAttribute(
    'aria-label',
    on ? '已锁定滑奏：点按弹出音符，横向拖动连奏；点一下改为滑动键盘' : '滑动键盘模式：点一下改为滑奏',
  );
  keybed.setGlide(on);
  settings.set('glide', on);
}

glideLock.addEventListener('click', () => {
  applyGlide(glideLock.getAttribute('aria-pressed') !== 'true');
});

/* ---------------- 启动 ---------------- */

// 滑奏状态由 applyGlide 统一处理（它内部会 keybed.setGlide）
applyGlide(settings.get('glide'));

requestAnimationFrame(() => keybed.centerOn(60));

const stage = $('stage');

window.addEventListener('resize', () => {
  const before = stage.scrollWidth - stage.clientWidth;
  const ratio = before > 0 ? stage.scrollLeft / before : 0;

  keybed.layout();

  const after = stage.scrollWidth - stage.clientWidth;
  if (before > 0 && after > 0) stage.scrollLeft = ratio * after;
});

window.addEventListener('orientationchange', () => {
  setTimeout(() => {
    keybed.layout();
    keybed.centerOn(60);
  }, 250);
});

window.addEventListener('blur', () => keybed.releasePointers());

/* ---------------- 右键菜单 ---------------- */

document.addEventListener('contextmenu', (event) => {
  // 输入框里保留系统菜单，方便粘贴 / 全选文字
  const tag = event.target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;

  event.preventDefault();

  const items = [
    { label: '设置', action: () => $('settings')?.click() },
    { label: '去编曲页', action: () => { location.href = '../arrange/'; } },
    { separator: true },
    { label: '回到中央 C', action: () => keybed.centerOn(60, true) },
  ];

  openContextMenu(event.clientX, event.clientY, items);
});
