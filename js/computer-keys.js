// 电脑键盘映射：A W S E D F T G Y H U J K…，Z / X 上下一个八度。
// 同样只派发事件，不直接发声。

const KEYMAP = {
  a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6,
  g: 7, y: 8, h: 9, u: 10, j: 11, k: 12, o: 13, l: 14, p: 15,
};

const MIN_BASE = 24;
const MAX_BASE = 84;

export class ComputerKeys extends EventTarget {
  constructor({ baseMidi = 60, min = 21, max = 108 } = {}) {
    super();
    this.baseMidi = baseMidi;
    this.min = min;
    this.max = max;
    this.held = new Map();

    // 绑定成实例方法，attach / detach 才能用同一份引用移除监听
    this.onKeyDown = this.onKeyDown.bind(this);
    this.onKeyUp = this.onKeyUp.bind(this);
    this.onBlur = this.onBlur.bind(this);
  }

  attach() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  detach() {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }

  emit(type, detail) {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }

  onKeyDown(event) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    const key = (event.key || '').toLowerCase();

    if (key === 'z' || key === 'x') {
      if (event.repeat) return;
      const step = key === 'x' ? 12 : -12;
      this.baseMidi = Math.max(MIN_BASE, Math.min(MAX_BASE, this.baseMidi + step));
      this.emit('octave', { baseMidi: this.baseMidi });
      return;
    }

    if (!(key in KEYMAP)) return;
    if (event.repeat || this.held.has(key)) return;

    const midi = this.baseMidi + KEYMAP[key];
    if (midi < this.min || midi > this.max) return;

    this.held.set(key, midi);
    this.emit('press', { midi });
    event.preventDefault();
  }

  onKeyUp(event) {
    const key = (event.key || '').toLowerCase();
    const midi = this.held.get(key);
    if (midi === undefined) return;
    this.held.delete(key);
    this.emit('release', { midi });
  }

  onBlur() {
    for (const midi of this.held.values()) this.emit('release', { midi });
    this.held.clear();
  }
}
