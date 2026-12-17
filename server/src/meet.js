// Live classes inside ATLAS: video meetings run in the browsers themselves (WebRTC, every participant connected to
// every other). This server only introduces them to each other: it passes the connection messages (offers, answers,
// network candidates) and the chat, over a Server-Sent Events stream per participant. No audio or video passes through
// it, and nothing about a meeting is stored: the room and its chat disappear when the last person leaves.
//
// One room per batch (/api/meet/<courseId>/<batchId>), or per course for learners without a batch (batchId "course").
// Who can come in: admins, the course's instructors, and learners enrolled on that batch.
//
// Network: browsers find each other with a STUN server. On strict company or mobile networks they also need a TURN
// server to relay through: set ATLAS_ICE_SERVERS to a JSON list, e.g.
//   [{"urls":"stun:turn.example.com:3478"},{"urls":"turn:turn.example.com:3478","username":"u","credential":"p"}]
// (a self-hosted coturn works). Without it, a public STUN server is used.
import crypto from 'node:crypto';
import { batchOf, nextSession } from './schedule.js';
import { teachingCourses, isAuthor } from './learning.js';

// everyone sends to everyone, so each extra person adds an upload stream for all: past this, quality suffers
export const MAX_PEERS = 16;
const rooms = new Map(); // "courseId:batchId" -> { peers: Map<id, peer>, chat: [], removed: Set<userId> }

function iceServers() {
  try {
    const list = JSON.parse(process.env.ATLAS_ICE_SERVERS || 'null');
    if (Array.isArray(list) && list.length) return list;
  } catch { /* falls back below */ }
  return [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
}

export function mountMeet(app, { wrap, HttpError, load, save }) {
  /** What `user` may do in the room of this batch: { course, batch, host, name } or a 403/404. */
  const access = (user, courseId, batchId) => {
    const d = load(), c = d.courses.find((x) => x.id === courseId);
    if (!c) throw new HttpError(404, 'Course not found.');
    const b = batchId === 'course' ? null : (c.schedules || []).find((x) => x.id === batchId);
    if (batchId !== 'course' && !b) throw new HttpError(404, 'This batch no longer exists.');
    const out = (host, name) => ({ course: c, batch: b, host, name: name || user.name || user.email });
    if (user.role === 'Admin') return out(true);
    if (user.role === 'Instructor') {
      const inst = d.instructors.find((i) => i.id === user.instructorId);
      const mine = inst && (teachingCourses(d, inst).some((x) => x.id === c.id) || isAuthor(inst, c)
        || (b?.instructor && b.instructor.trim().toLowerCase() === inst.name.trim().toLowerCase()));
      if (mine) return out(true, inst.name);
    }
    if (user.role === 'Learner') {
      const s = (d.students || []).find((x) => x.id === user.studentId);
      const e = s && d.enrollments.find((x) => x.studentId === s.id && x.courseId === c.id);
      if (e) {
        const theirs = batchOf(c, e, s.email);
        if (b ? theirs?.id === b.id : !theirs) return out(false, s.name);
      }
    }
    throw new HttpError(403, b ? 'This class is only open to the batch’s learners and instructors.' : 'This class is only open to the course’s learners and instructors.');
  };
  const key = (req) => `${req.params.courseId}:${req.params.batchId}`;
  const send = (peer, event, data) => { try { peer.res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); } catch { /* closing */ } };
  const view = (p) => ({ id: p.id, name: p.name, host: p.host, mic: p.mic, cam: p.cam, screen: p.screen, hand: p.hand, rec: !!p.rec, joined: p.joined });
  const broadcast = (room, event, data, except) => { for (const p of room.peers.values()) if (p.id !== except) send(p, event, data); };
  /** The sender of a POST: one of this user's own connections in the room. */
  const sender = (req) => {
    const room = rooms.get(key(req)), p = room?.peers.get(String(req.body?.from || ''));
    if (!p || p.userId !== req.user.id) throw new HttpError(409, 'You’re not in this class any more. Join again.');
    return { room, p };
  };

  // the lobby: the class, whether you can come in, who's there
  app.get('/api/meet/:courseId/:batchId', wrap((req) => {
    const a = access(req.user, req.params.courseId, req.params.batchId), room = rooms.get(key(req));
    const b = a.batch;
    return {
      course: { id: a.course.id, code: a.course.code || '', name: a.course.name },
      batch: b ? { id: b.id, startDate: b.startDate, endDate: b.endDate, startTime: b.startTime, endTime: b.endTime, timeZone: b.timeZone, instructor: b.instructor || '' } : null,
      you: { name: a.name, host: a.host }, iceServers: iceServers(), max: MAX_PEERS,
      inRoom: room ? [...room.peers.values()].map((p) => ({ name: p.name, host: p.host, rec: !!p.rec })) : []
    };
  }));

  // joining: this stream stays open for the whole class and carries everything sent to you
  app.get('/api/meet/:courseId/:batchId/events', (req, res, next) => {
    let a;
    try { a = access(req.user, req.params.courseId, req.params.batchId); } catch (e) { return next(e); }
    const k = key(req);
    const room = rooms.get(k) || { peers: new Map(), chat: [], removed: new Set() };
    if (room.removed.has(req.user.id) && !a.host) return next(new HttpError(403, 'The instructor removed you from this class.'));
    if (room.peers.size >= MAX_PEERS) return next(new HttpError(409, `This class is full (${MAX_PEERS} people).`));
    rooms.set(k, room);
    // the instructor opening the room is when today's class actually started (the first time only)
    if (a.host) {
      const d = load(), b = d.courses.find((x) => x.id === req.params.courseId)?.schedules?.find((x) => x.id === req.params.batchId);
      const cur = b && nextSession(b);
      if (cur && Date.now() >= cur.start - 60 * 60e3 && !b.startedOn?.[cur.day]) { (b.startedOn ||= {})[cur.day] = new Date().toISOString(); save?.(); }
    }
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.flushHeaders?.();
    const q = req.query, peer = {
      id: crypto.randomUUID(), userId: req.user.id, name: a.name, host: a.host, res, joined: Date.now(),
      mic: q.mic === '1', cam: q.cam === '1', screen: false, hand: false
    };
    send(peer, 'welcome', { you: view(peer), peers: [...room.peers.values()].map(view), chat: room.chat });
    broadcast(room, 'join', view(peer));
    room.peers.set(peer.id, peer);
    const ping = setInterval(() => { try { res.write(': ping\n\n'); } catch { /* closing */ } }, 20000);
    req.on('close', () => {
      clearInterval(ping);
      if (room.peers.get(peer.id) !== peer) return;
      room.peers.delete(peer.id);
      broadcast(room, 'leave', { id: peer.id });
      if (!room.peers.size) rooms.delete(k); // the chat goes with the room
    });
  });

  // connection messages from one browser to another
  app.post('/api/meet/:courseId/:batchId/signal', wrap((req) => {
    const { room, p } = sender(req), to = room.peers.get(String(req.body.to || ''));
    if (to) send(to, 'signal', { from: p.id, data: req.body.data });
    return { ok: !!to };
  }));
  // mic / camera / screen / hand (and, for instructors, recording): shown to everyone
  app.post('/api/meet/:courseId/:batchId/state', wrap((req) => {
    const { room, p } = sender(req), b = req.body;
    for (const f of ['mic', 'cam', 'screen', 'hand']) if (typeof b[f] === 'boolean') p[f] = b[f];
    // recording happens in the instructor's own browser; this only tells everyone it's on
    if (typeof b.rec === 'boolean' && p.host) p.rec = b.rec;
    broadcast(room, 'state', view(p));
    return { ok: true };
  }));
  app.post('/api/meet/:courseId/:batchId/chat', wrap((req) => {
    const { room, p } = sender(req), text = String(req.body.text || '').trim().slice(0, 2000);
    if (!text) throw new HttpError(422, 'Type a message first.');
    const m = { id: crypto.randomUUID(), from: p.id, name: p.name, host: p.host, text, at: new Date().toISOString() };
    room.chat.push(m);
    room.chat = room.chat.slice(-200);
    broadcast(room, 'chat', m);
    return m;
  }));
  // instructors: ask someone to mute, lower a hand, or take someone out of the class
  app.post('/api/meet/:courseId/:batchId/host', wrap((req) => {
    const { room, p } = sender(req);
    if (!p.host) throw new HttpError(403, 'Only the instructor can do that.');
    const action = String(req.body.action || ''), target = room.peers.get(String(req.body.target || ''));
    if (action === 'mute-all') { broadcast(room, 'mute', { by: p.name }, p.id); return { ok: true }; }
    // the instructor puts the training feedback form on every learner's screen (the class carries on)
    if (action === 'feedback') {
      const learners = [...room.peers.values()].filter((x) => !x.host);
      for (const x of learners) send(x, 'feedback', { by: p.name });
      return { ok: true, sent: learners.length };
    }
    // ending the class for everyone (optionally asking each learner for feedback): the room closes
    if (action === 'end') {
      const ask = !!req.body.feedback;
      for (const x of room.peers.values()) { send(x, 'ended', { by: p.name, feedback: ask && !x.host }); try { x.res.end(); } catch { /* gone */ } }
      room.peers.clear();
      rooms.delete(key(req));
      // today's class is over: the countdown and "live now" move on to the next class day
      const d = load(), b = d.courses.find((x) => x.id === req.params.courseId)?.schedules?.find((x) => x.id === req.params.batchId);
      const cur = b && nextSession(b);
      if (cur && Date.now() >= cur.start - 60 * 60e3) { (b.endedOn ||= {})[cur.day] = new Date().toISOString(); save?.(); }
      return { ok: true };
    }
    if (!target) throw new HttpError(404, 'That person has left.');
    if (action === 'mute') send(target, 'mute', { by: p.name });
    else if (action === 'lower') { target.hand = false; broadcast(room, 'state', view(target)); }
    else if (action === 'remove') {
      if (target.host) throw new HttpError(403, 'Instructors can’t be removed.');
      send(target, 'removed', { by: p.name });
      room.removed.add(target.userId); // until the class ends (the room closes when everyone has left)
      room.peers.delete(target.id);
      broadcast(room, 'leave', { id: target.id });
      try { target.res.end(); } catch { /* gone */ }
    } else throw new HttpError(400, 'Unknown action.');
    return { ok: true };
  }));
}
