// 编曲模式的播放引擎：把工程里所有未静音音轨的音符展开成一条时间线，
// 用「提前 120ms 排程」的方式喂给声音引擎，并提供当前拍位置给光标。

import { beatToSeconds, secondsToBeat, songEndBeat } from './project.js';

const LOOKAHEAD = 0.12;
const TICK_MS = 25;

export class Sequencer {
  constructor({ getProject, audio }) {
    this.getProject = getProject;
    this.audio = audio;

    this.events = [];
    this.index = 0;
    this.playing = false;
    this.startTimeMs = 0;
    this.startSeconds = 0;
    this.endSeconds = 0;
    this.endBeat = 0;
    this.timer = null;
    this.sounding = new Map();
    this.onEnd = null;
  }

  play(fromBeat = 0) {
    this.stop();

    const project = this.getProject();
    const events = [];

    for (const track of project.tracks) {
      if (track.muted) continue;
      for (const note of track.notes) {
        events.push({
          t: beatToSeconds(note.start, project),
          type: 'on',
          midi: note.midi,
          velocity: note.velocity,
        });
        events.push({
          t: beatToSeconds(note.start + note.length, project),
          type: 'off',
          midi: note.midi,
        });
      }
    }

    // 同一时刻先关后开，避免同音高的连音被截断
    events.sort((a, b) => (a.t - b.t) || (a.type === 'off' ? -1 : 1));

    this.startSeconds = beatToSeconds(Math.max(0, fromBeat), project);
    this.events = events.filter((event) => event.t >= this.startSeconds - 1e-6);
    this.index = 0;

    this.endBeat = Math.max(songEndBeat(project), fromBeat);
    this.endSeconds = beatToSeconds(this.endBeat, project);

    this.startTimeMs = performance.now();
    this.playing = true;
    this.startBeat = Math.max(0, fromBeat);
    this.sounding.clear();

    this.timer = setInterval(() => this.tick(), TICK_MS);
    this.tick();
  }

  stop() {
    this.playing = false;
    clearInterval(this.timer);
    this.timer = null;
    this.releaseAll();
  }

  get isPlaying() {
    return this.playing;
  }

  /** 当前拍位置；未播放时返回 null。 */
  getBeat() {
    if (!this.playing) return null;
    const project = this.getProject();
    const beat = secondsToBeat(this.elapsedSeconds(), project);
    return Math.min(beat, this.endBeat);
  }

  elapsedSeconds() {
    return this.startSeconds + (performance.now() - this.startTimeMs) / 1000;
  }

  tick() {
    if (!this.playing) return;

    const elapsed = this.elapsedSeconds();

    while (this.index < this.events.length && this.events[this.index].t <= elapsed + LOOKAHEAD) {
      const event = this.events[this.index];
      this.index += 1;
      const delay = Math.max(0, (event.t - elapsed) * 1000);
      setTimeout(() => this.fire(event), delay);
    }

    if (elapsed >= this.endSeconds) this.finish();
  }

  fire(event) {
    if (!this.playing) return;
    if (event.type === 'on') this.press(event.midi, event.velocity);
    else this.release(event.midi);
  }

  finish() {
    this.stop();
    this.onEnd?.();
  }

  press(midi, velocity) {
    const count = this.sounding.get(midi) || 0;
    this.sounding.set(midi, count + 1);
    if (count === 0) this.audio.noteOn(midi, velocity);
  }

  release(midi) {
    const count = this.sounding.get(midi) || 0;
    if (count <= 1) {
      this.sounding.delete(midi);
      this.audio.noteOff(midi);
    } else {
      this.sounding.set(midi, count - 1);
    }
  }

  releaseAll() {
    for (const midi of this.sounding.keys()) this.audio.noteOff(midi);
    this.sounding.clear();
  }
}
