// 设置的读写：内存状态 + localStorage 持久化（200ms 防抖，避免拖滑块时狂写盘）。

const STORAGE_KEY = 'web-piano:v2';

export const DEFAULTS = {
  volume: 80,
  sustain: false,
  reverb: true,
  labels: false,
  zoom: 0,
  follow: false,
  glide: true,
  saveMode: 'download',
};

export class Settings {
  constructor() {
    this.state = { ...DEFAULTS };
    this.saveTimer = null;
    this.#load();
  }

  get(key) {
    return this.state[key];
  }

  set(key, value) {
    if (this.state[key] === value) return;
    this.state[key] = value;
    this.save();
  }

  save() {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
      } catch {
        // 隐私模式 / 存储被禁用时静默失败，不影响使用
      }
    }, 200);
  }

  #load() {
    let saved = null;
    try {
      saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    } catch {
      saved = null;
    }
    if (!saved || typeof saved !== 'object') return;

    for (const key of Object.keys(DEFAULTS)) {
      if (key in saved && typeof saved[key] === typeof DEFAULTS[key]) {
        this.state[key] = saved[key];
      }
    }
  }
}
