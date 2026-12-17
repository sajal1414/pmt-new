// Training feedback results: the headline figures, each question's answers, comments, and a row per batch.
// Admins (named) also see each learner's answers and can edit the questions; instructors see their batches without names.
import { useEffect, useMemo, useState } from 'react';
import Icon from './Icon.jsx';
import { Dialog } from './ui.jsx';
import { api } from '../api.js';
import { useToast } from '../lib/store.jsx';

const AGREE_TONE = { 5: '#14A36B', 4: '#6CC79F', 3: '#C9CED6', 2: '#F2A37B', 1: '#E5484D', na: '#E8E8EC' };
const fmt = (s) => (s ? new Date(s.length > 10 ? s : s + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');
/** "2027-01-04 – 2027-01-06" → "4 Jan – 6 Jan 2027" */
const range = (t) => String(t || '').replace(/(\d{4})-(\d{2})-(\d{2}) – (\d{4})-(\d{2})-(\d{2})/, (m, y1, m1, d1, y2, m2, d2) => {
  const a = new Date(`${y1}-${m1}-${d1}T00:00:00`), b = new Date(`${y2}-${m2}-${d2}T00:00:00`), o = { day: 'numeric', month: 'short' };
  return `${a.toLocaleDateString(undefined, o)}${y1 !== y2 ? ' ' + y1 : ''} – ${b.toLocaleDateString(undefined, o)} ${y2}`;
});
const npsTone = (v) => (v == null ? '' : v >= 30 ? 'good' : v >= 0 ? 'ok' : 'bad');
const pct = (v) => (v == null ? '—' : `${v}%`);
const five = (v) => (v == null ? '—' : `${v.toFixed(1)} / 5`);

function AgreeBar({ q, agree }) {
  const total = Object.values(q.counts).reduce((a, b) => a + b, 0) || 1;
  return (
    <div className="fr-agree">
      <div className="fr-stack" role="img" aria-label={agree.map(([k, l]) => `${l}: ${q.counts[k]}`).join(', ')}>
        {agree.map(([k, l]) => q.counts[k] ? <i key={k} style={{ width: `${(q.counts[k] / total) * 100}%`, background: AGREE_TONE[k] }} title={`${l}: ${q.counts[k]}`} /> : null)}
      </div>
      <span className="fr-fig"><b>{pct(q.agree)}</b> agree{q.average != null && <span className="note"> · {q.average.toFixed(1)} / 5</span>}</span>
    </div>
  );
}
function TenBar({ q }) {
  const max = Math.max(1, ...Object.values(q.counts));
  return (
    <div className="fr-ten">
      <div className="fr-cols">{Object.entries(q.counts).map(([k, n]) => (
        <span key={k} className={+k >= 9 ? 'pro' : +k >= 7 ? 'pas' : 'det'} title={`${k}: ${n}`}><i style={{ height: `${(n / max) * 100}%` }} /><em>{k}</em></span>
      ))}</div>
      <span className="fr-fig"><b className={`fr-nps ${npsTone(q.nps)}`}>{q.nps == null ? '—' : q.nps > 0 ? `+${q.nps}` : q.nps}</b> recommend score
        <span className="note"> · {q.promoters} would recommend (9–10), {q.passives} neutral (7–8), {q.detractors} wouldn’t (0–6) · average {q.average ?? '—'}</span></span>
    </div>
  );
}

/** Admins: reword, add, remove and reorder the questions. Past answers keep the questions they were given. */
function QuestionEditor({ open, onClose, onSaved }) {
  const toast = useToast();
  const [qs, setQs] = useState(null);
  const [defaults, setDefaults] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState({});
  useEffect(() => { if (open) { setErr({}); api.get('/api/admin/feedback/questions').then((r) => { setQs(r.questions.map((q) => ({ ...q }))); setDefaults(r.defaults); }).catch((x) => toast(x.message)); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (i, k, v) => setQs((l) => l.map((q, j) => (j === i ? { ...q, [k]: v } : q)));
  const move = (i, by) => setQs((l) => { const n = [...l], j = i + by; if (j < 0 || j >= n.length) return l; [n[i], n[j]] = [n[j], n[i]]; return n; });
  const save = async () => {
    setBusy(true);
    try { await api.put('/api/admin/feedback/questions', { questions: qs }); toast('Feedback questions saved. New answers use them from now on.'); onSaved?.(); onClose(); }
    catch (x) { setErr(x.fields || {}); toast(x.message); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onClose={onClose} wide title="Feedback questions" subtitle="What learners are asked when a training ends"
      footer={<><button className="btn" onClick={() => setQs(defaults.map((q) => ({ ...q })))}>Back to the original 10</button><span style={{ flex: 1 }} /><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save} disabled={busy || !qs}>Save questions</button></>}>
      {!qs ? <p className="note">Loading…</p> : (
        <div className="fr-edit">
          {qs.map((q, i) => (
            <div key={q.id} className={`fr-eq${err['q' + i] ? ' bad' : ''}`}>
              <span className="fr-en">{i + 1}</span>
              <input aria-label="Section" className="fr-esec" value={q.section} onChange={(e) => set(i, 'section', e.target.value)} placeholder="Section" />
              <input aria-label="Question" className="fr-etext" value={q.text} onChange={(e) => set(i, 'text', e.target.value)} placeholder="Question" />
              <select aria-label="Answer type" value={q.type} onChange={(e) => set(i, 'type', e.target.value)}>
                <option value="agree">Agree scale</option><option value="scale10">0–10 scale</option><option value="text">Open text</option>
              </select>
              <span className="fr-emv">
                <button type="button" className="icon-btn" onClick={() => move(i, -1)} disabled={!i} aria-label="Move up">↑</button>
                <button type="button" className="icon-btn" onClick={() => move(i, 1)} disabled={i === qs.length - 1} aria-label="Move down">↓</button>
                <button type="button" className="icon-btn" onClick={() => setQs((l) => l.filter((_, j) => j !== i))} disabled={qs.length < 2} aria-label="Remove question"><Icon name="trash" small /></button>
              </span>
            </div>
          ))}
          <button type="button" className="btn sm" onClick={() => setQs((l) => [...l, { id: '', section: l.at(-1)?.section || 'General', text: '', type: 'agree' }])}><Icon name="plus" small />Add a question</button>
          <p className="note">Agree scale: Strongly agree to Strongly disagree, and Not applicable. Questions in a section named “Instructor” make the instructor’s star rating; the others make the course rating.</p>
        </div>
      )}
    </Dialog>
  );
}

export default function FeedbackResults({ url, named, initial }) {
  const [q, setQ] = useState({ courseId: '', batchId: '', instructor: '', ...initial });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [edit, setEdit] = useState(false);
  const [view, setView] = useState(null);
  const load = () => {
    const p = new URLSearchParams(Object.entries(q).filter(([, v]) => v));
    api.get(`${url}${p.toString() ? '?' + p : ''}`).then(setData).catch((x) => setError(x.message));
  };
  useEffect(load, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  const batch = useMemo(() => data?.batches.find((b) => b.batchId === q.batchId && b.courseId === q.courseId), [data, q]);
  if (error) return <p className="err">{error}</p>;
  if (!data) return <p className="note">Loading feedback…</p>;
  const s = data.summary;
  return (
    <div className="fr">
      <div className="fr-bar">
        <select aria-label="Course" value={q.courseId} onChange={(e) => setQ({ ...q, courseId: e.target.value, batchId: '' })}>
          <option value="">All courses</option>{data.filters.courses.map((c) => <option key={c.id} value={c.id}>{c.code ? `${c.code} · ` : ''}{c.name}</option>)}
        </select>
        {named && data.filters.instructors.length > 1 && (
          <select aria-label="Instructor" value={q.instructor} onChange={(e) => setQ({ ...q, instructor: e.target.value })}>
            <option value="">All instructors</option>{data.filters.instructors.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        )}
        {q.batchId && <button className="btn sm" onClick={() => setQ({ ...q, batchId: '' })}>Batch {range(batch?.batch)} ×</button>}
        <span style={{ flex: 1 }} />
        {named && <button className="btn" onClick={() => setEdit(true)}><Icon name="edit" small />Edit questions</button>}
      </div>

      <section className="fr-kpis" aria-label="Headline figures">
        <div className="card"><span className="note">Responses</span><b>{s.responses}</b></div>
        <div className="card"><span className="note">Satisfaction</span><b>{pct(s.satisfaction)}</b><span className="note">agree, on average</span></div>
        <div className="card"><span className="note">Instructor</span><b>{five(s.instructorScore)}</b></div>
        <div className="card"><span className="note">Content and learning</span><b>{five(s.contentScore)}</b></div>
        <div className="card"><span className="note">Recommend score</span><b className={`fr-nps ${npsTone(s.nps)}`}>{s.nps == null ? '—' : s.nps > 0 ? `+${s.nps}` : s.nps}</b><span className="note">−100 to +100</span></div>
      </section>

      {!s.responses ? <section className="card"><p className="note">No feedback yet. Learners get the form when the instructor ends the class (with “Ask everyone for feedback” ticked), and on the course page once they finish.</p></section> : (
        <>
          <section className="card">
            <h2>Answers</h2>
            <div className="fr-legend">{data.agree.map(([k, l]) => <span key={k}><i style={{ background: AGREE_TONE[k] }} />{l}</span>)}</div>
            {s.questions.map((qq, i) => (
              <div key={qq.id} className="fr-q">
                <p><span className="fr-sec">{qq.section}</span><b>{i + 1}. {qq.text}</b><span className="note"> · {qq.answered} answer{qq.answered === 1 ? '' : 's'}</span></p>
                {qq.type === 'agree' && <AgreeBar q={qq} agree={data.agree} />}
                {qq.type === 'scale10' && <TenBar q={qq} />}
                {qq.type === 'text' && (qq.comments.length ? <ul className="fr-comments">{qq.comments.slice(0, 50).map((c, j) => <li key={j}><p>{c.text}</p><span className="note">{c.name ? `${c.name} · ` : ''}{fmt(c.at)}</span></li>)}</ul> : <p className="note">No comments.</p>)}
              </div>
            ))}
          </section>
          <section className="card">
            <h2>By batch</h2>
            <div className="mg-tblw"><table className="mg-tbl">
              <thead><tr><th>Course</th><th>Batch</th><th>Instructor</th><th>Responses</th><th>Satisfaction</th><th>Instructor</th><th>Recommend</th></tr></thead>
              <tbody>{data.batches.map((b) => (
                <tr key={b.courseId + b.batchId} className="mg-click" onClick={() => setQ({ ...q, courseId: b.courseId, batchId: b.batchId })} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setQ({ ...q, courseId: b.courseId, batchId: b.batchId })}>
                  <td><span className="mg-code">{b.code}</span>{b.course}</td><td style={{ whiteSpace: 'nowrap' }}>{range(b.batch)}</td><td>{b.instructor || '—'}</td>
                  <td>{b.responses}{b.invited ? <span className="note"> of {b.invited}</span> : null}</td><td>{pct(b.satisfaction)}</td><td>{five(b.instructorScore)}</td>
                  <td><b className={`fr-nps ${npsTone(b.nps)}`}>{b.nps == null ? '—' : b.nps > 0 ? `+${b.nps}` : b.nps}</b></td>
                </tr>
              ))}</tbody>
            </table></div>
          </section>
          {named && (
            <section className="card">
              <h2>Each learner’s answers</h2>
              <div className="mg-tblw"><table className="mg-tbl">
                <thead><tr><th>Learner</th><th>Course</th><th>Sent</th><th /></tr></thead>
                <tbody>{data.responses.map((r) => (
                  <tr key={r.id}><td><b>{r.name}</b><span className="note"> · {r.email}</span></td><td><span className="mg-code">{r.code}</span></td><td>{fmt(r.at)}</td>
                    <td style={{ textAlign: 'right' }}><button className="btn sm" onClick={() => setView(r)}>View answers</button></td></tr>
                ))}</tbody>
              </table></div>
            </section>
          )}
        </>
      )}
      <QuestionEditor open={edit} onClose={() => setEdit(false)} onSaved={load} />
      <Dialog open={!!view} onClose={() => setView(null)} title={view ? `${view.name}’s feedback` : ''} subtitle={view ? `${view.code} · ${fmt(view.at)}` : ''} footer={<button className="btn" onClick={() => setView(null)}>Close</button>}>
        {view && <dl className="fr-one">{view.questions.map((qq, i) => {
          const v = view.answers[qq.id];
          return <div key={qq.id}><dt>{i + 1}. {qq.text}</dt><dd>{v == null || v === '' ? <span className="note">No answer</span> : qq.type === 'agree' ? (data.agree.find(([k]) => k === String(v))?.[1] || v) : qq.type === 'scale10' ? `${v} / 10` : v}</dd></div>;
        })}</dl>}
      </Dialog>
    </div>
  );
}
