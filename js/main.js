// 应用入口：把键盘、声音、演奏、播放器、设置面板接在一起。
// 这里只做「接线」，具体逻辑都在各自模块里。

import { AudioEngine } from './audio.js';
import { Keybed } from './keyboard.js';
import { ComputerKeys } from './computer-keys.js';
import { Performer } from './performer.js';
import { MidiPlayer } from './player.js';
import { Settings } from './settings.js';
import { parseMidiFile } from './midi.js';
import { noteName, noteFreq } from './notes.js';
import { Editor } from './editor/editor.js';

const ZOOM_MAX_KEYS = 18;
const ZOOM_MIN_KEYS = 5;

const $ = (id) => document.getElementById(id);

const settings = new Settings();

const stage = $('stage');
const readout = $('readout');
const volumeInput = $('volume');
const zoomInput = $('zoom');
const zoomValue = $('zoomVal');
const sheetMask = $('sheetMask');
const midiFileInput = $('midiFile');
const midiStatus = $('midiStatus');

const audio = new AudioEngine({
  volume: settings.get('volume'),
  reverb: settings.get('reverb'),
});

const keybed = new Keybed($('keys'));
const performer = new Performer(audio, keybed);

/* ---------------- 顶栏读数 ---------------- */

let readoutTimer = null;

function showNote(midi) {
  readout.textContent = `${noteName(midi)} · ${noteFreq(midi).toFixed(1)} Hz`;
  readout.classList.add('live');
  clearTimeout(readoutTimer);
  readoutTimer = setTimeout(() => readout.classList.remove('live'), 420);
}

function showStatus(text) {
  readout.textContent = text;
  readout.classList.remove('live');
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

$('importMidi').addEventListener('click', () => midiFileInput.click());

midiFileInput.addEventListener('change', async () => {
  const file = midiFileInput.files?.[0];
  if (!file) return;

  try {
    const events = parseMidiFile(await file.arrayBuffer());
    if (!events.length) throw new Error('没有解析到音符');

    player.load(events, file.name);
    midiStatus.hidden = false;
    midiStatus.textContent = `✓ ${file.name} · ${events.length} 个音符，自动播放中`;
    player.play();
  } catch (error) {
    showStatus(`导入失败：${error.message || error}`);
  } finally {
    midiFileInput.value = '';
  }
});

/* ---------------- 设置面板 ---------------- */

function openSheet() {
  sheetMask.hidden = false;
}

function closeSheet() {
  sheetMask.hidden = true;
}

$('settings').addEventListener('click', openSheet);
$('sheetClose').addEventListener('click', closeSheet);
sheetMask.addEventListener('click', (event) => {
  if (event.target === sheetMask) closeSheet();
});
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeSheet();
});

function applyVolume(value) {
  volumeInput.value = String(value);
  volumeInput.style.setProperty('--fill', `${value}%`);
  audio.setVolume(value);
  settings.set('volume', value);
}

volumeInput.addEventListener('input', () => applyVolume(Number(volumeInput.value)));

function describeZoom(value) {
  if (value === 0) return '自动';
  const count = Math.max(
    ZOOM_MIN_KEYS,
    Math.min(ZOOM_MAX_KEYS, Math.round(ZOOM_MAX_KEYS - (value / 100) * (ZOOM_MAX_KEYS - ZOOM_MIN_KEYS))),
  );
  return `${count} 键`;
}

function applyZoom(value) {
  zoomInput.value = String(value);
  zoomInput.style.setProperty('--fill', `${value}%`);
  zoomValue.textContent = describeZoom(value);
  keybed.setZoom(value);
  settings.set('zoom', value);
}

zoomInput.addEventListener('input', () => applyZoom(Number(zoomInput.value)));

/** 给开关按钮绑定：点击翻转 aria-pressed，并把新状态交回给调用方。 */
function bindToggle(id, initial, onChange) {
  const button = $(id);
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

bindToggle('labels', settings.get('labels'), (on) => {
  keybed.setLabelsVisible(on);
  settings.set('labels', on);
});

bindToggle('midiFollow', settings.get('follow'), (on) => {
  settings.set('follow', on);
});

/* ---------------- 底栏滚动 ---------------- */

$('scrollL').addEventListener('click', () => keybed.scrollByOctave(-1));
$('scrollR').addEventListener('click', () => keybed.scrollByOctave(1));

/* ---------------- 启动 ---------------- */

audio.setSustain(settings.get('sustain'));
keybed.setLabelsVisible(settings.get('labels'));
applyVolume(settings.get('volume'));
applyZoom(settings.get('zoom'));

requestAnimationFrame(() => keybed.centerOn(60));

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

/* ---------------- 模式切换：演奏 / 编曲 ---------------- */

const editor = new Editor({ audio });
const modeToggle = $('modeToggle');
const dockEl = $('dock');

let editorReady = false;
let mode = 'perform';

function setMode(next) {
  if (next === mode) return;
  mode = next;

  const editing = mode === 'editor';

  modeToggle.setAttribute('aria-pressed', String(editing));
  modeToggle.textContent = editing ? '🎹 演奏' : '🎼 编曲';

  stage.hidden = editing;
  dockEl.hidden = editing;

  if (editing) {
    // 进编曲模式时，别让演奏模式的电脑键盘继续误触发发声
    player.stop();
    computerKeys.detach();
    keybed.releasePointers();

    if (!editorReady) {
      editor.init();
      editorReady = true;
    }
    editor.show();
  } else {
    if (editorReady) editor.hide();
    computerKeys.attach();
    keybed.layout();
    keybed.centerOn(60);
  }
}

modeToggle.addEventListener('click', () => {
  setMode(mode === 'editor' ? 'perform' : 'editor');
});
