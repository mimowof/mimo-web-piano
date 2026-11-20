// 演奏调度：把「发声」和「琴键高亮」绑定在一起，并对同一个音做引用计数。
// 鼠标、触摸、电脑键盘、MIDI 播放都可能同时按下同一个音，引用计数保证
// 只有最后一个来源松开时才真正止音。

export class Performer {
  constructor(audio, keybed) {
    this.audio = audio;
    this.keybed = keybed;
    this.holders = new Map(); // midi -> 按下它的来源数量
  }

  press(midi, velocity) {
    const count = this.holders.get(midi) || 0;
    this.holders.set(midi, count + 1);
    if (count === 0) this.audio.noteOn(midi, velocity);
    this.keybed.mark(midi, true);
  }

  release(midi) {
    const count = this.holders.get(midi) || 0;
    if (count <= 1) {
      this.holders.delete(midi);
      this.keybed.mark(midi, false);
      this.audio.noteOff(midi);
    } else {
      this.holders.set(midi, count - 1);
    }
  }

  releaseAll() {
    this.holders.clear();
    this.audio.stopAll();
    this.keybed.clear();
  }
}
