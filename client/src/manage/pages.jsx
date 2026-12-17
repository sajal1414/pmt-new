// The manager's pages: the team dashboard, the learner list, one learner (where they are in each course), the team's
// live classes, and enrolling learners on a course or batch.
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { Field } from '../components/ui.jsx';
import { useToast } from '../lib/store.jsx';
import { api } from '../api.js';
import { Avatar, ErrorNote } from '../teach/lib.jsx';

const DAY = 864e5;
const today = () => new Date().toISOString().slice(0, 10);
const fmt = (s) => (s ? new Date(s + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const short = (s) => (s ? new Date(s + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }) : '');
/** "Today", "Yesterday", "5 days ago", or the date once it's over a month. */
const since = (s) => {
  if (!s) return 'Never';
  const n = Math.round((new Date(today()) - new Date(s)) / DAY);
  return n <= 0 ? 'Today' : n === 1 ? 'Yesterday' : n < 31 ? `${n} days ago` : fmt(s);
};
const idle = (s) => !s || (new Date(today()) - new Date(s)) / DAY >= 14;
const TONE = { Completed: 'ok', 'In progress': 'acc', 'Not started': 'gone', Overdue: 'red' };
const Status = ({ s }) => <span className={`pill ${TONE[s] || 'gone'}`}>{s}</span>;
const Bar = ({ v }) => <span className="mg-bar" title={`${v}%`}><i><s style={{ width: `${v}%` }} /></i><b>{v}%</b></span>;

function useTeam() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = () => api.get('/api/manage/team').then(setData).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);
  return { data, error, reload: load };
}
const Kpi = ({ icon, tone, label, value, sub }) => (
  <div className="t-kpi"><span className={`t-kic ${tone}`}><Icon name={icon} /></span><span className="t-kb"><span className="t-kl">{label}</span><span className="t-kv">{value}</span>{sub && <span className="note">{sub}</span>}</span></div>
);
/** Where a learner is: the course they're most into, and the lesson they're on. */
const NowOn = ({ f }) => (f ? (
  <span className="mg-now"><b><span className="mg-code">{f.code}</span>{f.course}</b>
    <span className="note">{f.current ? `Lesson ${f.current.number} of ${f.lessons.total}: ${f.current.title}` : f.lessons.total ? 'All lessons done' : `${f.progress}% done`}</span></span>
) : <span className="note">No course in progress</span>);

/* ---------- the team dashboard ---------- */
export function TeamDashboard() {
  const { data, error } = useTeam();
  if (error) return <ErrorNote error={error} />;
  if (!data) return <p className="note">Loading your team…</p>;
  const { stats: s, learners, classes } = data;
  const needs = learners.filter((l) => l.overdue || (l.courses && idle(l.lastActive) && l.completed < l.courses));
  return (
    <div className="mg">
      <section className="l-hero mg-hero">
        <div><h2>Hello, {data.manager.name.split(' ')[0]}</h2><p>{s.learners ? `${s.learners} learner${s.learners > 1 ? 's' : ''} on your team · ${s.activeThisWeek} active this week` : 'No learners on your team yet. Your admin adds them.'}</p></div>
        <div className="mg-acts"><a className="btn" href="/api/manage/export.csv"><Icon name="download" small />Export CSV</a><Link className="btn primary" to="/manage/enrol"><Icon name="plus" small />Enrol learners</Link></div>
      </section>
      <section className="ad-kpis t-kpirow n6 mg-kpis" aria-label="Team figures">
        <Kpi icon="people" tone="t-acc" label="Learners" value={s.learners} sub={`${s.enrolments} course enrolments`} />
        <Kpi icon="check" tone="t-ok" label="Courses completed" value={s.completed} />
        <Kpi icon="clock" tone="t-vi" label="In progress" value={s.inProgress} />
        <Kpi icon="warn" tone="t-red" label="Overdue" value={s.overdue} />
        <Kpi icon="award" tone="t-warn" label="Certificates" value={s.certificates} />
        <Kpi icon="chart" tone="t-acc" label="Average progress" value={`${s.progress}%`} />
      </section>
      <div className="mg-two">
        <section className="card">
          <div className="mg-head"><h2>Needs attention</h2><Link to="/manage/learners" className="note">All learners →</Link></div>
          {needs.length ? needs.slice(0, 6).map((l) => (
            <Link key={l.id} to={`/manage/learners/${l.id}`} className="mg-row">
              <Avatar name={l.name} size={34} />
              <span className="mg-who"><b>{l.name}</b><span className="note">{l.overdue ? `${l.overdue} course${l.overdue > 1 ? 's' : ''} overdue` : `Not active for ${l.lastActive ? since(l.lastActive).replace(' ago', '') : 'a while'}`}</span></span>
              <Bar v={l.progress} />
            </Link>
          )) : <p className="note">Everyone is on track.</p>}
        </section>
        <section className="card">
          <div className="mg-head"><h2>Upcoming live classes</h2><Link to="/manage/classes" className="note">All classes →</Link></div>
          {classes.length ? classes.slice(0, 6).map((c) => (
            <div key={c.id} className="mg-row">
              <span className="mg-date"><b>{new Date(c.batch.next + 'T00:00:00').getDate()}</b><span>{new Date(c.batch.next + 'T00:00:00').toLocaleDateString(undefined, { month: 'short' })}</span></span>
              <span className="mg-who"><b>{c.learner}</b><span className="note"><span className="mg-code">{c.code}</span>{c.course}{c.batch.times ? ` · ${c.batch.times}` : ''}</span></span>
            </div>
          )) : <p className="note">None of your learners has a class coming up.</p>}
        </section>
      </div>
      <LearnerTable learners={learners} compact />
    </div>
  );
}

/* ---------- every learner ---------- */
const FILTERS = [['all', 'All'], ['progress', 'In progress'], ['overdue', 'Overdue'], ['idle', 'Inactive 14+ days'], ['done', 'Completed a course'], ['none', 'No courses']];
function LearnerTable({ learners, compact }) {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [f, setF] = useState('all');
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return learners.filter((l) => (!s || `${l.name} ${l.email} ${l.focus?.course || ''} ${l.focus?.code || ''}`.toLowerCase().includes(s))
      && (f === 'all' || (f === 'progress' && l.inProgress) || (f === 'overdue' && l.overdue) || (f === 'idle' && idle(l.lastActive)) || (f === 'done' && l.completed) || (f === 'none' && !l.courses)));
  }, [learners, q, f]);
  return (
    <section className="card mg-table">
      <div className="mg-head">
        <h2>{compact ? 'Your team' : `${learners.length} learner${learners.length === 1 ? '' : 's'}`}</h2>
        <label className="field mg-search"><Icon name="search" small /><span className="sr">Search learners</span><input type="search" placeholder="Search name, email or course…" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      </div>
      <div className="mg-chips" role="group" aria-label="Show">{FILTERS.map(([k, l]) => <button key={k} className={`mg-chip${f === k ? ' on' : ''}`} aria-pressed={f === k} onClick={() => setF(k)}>{l}</button>)}</div>
      <div className="mg-tblw">
        <table className="mg-tbl">
          <thead><tr><th>Learner</th><th>Courses</th><th>Progress</th><th>Where they are</th><th>Last active</th><th>Next class</th><th>Certificates</th></tr></thead>
          <tbody>
            {rows.map((l) => (
              <tr key={l.id} className="mg-click" onClick={() => nav(`/manage/learners/${l.id}`)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && nav(`/manage/learners/${l.id}`)}>
                <td><span className="mg-person"><Avatar name={l.name} size={32} /><span><b>{l.name}</b><span className="note">{l.email}</span></span></span></td>
                <td><b>{l.courses}</b><span className="note"> · {l.completed} done{l.overdue ? <em className="mg-over"> · {l.overdue} overdue</em> : null}</span></td>
                <td><Bar v={l.progress} /></td>
                <td><NowOn f={l.focus} /></td>
                <td className={idle(l.lastActive) ? 'mg-idle' : ''}>{since(l.lastActive)}</td>
                <td>{l.nextClass ? short(l.nextClass) : <span className="note">—</span>}</td>
                <td>{l.certificates ? <span className="pill ok"><Icon name="award" small />{l.certificates}</span> : <span className="note">—</span>}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={7} className="note" style={{ textAlign: 'center', padding: 24 }}>{learners.length ? 'No learners match.' : 'Your admin hasn’t added anyone to your team yet.'}</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
export function Learners() {
  const { data, error } = useTeam();
  if (error) return <ErrorNote error={error} />;
  if (!data) return <p className="note">Loading…</p>;
  return (
    <div className="mg">
      <div className="mg-bar-top"><a className="btn" href="/api/manage/export.csv"><Icon name="download" small />Export CSV</a><Link className="btn primary" to="/manage/enrol"><Icon name="plus" small />Enrol learners</Link></div>
      <LearnerTable learners={data.learners} />
    </div>
  );
}

/* ---------- one learner ---------- */
/** The last 12 weeks, a square per day, filled on days they were active. */
function ActivityGrid({ days }) {
  const set = new Set(days), end = new Date(today() + 'T00:00:00'), start = new Date(end - 83 * DAY);
  start.setDate(start.getDate() - start.getDay()); // from a Sunday
  const cells = [];
  for (let t = start.getTime(); t <= end.getTime(); t += DAY) { const k = new Date(t).toISOString().slice(0, 10); cells.push(<i key={k} className={set.has(k) ? 'on' : ''} title={`${fmt(k)}${set.has(k) ? ': active' : ''}`} />); }
  return <div className="mg-grid" aria-label={`Active on ${days.length} days in the last 12 weeks`}>{cells}</div>;
}
export function LearnerPage() {
  const { id } = useParams();
  const [l, setL] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { setL(null); api.get('/api/manage/learners/' + id).then(setL).catch((e) => setError(e.message)); }, [id]);
  if (error) return <ErrorNote error={error} />;
  if (!l) return <p className="note">Loading…</p>;
  return (
    <div className="mg">
      <Link to="/manage/learners" className="note mg-back">← All learners</Link>
      <section className="card mg-learner">
        <Avatar name={l.name} size={64} />
        <div className="mg-who"><h2>{l.name}</h2><span className="note">{l.email}{l.location ? ` · ${l.location}` : ''}{l.account ? '' : ' · hasn’t signed in yet'}</span></div>
        <div className="mg-facts">
          <span><b>{l.courses}</b>courses</span><span><b>{l.completed}</b>completed</span><span><b>{l.progress}%</b>average</span><span><b>{l.certificates}</b>certificates</span>
          <span className={idle(l.lastActive) ? 'mg-idle' : ''}><b>{since(l.lastActive)}</b>last active</span>
        </div>
        <Link className="btn primary" to={`/manage/enrol?learner=${l.id}`}><Icon name="plus" small />Enrol on a course</Link>
      </section>
      <section className="card">
        <div className="mg-head"><h2>Activity</h2><span className="note">Active {l.activeDays30} of the last 30 days</span></div>
        <ActivityGrid days={l.activeDays} />
      </section>
      <h2 className="mg-h">Courses</h2>
      {l.list.length ? l.list.map((c) => (
        <section key={c.id} className="card mg-course">
          <div className="mg-ctop">
            <span className="mg-code">{c.code}</span><h3>{c.course}</h3><Status s={c.status} />
          </div>
          <div className="mg-prog"><Bar v={c.progress} /><span className="note">{c.lessons.done} of {c.lessons.total} lessons</span></div>
          <div className="mg-where">
            <Icon name="target" small />
            {c.completed ? <span>Finished on <b>{fmt(c.completed)}</b></span>
              : c.current ? <span>Now on <b>Lesson {c.current.number}: {c.current.title}</b>{c.current.day ? ` (${/^day\b/i.test(c.current.day) ? c.current.day : `Day ${c.current.day}`})` : ''}</span>
              : <span>{c.progress ? `${c.progress}% done` : 'Not started yet'}</span>}
          </div>
          <dl className="mg-dl">
            <div><dt>Enrolled</dt><dd>{fmt(c.enrolled)}</dd></div>
            <div><dt>Last active</dt><dd>{since(c.lastActive)}</dd></div>
            <div><dt>Finish by</dt><dd className={c.status === 'Overdue' ? 'mg-over' : ''}>{fmt(c.deadline)}</dd></div>
            <div><dt>Live class</dt><dd>{c.batch ? <>{fmt(c.batch.startDate)} – {fmt(c.batch.endDate)}{c.batch.times && <span className="note"> · {c.batch.times}</span>}{c.batch.next && <><br /><b>Next class {short(c.batch.next)}</b></>}</> : 'Self-paced'}</dd></div>
          </dl>
          {c.certificate ? <a className="btn sm" href={`/api/manage/certificates/${c.id}/pdf`} target="_blank" rel="noreferrer"><Icon name="award" small />Certificate {c.certificate}</a>
            : c.reviewNeeded ? <p className="note">Completed. The certificate unlocks once {l.name.split(' ')[0]} answers the training feedback form.</p> : null}
        </section>
      )) : <div className="card"><p className="note">{l.name} isn’t on any course yet.</p><Link className="btn primary sm" to={`/manage/enrol?learner=${l.id}`}>Enrol them</Link></div>}
    </div>
  );
}

/* ---------- live classes ---------- */
export function Classes() {
  const { data, error } = useTeam();
  const [all, setAll] = useState(null);
  useEffect(() => {
    if (!data) return;
    // every learner's batches (not just the next few)
    Promise.all(data.learners.map((l) => api.get('/api/manage/learners/' + l.id))).then((list) => setAll(list.flatMap((l) => l.list.filter((c) => c.batch).map((c) => ({ ...c, learner: l.name, learnerId: l.id }))))).catch(() => setAll([]));
  }, [data]);
  if (error) return <ErrorNote error={error} />;
  if (!all) return <p className="note">Loading…</p>;
  const t = today(), coming = all.filter((c) => c.batch.endDate >= t).sort((a, b) => (a.batch.next || a.batch.startDate).localeCompare(b.batch.next || b.batch.startDate)), past = all.filter((c) => c.batch.endDate < t).sort((a, b) => b.batch.endDate.localeCompare(a.batch.endDate));
  const table = (rows, done) => (
    <div className="mg-tblw"><table className="mg-tbl">
      <thead><tr><th>Learner</th><th>Course</th><th>Batch</th><th>Time</th><th>{done ? 'Result' : 'Next class'}</th></tr></thead>
      <tbody>{rows.map((c) => (
        <tr key={c.id}><td><Link to={`/manage/learners/${c.learnerId}`}><b>{c.learner}</b></Link></td><td><span className="mg-code">{c.code}</span>{c.course}</td>
          <td>{fmt(c.batch.startDate)} – {fmt(c.batch.endDate)}<span className="note"> · {c.batch.mode || 'Virtual'}</span></td><td>{c.batch.times || '—'}</td>
          <td>{done ? <Status s={c.status} /> : c.batch.next ? <b>{short(c.batch.next)}</b> : '—'}</td></tr>
      ))}{!rows.length && <tr><td colSpan={5} className="note" style={{ textAlign: 'center', padding: 20 }}>None.</td></tr>}</tbody>
    </table></div>
  );
  return (
    <div className="mg">
      <section className="card"><div className="mg-head"><h2>Coming up</h2><Link className="btn primary sm" to="/manage/enrol">Book a class</Link></div>{table(coming)}</section>
      <section className="card"><div className="mg-head"><h2>Finished</h2></div>{table(past, true)}</section>
    </div>
  );
}

/* ---------- enrol ---------- */
export function Enrol() {
  const toast = useToast();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const { data, error } = useTeam();
  const [courses, setCourses] = useState(null);
  const [pick, setPick] = useState(() => new Set(params.get('learner') ? [params.get('learner')] : []));
  const [cq, setCq] = useState('');
  const [courseId, setCourseId] = useState('');
  const [batchId, setBatchId] = useState('');
  const [deadline, setDeadline] = useState('');
  const [err, setErr] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get('/api/manage/courses').then(setCourses).catch(() => setCourses([])); }, []);
  const course = courses?.find((c) => c.id === courseId);
  const matches = useMemo(() => { const s = cq.trim().toLowerCase(); return (courses || []).filter((c) => !s || `${c.code} ${c.name} ${c.platform}`.toLowerCase().includes(s)).slice(0, 40); }, [courses, cq]);
  if (error) return <ErrorNote error={error} />;
  if (!data || !courses) return <p className="note">Loading…</p>;
  const team = data.learners;
  const toggle = (id) => setPick((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr({});
    try {
      const r = await api.post('/api/manage/enrol', { learners: [...pick], courseId, batchId, deadline });
      toast(`${r.enrolled ? `Enrolled ${r.enrolled} learner${r.enrolled > 1 ? 's' : ''}` : 'Saved'}${r.updated ? ` · ${r.updated} already on it (updated)` : ''} on ${course.name}.`);
      nav(pick.size === 1 ? `/manage/learners/${[...pick][0]}` : '/manage/learners');
    } catch (x) { setErr(x.fields || {}); if (!x.fields) toast(x.message); } finally { setBusy(false); }
  };
  return (
    <form className="mg mg-enrol" onSubmit={submit} noValidate>
      <section className="card">
        <div className="mg-head"><h2>1. Who</h2>
          <span><button type="button" className="btn sm" onClick={() => setPick(new Set(team.map((l) => l.id)))}>Select all</button> <button type="button" className="btn sm" onClick={() => setPick(new Set())}>Clear</button></span></div>
        {err.learners && <p className="err">{err.learners}</p>}
        <div className="mg-picks">{team.map((l) => (
          <label key={l.id} className={`mg-pick${pick.has(l.id) ? ' on' : ''}`}><input type="checkbox" checked={pick.has(l.id)} onChange={() => toggle(l.id)} /><Avatar name={l.name} size={28} /><span><b>{l.name}</b><span className="note">{l.email}</span></span></label>
        ))}{!team.length && <p className="note">Your admin hasn’t added anyone to your team yet.</p>}</div>
      </section>
      <section className="card">
        <div className="mg-head"><h2>2. Which course</h2>{course && <button type="button" className="btn sm" onClick={() => { setCourseId(''); setBatchId(''); }}>Change</button>}</div>
        {err.courseId && <p className="err">{err.courseId}</p>}
        {course ? <p className="mg-chosen"><span className="mg-code">{course.code}</span><b>{course.name}</b><span className="note"> · {course.platform}{course.hours ? ` · ${course.hours} h` : ''}</span></p> : (
          <>
            <label className="field"><Icon name="search" small /><span className="sr">Search courses</span><input type="search" placeholder="Search course code or name…" value={cq} onChange={(e) => setCq(e.target.value)} autoFocus /></label>
            <div className="mg-courses">{matches.map((c) => (
              <button type="button" key={c.id} onClick={() => { setCourseId(c.id); setBatchId(''); }}><span className="mg-code">{c.code}</span><b>{c.name}</b><span className="note">{c.platform}{c.batches.length ? ` · ${c.batches.length} batch${c.batches.length > 1 ? 'es' : ''} open` : ''}</span></button>
            ))}{!matches.length && <p className="note">No courses match.</p>}</div>
          </>
        )}
      </section>
      {course && (
        <section className="card">
          <div className="mg-head"><h2>3. When</h2></div>
          <div className="form">
            <Field id="mg-batch" className="full" label="Live class batch" type="select" hideEmpty value={batchId} onChange={setBatchId} error={err.batchId}
              options={[{ value: '', label: course.batches.length ? 'No batch: self-paced' : 'No open batches: self-paced' }, ...course.batches.map((b) => ({ value: b.id, label: `${fmt(b.startDate)} – ${fmt(b.endDate)} · ${b.times || b.mode}${b.seats ? ` · ${Math.max(0, b.seats - b.booked)} seats left` : ''}` }))]} />
            <Field id="mg-deadline" label="Finish by (optional)" type="date" value={deadline} onChange={setDeadline} error={err.deadline} />
          </div>
        </section>
      )}
      <div className="mg-bar-top"><Link className="btn" to="/manage">Cancel</Link><button className="btn primary" type="submit" disabled={busy || !pick.size || !courseId}>{busy ? 'Enrolling…' : `Enrol ${pick.size || ''} learner${pick.size === 1 ? '' : 's'}`}</button></div>
    </form>
  );
}
