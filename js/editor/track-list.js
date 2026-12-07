// 音轨列表：选中、静音、重命名、删除。
// 图标一律用 shell.js 里的自绘 SVG，不用 emoji。

import { icon } from '../shell.js';

export class TrackList {
  constructor({ container, host }) {
    this.container = container;
    this.host = host; // { getProject, getActiveTrackId, setActiveTrack, onChange }

    this.container.addEventListener('click', (event) => this.handleClick(event));
    this.container.addEventListener('dblclick', (event) => this.handleRename(event));
  }

  render() {
    const project = this.host.getProject();
    const activeId = this.host.getActiveTrackId();

    this.container.replaceChildren();

    for (const track of project.tracks) {
      const row = document.createElement('div');
      row.className = 'track-row';
      row.dataset.track = track.id;
      row.setAttribute('role', 'button');
      row.tabIndex = 0;
      if (track.id === activeId) row.classList.add('active');
      if (track.muted) row.classList.add('muted');

      const dot = document.createElement('span');
      dot.className = 'track-dot';
      dot.style.background = track.color;

      const name = document.createElement('span');
      name.className = 'track-name';
      name.dataset.act = 'rename';
      name.textContent = track.name;
      name.title = '双击重命名';

      const count = document.createElement('span');
      count.className = 'track-count';
      count.textContent = String(track.notes.length);

      const pencil = document.createElement('button');
      pencil.type = 'button';
      pencil.className = 'track-mini';
      pencil.dataset.act = 'rename';
      pencil.innerHTML = icon('i-pencil');
      pencil.setAttribute('aria-label', '重命名音轨');

      const mute = document.createElement('button');
      mute.type = 'button';
      mute.className = 'track-mini';
      mute.dataset.act = 'mute';
      mute.innerHTML = icon('i-mute');
      mute.setAttribute('aria-pressed', String(track.muted));
      mute.setAttribute('aria-label', track.muted ? '取消静音' : '静音');
      mute.title = track.muted ? '取消静音' : '静音';

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'track-mini danger';
      remove.dataset.act = 'delete';
      remove.innerHTML = icon('i-close');
      remove.setAttribute('aria-label', '删除音轨');

      row.append(dot, name, count, pencil, mute, remove);
      this.container.appendChild(row);
    }
  }

  handleClick(event) {
    const row = event.target.closest?.('.track-row');
    if (!row) return;

    const trackId = row.dataset.track;
    const project = this.host.getProject();
    const track = project.tracks.find((t) => t.id === trackId);
    if (!track) return;

    const action = event.target.closest('[data-act]')?.dataset.act;

    if (action === 'mute') {
      track.muted = !track.muted;
      this.host.onChange?.();
      this.render();
      return;
    }

    if (action === 'delete') {
      if (project.tracks.length <= 1) {
        this.host.onStatus?.('至少要保留一个音轨');
        return;
      }
      const index = project.tracks.indexOf(track);
      project.tracks.splice(index, 1);

      if (this.host.getActiveTrackId() === trackId) {
        this.host.setActiveTrack(project.tracks[Math.max(0, index - 1)].id);
      }
      this.host.onChange?.();
      this.render();
      return;
    }

    this.host.setActiveTrack(trackId);
    this.render();
  }

  handleRename(event) {
    const nameEl = event.target.closest?.('.track-name');
    if (!nameEl) return;

    const row = nameEl.closest('.track-row');
    const track = this.host.getProject().tracks.find((t) => t.id === row.dataset.track);
    if (track) this.renameTrack(track);
  }

  /** 改名：优先用 prompt，个别环境没有就退回输入框形式。 */
  renameTrack(track) {
    if (!track) return;

    let next = null;
    if (typeof window.prompt === 'function') {
      next = window.prompt('音轨名称', track.name);
    }

    if (next === null || next === undefined) return;

    const trimmed = String(next).trim();
    if (!trimmed) return;

    track.name = trimmed.slice(0, 40);
    this.host.onChange?.();
    this.render();
  }
}
