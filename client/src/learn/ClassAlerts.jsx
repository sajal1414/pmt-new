// Live class reminders for learners: 10 minutes before a class and when it starts, a chime plays, a card with a Join
// button pops up on whatever Atlas page they're on, and (if they allowed it) the browser shows a notification too,
// so it's seen even when Atlas is in a background tab. Each reminder plays once per class, even across reloads.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';

const BEFORE = 10 * 60e3;
const KEY = 'atlas-class-alerts';
const done = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const mark = (id) => { try { const m = done(); m[id] = Date.now(); for (const k of Object.keys(m)) if (Date.now() - m[k] > 3 * 864e5) delete m[k]; localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* storage blocked */ } };

/** A short, friendly two-note chime (made in the browser, no sound file). */
export function chime() {
  try {
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    const ctx = new A(), t = ctx.currentTime;
    [[784, 0], [1047, 0.18], [784, 0.7], [1047, 0.88]].forEach(([f, at]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + at); g.gain.exponentialRampToValueAtTime(0.25, t + at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.5);
      o.connect(g).connect(ctx.destination); o.start(t + at); o.stop(t + at + 0.55);
    });
    setTimeout(() => ctx.close(), 2000);
  } catch { /* no sound on this browser */ }
}

export const classTime = (ms) => new Date(ms).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });

export default function ClassAlerts({ classes, q, reload }) {
  const [shown, setShown] = useState(null); // { cls, stage: 'soon' | 'now' }
  const list = useRef(classes); list.current = classes || [];
  // ask once (after the learner's first click, as browsers require) whether Atlas may show notifications
  useEffect(() => {
    if (!('Notification' in window) || Notification.permission !== 'default' || !(classes || []).length) return;
    const ask = () => { Notification.requestPermission().catch(() => {}); window.removeEventListener('click', ask); };
    window.addEventListener('click', ask, { once: true });
    return () => window.removeEventListener('click', ask);
  }, [classes]);
  // keep the class list fresh (a batch booked or moved), every 5 minutes
  useEffect(() => { const t = setInterval(() => reload?.(), 5 * 60e3); return () => clearInterval(t); }, [reload]);
  useEffect(() => {
    const check = () => {
      const now = Date.now(), seen = done();
      for (const c of list.current) {
        const stage = now >= c.start && now < c.end ? 'now' : now >= c.start - BEFORE && now < c.start ? 'soon' : null;
        const id = `${c.batchId}:${c.start}:${stage}`;
        if (!stage || seen[id]) continue;
        // a class already running when the page opened only gets one reminder ('now'), not 'soon' as well
        mark(id); if (stage === 'now') mark(`${c.batchId}:${c.start}:soon`);
        setShown({ cls: c, stage });
        chime();
        if ('Notification' in window && Notification.permission === 'granted') {
          try {
            const n = new Notification(stage === 'now' ? 'Your live class has started' : 'Your live class starts in 10 minutes', { body: `${c.code ? c.code + ' · ' : ''}${c.course}`, tag: id, icon: '/brand/hazdemy-icon.png' });
            n.onclick = () => { window.focus(); window.location.assign(`/classroom/${c.courseId}/${c.batchId}`); n.close(); };
          } catch { /* some browsers only allow notifications from a service worker */ }
        }
        break;
      }
    };
    check();
    const t = setInterval(check, 15e3);
    return () => clearInterval(t);
  }, []);
  if (!shown) return null;
  const { cls, stage } = shown;
  return (
    <div className={`l-alert${stage === 'now' ? ' now' : ''}`} role="alertdialog" aria-live="assertive" aria-label="Live class reminder">
      <span className="l-alert-ic"><Icon name="video" /></span>
      <div className="l-alert-tx">
        <b>{stage === 'now' ? 'Your live class has started' : 'Your live class starts in 10 minutes'}</b>
        <span>{cls.code ? `${cls.code} · ` : ''}{cls.course}</span>
        <small>{classTime(cls.start)} – {new Date(cls.end).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</small>
      </div>
      <div className="l-alert-act">
        <Link className="btn sm primary" to={`/classroom/${cls.courseId}/${cls.batchId}`} onClick={() => setShown(null)}><Icon name="video" small />Join</Link>
        <button type="button" className="btn sm" onClick={() => setShown(null)}>Later</button>
      </div>
    </div>
  );
}
