// 标准 MIDI 文件（SMF）解析：MThd / MTrk、running status、变速（tempo map）。
// 只关心音符开 / 关，其余事件跳过。输出统一为「秒 + 音高 + 力度」的时间线。

const DEFAULT_TEMPO = 500000; // 120 BPM，单位是「微秒 / 四分音符」

function readString(view, offset, length) {
  let out = '';
  for (let i = 0; i < length; i += 1) out += String.fromCharCode(view.getUint8(offset + i));
  return out;
}

export function parseMidiFile(buffer) {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  let pos = 0;

  const u8 = () => bytes[pos++];
  const u16 = () => { const v = view.getUint16(pos); pos += 2; return v; };
  const u32 = () => { const v = view.getUint32(pos); pos += 4; return v; };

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

  // division 高位为 1 时是 SMPTE 时基，换算成等价的「每四分音符 tick 数」
  let ticksPerQuarter;
  if (division & 0x8000) {
    const fps = (-(division >> 8)) & 0xff;
    const ticksPerFrame = division & 0xff;
    ticksPerQuarter = Math.round((fps * ticksPerFrame) / 4) || 480;
  } else {
    ticksPerQuarter = division;
  }
  if (!ticksPerQuarter) ticksPerQuarter = 480;

  const tempos = [];
  const notes = [];

  for (let track = 0; track < trackCount; track += 1) {
    if (readString(view, pos, 4) !== 'MTrk') throw new Error('轨道解析失败');
    pos += 4;

    const trackLength = u32();
    const trackEnd = pos + trackLength;

    let tick = 0;
    let runningStatus = 0;

    while (pos < trackEnd) {
      tick += vlq();

      let byte = u8();
      let status;
      if (byte & 0x80) {
        status = byte;
        if (status < 0xf0) runningStatus = status;
      } else {
        if (!runningStatus) break;
        status = runningStatus;
        pos -= 1; // 这个字节是数据，退回去让下面统一读
      }

      if (status === 0xff) {
        runningStatus = 0;
        const metaType = u8();
        const length = vlq();
        if (metaType === 0x51 && length >= 3) {
          const usPerQuarter = (u8() << 16) | (u8() << 8) | u8();
          pos += length - 3;
          tempos.push({ tick, usPerQuarter });
        } else {
          pos += length;
        }
      } else if (status === 0xf0 || status === 0xf7) {
        runningStatus = 0;
        pos += vlq();
      } else {
        const high = status & 0xf0;

        if (high === 0x80 || high === 0x90) {
          const midi = u8();
          const velocity = u8();
          const isOn = high === 0x90 && velocity > 0;
          notes.push({ tick, type: isOn ? 'on' : 'off', midi, velocity });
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
  }

  // 把 tick 换算成毫秒：tempo 事件要先按 tick 排好再累加
  tempos.sort((a, b) => a.tick - b.tick);

  const map = [];
  let currentTempo = DEFAULT_TEMPO;
  let lastTick = 0;
  let elapsedMs = 0;

  for (const tempo of tempos) {
    elapsedMs += ((tempo.tick - lastTick) * currentTempo) / 1000 / ticksPerQuarter;
    lastTick = tempo.tick;
    currentTempo = tempo.usPerQuarter;
    map.push({ tick: tempo.tick, ms: elapsedMs, usPerQuarter: currentTempo });
  }

  function tickToMs(tick) {
    let baseTick = 0;
    let baseMs = 0;
    let tempo = DEFAULT_TEMPO;

    for (const entry of map) {
      if (entry.tick > tick) break;
      baseTick = entry.tick;
      baseMs = entry.ms;
      tempo = entry.usPerQuarter;
    }

    return baseMs + ((tick - baseTick) * tempo) / 1000 / ticksPerQuarter;
  }

  return notes
    .map((note) => ({
      t: tickToMs(note.tick) / 1000,
      type: note.type,
      midi: note.midi,
      velocity: note.velocity || 100,
    }))
    .sort((a, b) => a.t - b.t);
}
