// MIDI → 编曲工程：一个 MTrk 对应一个工程音轨，音符的 tick 换算成拍。
// 与 midi.js 的区别：这里保留轨道结构、轨道名和速度变化，供编曲模式使用。

import { PPQ, createTrack, createNote } from './editor/project.js';

const DEFAULT_BPM = 120;

function readString(view, offset, length) {
  let out = '';
  for (let i = 0; i < length; i += 1) out += String.fromCharCode(view.getUint8(offset + i));
  return out;
}

function decodeText(bytes) {
  try {
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return '';
  }
}

export function parseMidiToProject(buffer) {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  let pos = 0;

  const u8 = () => bytes[pos++];
  const u16 = () => { const value = view.getUint16(pos); pos += 2; return value; };
  const u32 = () => { const value = view.getUint32(pos); pos += 4; return value; };

  function vlq() {
    let value = 0;
    for (let i = 0; i < 4; i += 1) {
      const b = u8();
      value = (value << 7) | (b & 0x7f);
      if (!(b & 0x80)) break;
    }
    return value;
  }

  if (readString(view, 0, 4) !== 'MThd') throw new Error('不是有效的 MIDI 文件');
  pos = 4;

  const headerLength = u32();
  u16(); // format
  const trackCount = u16();
  const division = u16();
  pos += headerLength - 6;

  const ticksPerQuarter = (division & 0x8000)
    ? Math.round((((-(division >> 8)) & 0xff) * (division & 0xff)) / 4) || PPQ
    : (division || PPQ);

  const parsedTracks = [];
  const tempoEvents = [];

  for (let index = 0; index < trackCount; index += 1) {
    if (readString(view, pos, 4) !== 'MTrk') throw new Error('轨道解析失败');
    pos += 4;

    const trackLength = u32();
    const trackEnd = pos + trackLength;

    let tick = 0;
    let runningStatus = 0;
    let name = '';
    const pending = new Map(); // "channel:midi" -> [{ tick, velocity }]
    const notes = [];

    while (pos < trackEnd) {
      tick += vlq();

      let statusByte = u8();
      let status;
      if (statusByte & 0x80) {
        status = statusByte;
        if (status < 0xf0) runningStatus = status;
      } else {
        if (!runningStatus) break;
        status = runningStatus;
        pos -= 1;
      }

      if (status === 0xff) {
        runningStatus = 0;
        const metaType = u8();
        const length = vlq();

        if (metaType === 0x03) {
          const textBytes = bytes.subarray(pos, pos + length);
          name = decodeText(textBytes);
          pos += length;
        } else if (metaType === 0x51 && length >= 3) {
          const usPerQuarter = (u8() << 16) | (u8() << 8) | u8();
          pos += length - 3;
          tempoEvents.push({ tick, usPerQuarter });
        } else {
          pos += length;
        }
      } else if (status === 0xf0 || status === 0xf7) {
        runningStatus = 0;
        pos += vlq();
      } else {
        const high = status & 0xf0;
        const channel = status & 0x0f;

        if (high === 0x80 || high === 0x90) {
          const midi = u8();
          const velocity = u8();
          const key = `${channel}:${midi}`;
          const isOn = high === 0x90 && velocity > 0;

          if (isOn) {
            if (!pending.has(key)) pending.set(key, []);
            pending.get(key).push({ tick, velocity });
          } else {
            const queue = pending.get(key);
            const started = queue && queue.shift();
            if (started) {
              notes.push({
                startTick: started.tick,
                lengthTicks: Math.max(1, tick - started.tick),
                midi,
                velocity: started.velocity,
              });
            }
          }
        } else if (high === 0xa0 || high === 0xb0 || high === 0xe0) {
          pos += 2;
        } else if (high === 0xc0 || high === 0xd0) {
          pos += 1;
        } else {
          break;
        }
      }
    }

    pos = trackEnd;
    parsedTracks.push({ name, notes });
  }

  /* ---- 速度：第一个设为工程 BPM，其余记为变化点 ---- */
  tempoEvents.sort((a, b) => a.tick - b.tick);

  const tempoChanges = [];
  let bpm = DEFAULT_BPM;
  let firstSeen = false;

  for (const tempo of tempoEvents) {
    const beat = tempo.tick / ticksPerQuarter;
    const value = Math.round(60000000 / tempo.usPerQuarter);

    if (!firstSeen) {
      firstSeen = true;
      bpm = value;
      if (beat > 0) tempoChanges.push({ beat, bpm: value });
      continue;
    }

    if (beat > 0 && !tempoChanges.some((c) => Math.abs(c.beat - beat) < 1e-6)) {
      tempoChanges.push({ beat, bpm: value });
    }
  }

  /* ---- 建立工程：MTrk 数量 = 工程音轨数量 ---- */
  const tracks = parsedTracks.map((parsed, index) => {
    const track = createTrack(parsed.name || `音轨 ${index + 1}`, index);
    track.notes = parsed.notes
      .sort((a, b) => a.startTick - b.startTick)
      .map((note) => {
        const created = createNote({
          start: note.startTick / ticksPerQuarter,
          length: note.lengthTicks / ticksPerQuarter,
          midi: note.midi,
          velocity: note.velocity,
        });
        return created;
      });
    return track;
  });

  return {
    bpm,
    tempoChanges: tempoChanges.sort((a, b) => a.beat - b.beat),
    tracks: tracks.length ? tracks : [createTrack('音轨 1', 0)],
  };
}
