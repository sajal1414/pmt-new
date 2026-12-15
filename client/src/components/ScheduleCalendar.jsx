import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from './Icon.jsx';
import { STATUS_TONE } from './BatchList.jsx';
import { Dialog } from './ui.jsx';
import { clock, dateRange, localZone, timesIn } from '../lib/timezones.js';

/* Month calendar of batches: Monday-first weeks, each batch a bar from its first to its last day. */
const DAY = 864e5;
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const at = (d) => Date.parse(d + 'T00:00:00Z');
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const LANES = 4; // bars shown per week before "+ more"
// one colour per course, so a course's batches look alike
const HUES = ['#8E1B1E', '#2563EB', '#0F9488', '#C2410C', '#7C3AED', '#B45309', '#BE185D', '#15803D', '#0E7490', '#4F46E5'];
const hueOf = (id) => HUES[[...String(id)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % HUES.length];

/** The weeks shown for a month: Monday on or before the 1st, to the Sunday on or after the last day. */
function weeksOf(month) {
  const first = at(month + '-01'), dow = (new Date(first).getUTCDay() + 6) % 7;
  const next = new Date(first); next.setUTCMonth(next.getUTCMonth() + 1);
  const last = next.getTime() - DAY, lastDow = (new Date(last).getUTCDay() + 6) % 7;
  const out = [];
  for (let t = first - dow * DAY; t <= last + (6 - lastDow) * DAY; t += 7 * DAY) out.push(Array.from({ length: 7 }, (_, i) => iso(t + i * DAY)));
  return out;
}

/** A week's bars: each batch that touches the week, clipped to it, placed in the first free lane. */
function lanesOf(week, batches) {
  const ws = week[0], we = week[6];
  const segs = batches.filter((b) => b.startDate <= we && b.endDate >= ws).map((b) => {
    const s = b.startDate < ws ? ws : b.startDate, e = b.endDate > we ? we : b.endDate;
    return { b, from: week.indexOf(s), to: week.indexOf(e), head: s === b.startDate, tail: e === b.endDate };
  }).sort((x, y) => x.from - y.from || (y.to - y.from) - (x.to - x.from) || (x.b.startTime || '').localeCompare(y.b.startTime || ''));
  const ends = [], shown = [], hidden = Array(7).fill(0);
  for (const sg of segs) {
    let lane = ends.findIndex((end) => end < sg.from);
    if (lane < 0) { lane = ends.length; ends.push(-1); }
    ends[lane] = sg.to;
    if (lane < LANES) shown.push({ ...sg, lane }); else for (let i = sg.from; i <= sg.to; i++) hidden[i]++;
  }
  return { shown, hidden, lanes: Math.min(LANES, ends.length) };
}

export default function ScheduleCalendar({ batches, phase, courseUrl, onEdit, onDuplicate, onMail, onDelete }) {
  const today = iso(Date.now());
  // start on this month, or on the month of the next batch when this month has none
  const [month, setMonth] = useState(() => {
    const m = today.slice(0, 7);
    if (batches.some((b) => b.startDate.slice(0, 7) <= m && b.endDate.slice(0, 7) >= m)) return m;
    return batches.filter((b) => b.startDate >= today).sort((a, b) => a.startDate.localeCompare(b.startDate))[0]?.startDate.slice(0, 7) || m;
  });
  const [open, setOpen] = useState(null); // a batch, or { day, list } for "+ more"
  const weeks = useMemo(() => weeksOf(month), [month]);
  const move = (n) => { const d = new Date(at(month + '-01')); d.setUTCMonth(d.getUTCMonth() + n); setMonth(iso(d.getTime()).slice(0, 7)); };
  const label = new Date(at(month + '-15')).toLocaleDateString('en-GB', { timeZone: 'UTC', month: 'long', year: 'numeric' });
  const inMonth = batches.filter((b) => b.startDate.slice(0, 7) <= month && b.endDate.slice(0, 7) >= month);
  const here = localZone();
  const b = open && !open.day ? open : null;
  const own = b && timesIn(b, b.timeZone), mine = b && here !== b.timeZone ? timesIn(b, here) : null;
  const close = () => setOpen(null);
  const act = (fn) => () => { const x = b; close(); fn(x); };

  return (
    <div className="scal">
      <div className="scal-bar">
        <div className="scal-nav">
          <button type="button" className="btn sm icon" onClick={() => move(-1)} aria-label="Previous month"><Icon name="left" small /></button>
          <button type="button" className="btn sm" onClick={() => setMonth(today.slice(0, 7))}>Today</button>
          <button type="button" className="btn sm icon" onClick={() => move(1)} aria-label="Next month"><Icon name="right" small /></button>
        </div>
        <h2>{label}</h2>
        <span className="note">{inMonth.length ? `${inMonth.length} batch${inMonth.length === 1 ? '' : 'es'} this month` : 'No batches this month'}</span>
      </div>
      <div className="scal-grid" role="grid" aria-label={`Batches in ${label}`}>
        <div className="scal-head" role="row">{WEEKDAYS.map((d, i) => <span key={d} role="columnheader" className={i > 4 ? 'we' : ''}>{d}</span>)}</div>
        {weeks.map((week) => {
          const { shown, hidden, lanes } = lanesOf(week, batches);
          return (
            <div key={week[0]} className="scal-week" role="row" style={{ '--lanes': lanes }}>
              {week.map((d, i) => (
                <div key={d} role="gridcell" className={`scal-day${d.slice(0, 7) !== month ? ' out' : ''}${d === today ? ' today' : ''}${i > 4 ? ' we' : ''}`} style={{ gridColumn: i + 1 }}>
                  <span className="scal-n">{+d.slice(8)}</span>
                  {hidden[i] > 0 && <button type="button" className="scal-more" onClick={() => setOpen({ day: d, list: batches.filter((x) => x.startDate <= d && x.endDate >= d) })}>+{hidden[i]} more</button>}
                </div>
              ))}
              {shown.map(({ b: x, from, to, lane, head, tail }) => (
                <button key={x.id + from} type="button" className={`scal-bar-b${head ? ' head' : ''}${tail ? ' tail' : ''}${x.status === 'Cancelled' ? ' off' : ''}${phase(x) === 'past' ? ' past' : ''}`}
                  style={{ gridColumn: `${from + 1} / ${to + 2}`, gridRow: lane + 2, '--c': hueOf(x.course.id) }}
                  title={`${x.course.code} · ${x.course.name}\n${dateRange(x)} · ${clock(x.startTime)}–${clock(x.endTime)} ${timesIn(x, x.timeZone).abbr}${x.instructor ? `\n${x.instructor}` : ''}\n${x.status}`}
                  onClick={() => setOpen(x)}>
                  <b>{x.course.code}</b><span>{head ? `${clock(x.startTime)} ${timesIn(x, x.timeZone).abbr}` : 'continues'}</span><span className="nm">{x.course.name}</span>
                </button>
              ))}
            </div>
          );
        })}
      </div>
      <p className="note scal-key"><Icon name="cal" small />Each bar is a batch, from its first to its last class day, in the colour of its course. Times are in each batch’s own time zone; click a bar for the details.</p>

      {/* one batch */}
      <Dialog open={!!b} onClose={close} title={b ? b.course.code : ''} subtitle={b?.course.name}
        footer={b && <>
          <button className="btn ad-no" onClick={act(onDelete)}><Icon name="trash" small />Delete</button>
          <span className="grow" />
          {b.learners?.length > 0 && <button className="btn" onClick={act(onMail)}><Icon name="send" small />Email learners</button>}
          <button className="btn" onClick={act(onDuplicate)}><Icon name="copy" small />Duplicate</button>
          <button className="btn primary" onClick={act(onEdit)}><Icon name="edit" small />Edit</button>
        </>}>
        {b && (
          <dl className="scal-dl">
            <dt>Dates</dt><dd><b>{dateRange(b)}</b>{b.days ? <span className="note"> · {b.days}</span> : null}</dd>
            <dt>Time</dt><dd>{clock(b.startTime)} – {clock(b.endTime)} <b>{own.abbr}</b>{mine && <span className="note"> · {mine.times} {mine.abbr} your time</span>}</dd>
            <dt>Delivery</dt><dd>{b.mode}{b.location ? ` · ${b.location}` : ''}</dd>
            <dt>Instructor</dt><dd>{b.instructor || <span className="note">Not set</span>}</dd>
            <dt>Status</dt><dd><span className={`pill ${STATUS_TONE[b.status] || 'gone'}`}>{b.status}</span>{phase(b) === 'now' && <span className="pill ok" style={{ marginLeft: 6 }}>Running now</span>}</dd>
            <dt>Learners</dt><dd>{(b.learners || []).length}{b.seats !== '' && b.seats != null ? ` of ${b.seats} seats` : ''}</dd>
            {b.course.customFor && <><dt>Client</dt><dd>{b.course.customFor}</dd></>}
            <dt>Course</dt><dd><Link to={courseUrl(b.course.id)} state={{ tab: 'syllabus' }} onClick={close}>Open the course<Icon name="right" small /></Link></dd>
          </dl>
        )}
      </Dialog>

      {/* every batch on a busy day */}
      <Dialog open={!!open?.day} onClose={close} title={open?.day ? new Date(at(open.day)).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }) : ''}
        subtitle={open?.list ? `${open.list.length} batches` : ''} footer={<button className="btn" onClick={close}>Close</button>}>
        <ul className="scal-daylist">
          {(open?.list || []).map((x) => (
            <li key={x.id}><button type="button" onClick={() => setOpen(x)} style={{ '--c': hueOf(x.course.id) }}>
              <i /><b>{x.course.code}</b><span>{x.course.name}</span><span className="note">{clock(x.startTime)} {timesIn(x, x.timeZone).abbr}</span>
            </button></li>
          ))}
        </ul>
      </Dialog>
    </div>
  );
}
