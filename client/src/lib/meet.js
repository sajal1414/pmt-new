// The browser side of a live class: one WebRTC connection to every other participant (a mesh), introduced to each
// other through the ATLAS server (/api/meet/...; see server/src/meet.js). Media goes browser to browser.
// Connections use the "perfect negotiation" pattern, so either side can add or change tracks at any time.
import { api } from '../api.js';

export class MeetClient {
  /** base: /api/meet/<courseId>/<batchId> · ice: RTCIceServer list · local: { audio, video } (the tracks being sent) · on: (event, data) => void */
  constructor({ base, ice, local, on }) {
    Object.assign(this, { base, ice, local, on });
    this.id = null;
    this.peers = new Map(); // id -> { id, name, host, mic, cam, screen, hand, pc, stream, polite, makingOffer, ignoreOffer, queue, senders }
    this.chat = [];
    this.sendQ = Promise.resolve();
    this.closed = false;
  }

  start(state) {
    const qs = new URLSearchParams({ mic: state.mic ? '1' : '0', cam: state.cam ? '1' : '0' });
    this.es = new EventSource(`${this.base}/events?${qs}`);
    this.es.addEventListener('welcome', (e) => this.welcome(JSON.parse(e.data)));
    this.es.addEventListener('join', (e) => { this.addPeer(JSON.parse(e.data)); this.emit('system', { text: `${JSON.parse(e.data).name} joined` }); });
    this.es.addEventListener('leave', (e) => this.dropPeer(JSON.parse(e.data).id, true));
    this.es.addEventListener('state', (e) => { const s = JSON.parse(e.data), p = this.peers.get(s.id); if (p) { Object.assign(p, s); this.emit('peers'); } else if (s.id === this.id) this.emit('self', s); });
    this.es.addEventListener('signal', (e) => this.signal(JSON.parse(e.data)));
    this.es.addEventListener('chat', (e) => { const m = JSON.parse(e.data); this.chat.push(m); this.emit('chat', m); });
    this.es.addEventListener('mute', (e) => this.emit('mute', JSON.parse(e.data)));
    this.es.addEventListener('feedback', (e) => this.emit('feedback', JSON.parse(e.data)));
    this.es.addEventListener('removed', (e) => { this.emit('removed', JSON.parse(e.data)); this.leave(); });
    this.es.addEventListener('ended', (e) => { this.emit('ended', JSON.parse(e.data)); this.leave(); });
    this.es.onerror = () => { if (!this.closed) this.emit('connection', this.es.readyState === EventSource.CLOSED ? 'closed' : 'reconnecting'); };
  }

  // (re)joined: a fresh id, so connections to everyone start over
  welcome({ you, peers, chat }) {
    for (const id of [...this.peers.keys()]) this.dropPeer(id, false);
    this.id = you.id;
    this.chat = chat || [];
    this.emit('connection', 'live');
    this.emit('self', you);
    for (const p of peers) this.addPeer(p);
    this.emit('chat-all', this.chat);
  }

  addPeer(info) {
    if (info.id === this.id || this.peers.has(info.id)) return;
    const pc = new RTCPeerConnection({ iceServers: this.ice });
    const p = { ...info, pc, stream: new MediaStream(), polite: this.id > info.id, makingOffer: false, ignoreOffer: false, queue: Promise.resolve(), senders: {}, link: 'connecting' };
    this.peers.set(info.id, p);
    pc.onnegotiationneeded = async () => {
      try { p.makingOffer = true; await pc.setLocalDescription(); this.send(p.id, { description: pc.localDescription }); }
      catch (err) { console.warn('offer', err); } finally { p.makingOffer = false; }
    };
    pc.onicecandidate = ({ candidate }) => { if (candidate) this.send(p.id, { candidate }); };
    pc.ontrack = ({ track }) => {
      for (const t of p.stream.getTracks()) if (t.kind === track.kind && t !== track) p.stream.removeTrack(t);
      if (!p.stream.getTracks().includes(track)) p.stream.addTrack(track);
      p.stream = new MediaStream(p.stream.getTracks()); // a new object, so <video> picks it up
      this.emit('peers');
    };
    pc.onconnectionstatechange = () => {
      p.link = pc.connectionState;
      if (pc.connectionState === 'failed') pc.restartIce();
      this.emit('peers');
    };
    for (const kind of ['audio', 'video']) { const t = this.local[kind]; if (t && t.readyState === 'live') p.senders[kind] = pc.addTrack(t, new MediaStream([t])); }
    this.emit('peers');
  }

  dropPeer(id, announce) {
    const p = this.peers.get(id);
    if (!p) return;
    p.pc.close();
    this.peers.delete(id);
    if (announce) this.emit('system', { text: `${p.name} left` });
    this.emit('peers');
  }

  // messages from another browser, handled one at a time and in order
  signal({ from, data }) {
    const p = this.peers.get(from);
    if (!p) return;
    p.queue = p.queue.then(async () => {
      const { pc } = p;
      try {
        if (data.description) {
          const collision = data.description.type === 'offer' && (p.makingOffer || pc.signalingState !== 'stable');
          p.ignoreOffer = !p.polite && collision;
          if (p.ignoreOffer) return;
          await pc.setRemoteDescription(data.description);
          if (data.description.type === 'offer') { await pc.setLocalDescription(); this.send(p.id, { description: pc.localDescription }); }
        } else if (data.candidate) {
          try { await pc.addIceCandidate(data.candidate); } catch (err) { if (!p.ignoreOffer) console.warn('candidate', err); }
        }
      } catch (err) { console.warn('signal', err); }
    });
  }

  // sent one after another, so an offer never arrives after its own candidates
  send(to, data) {
    if (this.closed) return;
    this.sendQ = this.sendQ.then(() => api.post(`${this.base}/signal`, { from: this.id, to, data }).catch(() => {}));
  }

  /** Send a different track of this kind (another camera, the screen, or null for nothing) to everyone. */
  async setTrack(kind, track) {
    this.local[kind] = track;
    for (const p of this.peers.values()) {
      const s = p.senders[kind];
      if (s) await s.replaceTrack(track).catch(() => {});
      else if (track) p.senders[kind] = p.pc.addTrack(track, new MediaStream([track]));
    }
  }

  state(s) { if (this.id) return api.post(`${this.base}/state`, { from: this.id, ...s }).catch(() => {}); }
  say(text) { return api.post(`${this.base}/chat`, { from: this.id, text }); }
  host(action, target, extra = {}) { return api.post(`${this.base}/host`, { from: this.id, action, target, ...extra }); }

  leave() {
    if (this.closed) return;
    this.closed = true;
    this.es?.close();
    for (const id of [...this.peers.keys()]) this.dropPeer(id, false);
  }

  emit(event, data) { try { this.on(event, data); } catch (err) { console.error(err); } }
}

/** Is someone talking? The loudness of an audio track, 0–1, read a few times a second. */
export function levelMeter(stream) {
  const track = stream?.getAudioTracks()[0];
  if (!track || typeof AudioContext === 'undefined') return null;
  const ctx = levelMeter.ctx ||= new AudioContext();
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  const src = ctx.createMediaStreamSource(new MediaStream([track])), an = ctx.createAnalyser();
  an.fftSize = 512;
  src.connect(an);
  const buf = new Uint8Array(an.fftSize);
  return {
    read() { an.getByteTimeDomainData(buf); let sum = 0; for (const v of buf) sum += ((v - 128) / 128) ** 2; return Math.min(1, Math.sqrt(sum / buf.length) * 4); },
    stop() { try { src.disconnect(); } catch { /* done */ } }
  };
}
