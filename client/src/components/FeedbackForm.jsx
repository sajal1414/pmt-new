// The end-of-training feedback form a learner fills in (in the live class when it ends, or on the course page).
// Answering it unlocks the course certificate.
import { useEffect, useState } from 'react';
import { api } from '../api.js';

const byDate = (s) => (s ? new Date(s).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');

export default function FeedbackForm({ courseId, onDone, intro }) {
  const [form, setForm] = useState(null);
  const [a, setA] = useState({});
  const [err, setErr] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [sent, setSent] = useState('');
  useEffect(() => {
    api.get(`/api/learn/feedback/${courseId}`).then((f) => { setForm(f); setA(f.answers || {}); setSent(f.at || ''); }).catch((x) => setError(x.message));
  }, [courseId]);
  if (error) return <p className="err">{error}</p>;
  if (!form) return <p className="note">Loading the feedback form…</p>;
  if (sent && !editing) return (
    <div className="fb-done">
      <b>Thank you for your feedback!</b>
      <p className="note">You answered on {byDate(sent)}. Your certificate is unlocked once the course is complete.</p>
      <button type="button" className="btn sm" onClick={() => setEditing(true)}>Change my answers</button>
    </div>
  );
  const set = (id, v) => { setA((x) => ({ ...x, [id]: v })); setErr((x) => { const n = { ...x }; delete n[id]; return n; }); };
  const sections = form.questions.reduce((g, q) => { const last = g[g.length - 1]; if (last && last.name === q.section) last.items.push(q); else g.push({ name: q.section, items: [q] }); return g; }, []);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      const r = await api.post(`/api/learn/feedback/${courseId}`, { answers: a });
      setSent(r.at); setEditing(false); setErr({}); setForm((f) => ({ ...f, answers: a })); onDone?.();
    } catch (x) {
      setErr(x.fields || {}); if (!x.fields) setError(x.message);
      const first = x.fields && Object.keys(x.fields)[0];
      if (first) document.getElementById('fbq-' + first)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } finally { setBusy(false); }
  };
  let n = 0;
  return (
    <form className="fb" onSubmit={submit} noValidate>
      {intro !== false && <p className="fb-intro">{intro || <>How was <b>{form.course.name}</b>{form.batch?.instructor ? <> with {form.batch.instructor}</> : null}? It takes about two minutes. Answering unlocks your certificate.</>}</p>}
      {sections.map((s) => (
        <fieldset key={s.name} className="fb-sec">
          <legend>{s.name}</legend>
          {s.items.map((q) => {
            n += 1;
            return (
              <div key={q.id} id={'fbq-' + q.id} className={`fb-q${err[q.id] ? ' bad' : ''}`}>
                <p className="fb-text"><span>{n}.</span>{q.text}{q.type === 'text' && <em> (optional)</em>}</p>
                {q.type === 'agree' && (
                  <div className="fb-agree" role="radiogroup" aria-label={q.text}>
                    {form.agree.map(([k, label]) => (
                      <label key={k} className={`fb-opt${a[q.id] === k ? ' on' : ''}${k === 'na' ? ' na' : ''}`}>
                        <input type="radio" name={q.id} value={k} checked={a[q.id] === k} onChange={() => set(q.id, k)} />{label}
                      </label>
                    ))}
                  </div>
                )}
                {q.type === 'scale10' && (
                  <div className="fb-ten">
                    <div role="radiogroup" aria-label={q.text}>
                      {[...Array(11)].map((_, i) => (
                        <label key={i} className={`fb-num${a[q.id] === i ? ' on' : ''}`}><input type="radio" name={q.id} checked={a[q.id] === i} onChange={() => set(q.id, i)} />{i}</label>
                      ))}
                    </div>
                    <span className="note"><span>0 = not at all likely</span><span>10 = very likely</span></span>
                  </div>
                )}
                {q.type === 'text' && <textarea rows={3} maxLength={2000} value={a[q.id] || ''} onChange={(e) => set(q.id, e.target.value)} aria-label={q.text} />}
                {err[q.id] && <p className="err">{err[q.id]}</p>}
              </div>
            );
          })}
        </fieldset>
      ))}
      <div className="fb-foot">
        {Object.keys(err).length > 0 && <p className="err">Answer every question marked in red. You can choose “Not applicable”.</p>}
        {editing && <button type="button" className="btn" onClick={() => { setEditing(false); setA(form.answers || {}); setErr({}); }}>Cancel</button>}
        <button className="btn primary" type="submit" disabled={busy}>{busy ? 'Sending…' : sent ? 'Save my answers' : 'Send feedback'}</button>
      </div>
    </form>
  );
}
