// 键盘视图：负责画键、排版、左右滚动，以及触摸 / 鼠标的按压交互。
// 自己不发声，只向外派发 press / release 事件，由 Performer 决定怎么响。

import { MIDI_MIN, MIDI_MAX, isBlackKey, isC, noteName } from './notes.js';

const BASE_VISIBLE_KEYS = 18;
const MIN_VISIBLE_KEYS = 5;

export class Keybed extends EventTarget {
  constructor(keysRoot) {
    super();

    this.root = keysRoot;
    this.stage = keysRoot.parentElement;
    this.whitesEl = keysRoot.querySelector('.whites');
    this.blacksEl = keysRoot.querySelector('.blacks');

    this.elByMidi = new Map();
    this.whiteEls = [];
    this.blackEls = [];
    this.pointers = new Map();
    this.zoom = 0;
    this.glide = true; // 手指按住后横向滑动是否连奏
    this.whiteWidth = 48;

    this.#build();
    this.#bindPointers();
  }

  #build() {
    let whiteCount = 0;

    for (let midi = MIDI_MIN; midi <= MIDI_MAX; midi += 1) {
      const black = isBlackKey(midi);

      const el = document.createElement('button');
      el.type = 'button';
      el.className = `key ${black ? 'black' : 'white'}`;
      el.dataset.midi = String(midi);
      el.setAttribute('aria-label', noteName(midi));

      if (black) {
        // 黑键用绝对定位，记录它左侧有多少个白键就能算出水平位置
        el.dataset.edge = String(whiteCount);
        this.blackEls.push(el);
        this.blacksEl.appendChild(el);
      } else {
        const label = document.createElement('span');
        label.className = `lbl${isC(midi) ? ' c' : ''}`;
        label.textContent = noteName(midi);
        el.appendChild(label);

        this.whiteEls.push(el);
        whiteCount += 1;
        this.whitesEl.appendChild(el);
      }

      this.elByMidi.set(midi, el);
    }
  }

  #bindPointers() {
    const stage = this.stage;

    stage.addEventListener('pointerdown', (event) => {
      const key = event.target.closest?.('.key');
      if (!key) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;

      try { stage.setPointerCapture(event.pointerId); } catch { /* 捕获失败也能用 */ }

      const midi = Number(key.dataset.midi);
      this.pointers.set(event.pointerId, midi);
      this.#emit('press', midi);
    });

    stage.addEventListener('pointermove', (event) => {
      if (!this.pointers.has(event.pointerId)) return;
      // 触摸：滑奏关掉时才让位给横向滚动
      if (event.pointerType === 'touch' && !this.glide) return;

      const current = this.pointers.get(event.pointerId);
      const under = document.elementFromPoint(event.clientX, event.clientY);
      const key = under?.closest?.('.key');
      const midi = key ? Number(key.dataset.midi) : -1;

      if (midi === current) return;

      if (current > 0) this.#emit('release', current);
      if (midi > 0) this.#emit('press', midi);
      this.pointers.set(event.pointerId, midi);
    });

    const endPointer = (event) => {
      if (!this.pointers.has(event.pointerId)) return;
      const midi = this.pointers.get(event.pointerId);
      this.pointers.delete(event.pointerId);
      if (midi > 0) this.#emit('release', midi);
    };

    stage.addEventListener('pointerup', endPointer);
    stage.addEventListener('pointercancel', endPointer);
    stage.addEventListener('contextmenu', (event) => event.preventDefault());
  }

  #emit(type, midi) {
    this.dispatchEvent(new CustomEvent(type, { detail: { midi } }));
  }

  /** 释放所有仍在按下的指针（失焦、停止播放时用）。 */
  releasePointers() {
    for (const midi of this.pointers.values()) {
      if (midi > 0) this.#emit('release', midi);
    }
    this.pointers.clear();
  }

  setZoom(zoom) {
    this.zoom = zoom;
    this.layout();
  }

  /** 滑奏开关：开着时按住横向拖动会一路弹过去；关掉时拖动用于滚动键盘。 */
  setGlide(on) {
    this.glide = on;
    this.stage.classList.toggle('glide', on);
  }

  #visibleKeyCount(available) {
    if (this.zoom > 0) {
      const range = BASE_VISIBLE_KEYS - MIN_VISIBLE_KEYS;
      return Math.max(
        MIN_VISIBLE_KEYS,
        Math.min(BASE_VISIBLE_KEYS, Math.round(BASE_VISIBLE_KEYS - (this.zoom / 100) * range)),
      );
    }
    return Math.max(7, Math.min(BASE_VISIBLE_KEYS, Math.round(available / 54)));
  }

  layout() {
    const available = Math.max(220, this.stage.clientWidth - 24);
    const visible = this.#visibleKeyCount(available);

    this.whiteWidth = available / visible;
    for (const el of this.whiteEls) el.style.width = `${this.whiteWidth}px`;

    const blackWidth = Math.max(16, Math.round(this.whiteWidth * 0.56));
    for (const el of this.blackEls) {
      el.style.width = `${blackWidth}px`;
      el.style.left = `${this.whiteWidth * Number(el.dataset.edge) - blackWidth / 2}px`;
    }
  }

  mark(midi, on) {
    const el = this.elByMidi.get(midi);
    if (el) el.classList.toggle('on', on);
  }

  clear() {
    for (const el of this.elByMidi.values()) el.classList.remove('on');
  }

  setLabelsVisible(show) {
    this.root.classList.toggle('all', show);
  }

  centerOn(midi, smooth = false) {
    const el = this.elByMidi.get(midi);
    if (!el) return;
    const left = el.offsetLeft + el.offsetWidth / 2 - this.stage.clientWidth / 2;
    this.stage.scrollTo({ left: Math.max(0, left), behavior: smooth ? 'smooth' : 'auto' });
  }

  scrollIntoView(midi) {
    const el = this.elByMidi.get(midi);
    if (!el) return;
    const left = el.offsetLeft;
    const right = left + el.offsetWidth;
    const viewLeft = this.stage.scrollLeft;
    const viewRight = viewLeft + this.stage.clientWidth;
    if (left < viewLeft + 20 || right > viewRight - 20) this.centerOn(midi, true);
  }

  scrollByOctave(direction) {
    this.stage.scrollBy({ left: direction * this.whiteWidth * 7, behavior: 'smooth' });
  }
}
