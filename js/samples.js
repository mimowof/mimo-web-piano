// 采样钢琴：用真实钢琴录音（Salamander Grand Piano）代替正弦波合成。
// 每三个半音一个采样，中间的音用 playbackRate 微调音高。
// 采样来源：Salamander Grand Piano（Alexander Holm，CC-BY 3.0），
// 从 tonejs-instruments 的公开镜像取 mp3。

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

// 采样根音（每 3 个半音一个）：A0 … C8
export const SAMPLE_ROOTS = [
  21, 24, 27, 30, 33, 36, 39, 42, 45, 48, 51, 54, 57,
  60, 63, 66, 69, 72, 75, 78, 81, 84, 87, 90, 93, 96, 99, 102, 105, 108,
];

export function sampleFileName(midi) {
  const octave = Math.floor(midi / 12) - 1;
  return `${NAMES[((midi % 12) + 12) % 12].replace('#', 's')}${octave}`;
}

/** 找离这个音最近的采样根音。 */
export function nearestRoot(midi) {
  let best = SAMPLE_ROOTS[0];
  let bestDistance = Infinity;

  for (const root of SAMPLE_ROOTS) {
    const distance = Math.abs(root - midi);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = root;
    }
  }

  return best;
}

export class SampleBank {
  constructor(basePath = 'audio/') {
    this.basePath = basePath;
    this.entries = new Map(); // root -> { root, raw: ArrayBuffer, buffer: AudioBuffer }
    this.loading = null;
    this.readyCount = 0;
  }

  get total() {
    return SAMPLE_ROOTS.length;
  }

  get ready() {
    return this.readyCount >= this.total;
  }

  async #fetchOne(root, signal) {
    const url = `${this.basePath}${sampleFileName(root)}.mp3`;
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error(`${url} HTTP ${response.status}`);
    return response.arrayBuffer();
  }

  /**
   * 并行下载 + 解码。任何单个采样失败都不影响其它音（缺失的会回落到合成音）。
   * @param {AudioContext} ctx 用来解码的上下文
   * @param {(loaded:number,total:number)=>void} onProgress
   */
  async load(ctx, onProgress) {
    if (this.loading) return this.loading;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45000);

    this.loading = (async () => {
      let done = 0;

      await Promise.all(SAMPLE_ROOTS.map(async (root) => {
        try {
          const raw = await this.#fetchOne(root, controller.signal);
          const buffer = await ctx.decodeAudioData(raw.slice(0));
          this.entries.set(root, { root, raw, buffer });
        } catch {
          // 缺一个音也继续，noteOn 会退回合成音
        } finally {
          done += 1;
          this.readyCount = done;
          onProgress?.(done, this.total);
        }
      }));

      clearTimeout(timeout);
      this.loading = null;
      return this;
    })();

    return this.loading;
  }

  /** 已经解码好的采样（在线播放用）。 */
  get(root) {
    return this.entries.get(root) || null;
  }

  has(midi) {
    return this.entries.has(nearestRoot(midi));
  }

  /** 离线渲染时，把同一条采样解码到另一个上下文里。 */
  async decodeInto(ctx, root) {
    const entry = this.entries.get(root);
    if (!entry) return null;
    if (entry.offline && entry.offlineCtx === ctx) return entry.offline;

    try {
      const buffer = await ctx.decodeAudioData(entry.raw.slice(0));
      entry.offline = buffer;
      entry.offlineCtx = ctx;
      return buffer;
    } catch {
      return null;
    }
  }
}
