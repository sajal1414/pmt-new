import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from './Icon.jsx';
import { STATUS_TONE } from './BatchList.jsx';
import { Dialog } from './ui.jsx';
import { clock, dateRange, localZone, timesIn } from '../lib/timezones.js';
import { categoryOf } from '../lib/constants.js';

/** Copies a batch's Atlas meeting link, and says so on the button for a moment. */
function CopyLink({ url }) {
  const [done, setDone] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(url); setDone(true); setTimeout(() => setDone(false), 2000); } catch { window.prompt('Copy the Atlas meeting link:', url); } };
  return <button type="button" className="btn" onClick={copy} title={url}><Icon name={done ? 'check' : 'link'} small />{done ? 'Copied' : 'Copy meeting link'}</button>;
}

/* The Training Calendar (Schedule page, Calendar view): a month, week or day of batches, each a card in the colour of
   how it's delivered, with the next trainings, the month's batches by delivery and the next training beside it. */

const DAY = 864e5;
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const at = (d) => Date.parse(d + 'T00:00:00Z');
const addDays = (d, n) => iso(at(d) + n * DAY);
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const PER_DAY = 2; // cards in a month cell before "+ more"

// delivery → colour and the name in the key
export const MODE_STYLE = {
  Virtual: { c: '#2563EB', label: 'Virtual' },
  Hybrid: { c: '#8B5CF6', label: 'Hybrid' },
  'In person': { c: '#F59E0B', label: 'Classroom' }
};
// course category → colour (the categories of course codes: HAZ-DA, HAZ-SU, …)
export const CATEGORY_STYLE = {
  'Data & AI': { c: '#2563EB', label: 'Data & AI' },
  Sustainability: { c: '#16A34A', label: 'Sustainability' },
  Security: { c: '#E11D48', label: 'Security' },
  Automation: { c: '#F59E0B', label: 'Automation' },
  'IT Infrastructure': { c: '#8B5CF6', label: 'IT Infrastructure' },
  Other: { c: '#0D9488', label: 'Other' }
};
const CANCELLED = { c: '#9CA3AF', label: 'Cancelled' };
const modeStyle = (b) => MODE_STYLE[b.mode] || { c: '#10B981', label: b.mode || 'Other' };
const catStyle = (b) => CATEGORY_STYLE[categoryOf(b.course.platform)];
/** A batch's colour: grey when cancelled, else by its category or how it's delivered (the calendar's "Colour by"). */
const styleWith = (by) => (b) => (b.status === 'Cancelled' ? CANCELLED : by === 'mode' ? modeStyle(b) : catStyle(b));
const readColour = () => { try { return localStorage.getItem('atlas-cal-colour') === 'mode' ? 'mode' : 'category'; } catch { return 'category'; } };

/** Class days in a batch: weekdays only, unless it's a weekend batch. */
export function classDays(b) {
  if (!b.startDate || !b.endDate) return 0;
  const weekend = /sat|sun|weekend|daily|every/i.test(b.days || '');
  let n = 0;
  for (let t = at(b.startDate); t <= at(b.endDate) && n < 400; t += DAY) { const w = new Date(t).getUTCDay(); if (weekend || (w > 0 && w < 6)) n++; }
  return n || 1;
}
const daysLabel = (b) => { const n = classDays(b); return `${n} Day${n === 1 ? '' : 's'}`; };
const monthLabel = (m, long) => new Date(at(m + '-15')).toLocaleDateString('en-GB', { timeZone: 'UTC', month: long ? 'long' : 'short', year: 'numeric' });

/** The weeks of a month: Sunday on or before the 1st to the Saturday on or after the last day. */
function weeksOf(month) {
  const first = at(month + '-01'), dow = new Date(first).getUTCDay();
  const next = new Date(first); next.setUTCMonth(next.getUTCMonth() + 1);
  const last = next.getTime() - DAY, lastDow = new Date(last).getUTCDay();
  const out = [];
  for (let t = first - dow * DAY; t <= last + (6 - lastDow) * DAY; t += 7 * DAY) out.push(Array.from({ length: 7 }, (_, i) => iso(t + i * DAY)));
  return out;
}
const weekOf = (d) => { const s = addDays(d, -new Date(at(d)).getUTCDay()); return Array.from({ length: 7 }, (_, i) => addDays(s, i)); };
const runsOn = (b, d) => b.startDate <= d && b.endDate >= d;
const byTime = (a, b) => (a.startDate + (a.startTime || '')).localeCompare(b.startDate + (b.startTime || ''));

function Card({ b, st, onOpen, compact, showTime, cont }) {
  const s = st(b);
  return (
    <button type="button" className={`tcal-ev${compact ? ' sm' : ''}${b.status === 'Cancelled' ? ' off' : ''}${cont ? ' cont' : ''}`} style={{ '--c': s.c }} onClick={() => onOpen(b)}
      title={`${b.course.code} · ${b.course.name}\n${dateRange(b)} · ${clock(b.startTime)}–${clock(b.endTime)} ${timesIn(b, b.timeZone).abbr}\n${s.label}${b.instructor ? ` · ${b.instructor}` : ''} · ${b.status}`}>
      <b><i /><span>{b.course.code || 'No code'}</span></b>
      <span className="nm">{b.course.name}</span>
      <span className="du"><Icon name="clock" small />{showTime ? `${clock(b.startTime)} ${timesIn(b, b.timeZone).abbr}` : cont ? 'Continues' : daysLabel(b)}</span>
    </button>
  );
}

/** A small donut: the month's batches by delivery. */
function Donut({ parts, total }) {
  const r = 52, C = 2 * Math.PI * r;
  let off = 0;
  return (
    <svg viewBox="0 0 140 140" className="tcal-donut" aria-hidden="true">
      <circle cx="70" cy="70" r={r} fill="none" stroke="var(--line)" strokeWidth="18" />
      {total > 0 && parts.map((p) => {
        const len = (p.n / total) * C, el = <circle key={p.label} cx="70" cy="70" r={r} fill="none" stroke={p.c} strokeWidth="18" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-off} transform="rotate(-90 70 70)" />;
        off += len;
        return p.n ? el : null;
      })}
      <text x="70" y="70" textAnchor="middle" className="n">{total}</text>
      <text x="70" y="90" textAnchor="middle" className="u">Batches</text>
    </svg>
  );
}

/**
 * batches: the batches to show (already filtered), each with its course · phase(b): past | now | upcoming
 * filters: the filter panel's content · filterCount: how many filters are on · onNew(date): schedule a batch
 */
export default function TrainingCalendar({ batches, phase, courseUrl, onEdit, onDuplicate, onMail, onDelete, onNew, onViewAll, filters, filterCount = 0, extra }) {
  const today = iso(Date.now());
  // this month, or the month of the next batch when this one has none
  const [cursor, setCursor] = useState(() => {
    if (batches.some((b) => runsOn(b, today) || b.startDate.slice(0, 7) === today.slice(0, 7))) return today;
    return batches.filter((b) => b.startDate >= today).sort(byTime)[0]?.startDate || today;
  });
  const [mode, setMode] = useState('month'); // month · week · day
  const [colourBy, setColourByState] = useState(readColour);
  const setColourBy = (v) => { setColourByState(v); try { localStorage.setItem('atlas-cal-colour', v); } catch { /* storage blocked */ } };
  const styleOf = styleWith(colourBy);
  const KEY = colourBy === 'mode' ? MODE_STYLE : CATEGORY_STYLE;
  const [open, setOpen] = useState(null); // a batch, or { day, list }
  const [picker, setPicker] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const month = cursor.slice(0, 7);
  const pop = useRef(null);
  useEffect(() => {
    if (!picker && !showFilters) return;
    const off = (e) => { if (pop.current && !pop.current.contains(e.target)) { setPicker(false); setShowFilters(false); } };
    document.addEventListener('mousedown', off);
    return () => document.removeEventListener('mousedown', off);
  }, [picker, showFilters]);

  const move = (n) => {
    if (mode === 'day') return setCursor(addDays(cursor, n));
    if (mode === 'week') return setCursor(addDays(cursor, 7 * n));
    const d = new Date(at(month + '-01')); d.setUTCMonth(d.getUTCMonth() + n); setCursor(iso(d.getTime()));
  };
  const title = mode === 'day' ? new Date(at(cursor)).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
    : mode === 'week' ? (() => { const w = weekOf(cursor); return `${new Date(at(w[0])).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' })} – ${new Date(at(w[6])).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' })}`; })()
    : monthLabel(month);
  const weeks = useMemo(() => weeksOf(month), [month]);
  const startsOn = useMemo(() => { const m = new Map(); for (const b of [...batches].sort(byTime)) m.set(b.startDate, [...(m.get(b.startDate) || []), b]); return m; }, [batches]);

  // beside the calendar
  const upcoming = useMemo(() => batches.filter((b) => b.startDate >= today && b.status !== 'Cancelled').sort(byTime), [batches, today]);
  const inMonth = batches.filter((b) => b.startDate.slice(0, 7) === month);
  const live = inMonth.filter((b) => b.status !== 'Cancelled');
  const parts = [...Object.values(KEY).map((st) => ({ label: st.label, c: st.c, n: live.filter((b) => styleOf(b).label === st.label).length })),
    ...(colourBy === 'mode' ? [{ label: 'Other', c: '#10B981', n: live.filter((b) => !MODE_STYLE[b.mode]).length }] : []),
    { label: 'Cancelled', c: CANCELLED.c, n: inMonth.length - live.length }].filter((p) => p.n > 0);
  const next = upcoming[0];

  // the batch dialog
  const b = open && !open.day ? open : null;
  const here = localZone();
  const own = b && timesIn(b, b.timeZone), mine = b && here !== b.timeZone ? timesIn(b, here) : null;
  const close = () => setOpen(null);
  const act = (fn) => () => { const x = b; close(); fn(x); };
  const goDay = (d) => { setCursor(d); setMode('day'); };

  return (
    <div className="tcal">
      <section className="tcal-main card">
        <div className="tcal-bar" ref={pop}>
          <div className="tcal-nav">
            <button type="button" className="tcal-sq" onClick={() => move(-1)} aria-label="Previous"><Icon name="left" small /></button>
            <button type="button" className="tcal-sq" onClick={() => move(1)} aria-label="Next"><Icon name="right" small /></button>
          </div>
          <div className="tcal-title">
            <button type="button" className="tcal-month" onClick={() => { setPicker((v) => !v); setShowFilters(false); }} aria-expanded={picker}>{title}<Icon name="down" small /></button>
            {picker && (
              <div className="tcal-pop tcal-picker" role="dialog" aria-label="Choose a month">
                <div className="tcal-py">
                  <button type="button" className="tcal-sq" onClick={() => setCursor(`${+month.slice(0, 4) - 1}${month.slice(4)}-01`)} aria-label="Previous year"><Icon name="left" small /></button>
                  <b>{month.slice(0, 4)}</b>
                  <button type="button" className="tcal-sq" onClick={() => setCursor(`${+month.slice(0, 4) + 1}${month.slice(4)}-01`)} aria-label="Next year"><Icon name="right" small /></button>
                </div>
                <div className="tcal-pm">{MONTHS.map((m, i) => {
                  const k = `${month.slice(0, 4)}-${String(i + 1).padStart(2, '0')}`, n = batches.filter((x) => x.startDate.slice(0, 7) === k).length;
                  return <button key={m} type="button" className={k === month ? 'on' : ''} onClick={() => { setCursor(k + '-01'); setMode('month'); setPicker(false); }}>{m}{n > 0 && <small>{n}</small>}</button>;
                })}</div>
                <button type="button" className="linkbtn" onClick={() => { setCursor(today); setPicker(false); }}>Go to today</button>
              </div>
            )}
          </div>
          <button type="button" className="btn sm tcal-today" onClick={() => setCursor(today)}>Today</button>
          <span className="grow" />
          <div className="tcal-seg" role="group" aria-label="Calendar view">
            {[['month', 'Month'], ['week', 'Week'], ['day', 'Day']].map(([k, l]) => <button key={k} type="button" className={mode === k ? 'on' : ''} aria-pressed={mode === k} onClick={() => setMode(k)}>{l}</button>)}
          </div>
          {extra}
          {filters && <button type="button" className={`btn tcal-filter${filterCount ? ' on' : ''}`} onClick={() => { setShowFilters((v) => !v); setPicker(false); }} aria-expanded={showFilters}><Icon name="filter" small />Filter{filterCount > 0 && <span className="tcal-fc">{filterCount}</span>}</button>}
          {showFilters && <div className="tcal-pop tcal-filters" role="dialog" aria-label="Filters">{filters}</div>}
        </div>

        {mode === 'month' && (
          <div className="tcal-grid" role="grid" aria-label={`Trainings in ${monthLabel(month, true)}`}>
            <div className="tcal-head" role="row">{WEEKDAYS.map((d, i) => <span key={d} role="columnheader" className={i === 0 ? 'sun' : ''}>{d}</span>)}</div>
            {weeks.map((week) => (
              <div key={week[0]} className="tcal-week" role="row">
                {week.map((d, i) => {
                  const starts = startsOn.get(d) || [], going = batches.filter((x) => x.startDate < d && x.endDate >= d);
                  return (
                    <div key={d} role="gridcell" className={`tcal-day${d.slice(0, 7) !== month ? ' out' : ''}${d === today ? ' today' : ''}${i === 0 ? ' sun' : ''}`}>
                      <div className="tcal-dh">
                        <button type="button" className="tcal-n" onClick={() => goDay(d)} title="Open this day">{+d.slice(8)}</button>
                        {onNew && <button type="button" className="tcal-add" onClick={() => onNew(d)} title="Schedule a training on this day" aria-label={`Schedule a training on ${d}`}><Icon name="plus" small /></button>}
                      </div>
                      {starts.slice(0, PER_DAY).map((x) => <Card key={x.id} b={x} st={styleOf} onOpen={setOpen} />)}
                      {starts.length > PER_DAY && <button type="button" className="tcal-more" onClick={() => setOpen({ day: d, list: [...starts, ...going] })}>+{starts.length - PER_DAY} more</button>}
                      {going.length > 0 && <button type="button" className="tcal-going" onClick={() => goDay(d)} title={`Still running: ${going.map((x) => x.course.code).join(', ')}`}><span>{going.slice(0, 3).map((x) => <i key={x.id} style={{ background: styleOf(x).c }} />)}</span>{going.length} running</button>}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        )}

        {mode === 'week' && (
          <div className="tcal-weekv">{weekOf(cursor).map((d, i) => {
            const list = batches.filter((x) => runsOn(x, d)).sort((a, b) => Number(b.startDate === d) - Number(a.startDate === d) || byTime(a, b)); // starting that day first
            return (
              <div key={d} className={`tcal-wcol${d === today ? ' today' : ''}`}>
                <button type="button" className={`tcal-wh${i === 0 ? ' sun' : ''}`} onClick={() => goDay(d)}><span>{WEEKDAYS[i]}</span><b>{+d.slice(8)}</b></button>
                <div className="tcal-wl">{list.length ? list.map((x) => <Card key={x.id} b={x} st={styleOf} onOpen={setOpen} showTime={x.startDate === d} cont={x.startDate !== d} compact />) : <span className="note">—</span>}</div>
              </div>
            );
          })}</div>
        )}

        {mode === 'day' && (() => {
          const list = batches.filter((x) => runsOn(x, cursor)).sort(byTime);
          return list.length ? (
            <ul className="tcal-dayv">{list.map((x) => {
              const s = styleOf(x), t = timesIn(x, x.timeZone), dayN = classDays({ ...x, endDate: cursor });
              return (
                <li key={x.id} style={{ '--c': s.c }}>
                  <div className="tcal-dt"><b>{clock(x.startTime)}</b><span>{clock(x.endTime)} {t.abbr}</span></div>
                  <button type="button" className="tcal-db" onClick={() => setOpen(x)}>
                    <span className="tcal-dc"><i />{x.course.code}<em>{s.label}</em>{x.status !== 'Open' && <span className={`pill ${STATUS_TONE[x.status] || 'gone'}`}>{x.status}</span>}</span>
                    <b>{x.course.name}</b>
                    <span className="note">Day {dayN} of {classDays(x)} · {dateRange(x)}{x.instructor ? ` · ${x.instructor}` : ''} · {(x.learners || []).length} learner{(x.learners || []).length === 1 ? '' : 's'}</span>
                  </button>
                  {x.status !== 'Cancelled' && x.mode !== 'In person' && <Link className="btn sm primary" to={`/classroom/${x.course.id}/${x.id}`}><Icon name="video" small />Start class</Link>}
                </li>
              );
            })}</ul>
          ) : <div className="empty"><Icon name="cal" /><b>No trainings on this day</b>{onNew && <button className="btn sm" onClick={() => onNew(cursor)}><Icon name="plus" small />Schedule one</button>}</div>;
        })()}

        <div className="tcal-foot">
          <div className="tcal-key"><b>{colourBy === 'mode' ? 'Training Mode:' : 'Category:'}</b>{Object.values(KEY).map((st) => <span key={st.label}><i style={{ background: st.c }} />{st.label}</span>)}<span><i style={{ background: CANCELLED.c }} />Cancelled</span></div>
          <div className="tcal-cby" role="group" aria-label="Colour by"><span>Colour by</span>
            <button type="button" className={colourBy === 'category' ? 'on' : ''} aria-pressed={colourBy === 'category'} onClick={() => setColourBy('category')}>Category</button>
            <button type="button" className={colourBy === 'mode' ? 'on' : ''} aria-pressed={colourBy === 'mode'} onClick={() => setColourBy('mode')}>Training mode</button>
          </div>
        </div>
      </section>

      <aside className="tcal-side">
        <section className="card tcal-up">
          <div className="tcal-sh"><h2><Icon name="cal" small />Upcoming Trainings</h2>{onViewAll && <button type="button" className="linkbtn" onClick={onViewAll}>View All</button>}</div>
          {upcoming.length ? <ul>{upcoming.slice(0, 5).map((x) => {
            const s = styleOf(x), d = new Date(at(x.startDate));
            return (
              <li key={x.id}><button type="button" onClick={() => setOpen(x)} style={{ '--c': s.c }}>
                <span className="tcal-chip"><small>{MONTHS[d.getUTCMonth()]}</small><b>{String(d.getUTCDate()).padStart(2, '0')}</b></span>
                <span className="tx"><b>{x.course.code}</b><span className="nm">{x.course.name}</span><span className="mt"><Icon name="clock" small />{daysLabel(x)}<i />{s.label}</span></span>
                <Icon name="arrow" small />
              </button></li>
            );
          })}</ul> : <p className="note">No upcoming trainings.</p>}
        </section>

        <section className="card tcal-stat">
          <h2>Batches by {colourBy === 'mode' ? 'Training Mode' : 'Category'} <small>{monthLabel(month)}</small></h2>
          <div className="tcal-sw">
            <Donut parts={parts} total={inMonth.length} />
            <ul>{parts.map((p) => <li key={p.label}><i style={{ background: p.c }} /><span>{p.label} ({p.n})</span><b>{inMonth.length ? Math.round((p.n / inMonth.length) * 100) : 0}%</b></li>)}</ul>
          </div>
        </section>

        {next && (
          <button type="button" className="card tcal-next" onClick={() => { setCursor(next.startDate); setMode('month'); setOpen(next); }}>
            <span className="tcal-ni"><Icon name="cal" /></span>
            <span className="tx"><span>Next Training</span><b>{new Date(at(next.startDate)).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: '2-digit', year: 'numeric' })}</b><small>{next.course.code} · {next.course.name}</small></span>
            <Icon name="arrow" />
          </button>
        )}
      </aside>

      {/* one batch */}
      <Dialog open={!!b} onClose={close} title={b ? b.course.code : ''} subtitle={b?.course.name}
        footer={b && <>
          {onDelete && <button className="btn ad-no" onClick={act(onDelete)}><Icon name="trash" small />Delete</button>}
          <span className="grow" />
          {b.learners?.length > 0 && onMail && <button className="btn" onClick={act(onMail)}><Icon name="send" small />Email learners</button>}
          {onDuplicate && <button className="btn" onClick={act(onDuplicate)}><Icon name="copy" small />Duplicate</button>}
          {b.status !== 'Cancelled' && b.mode !== 'In person' && <Link className="btn" to={`/classroom/${b.course.id}/${b.id}`}><Icon name="video" small />Start class</Link>}
          {b.status !== 'Cancelled' && b.mode !== 'In person' && <CopyLink url={`${window.location.origin}/classroom/${b.course.id}/${b.id}`} />}
          {onEdit && <button className="btn primary" onClick={act(onEdit)}><Icon name="edit" small />Edit</button>}
        </>}>
        {b && (
          <dl className="tcal-dl">
            <dt>Dates</dt><dd><b>{dateRange(b)}</b><span className="note"> · {daysLabel(b)}{b.days ? ` · ${b.days}` : ''}</span></dd>
            <dt>Time</dt><dd>{clock(b.startTime)} – {clock(b.endTime)} <b>{own.abbr}</b>{mine && <span className="note"> · {mine.times} {mine.abbr} your time</span>}</dd>
            <dt>Delivery</dt><dd><span className="tcal-mode" style={{ '--c': styleOf(b).c }}><i />{b.mode}</span>{b.location ? ` · ${b.location}` : ''}</dd>
            <dt>Instructor</dt><dd>{b.instructor || <span className="note">Not set</span>}</dd>
            <dt>Status</dt><dd><span className={`pill ${STATUS_TONE[b.status] || 'gone'}`}>{b.status}</span>{phase(b) === 'now' && <span className="pill ok" style={{ marginLeft: 6 }}>Running now</span>}</dd>
            <dt>Learners</dt><dd>{(b.learners || []).length}{b.seats !== '' && b.seats != null ? ` of ${b.seats} seats` : ''}</dd>
            {b.course.customFor && <><dt>Client</dt><dd>{b.course.customFor}</dd></>}
            <dt>Course</dt><dd><Link to={courseUrl(b.course.id)} state={{ tab: 'syllabus' }} onClick={close}>Open the course<Icon name="right" small /></Link></dd>
          </dl>
        )}
      </Dialog>

      {/* a busy day */}
      <Dialog open={!!open?.day} onClose={close} title={open?.day ? new Date(at(open.day)).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }) : ''}
        subtitle={open?.list ? `${open.list.length} trainings` : ''} footer={<><button className="btn" onClick={() => { const d = open.day; close(); goDay(d); }}>Open day view</button><button className="btn" onClick={close}>Close</button></>}>
        <div className="tcal-daylist">{(open?.list || []).map((x) => <Card key={x.id} b={x} st={styleOf} onOpen={setOpen} cont={x.startDate !== open.day} />)}</div>
      </Dialog>
    </div>
  );
}
