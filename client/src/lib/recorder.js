// Recording a live class in the instructor's browser: everyone's video is drawn onto one canvas (a grid, or the shared
// screen big with the faces beside it), every voice is mixed into one audio track, and the browser's MediaRecorder turns
// both into a video file that is downloaded when the recording stops. Nothing is uploaded.

const W = 1280, H = 720, FPS = 24;
const TYPES = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
export const canRecord = () => typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function';
const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

export class ClassRecorder {
  constructor() {
    this.canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
    this.g = this.canvas.getContext('2d');
    this.ac = new AudioContext();
    this.mix = this.ac.createMediaStreamDestination();
    // constant silence in the mix: with no microphone on, Chrome's recorder would otherwise wait for sound and save nothing
    this.silence = this.ac.createConstantSource();
    this.silence.offset.value = 0;
    this.silence.connect(this.mix);
    this.silence.start();
    this.tiles = [];
    this.videos = new Map(); // tile id -> <video> playing its picture
    this.voices = new Map(); // audio track id -> source node in the mix
  }

  /** The people in the class right now: [{ id, name, host, mic, stream, showVideo, screen }] */
  update(tiles) {
    this.tiles = tiles;
    for (const t of tiles) {
      const vt = t.showVideo && t.stream?.getVideoTracks()[0];
      let v = this.videos.get(t.id);
      if (vt) {
        if (!v) { v = Object.assign(document.createElement('video'), { muted: true, playsInline: true, autoplay: true }); this.videos.set(t.id, v); }
        if (v.srcObject?.getVideoTracks()[0] !== vt) { v.srcObject = new MediaStream([vt]); v.play().catch(() => {}); }
      } else if (v) { v.srcObject = null; this.videos.delete(t.id); }
    }
    for (const id of [...this.videos.keys()]) if (!tiles.some((t) => t.id === id)) { this.videos.get(id).srcObject = null; this.videos.delete(id); }
    // voices: one source per audio track; a muted mic is silent by itself
    const live = new Set();
    for (const t of tiles) for (const a of t.stream?.getAudioTracks() || []) {
      live.add(a.id);
      if (!this.voices.has(a.id) && a.readyState === 'live') {
        const src = this.ac.createMediaStreamSource(new MediaStream([a]));
        src.connect(this.mix);
        this.voices.set(a.id, src);
      }
    }
    for (const [id, src] of this.voices) if (!live.has(id)) { try { src.disconnect(); } catch { /* gone */ } this.voices.delete(id); }
  }

  start() {
    if (this.ac.state === 'suspended') this.ac.resume().catch(() => {});
    const type = TYPES.find((t) => MediaRecorder.isTypeSupported(t)) || '';
    this.type = type || 'video/webm';
    const out = new MediaStream([...this.canvas.captureStream(FPS).getVideoTracks(), ...this.mix.stream.getAudioTracks()]);
    this.chunks = [];
    this.rec = new MediaRecorder(out, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: 2_500_000, audioBitsPerSecond: 128_000 });
    this.rec.ondataavailable = (e) => { if (e.data.size) this.chunks.push(e.data); };
    this.rec.start(1000);
    this.started = Date.now();
    // a timer, not requestAnimationFrame: it keeps drawing (more slowly) when the tab is in the background
    this.timer = setInterval(() => this.draw(), 1000 / FPS);
  }

  /** Stops, and resolves with the recording as a file ({ blob, ext }). */
  stop() {
    clearInterval(this.timer);
    return new Promise((resolve) => {
      const done = () => {
        const blob = new Blob(this.chunks, { type: this.type.split(';')[0] });
        this.close();
        resolve({ blob, ext: this.type.includes('mp4') ? 'mp4' : 'webm' });
      };
      if (!this.rec || this.rec.state === 'inactive') return done();
      this.rec.onstop = done;
      this.rec.stop();
    });
  }

  close() {
    for (const v of this.videos.values()) v.srcObject = null;
    for (const src of this.voices.values()) { try { src.disconnect(); } catch { /* gone */ } }
    try { this.silence.stop(); this.silence.disconnect(); } catch { /* gone */ }
    this.ac.close().catch(() => {});
  }

  // ---------- drawing one frame ----------
  draw() {
    const g = this.g, tiles = this.tiles;
    g.fillStyle = '#0F1115'; g.fillRect(0, 0, W, H);
    const screen = tiles.find((t) => t.screen && this.videos.has(t.id));
    const pad = 8;
    if (screen) {
      const others = tiles.filter((t) => t !== screen), side = others.length ? 260 : 0;
      this.tile(screen, pad, pad, W - side - pad * (side ? 3 : 2), H - pad * 2, true);
      const h = Math.min(160, (H - pad * (others.length + 1)) / Math.max(others.length, 1));
      others.forEach((t, i) => this.tile(t, W - side - pad, pad + i * (h + pad), side, h));
    } else {
      const n = Math.max(tiles.length, 1), cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols);
      const w = (W - pad * (cols + 1)) / cols, h = (H - pad * (rows + 1)) / rows;
      tiles.forEach((t, i) => this.tile(t, pad + (i % cols) * (w + pad), pad + Math.floor(i / cols) * (h + pad), w, h));
    }
    // a small mark so the file shows when and what it is
    const secs = Math.floor((Date.now() - this.started) / 1000);
    const label = `● REC  ${String(Math.floor(secs / 3600)).padStart(2, '0')}:${String(Math.floor(secs / 60) % 60).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;
    g.font = '600 15px system-ui, sans-serif';
    g.fillStyle = 'rgba(0,0,0,.55)'; this.round(16, 14, g.measureText(label).width + 20, 28, 8); g.fill();
    g.fillStyle = '#F87171'; g.fillText(label, 26, 33);
  }

  tile(t, x, y, w, h, contain) {
    const g = this.g, v = this.videos.get(t.id);
    g.save();
    this.round(x, y, w, h, 12); g.clip();
    g.fillStyle = '#20242D'; g.fillRect(x, y, w, h);
    if (v && v.videoWidth) {
      const vr = v.videoWidth / v.videoHeight, r = w / h;
      let dw = w, dh = h;
      if (contain ? vr > r : vr < r) dh = w / vr; else dw = h * vr;
      g.drawImage(v, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    } else {
      const rad = Math.min(w, h) * 0.18;
      const grad = g.createLinearGradient(x + w / 2 - rad, y + h / 2 - rad, x + w / 2 + rad, y + h / 2 + rad);
      grad.addColorStop(0, '#8E1B1E'); grad.addColorStop(1, '#E9A23B');
      g.fillStyle = grad; g.beginPath(); g.arc(x + w / 2, y + h / 2, rad, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff'; g.font = `700 ${Math.round(rad * 0.8)}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(initials(t.name), x + w / 2, y + h / 2); g.textAlign = 'start'; g.textBaseline = 'alphabetic';
    }
    const name = `${t.mic ? '' : '🔇 '}${t.name}${t.host ? ' · Instructor' : ''}`;
    g.font = '600 14px system-ui, sans-serif';
    const tw = Math.min(g.measureText(name).width + 16, w - 16);
    g.fillStyle = 'rgba(0,0,0,.55)'; this.round(x + 8, y + h - 34, tw, 26, 7); g.fill();
    g.fillStyle = '#fff'; g.fillText(name, x + 16, y + h - 16, tw - 16);
    g.restore();
  }

  round(x, y, w, h, r) { const g = this.g; g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); }
}
