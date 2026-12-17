// Join live class, with a countdown to the learner's next class: on the course page (in place of Start Course) and
// on each My Learning card.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';

/** Join live class, with the time to the next class counting down (and "Live now" while it's on). */
export default function LiveJoin({ to, next, pick, compact, refresh }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const early = 10 * 60e3; // the room opens 10 minutes before
  // while the class is on, check every 30 seconds whether the instructor has ended it
  const onNow = !!next && now >= next.start - early && now < next.end;
  useEffect(() => { if (!onNow || !refresh) return; const t = setInterval(refresh, 30e3); return () => clearInterval(t); }, [onNow, refresh]);
  if (!next && pick) return ( // not on a batch yet, but the course has class dates: choose one to get the times
    <div className="l-live">
      <span className="l-live-h">Live class</span>
      <span className="l-live-w">You're not booked on a class date yet. Choose a batch to get your class times and the countdown.</span>
      <button type="button" className="btn primary" onClick={pick}><Icon name="cal" small />Choose a batch</button>
    </div>
  );
  if (!next) return ( // no class time set (no batch yet): the room can still be joined when the instructor opens it
    <div className="l-live">
      <span className="l-live-h">Live class</span>
      <span className="l-live-w">Your instructor will share the class time. Join when the class starts.</span>
      <Link className="btn primary" to={to}><Icon name="video" small />Join live class</Link>
    </div>
  );
  const on = now >= next.start - early && now < next.end;
  const left = Math.max(0, Math.floor((next.start - now) / 1000));
  const dd = Math.floor(left / 86400), hh = Math.floor(left % 86400 / 3600), mm = Math.floor(left % 3600 / 60), ss = left % 60;
  const p2 = (n) => String(n).padStart(2, '0');
  const when = new Date(next.start).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
  return (
    <div className={`l-live${on ? ' on' : ''}${compact ? ' compact' : ''}`} onClick={compact ? (x) => x.stopPropagation() : undefined}>
      <span className="l-live-h">{on ? <><i className="dot" />{now < next.start ? 'Room is open · class starts in' : 'Class is live now'}</> : 'Next live class in'}</span>
      {now < next.start && <span className="l-live-t num" aria-live="off">{dd > 0 && <><b>{dd}</b><small>d</small></>}<b>{p2(hh)}</b><small>h</small><b>{p2(mm)}</b><small>m</small><b>{p2(ss)}</b><small>s</small></span>}
      <span className="l-live-w">{on && now >= next.start ? `Ends ${new Date(next.end).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}` : when}</span>
      <Link className={`btn primary${compact ? ' sm' : ''}`} to={to}><Icon name="video" small />Join live class</Link>
    </div>
  );
}

