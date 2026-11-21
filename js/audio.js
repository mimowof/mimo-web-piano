// 声音引擎：纯振荡器合成的钢琴音色 + 算法混响 + 软削波限幅。
// 设计要点（都是为了避免电流声 / 爆音）：
//   1. 完全不用采样和白噪声，泛音全部由正弦振荡器叠加；
//   2. 起音用 6ms 线性淡入，避免波形硬切产生咔哒声；
//   3. 输出经过 tanh 软削波，密集和弦不会数字削顶；
//   4. 混响是 Schroeder 结构（梳状延迟 + 全通），本身不含噪声。

import { MIDI_MIN, noteFreq } from './notes.js';

const PARTIALS = [1, 2, 3, 4, 5, 6]; // 泛音序号
const MAX_PARTIAL_HZ = 12000; // 超过这个频率的泛音直接丢弃，减少高频毛刺
const BASE_GAIN = 0.34;
const ATTACK = 0.006;

// 同时发声上限。编曲模式音符密集时，超过就掐掉最早的声音：
// 振荡器节点太多时音频线程会掉帧，听起来正是「滋滋」的爆音。
const MAX_VOICES = 16;

// 发声越多，每个音用越少的泛音给 CPU 让路（听感差别远小于爆音）
function partialCountFor(activeVoices) {
  if (activeVoices < 4) return 6;
  if (activeVoices < 8) return 4;
  if (activeVoices < 12) return 3;
  return 2;
}

function isLowPowerDevice() {
  return (navigator.hardwareConcurrency || 4) <= 4;
}

function volumeToGain(volume) {
  // 人耳对响度的感知更接近幂函数，1.6 次方手感比较线性
  return Math.pow(volume / 100, 1.6) * 1.15;
}

function tanhCurve(size) {
  const curve = new Float32Array(size);
  for (let i = 0; i < size; i += 1) {
    const x = (i / (size - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * 1.5);
  }
  return curve;
}

// 一阶全通滤波器，混响里用来打散梳状延迟的金属感
function makeAllpass(ctx, delayTime, gain) {
  const input = ctx.createGain();
  const delay = ctx.createDelay(0.1);
  delay.delayTime.value = delayTime;

  const forward = ctx.createGain();
  forward.gain.value = -gain;

  const feedback = ctx.createGain();
  feedback.gain.value = gain;

  const output = ctx.createGain();

  input.connect(delay);
  input.connect(forward);
  forward.connect(output);
  delay.connect(output);
  delay.connect(feedback);
  feedback.connect(delay);

  return { input, output };
}

export class AudioEngine {
  constructor({ volume = 80, reverb = true } = {}) {
    this.ctx = null;
    this.nodes = null;
    this.voices = new Map();
    this.sustain = false;
    this.volume = volume;
    this.reverb = reverb;
  }

  get ready() {
    return this.ctx !== null;
  }

  /** 浏览器要求用户手势之后才能出声，所以首次交互时才真正建图。 */
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return this.ctx;
    }

    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return null;

    const ctx = new AudioCtor();
    this.ctx = ctx;

    // 输出链：master → 软削波 → 扬声器
    const master = ctx.createGain();
    master.gain.value = volumeToGain(this.volume);

    const limiter = ctx.createWaveShaper();
    limiter.curve = tanhCurve(512);
    limiter.oversample = isLowPowerDevice() ? 'none' : '2x';
    master.connect(limiter);
    limiter.connect(ctx.destination);

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -18;
    compressor.knee.value = 16;
    compressor.ratio.value = 3.5;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.25;
    compressor.connect(master);

    const dry = ctx.createGain();
    dry.gain.value = 1;
    dry.connect(compressor);

    const reverbGain = ctx.createGain();
    reverbGain.gain.value = this.reverb ? 0.25 : 0;
    reverbGain.connect(master);

    const send = ctx.createGain();
    send.gain.value = 0.5;

    const reverbTail = this.#buildReverb(ctx);
    send.connect(reverbTail);
    reverbTail.connect(reverbGain);

    this.nodes = { master, limiter, compressor, dry, send, reverbGain };
    return ctx;
  }

  #buildReverb(ctx) {
    const input = ctx.createGain();
    const mix = ctx.createGain();

    // 4 条并联的梳状延迟，反馈支路里带低通，尾音会自然变暗
    const combs = [
      [0.031, 0.84],
      [0.0371, 0.84],
      [0.0409, 0.83],
      [0.0443, 0.83],
    ];

    for (const [time, feedbackAmount] of combs) {
      const delay = ctx.createDelay(1);
      delay.delayTime.value = time;

      const damp = ctx.createBiquadFilter();
      damp.type = 'lowpass';
      damp.frequency.value = 3000;

      const feedback = ctx.createGain();
      feedback.gain.value = feedbackAmount;

      input.connect(delay);
      delay.connect(damp);
      damp.connect(feedback);
      feedback.connect(delay);
      damp.connect(mix);
    }

    const allpassA = makeAllpass(ctx, 0.005, 0.5);
    const allpassB = makeAllpass(ctx, 0.0017, 0.5);

    mix.connect(allpassA.input);
    allpassA.output.connect(allpassB.input);

    return allpassB.output;
  }

  setVolume(volume) {
    this.volume = volume;
    if (!this.nodes || !this.ctx) return;
    this.nodes.master.gain.setTargetAtTime(volumeToGain(volume), this.ctx.currentTime, 0.03);
  }

  setReverb(on) {
    this.reverb = on;
    if (!this.nodes || !this.ctx) return;
    this.nodes.reverbGain.gain.setTargetAtTime(on ? 0.25 : 0, this.ctx.currentTime, 0.05);
  }

  setSustain(on) {
    this.sustain = on;
    if (on) return;
    // 关掉踏板时，把所有已经松键的声音真正衰减掉
    for (const voice of [...this.voices.values()]) {
      if (voice.released) this.#damp(voice);
    }
  }

  noteOn(midi, velocity = 100) {
    if (!this.ensure()) return null;

    const ctx = this.ctx;
    const t = ctx.currentTime;

    const previous = this.voices.get(midi);
    if (previous) {
      this.voices.delete(midi);
      this.#damp(previous);
    }

    // 超过复音上限就掐掉最早的那个音，避免节点无限堆积
    if (this.voices.size >= MAX_VOICES) {
      const oldestMidi = this.voices.keys().next().value;
      const oldest = this.voices.get(oldestMidi);
      this.voices.delete(oldestMidi);
      if (oldest) this.#damp(oldest);
    }

    const partials = PARTIALS.slice(0, partialCountFor(this.voices.size));

    const freq = noteFreq(midi);
    const vel = Math.max(1, Math.min(127, velocity));
    const velGain = Math.pow(vel / 127, 0.7);

    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(BASE_GAIN * velGain, t + ATTACK);
    out.connect(this.nodes.dry);
    out.connect(this.nodes.send);

    // 低音区延音长一些，高音区短一些，像真实钢琴
    const life = Math.min(9, Math.max(1.5, 8.6 - (midi - MIDI_MIN) * 0.12));
    const oscillators = [];

    partials.forEach((n, index) => {
      const partialHz = freq * n * (1 + 0.00035 * n * n); // 轻微非谐性
      if (partialHz > MAX_PARTIAL_HZ) return;

      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = partialHz;
      osc.detune.value = (Math.random() * 2 - 1) * 1.2;

      const gain = ctx.createGain();
      const amp = Math.pow(n, -1.55) * (index === 0 ? 1 : 0.9);
      const decay = life / (1 + index * 0.55);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(amp, t + ATTACK);
      gain.gain.exponentialRampToValueAtTime(Math.max(amp * 0.0005, 1e-6), t + decay);

      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + life + 0.35);
      oscillators.push(osc);
    });

    const voice = { midi, out, oscillators, released: false, dead: false };
    this.voices.set(midi, voice);

    const last = oscillators[oscillators.length - 1];
    if (last) {
      last.onended = () => {
        if (this.voices.get(midi) === voice) this.voices.delete(midi);
        voice.dead = true;
        try { voice.out.disconnect(); } catch { /* 已断开 */ }
      };
    }

    return voice;
  }

  noteOff(midi) {
    const voice = this.voices.get(midi);
    if (!voice || voice.released) return;
    voice.released = true;
    if (this.sustain) return; // 踩着踏板就让它继续响
    this.#damp(voice);
  }

  stopAll() {
    for (const voice of [...this.voices.values()]) this.#damp(voice);
    this.voices.clear();
  }

  #damp(voice) {
    if (!voice || voice.dead) return;
    voice.dead = true;

    const now = this.ctx.currentTime;
    const gain = voice.out.gain;

    if (gain.cancelAndHoldAtTime) {
      gain.cancelAndHoldAtTime(now);
    } else {
      let current = 0.0001;
      try { current = Math.max(gain.value, 0.0001); } catch { current = 0.0001; }
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(current, now);
    }

    gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

    for (const osc of voice.oscillators) {
      try { osc.stop(now + 0.18); } catch { /* 已经停了 */ }
    }

    if (this.voices.get(voice.midi) === voice) this.voices.delete(voice.midi);

    setTimeout(() => {
      try { voice.out.disconnect(); } catch { /* 已断开 */ }
    }, 280);
  }
}
