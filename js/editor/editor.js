// 编曲模式的控制器：把工具栏、音轨列表、钢琴卷帘、播放引擎、导入流程接在一起。

import { PianoRoll } from './piano-roll.js';
import { TrackList } from './track-list.js';
import { Sequencer } from './sequencer.js';
import { createProject, createTrack } from './project.js';
import { parseMidiToProject } from '../midi-import.js';
import { exportProjectToMidi, suggestFileName } from '../midi-export.js';
import { serializeProject, parseProject, projectFileName, projectDisplayName } from '../project-file.js';
import { renderProjectToWav } from '../render-offline.js';
import { pickSaveTarget, deliver, describeResult, canSaveAs } from '../file-save.js';

const MIN_BPM = 20;
const MAX_BPM = 300;
const DOUBLE_CLICK_MS = 350;

export class Editor {
  constructor({ audio }) {
    this.audio = audio;
    this.project = createProject();
    this.activeTrackId = this.project.tracks[0].id;
    this.animationId = null;
    this.visible = false;
    this.scrubActive = new Set();
    this.scrubTimer = null;
    this.projectName = '未命名工程';

    this.el = {
      root: document.getElementById('editor'),
      play: document.getElementById('edPlay'),
      stop: document.getElementById('edStop'),
      bpm: document.getElementById('edBpm'),
      grid: document.getElementById('edGrid'),
      zoomIn: document.getElementById('edZoomIn'),
      zoomOut: document.getElementById('edZoomOut'),
      zoomRowIn: document.getElementById('edRowIn'),
      zoomRowOut: document.getElementById('edRowOut'),
      hand: document.getElementById('edHand'),
      del: document.getElementById('edDelete'),
      importBtn: document.getElementById('edImport'),
      exportBtn: document.getElementById('edExport'),
      position: document.getElementById('edPos'),
      addTrack: document.getElementById('edAddTrack'),
      trackList: document.getElementById('trackList'),
      rollArea: document.getElementById('rollArea'),
      rollCanvas: document.getElementById('rollCanvas'),
      rollKeys: document.getElementById('rollKeys'),
      hint: document.getElementById('edHint'),
      importFile: document.getElementById('importFile'),
      selectBtn: document.getElementById('edSelect'),
      copyBtn: document.getElementById('edCopy'),
      pasteBtn: document.getElementById('edPaste'),
      saveBtn: document.getElementById('edSave'),
      nameInput: document.getElementById('edName'),
      audioBtn: document.getElementById('edAudio'),
    };

    this.roll = null;
    this.tracks = null;
    this.sequencer = null;
    this.initialized = false;
  }

  /** 初始化。重复调用是安全的：已经建过就直接返回。 */
  init() {
    if (this.initialized) return;
    this.initialized = true;

    const host = {
      getProject: () => this.project,
      getActiveTrackId: () => this.activeTrackId,
      setActiveTrack: (id) => {
        this.activeTrackId = id;
        this.roll?.render();
      },
      onChange: () => {
        this.tracks?.render();
        this.roll?.render();
      },
      onStatus: (text) => this.setHint(text),
      onSelectionChange: () => {},
      seek: (beat) => this.seek(beat),
      seekEnd: () => this.seekEnd(),
    };

    this.roll = new PianoRoll({
      canvas: this.el.rollCanvas,
      keysCanvas: this.el.rollKeys,
      host,
    });

    this.tracks = new TrackList({ container: this.el.trackList, host });

    this.sequencer = new Sequencer({
      getProject: () => this.project,
      audio: this.audio,
    });
    this.sequencer.onEnd = () => this.handlePlaybackEnd();

    this.bindToolbar();
    this.bindImport();
    this.bindShortcuts();

    window.addEventListener('resize', () => {
      if (this.visible) this.roll.resize();
    });

    this.tracks.render();
    this.syncControls();
    this.el.nameInput.value = this.projectName;
    this.describeExportSupport();
  }

  /* ---------------- 显示 / 隐藏 ---------------- */

  show() {
    this.visible = true;
    this.el.root.hidden = false;
    requestAnimationFrame(() => {
      this.roll.resize();
      this.roll.render();
    });
  }

  hide() {
    this.visible = false;
    this.stop();
    this.el.root.hidden = true;
  }

  /* ---------------- 工具栏 ---------------- */

  bindToolbar() {
    const { el } = this;

    el.play.addEventListener('click', () => this.play());

    // 单击停止；快速双击则停止并回到卷帘开头
    let lastStopAt = 0;
    el.stop.addEventListener('click', () => {
      const now = Date.now();
      const isDouble = now - lastStopAt < DOUBLE_CLICK_MS;
      lastStopAt = isDouble ? 0 : now;

      this.stop();

      if (isDouble) {
        this.roll.goToStart();
        this.el.position.textContent = '1:1';
        this.setHint('已回到开头');
      }
    });

    el.bpm.addEventListener('change', () => {
      const value = Number(el.bpm.value);
      const bpm = Math.max(MIN_BPM, Math.min(MAX_BPM, Number.isFinite(value) ? value : 120));
      this.project.bpm = Math.round(bpm);
      el.bpm.value = String(this.project.bpm);
      this.setHint(`速度 ${this.project.bpm} BPM`);
    });

    el.grid.addEventListener('change', () => {
      this.roll.setGridStep(Number(el.grid.value) || 0.25);
    });

    el.zoomIn.addEventListener('click', () => this.roll.zoom(1.25));
    el.zoomOut.addEventListener('click', () => this.roll.zoom(1 / 1.25));
    el.zoomRowIn.addEventListener('click', () => this.roll.zoomRows(1.2));
    el.zoomRowOut.addEventListener('click', () => this.roll.zoomRows(1 / 1.2));

    el.hand.addEventListener('click', () => {
      const next = el.hand.getAttribute('aria-pressed') !== 'true';
      el.hand.setAttribute('aria-pressed', String(next));
      this.roll.setHandMode(next);
    });

    el.del.addEventListener('click', () => {
      if (!this.roll.deleteSelected()) this.setHint('先点选一个音符');
    });

    el.addTrack.addEventListener('click', () => this.addTrack());

    el.selectBtn.addEventListener('click', () => {
      const next = el.selectBtn.getAttribute('aria-pressed') !== 'true';
      el.selectBtn.setAttribute('aria-pressed', String(next));
      this.roll.setSelectionMode(next);
      this.setHint(next
        ? '框选模式：在空白处拖出矩形选中多个音符，再拖动或删除'
        : '框选已关闭');
    });

    el.nameInput.addEventListener('input', () => {
      this.projectName = el.nameInput.value.trim() || '未命名工程';
    });

    el.nameInput.addEventListener('change', () => {
      const name = el.nameInput.value.trim() || '未命名工程';
      this.projectName = name;
      el.nameInput.value = name;
      this.setHint(`工程名：${name}`);
    });

    el.saveBtn.addEventListener('click', () => this.exportProject());
    el.audioBtn.addEventListener('click', () => this.exportAudio());

    el.copyBtn.addEventListener('click', () => this.copyNotes());
    el.pasteBtn.addEventListener('click', () => this.pasteNotes());
    el.exportBtn.addEventListener('click', () => this.handleExport());
  }

  bindShortcuts() {
    window.addEventListener('keydown', (event) => {
      if (!this.visible) return;
      if (event.key !== 'Delete' && event.key !== 'Backspace') return;

      const tag = event.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (this.roll?.hasSelection()) {
        event.preventDefault();
        this.roll.deleteSelected();
      }
    });

    window.addEventListener('keydown', (event) => {
      if (!this.visible) return;
      if (!(event.ctrlKey || event.metaKey)) return;

      const tag = event.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const key = event.key.toLowerCase();
      if (key === 'c') {
        event.preventDefault();
        this.copyNotes();
      } else if (key === 'v') {
        event.preventDefault();
        this.pasteNotes();
      }
    });

    window.addEventListener('keydown', (event) => {
      if (!this.visible) return;
      if (event.code !== 'Space') return;
      const tag = event.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      event.preventDefault();
      if (this.sequencer?.isPlaying) this.stop();
      else this.play();
    });
  }

  /* ---------------- 导入 ---------------- */

  bindImport() {
    const { el } = this;

    // 点「打开」的瞬间就挂起：选文件的这段空档里不该还在放、还在扫。
    el.importBtn.addEventListener('click', () => {
      this.suspend();
      el.importFile.click();
    });

    el.importFile.addEventListener('change', () => {
      const file = el.importFile.files?.[0];
      el.importFile.value = '';
      if (file) this.handleImport(file);
    });
  }

  async handleImport(file) {
    const name = file.name.toLowerCase();

    // 打开文件前先把播放、拖动、选择、滚动全部停掉并回到开头
    this.suspend();

    try {
      if (name.endsWith('.mmp') || name.endsWith('.mm')) {
        const project = parseProject(await file.text());
        this.loadProject(project);
        this.projectName = projectDisplayName(file.name);
        this.el.nameInput.value = this.projectName;
        this.setHint(`已打开工程「${this.projectName}」· ${project.tracks.length} 个音轨`);
        return;
      }

      const project = parseMidiToProject(await file.arrayBuffer());
      this.loadProject(project);
      this.projectName = file.name.replace(/\.[^.]+$/, '') || this.projectName;
      this.setHint(`已导入 ${file.name} · ${project.tracks.length} 个音轨（替换了整个工程）`);
    } catch (error) {
      this.setHint(`导入失败：${error.message || error}`);
    }
  }

  /** 挂起一切：停止播放、取消拖动 / 框选、松开扫描音，并回到最左边。 */
  suspend() {
    this.stop();              // 停播放 + 停止动画 + 释放扫描音
    this.releaseScrub();

    if (this.roll) {
      this.roll.drag = null;
      this.roll.box = null;
      this.roll.stopAutoScroll();
      this.roll.clearSelection();
      this.roll.goToStart();  // 音轨线归零 + 视图回到最左
    }

    if (this.el.position) this.el.position.textContent = '1:1';
  }

  /* ---------------- 右键菜单 ---------------- */

  /** 根据右键位置生成菜单项；返回 null 表示这里不用菜单。 */
  contextMenuItems(event) {
    const roll = this.roll;
    if (!roll) return null;

    const onRoll = roll.isPointInside(event);
    const hasClipboard = roll.hasClipboard();
    const hasSelection = roll.hasSelection();

    if (!onRoll) {
      return [
        { label: '复制', hint: 'Ctrl+C', disabled: !hasSelection, action: () => this.copyNotes() },
        { label: '粘贴', hint: 'Ctrl+V', disabled: !hasClipboard, action: () => this.pasteNotes() },
        { label: '删除', hint: 'Delete', disabled: !hasSelection, action: () => this.deleteSelectedNotes() },
        { separator: true },
        { label: '全部选中', action: () => this.selectAllNotes() },
        { label: '导出工程', action: () => this.exportProject() },
        { label: '播放 / 停止', hint: '空格', action: () => (this.sequencer?.isPlaying ? this.stop() : this.play()) },
      ];
    }

    const x = roll.localX(event.clientX);
    const rect = roll.canvas.getBoundingClientRect();
    const y = event.clientY - rect.top;
    const hit = roll.hitTest(x, y);
    const beat = roll.snap(roll.beatAtX(x));

    if (hit) {
      if (!roll.selectedIds.has(hit.note.id)) {
        roll.selectedIds = new Set([hit.note.id]);
        roll.selected = { trackId: hit.track.id, noteId: hit.note.id };
        roll.render();
      }

      return [
        { label: '复制', hint: 'Ctrl+C', action: () => this.copyNotes() },
        { label: '删除', hint: 'Delete', action: () => this.deleteSelectedNotes() },
        { separator: true },
        { label: '全部选中', action: () => this.selectAllNotes() },
        { label: '取消选择', action: () => this.clearSelection() },
      ];
    }

    return [
      { label: '粘贴到此处', hint: 'Ctrl+V', disabled: !hasClipboard, action: () => this.pasteNotesAt(beat) },
      { separator: true },
      { label: '全部选中', action: () => this.selectAllNotes() },
      { label: '取消选择', disabled: !hasSelection, action: () => this.clearSelection() },
      { label: '将音轨线移到这里', action: () => this.seek(beat) },
      { label: '从这里开始播放', action: () => { this.seek(beat); this.play(); } },
    ];
  }

  copyNotes() {
    const count = this.roll.copySelection();
    if (!count) {
      this.setHint('先选中音符再复制');
      return;
    }
    this.setHint(`已复制 ${count} 个音符`);
  }

  pasteNotes() {
    this.pasteNotesAt(this.roll.playhead || 0);
  }

  pasteNotesAt(beat) {
    if (!this.roll.hasClipboard()) {
      this.setHint('剪贴板是空的，先复制');
      return;
    }

    const count = this.roll.pasteClipboard(this.activeTrackId, Math.max(0, beat));
    if (count) {
      const track = this.project.tracks.find((item) => item.id === this.activeTrackId);
      this.setHint(`已粘贴 ${count} 个音符到「${track?.name || '当前音轨'}」`);
    }
  }

  deleteSelectedNotes() {
    if (!this.roll.deleteSelected()) {
      this.setHint('没有选中的音符');
    }
  }

  selectAllNotes() {
    const count = this.roll.selectAll();
    if (count) this.roll.setSelectionMode(true);
    this.setHint(count ? `已选中 ${count} 个音符` : '工程里还没有音符');
  }

  clearSelection() {
    this.roll.clearSelection();
    this.roll.render();
  }

  /* ---------------- 保存 / 导出 ---------------- */

  /* ---------------- 复制 / 粘贴 ---------------- */

  /** 导出工程：名字取顶栏输入框，弹「另存为」让用户自己选位置和文件名。 */
  async exportProject() {
    const name = (this.el.nameInput.value || this.projectName || '未命名工程').trim() || '未命名工程';
    this.projectName = name;
    this.el.nameInput.value = name;

    const fileName = projectFileName(name);

    // 必须先挑位置再生成内容：另存为对话框只能在用户点击的手势里弹，
    // 中间插入耗时操作会让手势过期。
    const target = await pickSaveTarget({
      fileName,
      description: '网页钢琴工程',
      accept: { 'application/json': ['.mmp'] },
    });

    if (target.kind === 'cancelled') {
      this.setHint('已取消导出');
      return;
    }

    const text = serializeProject(this.project, name);

    try {
      const result = await deliver(target, new Blob([text], { type: 'application/json' }), fileName);
      this.setHint(describeResult(result, fileName));
    } catch (error) {
      this.setHint(`保存失败：${error.message || error}`);
    }
  }

  async exportAudio() {
    if (!this.project.tracks.some((track) => track.notes.length)) {
      this.setHint('工程里还没有音符');
      return;
    }

    const safe = (this.projectName || '钢琴').replace(/[\\/:*?"<>|]/g, '_');
    const fileName = `${safe}.wav`;

    // 顺序很重要：离线渲染可能要好几秒，而「另存为」必须在用户点击的手势里弹出。
    // 先问存哪，再渲染；反过来渲染完手势就过期了，浏览器会拒绝弹窗。
    const target = await pickSaveTarget({
      fileName,
      description: 'WAV 音频',
      accept: { 'audio/wav': ['.wav'] },
    });

    if (target.kind === 'cancelled') {
      this.setHint('已取消导出');
      return;
    }

    this.setHint('正在离线渲染音频…');

    try {
      const { wav, seconds } = await renderProjectToWav(this.project, {
        bank: this.audio.bank,
        volume: this.audio.volume,
        reverb: this.audio.reverb,
      });

      const result = await deliver(target, new Blob([wav], { type: 'audio/wav' }), fileName);
      this.setHint(`${describeResult(result, fileName)} · ${seconds.toFixed(1)} 秒`);
    } catch (error) {
      this.setHint(`导出音频失败：${error.message || error}`);
    }
  }

  /* ---------------- 播放 ---------------- */

  play() {
    this.audio.ensure();
    this.releaseScrub();

    const from = this.roll.playhead > 0 ? this.roll.playhead : 0;
    this.sequencer.play(from);
    this.roll.setPlaying(true);
    this.startAnimation();
    this.setHint(from > 0 ? `从 ${formatPosition(from)} 开始播放` : '播放中');
  }

  stop() {
    this.sequencer?.stop();
    this.stopAnimation();
    this.releaseScrub();
    this.roll?.setPlaying(false);
    if (this.el.position) {
      this.el.position.textContent = formatPosition(this.roll?.playhead || 0);
    }
  }

  /* ---------------- 音轨线（扫描线） ---------------- */

  /** 拖动标尺时调用：音轨线移到 beat，并把线下的音「扫」出来发声。 */
  seek(beat) {
    if (this.sequencer.isPlaying) this.stop();

    this.audio.ensure();
    this.roll.playhead = beat;
    this.roll.render();

    if (this.el.position) this.el.position.textContent = formatPosition(beat);

    this.scrubTo(beat);
  }

  /** 找出音轨线下方的音：新进入的发声，离开的收声。 */
  scrubTo(beat) {
    const active = new Set();

    for (const track of this.project.tracks) {
      if (track.muted) continue;
      for (const note of track.notes) {
        if (beat >= note.start - 1e-9 && beat < note.start + note.length) active.add(note.midi);
      }
    }

    for (const midi of active) {
      if (!this.scrubActive.has(midi)) this.audio.noteOn(midi, 110);
    }
    for (const midi of this.scrubActive) {
      if (!active.has(midi)) this.audio.noteOff(midi);
    }

    this.scrubActive = active;
  }

  /** 松手后让扫出来的音自然收掉。 */
  seekEnd() {
    if (!this.scrubActive.size) return;

    const notes = [...this.scrubActive];
    this.scrubActive = new Set();
    clearTimeout(this.scrubTimer);

    this.scrubTimer = setTimeout(() => {
      for (const midi of notes) this.audio.noteOff(midi);
    }, 320);
  }

  releaseScrub() {
    clearTimeout(this.scrubTimer);
    for (const midi of this.scrubActive) this.audio.noteOff(midi);
    this.scrubActive = new Set();
  }

  handlePlaybackEnd() {
    this.stopAnimation();
    this.roll.setPlaying(false);
    this.el.position.textContent = '1:1';
    this.setHint('播放结束');
  }

  startAnimation() {
    const step = () => {
      if (!this.sequencer.isPlaying) return;
      const beat = this.sequencer.getBeat();
      if (beat !== null) {
        this.roll.setPlayhead(beat);
        this.el.position.textContent = formatPosition(beat);
      }
      this.animationId = requestAnimationFrame(step);
    };
    this.animationId = requestAnimationFrame(step);
  }

  stopAnimation() {
    if (this.animationId) cancelAnimationFrame(this.animationId);
    this.animationId = null;
  }

  /* ---------------- 音轨 ---------------- */

  addTrack() {
    const index = this.project.tracks.length;
    const track = createTrack(`音轨 ${index + 1}`, index);
    this.project.tracks.push(track);
    this.activeTrackId = track.id;
    this.tracks.render();
    this.roll.render();
    this.setHint(`已添加 ${track.name}`);
    return track;
  }

  /**
   * 换上一份新工程（打开 .mmp / 导入 MIDI 都走这里）。
   * 顺序很关键：先挂起旧的（停播放、松扫描音、取消拖动），再换数据，
   * 最后把音轨线和视图都压回最左边 —— 打开新文件就该从头开始看。
   */
  loadProject(project) {
    this.suspend();

    this.project = project;
    this.activeTrackId = project.tracks[0].id;

    this.roll.selected = null;
    this.roll.selectedIds.clear();
    this.roll.box = null;
    this.roll.clipboard = [];
    this.roll.playhead = 0;

    this.tracks.render();
    this.syncControls();
    this.roll.resetView();
    this.roll.goToStart(); // resetView 之后再来一次，保证横向也归零
    this.el.position.textContent = '1:1';
  }

  /* ---------------- 导出 ---------------- */

  async handleExport() {
    const fileName = suggestFileName(this.project);

    const target = await pickSaveTarget({
      fileName,
      description: 'MIDI 文件',
      accept: { 'audio/midi': ['.mid'] },
    });

    if (target.kind === 'cancelled') {
      this.setHint('已取消导出');
      return;
    }

    try {
      const bytes = exportProjectToMidi(this.project);
      const result = await deliver(target, new Blob([bytes], { type: 'audio/midi' }), fileName);
      this.setHint(`${describeResult(result, fileName)} · ${this.project.tracks.length} 个音轨`);
    } catch (error) {
      this.setHint(`导出失败：${error.message || error}`);
    }
  }

  /* ---------------- 杂项 ---------------- */

  /**
   * 不支持「另存为」的浏览器（Firefox / Safari / 非 https）里，
   * 把导出按钮的提示改成实话：点了会直接进下载目录。
   */
  describeExportSupport() {
    if (canSaveAs()) return;

    for (const id of ['edSave', 'edExport', 'edAudio']) {
      const button = document.getElementById(id);
      if (!button) continue;
      const label = button.querySelector('span')?.textContent || '导出';
      button.title = `${label}：这个浏览器不支持另存为，文件会进下载目录`;
    }
  }

  syncControls() {
    this.el.bpm.value = String(this.project.bpm);
  }

  setHint(text) {
    if (this.el.hint) this.el.hint.textContent = text;
  }
}

function formatPosition(beat) {
  const bar = Math.floor(beat / 4) + 1;
  const inBar = Math.floor(beat % 4) + 1;
  return `${bar}:${inBar}`;
}
