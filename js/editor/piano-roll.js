// 钢琴卷帘：canvas 渲染 + 指针交互（新建 / 拖动 / 拉伸 / 删除）。
// 只处理「看得见」的部分：按视口裁剪绘制，滚动用内部偏移量而不是滚动容器，
// 这样手机上的画布不会大到撑爆显存。

import { NOTE_MIN, NOTE_MAX, createNote } from './project.js';
import { isBlackKey, noteName } from '../notes.js';

const MIN_PPB = 12;
const MAX_PPB = 240;
const MIN_ROW_H = 9;
const MAX_ROW_H = 26;
const EDGE_GRAB = 10; // 右侧拉伸热区宽度（px）
const HEADER_BAND = 22; // 画布顶部窄带：拖这里移动音轨线

function roundRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export class PianoRoll {
  constructor({ canvas, keysCanvas, host }) {
    this.canvas = canvas;
    this.keysCanvas = keysCanvas;
    this.ctx = canvas.getContext('2d');
    this.keysCtx = keysCanvas.getContext('2d');
    this.host = host; // { getProject, getActiveTrackId, setActiveTrack, onChange, onStatus }

    this.ppb = 48; // 每拍像素
    this.rowH = 14; // 每个半音像素高
    this.scrollX = 0;
    this.scrollY = 0;
    this.gridStep = 0.25; // 吸附网格（拍）
    this.handMode = false;
    this.selected = null; // { trackId, noteId }
    this.playhead = 0;
    this.playing = false;
    this.drag = null;
    this.dpr = 1;
    this.lastPaint = 0;

    this.bindEvents();
  }

  /* ---------------- 尺寸 ---------------- */

  get viewWidth() {
    return this.canvas.width / this.dpr || 0;
  }

  get viewHeight() {
    return this.canvas.height / this.dpr || 0;
  }

  resize() {
    const dpr = window.devicePixelRatio || 1;
    this.dpr = dpr;

    for (const [canvas, context] of [
      [this.canvas, this.ctx],
      [this.keysCanvas, this.keysCtx],
    ]) {
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));
      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    this.clampScroll();
    this.render();
  }

  clampScroll() {
    const totalWidth = this.maxBeats() * this.ppb;
    const totalHeight = (NOTE_MAX - NOTE_MIN + 1) * this.rowH;
    const maxX = Math.max(0, totalWidth - this.viewWidth);
    const maxY = Math.max(0, totalHeight - this.viewHeight);
    this.scrollX = Math.max(0, Math.min(this.scrollX, maxX));
    this.scrollY = Math.max(0, Math.min(this.scrollY, maxY));
  }

  maxBeats() {
    const end = this.host.getProject().tracks.reduce((max, track) => {
      const trackEnd = track.notes.reduce((m, n) => Math.max(m, n.start + n.length), 0);
      return Math.max(max, trackEnd);
    }, 0);
    return Math.max(16, Math.ceil(end) + 8);
  }

  /* ---------------- 坐标换算 ---------------- */

  beatAtX(localX) {
    return (localX + this.scrollX) / this.ppb;
  }

  pitchAtY(localY) {
    return NOTE_MAX - Math.floor((localY + this.scrollY) / this.rowH);
  }

  xOfBeat(beat) {
    return beat * this.ppb - this.scrollX;
  }

  yOfPitch(pitch) {
    return (NOTE_MAX - pitch) * this.rowH - this.scrollY;
  }

  snap(beat) {
    const step = this.gridStep;
    return Math.max(0, Math.round(beat / step) * step);
  }

  localPoint(event) {
    const rect = this.canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  /* ---------------- 绘制 ---------------- */

  render() {
    const { ctx } = this;
    const width = this.viewWidth;
    const height = this.viewHeight;
    const project = this.host.getProject();
    const activeId = this.host.getActiveTrackId();

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#0d1219';
    ctx.fillRect(0, 0, width, height);

    const firstRow = Math.max(0, Math.floor(this.scrollY / this.rowH));
    const lastRow = Math.min(NOTE_MAX - NOTE_MIN, Math.ceil((this.scrollY + height) / this.rowH));

    // 行底色：黑键行更暗
    for (let row = firstRow; row <= lastRow; row += 1) {
      const pitch = NOTE_MAX - row;
      const y = row * this.rowH - this.scrollY;
      ctx.fillStyle = isBlackKey(pitch) ? '#0a0e14' : '#121821';
      ctx.fillRect(0, y, width, this.rowH);
    }

    // 横向分隔线 + 每个 C 的加粗线
    for (let row = firstRow; row <= lastRow; row += 1) {
      const pitch = NOTE_MAX - row;
      const y = Math.round(row * this.rowH - this.scrollY) + 0.5;
      ctx.strokeStyle = pitch % 12 === 0 ? 'rgba(140,170,210,.35)' : 'rgba(255,255,255,.05)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // 纵向网格：按缩放自适应细分，线距太小时自动放宽，避免糊成一片
    const firstBeat = this.scrollX / this.ppb;
    const lastBeat = (this.scrollX + width) / this.ppb;

    let step = this.gridStep;
    while (step * this.ppb < 9) step *= 2; // 太密 → 放宽
    while (step * this.ppb > 90 && step > 0.125) step /= 2; // 太稀 → 加密到 1/32

    this.drawStep = step;

    const firstIndex = Math.floor(firstBeat / step);
    const lastIndex = Math.ceil(lastBeat / step);

    for (let i = firstIndex; i <= lastIndex; i += 1) {
      const beat = i * step;
      const x = Math.round(this.xOfBeat(beat)) + 0.5;
      if (x < -1 || x > width + 1) continue;

      const isBar = Math.abs(beat / 4 - Math.round(beat / 4)) < 1e-9;
      const isQuarter = Math.abs(beat - Math.round(beat)) < 1e-9;

      ctx.strokeStyle = isBar
        ? 'rgba(150,180,220,.5)'
        : isQuarter
          ? 'rgba(130,160,200,.22)'
          : 'rgba(130,160,200,.09)';
      ctx.lineWidth = isBar ? 1.4 : 1;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }

    // 顶部窄带（音轨线区域）：盖住这一条网格，看起来像个独立的时间条
    ctx.fillStyle = 'rgba(5, 8, 12, 0.78)';
    ctx.fillRect(0, 0, width, HEADER_BAND);
    ctx.strokeStyle = 'rgba(150, 180, 220, 0.3)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, HEADER_BAND + 0.5);
    ctx.lineTo(width, HEADER_BAND + 0.5);
    ctx.stroke();

    // 窄带里画小节号，方便定位
    ctx.font = '9px system-ui, -apple-system, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(150, 180, 220, 0.7)';
    for (let i = firstIndex; i <= lastIndex; i += 1) {
      const beat = i * step;
      if (Math.abs(beat / 4 - Math.round(beat / 4)) > 1e-9) continue;
      const x = Math.round(this.xOfBeat(beat));
      if (x < -20 || x > width) continue;
      ctx.fillText(String(Math.round(beat / 4) + 1), x + 4, 8);
    }

    // 音符：当前音轨画在最上层
    const draws = [];
    for (const track of project.tracks) {
      for (const note of track.notes) {
        const x = this.xOfBeat(note.start);
        const w = note.length * this.ppb;
        if (x + w < 0 || x > width) continue;

        const y = this.yOfPitch(note.midi);
        if (y + this.rowH < 0 || y > height) continue;

        draws.push({ track, note, x, y, w, active: track.id === activeId });
      }
    }
    draws.sort((a, b) => Number(a.active) - Number(b.active));

    for (const item of draws) this.drawNote(item);

    // 音轨线
    {
      const x = this.xOfBeat(this.playhead);
      if (x >= -2 && x <= width + 2) {
        ctx.strokeStyle = '#ff6b8a';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();

        // 窄带里的三角把手，提示这里可以拖
        ctx.fillStyle = '#ff6b8a';
        ctx.beginPath();
        ctx.moveTo(x - 5, 3);
        ctx.lineTo(x + 5, 3);
        ctx.lineTo(x, 12);
        ctx.closePath();
        ctx.fill();
      }
    }

    this.renderKeys();
  }

  drawNote({ track, note, x, y, w, active }) {
    const { ctx } = this;
    const height = Math.max(4, this.rowH - 1);
    const width = Math.max(3, w - 1);
    const radius = Math.min(4, height / 2);

    ctx.globalAlpha = track.muted ? 0.25 : active ? 1 : 0.55;

    ctx.fillStyle = track.color;
    roundRect(ctx, x + 0.5, y + 0.5, width, height, radius);
    ctx.fill();

    // 顶部高光，让音符有厚度
    ctx.fillStyle = 'rgba(255,255,255,.22)';
    roundRect(ctx, x + 0.5, y + 0.5, width, Math.max(2, height * 0.35), radius);
    ctx.fill();

    ctx.globalAlpha = 1;

    const isSelected = this.selected && this.selected.noteId === note.id;
    if (isSelected) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      roundRect(ctx, x + 0.5, y + 0.5, width, height, radius);
      ctx.stroke();

      ctx.fillStyle = 'rgba(255,255,255,.9)';
      ctx.fillRect(x + width - 3, y + 2, 2, Math.max(2, height - 3));
    }

    if (width > 24 && height >= 11) {
      ctx.fillStyle = 'rgba(3,8,14,.8)';
      ctx.font = '9px system-ui, -apple-system, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText(noteName(note.midi), x + 5, y + height / 2 + 0.5);
    }
  }

  renderKeys() {
    const { keysCtx: ctx } = this;
    const width = this.keysCanvas.width / this.dpr;
    const height = this.keysCanvas.height / this.dpr;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const firstRow = Math.max(0, Math.floor(this.scrollY / this.rowH));
    const lastRow = Math.min(NOTE_MAX - NOTE_MIN, Math.ceil((this.scrollY + height) / this.rowH));

    for (let row = firstRow; row <= lastRow; row += 1) {
      const pitch = NOTE_MAX - row;
      const y = row * this.rowH - this.scrollY;
      const black = isBlackKey(pitch);

      if (black) {
        ctx.fillStyle = '#0b0f16';
        ctx.fillRect(0, y, width, this.rowH);
        ctx.fillStyle = '#05080c';
        ctx.fillRect(0, y, width * 0.62, this.rowH - 1);
      } else {
        ctx.fillStyle = '#e9e6de';
        ctx.fillRect(0, y, width, this.rowH);
      }

      ctx.strokeStyle = 'rgba(0,0,0,.4)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, Math.round(y) + 0.5);
      ctx.lineTo(width, Math.round(y) + 0.5);
      ctx.stroke();

      if (pitch % 12 === 0 && this.rowH >= 11) {
        ctx.fillStyle = '#59637a';
        ctx.font = '9px system-ui, -apple-system, sans-serif';
        ctx.textBaseline = 'middle';
        ctx.fillText(noteName(pitch), 4, y + this.rowH / 2);
      }
    }
  }

  /* ---------------- 交互 ---------------- */

  hitTest(x, y) {
    const project = this.host.getProject();
    const beat = this.beatAtX(x);
    const pitch = this.pitchAtY(y);

    for (let t = project.tracks.length - 1; t >= 0; t -= 1) {
      const track = project.tracks[t];
      for (let n = track.notes.length - 1; n >= 0; n -= 1) {
        const note = track.notes[n];
        if (note.midi !== pitch) continue;
        if (beat < note.start || beat > note.start + note.length) continue;

        const noteX = this.xOfBeat(note.start);
        const noteW = note.length * this.ppb;
        const zone = x > noteX + noteW - EDGE_GRAB ? 'resize' : 'move';
        return { track, note, zone };
      }
    }

    return null;
  }

  bindEvents() {
    const canvas = this.canvas;

    canvas.addEventListener('pointerdown', (event) => {
      if (event.button !== undefined && event.button !== 0) return;
      canvas.setPointerCapture?.(event.pointerId);

      const { x, y } = this.localPoint(event);

      if (this.handMode) {
        this.drag = { mode: 'pan', x, y, scrollX: this.scrollX, scrollY: this.scrollY };
        return;
      }

      // 顶部窄带：移动音轨线（不新建音符）
      if (y <= HEADER_BAND) {
        this.drag = { mode: 'seek' };
        this.host.seek?.(this.snap(this.beatAtX(x)));
        return;
      }

      const hit = this.hitTest(x, y);

      if (hit) {
        if (hit.track.id !== this.host.getActiveTrackId()) {
          this.host.setActiveTrack(hit.track.id);
        }
        this.selected = { trackId: hit.track.id, noteId: hit.note.id };
        this.host.onSelectionChange?.();

        this.drag = {
          mode: hit.zone,
          trackId: hit.track.id,
          noteId: hit.note.id,
          startBeat: hit.note.start,
          startLength: hit.note.length,
          startMidi: hit.note.midi,
          grabBeat: this.beatAtX(x),
          grabPitch: this.pitchAtY(y),
        };
        this.render();
        return;
      }

      // 空白处：新建音符，并进入「拉长度」状态
      const trackId = this.host.getActiveTrackId();
      const project = this.host.getProject();
      const track = project.tracks.find((t) => t.id === trackId);
      if (!track) return;

      const pitch = Math.max(NOTE_MIN, Math.min(NOTE_MAX, this.pitchAtY(y)));
      const note = createNote({
        start: this.snap(this.beatAtX(x)),
        length: this.gridStep,
        midi: pitch,
      });

      track.notes.push(note);
      this.selected = { trackId, noteId: note.id };
      this.drag = {
        mode: 'create',
        trackId,
        noteId: note.id,
        startBeat: note.start,
        startLength: note.length,
        startMidi: note.midi,
        grabBeat: this.beatAtX(x),
      };

      this.host.onChange?.();
      this.render();
    });

    canvas.addEventListener('pointermove', (event) => {
      if (!this.drag) return;

      const { x, y } = this.localPoint(event);
      const drag = this.drag;

      if (drag.mode === 'pan') {
        this.scrollX = drag.scrollX - (x - drag.x);
        this.scrollY = drag.scrollY - (y - drag.y);
        this.clampScroll();
        this.render();
        return;
      }

      if (drag.mode === 'seek') {
        this.host.seek?.(Math.max(0, this.snap(this.beatAtX(x))));
        return;
      }

      const project = this.host.getProject();
      const track = project.tracks.find((t) => t.id === drag.trackId);
      const note = track?.notes.find((n) => n.id === drag.noteId);
      if (!note) return;

      const beat = this.beatAtX(x);

      if (drag.mode === 'create' || drag.mode === 'resize') {
        const raw = beat - note.start;
        note.length = Math.max(this.gridStep, this.snap(note.start + raw) - note.start);
        if (note.length < this.gridStep) note.length = this.gridStep;
      } else if (drag.mode === 'move') {
        const deltaBeat = beat - drag.grabBeat;
        note.start = Math.max(0, this.snap(drag.startBeat + deltaBeat));

        const deltaPitch = this.pitchAtY(y) - drag.grabPitch;
        note.midi = Math.max(NOTE_MIN, Math.min(NOTE_MAX, drag.startMidi + deltaPitch));
      }

      this.host.onChange?.();
      this.render();
    });

    const finish = (event) => {
      if (!this.drag) return;
      const drag = this.drag;
      this.drag = null;

      if (drag.mode === 'seek') {
        this.host.seekEnd?.();
      }

      if (drag.mode === 'move' || drag.mode === 'resize' || drag.mode === 'create') {
        this.host.onChange?.();
      }
      canvas.releasePointerCapture?.(event.pointerId);
      this.render();
    };

    canvas.addEventListener('pointerup', finish);
    canvas.addEventListener('pointercancel', finish);

    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();

      if (event.ctrlKey || event.metaKey) {
        this.zoom(event.deltaY < 0 ? 1.15 : 1 / 1.15);
        return;
      }

      const horizontal = event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY);
      if (horizontal) this.scrollX += event.deltaX || event.deltaY;
      else this.scrollY += event.deltaY;

      this.clampScroll();
      this.render();
    }, { passive: false });

    deltaKeyScroll(this, canvas);
  }

  /* ---------------- 外部操作 ---------------- */

  setGridStep(step) {
    this.gridStep = step;
    this.render();
  }

  setHandMode(on) {
    this.handMode = on;
    this.canvas.style.cursor = on ? 'grab' : 'crosshair';
  }

  zoom(factor) {
    const centerBeat = this.beatAtX(this.viewWidth / 2);
    const next = Math.max(MIN_PPB, Math.min(MAX_PPB, this.ppb * factor));
    this.ppb = next;
    this.scrollX = centerBeat * this.ppb - this.viewWidth / 2;
    this.clampScroll();
    this.render();
  }

  zoomRows(factor) {
    const centerPitch = this.pitchAtY(this.viewHeight / 2);
    this.rowH = Math.max(MIN_ROW_H, Math.min(MAX_ROW_H, Math.round(this.rowH * factor)));
    this.scrollY = (NOTE_MAX - centerPitch) * this.rowH - this.viewHeight / 2;
    this.clampScroll();
    this.render();
  }

  deleteSelected() {
    if (!this.selected) return false;
    const project = this.host.getProject();
    const track = project.tracks.find((t) => t.id === this.selected.trackId);
    if (!track) return false;

    const index = track.notes.findIndex((n) => n.id === this.selected.noteId);
    if (index < 0) return false;

    track.notes.splice(index, 1);
    this.selected = null;
    this.host.onSelectionChange?.();
    this.host.onChange?.();
    this.render();
    return true;
  }

  setPlayhead(beat) {
    this.playhead = beat;
    // 播放时让光标保持在视口里
    const x = this.xOfBeat(beat);
    if (x > this.viewWidth * 0.8) this.scrollX += x - this.viewWidth * 0.3;

    this.clampScroll();

    // 限到约 30fps：重绘太勤会挤占主线程，定时器一延迟音符就漏关，听感就是爆音
    const now = performance.now();
    if (now - this.lastPaint >= 33) {
      this.lastPaint = now;
      this.render();
    }
  }

  /** 回到卷帘最左边，也就是时间轴开头。 */
  goToStart() {
    this.scrollX = 0;
    this.playhead = 0;
    this.selected = null;
    this.clampScroll();
    this.render();
  }

  setPlaying(on) {
    this.playing = on;
    this.render();
  }

  resetView() {
    this.scrollX = 0;
    this.scrollY = Math.max(0, (NOTE_MAX - 76) * this.rowH);
    this.render();
  }
}

/** 方向键 / PageUp PageDown 滚动，方便桌面端。 */
function deltaKeyScroll(roll, canvas) {
  canvas.addEventListener('keydown', (event) => {
    const map = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const delta = map[event.key];
    if (!delta) return;
    event.preventDefault();
    roll.scrollX += delta[0] * roll.ppb;
    roll.scrollY += delta[1] * roll.rowH * 4;
    roll.clampScroll();
    roll.render();
  });
}
