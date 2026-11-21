// 编曲工程 → 标准 MIDI 文件（format 1）。
// 一个工程音轨写成一个 MTrk，所以「导入时有多少轨，导出后还是多少轨」，可以无损往返。
// 速度事件（tempo）写在第 0 轨开头，这是通行做法，播放时全局生效。

import { PPQ } from './editor/project.js';

class ByteWriter {
  constructor() {
    this.bytes = [];
  }

  u8(value) {
    this.bytes.push(value & 0xff);
    return this;
  }

  u16(value) {
    this.u8(value >> 8);
    this.u8(value);
    return this;
  }

  u32(value) {
    this.u8(value >>> 24);
    this.u8(value >>> 16);
    this.u8(value >>> 8);
    this.u8(value);
    return this;
  }

  ascii(text) {
    for (let i = 0; i < text.length; i += 1) this.u8(text.charCodeAt(i));
    return this;
  }

  raw(list) {
    for (const value of list) this.u8(value);
    return this;
  }

  vlq(value) {
    const buffer = [value & 0x7f];
    let rest = value >> 7;
    while (rest > 0) {
      buffer.unshift((rest & 0x7f) | 0x80);
      rest >>= 7;
    }
    return this.raw(buffer);
  }

  toUint8Array() {
    return new Uint8Array(this.bytes);
  }
}

function vlqBytes(value) {
  const buffer = [value & 0x7f];
  let rest = value >> 7;
  while (rest > 0) {
    buffer.unshift((rest & 0x7f) | 0x80);
    rest >>= 7;
  }
  return buffer;
}

function textBytes(text) {
  return Array.from(new TextEncoder().encode(text));
}

/** 生成某一轨的事件列表；先按 tick 排，同一 tick 内按 order（off < on）。 */
function buildTrackEvents(project, track, trackIndex) {
  const events = [];

  const nameData = textBytes(track.name || `音轨 ${trackIndex + 1}`);
  events.push({
    tick: 0,
    order: 0,
    bytes: [0xff, 0x03, ...vlqBytes(nameData.length), ...nameData],
  });

  if (trackIndex === 0) {
    const tempos = [{ beat: 0, bpm: project.bpm }, ...project.tempoChanges];
    for (const tempo of tempos) {
      const usPerQuarter = Math.max(1, Math.round(60000000 / tempo.bpm));
      events.push({
        tick: Math.max(0, Math.round(tempo.beat * PPQ)),
        order: 1,
        bytes: [0xff, 0x51, 0x03, (usPerQuarter >> 16) & 0xff, (usPerQuarter >> 8) & 0xff, usPerQuarter & 0xff],
      });
    }
  }

  const channel = trackIndex % 16;

  for (const note of track.notes) {
    const startTick = Math.max(0, Math.round(note.start * PPQ));
    const endTick = Math.max(startTick + 1, Math.round((note.start + note.length) * PPQ));
    const velocity = Math.max(1, Math.min(127, Math.round(note.velocity)));

    events.push({ tick: startTick, order: 3, bytes: [0x90 | channel, note.midi & 0x7f, velocity] });
    events.push({ tick: endTick, order: 2, bytes: [0x80 | channel, note.midi & 0x7f, 0x40] });
  }

  events.sort((a, b) => (a.tick - b.tick) || (a.order - b.order));

  const lastTick = events.length ? events[events.length - 1].tick : 0;
  events.push({ tick: lastTick, order: 9, bytes: [0xff, 0x2f, 0x00] });

  return events;
}

export function exportProjectToMidi(project) {
  const tracks = project.tracks.length ? project.tracks : [];
  const writer = new ByteWriter();

  writer.ascii('MThd').u32(6).u16(1).u16(tracks.length).u16(PPQ);

  for (let index = 0; index < tracks.length; index += 1) {
    const events = buildTrackEvents(project, tracks[index], index);

    const body = new ByteWriter();
    let previousTick = 0;

    for (const event of events) {
      body.vlq(Math.max(0, event.tick - previousTick));
      previousTick = event.tick;
      body.raw(event.bytes);
    }

    const data = body.toUint8Array();
    writer.ascii('MTrk').u32(data.length).raw(data);
  }

  return writer.toUint8Array();
}

export function suggestFileName(project) {
  const first = project.tracks[0]?.name?.trim();
  const base = first ? first.replace(/[\\/:*?"<>|]/g, '_') : 'piano-project';
  return `${base}.mid`;
}
