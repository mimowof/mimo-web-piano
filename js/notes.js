// 音高换算：MIDI 号 → 音名 / 频率 / 黑白键判断。
// 整个应用只在这里定义音域和音名表，其它模块都从这里引用。

export const MIDI_MIN = 36; // C2，键盘最左侧
export const MIDI_MAX = 84; // C6，键盘最右侧

const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const BLACK_PITCH_CLASSES = new Set([1, 3, 6, 8, 10]);

function pitchClass(midi) {
  return ((midi % 12) + 12) % 12;
}

export function isBlackKey(midi) {
  return BLACK_PITCH_CLASSES.has(pitchClass(midi));
}

export function isC(midi) {
  return pitchClass(midi) === 0;
}

export function noteName(midi) {
  return NOTE_NAMES[pitchClass(midi)] + (Math.floor(midi / 12) - 1);
}

export function noteFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}
