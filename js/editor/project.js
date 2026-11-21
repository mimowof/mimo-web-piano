// 编曲模式的数据模型：轨道 + 音符 + 速度（tempo）映射。
// 音符的时间单位统一用「拍」（四分音符 = 1 拍），与像素 / 秒解耦。

export const PPQ = 480; // 导出 MIDI 时的每拍 tick 数
export const NOTE_MIN = 21; // A0
export const NOTE_MAX = 108; // C8
export const BEATS_PER_BAR = 4;

export const TRACK_COLORS = [
  '#5cc8ff',
  '#8b7bff',
  '#4ade80',
  '#fbbf24',
  '#fb7185',
  '#22d3ee',
  '#f472b6',
  '#a3e635',
];

let noteSequence = 0;
let trackSequence = 0;

function nextNoteId() {
  noteSequence += 1;
  return `n${noteSequence}`;
}

function nextTrackId() {
  trackSequence += 1;
  return `t${trackSequence}`;
}

export function createTrack(name, colorIndex = 0) {
  return {
    id: nextTrackId(),
    name,
    color: TRACK_COLORS[colorIndex % TRACK_COLORS.length],
    colorIndex,
    muted: false,
    notes: [],
  };
}

export function createNote({ start, length, midi, velocity = 100 }) {
  return {
    id: nextNoteId(),
    start: Math.max(0, start),
    length: Math.max(0.0625, length),
    midi,
    velocity,
  };
}

export function createProject() {
  const track = createTrack('音轨 1', 0);
  return {
    bpm: 120,
    tempoChanges: [], // [{ beat, bpm }]，beat 0 的速度由 bpm 表示
    tracks: [track],
  };
}

export function cloneProject(project) {
  return {
    bpm: project.bpm,
    tempoChanges: project.tempoChanges.map((t) => ({ ...t })),
    tracks: project.tracks.map((track) => ({
      ...track,
      notes: track.notes.map((note) => ({ ...note })),
    })),
  };
}

/** 找到某个音轨里的一颗音符。 */
export function findNote(project, trackId, noteId) {
  const track = project.tracks.find((t) => t.id === trackId);
  if (!track) return null;
  return track.notes.find((n) => n.id === noteId) || null;
}

export function removeNote(project, trackId, noteId) {
  const track = project.tracks.find((t) => t.id === trackId);
  if (!track) return false;
  const index = track.notes.findIndex((n) => n.id === noteId);
  if (index < 0) return false;
  track.notes.splice(index, 1);
  return true;
}

export function addNote(project, trackId, note) {
  const track = project.tracks.find((t) => t.id === trackId);
  if (!track) return null;
  track.notes.push(note);
  return note;
}

export function songEndBeat(project) {
  let end = 0;
  for (const track of project.tracks) {
    for (const note of track.notes) end = Math.max(end, note.start + note.length);
  }
  return end;
}

/* ---------------- 拍 ↔ 秒 ---------------- */

export function beatToSeconds(beat, project) {
  let seconds = 0;
  let lastBeat = 0;
  let bpm = project.bpm;

  for (const change of project.tempoChanges) {
    if (change.beat > beat) break;
    seconds += ((change.beat - lastBeat) * 60) / bpm;
    lastBeat = change.beat;
    bpm = change.bpm;
  }

  return seconds + ((beat - lastBeat) * 60) / bpm;
}

export function secondsToBeat(seconds, project) {
  let beat = 0;
  let elapsed = 0;
  let bpm = project.bpm;

  for (const change of project.tempoChanges) {
    const segment = ((change.beat - beat) * 60) / bpm;
    if (elapsed + segment > seconds) return beat + ((seconds - elapsed) * bpm) / 60;
    elapsed += segment;
    beat = change.beat;
    bpm = change.bpm;
  }

  return beat + ((seconds - elapsed) * bpm) / 60;
}
