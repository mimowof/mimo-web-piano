// MIDI 自动演奏：按时间线把事件喂给 Performer，并驱动底栏的进度与时间。
// 用「每 25ms 检查一次、提前 120ms 排程」的方式，避免 setTimeout 漂移累积。

const LOOKAHEAD = 0.12;
const TICK_MS = 25;
const UI_MS = 120;

function formatTime(seconds) {
  const total = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

export class MidiPlayer {
  constructor({ performer, keybed, transport, isFollowEnabled, onStatus }) {
    this.performer = performer;
    this.keybed = keybed;
    this.transport = transport;
    this.isFollowEnabled = isFollowEnabled || (() => false);
    this.onStatus = onStatus || (() => {});

    this.events = [];
    this.name = '';
    this.playing = false;
    this.index = 0;
    this.startedAt = 0;
    this.duration = 0;

    this.tickTimer = null;
    this.uiTimer = null;
    this.endTimer = null;

    transport.playBtn.addEventListener('click', (event) => {
      event.preventDefault();
      this.play();
    });
    transport.stopBtn.addEventListener('click', (event) => {
      event.preventDefault();
      this.stop();
    });
  }

  get loaded() {
    return this.events.length > 0;
  }

  load(events, name) {
    this.events = events;
    this.name = name;
    this.transport.root.hidden = false;
    this.transport.nameEl.textContent = name;
    this.index = 0;
    this.updateUI();
  }

  play() {
    if (!this.loaded) return;

    this.#halt();
    this.playing = true;
    this.index = 0;
    this.startedAt = performance.now();
    this.duration = this.events[this.events.length - 1].t + 0.6;

    this.endTimer = setTimeout(() => this.stop(), this.duration * 1000);
    this.tickTimer = setInterval(() => this.#tick(), TICK_MS);
    this.uiTimer = setInterval(() => this.updateUI(), UI_MS);

    this.#tick();
    this.updateUI();
    this.onStatus(`▶ 播放中 · ${this.name}`);
  }

  stop() {
    if (!this.loaded) return;
    this.#halt();
    this.onStatus(`⏹ 已停止 · ${this.name}`);
  }

  #halt() {
    this.playing = false;

    clearInterval(this.tickTimer);
    clearInterval(this.uiTimer);
    clearTimeout(this.endTimer);
    this.tickTimer = null;
    this.uiTimer = null;
    this.endTimer = null;

    this.performer.releaseAll();
    this.index = 0;
    this.updateUI();
  }

  #elapsed() {
    return (performance.now() - this.startedAt) / 1000;
  }

  #tick() {
    if (!this.playing) return;

    const now = this.#elapsed();

    while (this.index < this.events.length && this.events[this.index].t <= now + LOOKAHEAD) {
      const event = this.events[this.index];
      this.index += 1;

      const delay = Math.max(0, (event.t - now) * 1000);
      setTimeout(() => this.#fire(event), delay);
    }

    if (this.index >= this.events.length) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  #fire(event) {
    if (!this.playing) return;

    if (event.type === 'on') {
      this.performer.press(event.midi, event.velocity);
      if (this.isFollowEnabled()) this.keybed.scrollIntoView(event.midi);
    } else {
      this.performer.release(event.midi);
    }
  }

  updateUI() {
    if (!this.loaded) return;

    const total = Math.max(0.01, this.duration - 0.6);
    const current = this.playing ? Math.min(this.#elapsed(), total) : 0;

    this.transport.progressEl.style.width = `${(current / total) * 100}%`;
    this.transport.timeEl.textContent = `${formatTime(current)} / ${formatTime(total)}`;
  }
}
