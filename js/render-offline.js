// 离线渲染：把当前工程渲染成 WAV 文件。
// 用 OfflineAudioContext 跑同一套输出链（压缩 / 混响 / 削波），比实时录音更干净。

import { buildOutputChain } from './audio.js';
import { beatToSeconds, songEndBeat } from './editor/project.js';
import { nearestRoot } from './samples.js';

const SAMPLE_GAIN = 0.85;
const SYNTH_GAIN = 0.34;

function scheduleNote(ctx, nodes, buffers, note, project) {
  const start = Math.max(0, beatToSeconds(note.start, project));
  const stop = Math.max(start + 0.02, beatToSeconds(note.start + note.length, project));
  const vel = Math.max(1, Math.min(127, note.velocity));
  const velGain = Math.pow(vel / 127, 0.7);

  const out = ctx.createGain();
  out.connect(nodes.dry);
  out.connect(nodes.send);

  const root = nearestRoot(note.midi);
  const buffer = buffers.get(root);

  if (buffer) {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = Math.pow(2, (note.midi - root) / 12);

    const level = SAMPLE_GAIN * velGain;
    out.gain.setValueAtTime(0.0001, start);
    out.gain.linearRampToValueAtTime(level, start + 0.004);
    out.gain.setValueAtTime(level, stop);
    out.gain.exponentialRampToValueAtTime(0.0001, stop + 0.18);

    source.connect(out);
    source.start(start);

    const natural = start + buffer.duration / source.playbackRate.value;
    source.stop(Math.min(natural, stop + 0.25));
    return;
  }

  // 没有采样时的合成回落
  const freq = 440 * Math.pow(2, (note.midi - 69) / 12);
  const life = Math.min(9, Math.max(1.5, 8.6 - (note.midi - 36) * 0.12));
  const level = SYNTH_GAIN * velGain;

  out.gain.setValueAtTime(0.0001, start);
  out.gain.linearRampToValueAtTime(level, start + 0.006);
  out.gain.setValueAtTime(level, stop);
  out.gain.exponentialRampToValueAtTime(0.0001, stop + 0.16);

  for (let n = 1; n <= 4; n += 1) {
    const hz = freq * n;
    if (hz > 12000) break;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = hz;

    const gain = ctx.createGain();
    const amp = Math.pow(n, -1.55);
    gain.gain.value = amp;

    osc.connect(gain);
    gain.connect(out);
    osc.start(start);
    osc.stop(Math.min(start + life, stop + 0.3));
  }
}

/** 16 位 PCM WAV。 */
export function encodeWav(audioBuffer) {
  const channels = audioBuffer.numberOfChannels;
  const frames = audioBuffer.length;
  const sampleRate = audioBuffer.sampleRate;

  const bytesPerFrame = channels * 2;
  const buffer = new ArrayBuffer(44 + frames * bytesPerFrame);
  const view = new DataView(buffer);

  const writeAscii = (offset, text) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + frames * bytesPerFrame, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * bytesPerFrame, true);
  view.setUint16(32, bytesPerFrame, true);
  view.setUint16(34, 16, true);
  writeAscii(36, 'data');
  view.setUint32(40, frames * bytesPerFrame, true);

  const data = [];
  for (let ch = 0; ch < channels; ch += 1) data.push(audioBuffer.getChannelData(ch));

  let offset = 44;
  for (let i = 0; i < frames; i += 1) {
    for (let ch = 0; ch < channels; ch += 1) {
      const sample = Math.max(-1, Math.min(1, data[ch][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Uint8Array(buffer);
}

export async function renderProjectToWav(project, options = {}) {
  const {
    bank = null,
    volume = 80,
    reverb = true,
    sampleRate = 44100,
    tail = 2,
  } = options;

  const endBeat = Math.max(songEndBeat(project), 1);
  const seconds = beatToSeconds(endBeat, project) + tail;
  const frames = Math.ceil(seconds * sampleRate);

  const ctx = new OfflineAudioContext(2, frames, sampleRate);
  const nodes = buildOutputChain(ctx, { volume, reverb });

  // 离线上下文里的采样是另一套 AudioBuffer，先按需解码
  const buffers = new Map();
  if (bank) {
    const roots = new Set();
    for (const track of project.tracks) {
      if (track.muted) continue;
      for (const note of track.notes) roots.add(nearestRoot(note.midi));
    }
    const decoded = await Promise.all([...roots].map(async (root) => [root, await bank.decodeInto(ctx, root)]));
    for (const [root, buffer] of decoded) {
      if (buffer) buffers.set(root, buffer);
    }
  }

  for (const track of project.tracks) {
    if (track.muted) continue;
    for (const note of track.notes) scheduleNote(ctx, nodes, buffers, note, project);
  }

  const rendered = await ctx.startRendering();
  return { wav: encodeWav(rendered), seconds };
}
