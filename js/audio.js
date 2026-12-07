// 声音引擎：优先播放真实钢琴采样（Salamander Grand Piano），
// 采样还没加载好时回落到正弦波合成，保证「点了就有声」。
//
// 输出链：各音 → dry → 压缩 → master → 软削波 → 扬声器
//                  ↘ send → 算法混响 → 混响增益 ↗
// 复音上限 + 自适应泛音（仅合成音）用来避免手机上的爆音。

import { MIDI_MIN, noteFreq } from './notes.js';
import { nearestRoot } from './samples.js';

const PARTIALS = [1, 2, 3, 4, 5, 6];
const MAX_PARTIAL_HZ = 12000;
const SYNTH_GAIN = 0.34;
const SAMPLE_GAIN = 0.85;
const ATTACK = 0.006;
const MAX_VOICES = 16;
const MAX_SAMPLE_SECONDS = 12;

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

/** 在任意上下文（在线或 OfflineAudioContext）上搭同一套输出链。 */
export function buildOutputChain(ctx, { volume = 80, reverb = true } = {}) {
  const master = ctx.createGain();
  master.gain.value = volumeToGain(volume);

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
  reverbGain.gain.value = reverb ? 0.25 : 0;
  reverbGain.connect(master);

  const send = ctx.createGain();
  send.gain.value = 0.5;

  const input = ctx.createGain();
  const mix = ctx.createGain();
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

  send.connect(input);
  allpassB.output.connect(reverbGain);

  return { master, limiter, compressor, dry, send, reverbGain };
}

export class AudioEngine {
  constructor({ volume = 80, reverb = true } = {}) {
    this.ctx = null;
    this.nodes = null;
    this.voices = new Map();
    this.sustain = false;
    this.volume = volume;
    this.reverb = reverb;
    this.bank = null;
    this.sampleProgress = null;
    this.samplesLoading = false;
  }

  get ready() {
    return this.ctx !== null;
  }

  get samplesReady() {
    return Boolean(this.bank && this.bank.ready);
  }

  attachBank(bank) {
    this.bank = bank;
  }

  /** 采样下载进度回调：(已下载, 总数)。 */
  onSampleProgress(fn) {
    this.sampleProgress = fn;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return this.ctx;
    }

    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return null;

    const ctx = new AudioCtor();
    this.ctx = ctx;
    this.nodes = buildOutputChain(ctx, { volume: this.volume, reverb: this.reverb });

    // 首次出声时才开始下载采样，不拖慢首屏
    if (this.bank && !this.samplesLoading) {
      this.samplesLoading = true;
      this.bank.load(ctx, (done, total) => this.sampleProgress?.(done, total))
        .catch(() => { /* 采样挂了就用合成音 */ });
    }

    return ctx;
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

    if (this.voices.size >= MAX_VOICES) {
      const oldestMidi = this.voices.keys().next().value;
      const oldest = this.voices.get(oldestMidi);
      this.voices.delete(oldestMidi);
      if (oldest) this.#damp(oldest);
    }

    const vel = Math.max(1, Math.min(127, velocity));
    const velGain = Math.pow(vel / 127, 0.7);

    const out = ctx.createGain();
    out.connect(this.nodes.dry);
    out.connect(this.nodes.send);

    const sample = this.bank ? this.bank.get(nearestRoot(midi)) : null;

    const voice = sample
      ? this.#startSample(ctx, sample, midi, velGain, out, t)
      : this.#startSynth(ctx, midi, velGain, out, t);

    voice.out = out;
    voice.released = false;
    voice.dead = false;
    this.voices.set(midi, voice);

    return voice;
  }

  #startSample(ctx, sample, midi, velGain, out, t) {
    const source = ctx.createBufferSource();
    source.buffer = sample.buffer;
    source.playbackRate.value = Math.pow(2, (midi - sample.root) / 12);

    const seconds = Math.min(MAX_SAMPLE_SECONDS, sample.buffer.duration / source.playbackRate.value);

    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(SAMPLE_GAIN * velGain, t + 0.004);

    source.connect(out);
    source.start(t);
    source.stop(t + seconds);

    return { midi, sources: [source], kind: 'sample' };
  }

  #startSynth(ctx, midi, velGain, out, t) {
    const freq = noteFreq(midi);
    const life = Math.min(9, Math.max(1.5, 8.6 - (midi - MIDI_MIN) * 0.12));
    const partials = PARTIALS.slice(0, partialCountFor(this.voices.size));

    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(SYNTH_GAIN * velGain, t + ATTACK);

    const sources = [];

    partials.forEach((n, index) => {
      const partialHz = freq * n * (1 + 0.00035 * n * n);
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
      sources.push(osc);
    });

    return { midi, sources, kind: 'synth' };
  }

  noteOff(midi) {
    const voice = this.voices.get(midi);
    if (!voice || voice.released) return;
    voice.released = true;
    if (this.sustain) return;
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

    gain.exponentialRampToValueAtTime(0.0001, now + 0.18);

    for (const source of voice.sources) {
      try { source.stop(now + 0.2); } catch { /* 已经停了 */ }
    }

    if (this.voices.get(voice.midi) === voice) this.voices.delete(voice.midi);

    setTimeout(() => {
      try { voice.out.disconnect(); } catch { /* 已断开 */ }
    }, 320);
  }
}
