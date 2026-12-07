// 工程文件 `.mm`：把音轨、音符、速度存成一份 JSON，下次能原样打开。
// 结构刻意保持简单可读，方便手改或用别的工具生成。

import { createProject, createTrack, createNote } from './editor/project.js';

export const PROJECT_EXTENSION = '.mmp';
export const PROJECT_FORMAT = 'mimo-web-piano';
export const PROJECT_VERSION = 1;

export function projectFileName(name, fallback = '未命名工程') {
  const trimmed = String(name || '').trim() || fallback;
  const safe = trimmed.replace(/[\\/:*?"<>|]/g, '_').slice(0, 60);
  return `${safe}${PROJECT_EXTENSION}`;
}

export function serializeProject(project, name) {
  const data = {
    format: PROJECT_FORMAT,
    version: PROJECT_VERSION,
    name: String(name || '').trim() || '未命名工程',
    savedAt: new Date().toISOString(),
    bpm: project.bpm,
    tempoChanges: project.tempoChanges.map((change) => ({ beat: change.beat, bpm: change.bpm })),
    tracks: project.tracks.map((track) => ({
      name: track.name,
      muted: Boolean(track.muted),
      notes: track.notes
        .slice()
        .sort((a, b) => a.start - b.start)
        .map((note) => ({
          start: Number(note.start.toFixed(6)),
          length: Number(note.length.toFixed(6)),
          midi: note.midi,
          velocity: note.velocity,
          ...(note.lyric ? { lyric: note.lyric } : {}),
        })),
    })),
  };

  return JSON.stringify(data, null, 2);
}

export function parseProject(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('不是有效的 .mm 工程文件（不是 JSON）');
  }

  if (!data || data.format !== PROJECT_FORMAT) {
    throw new Error('不是网页钢琴的工程文件（缺少 format 标记）');
  }

  const tracks = Array.isArray(data.tracks) ? data.tracks : [];
  if (!tracks.length) throw new Error('工程里没有音轨');

  const project = createProject();
  project.bpm = Number.isFinite(data.bpm) ? Math.max(20, Math.min(300, Math.round(data.bpm))) : 120;
  project.tempoChanges = (Array.isArray(data.tempoChanges) ? data.tempoChanges : [])
    .filter((change) => Number.isFinite(change?.beat) && Number.isFinite(change?.bpm) && change.beat > 0)
    .map((change) => ({ beat: change.beat, bpm: change.bpm }))
    .sort((a, b) => a.beat - b.beat);

  project.tracks = tracks.map((raw, index) => {
    const track = createTrack(String(raw?.name || `音轨 ${index + 1}`).slice(0, 40), index);
    track.muted = Boolean(raw?.muted);
    track.notes = (Array.isArray(raw?.notes) ? raw.notes : [])
      .filter((note) => Number.isFinite(note?.start) && Number.isFinite(note?.length) && Number.isFinite(note?.midi))
      .map((note) => {
        const created = createNote({
          start: Math.max(0, note.start),
          length: Math.max(0.0625, note.length),
          midi: Math.max(0, Math.min(127, Math.round(note.midi))),
          velocity: Math.max(1, Math.min(127, Math.round(note.velocity || 100))),
        });
        if (note.lyric) created.lyric = String(note.lyric).slice(0, 16);
        return created;
      });
    return track;
  });

  if (!project.tracks.length) throw new Error('工程里没有音轨');

  return project;
}

export function projectDisplayName(fileName) {
  return String(fileName || '').replace(/\.(mmp|mm)$/i, '') || '未命名工程';
}
