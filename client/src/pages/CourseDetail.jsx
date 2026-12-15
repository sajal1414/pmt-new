import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useBlocker, useLocation, useNavigate, useParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { Confirm, Dialog, Feedback, Field, StatusPill } from '../components/ui.jsx';
import OutlineDialog from '../components/OutlineDialog.jsx';
import CoursePdfDialog from '../components/CoursePdfDialog.jsx';
import InstructorAccounts from '../components/InstructorAccounts.jsx';
import RaterList from '../components/RaterList.jsx';
import ScheduleEditor from '../components/ScheduleEditor.jsx';
import { NextBatchBar } from '../components/BatchList.jsx';
import { CustomVersionDialog, CustomVersions } from '../components/CustomVersion.jsx';
import { InstructorForm } from './Instructors.jsx';
import RichText, { RichView } from '../components/RichText.jsx';
import { isHtml } from '../lib/richtext.js';
import { useAuth } from '../lib/auth.jsx';
import { useCustomFields } from '../lib/customFields.js';
import { useData, useToast } from '../lib/store.jsx';
import { api } from '../api.js';
import { STATUSES, OUTLINE, SKILLS, LABLOC, IPOWN, CODE_PLATFORMS, splitList, isURL, fmtDur, fmtMins } from '../lib/constants.js';
import { Sec, Seg, Stepper, OutlineSteps, CodeTags, StatusSelect, PlatformCards, DateField, CostLine, PriceBox, OutlineDrop, PreviewCard, Completeness, useActiveSection, jumpTo, filled, STATUS_COLOR } from '../components/CourseFormParts.jsx';

// lower-case text that may be missing (instructors imported without an email, for example)
const low = (v) => String(v ?? '').toLowerCase();
const SECTIONS = [
  { t: 'Core Identification & Hierarchy', i: 'layers', g: 'g3', f: [{ k: 'name', l: 'Course name', req: 1, w: 'w2' }, { k: 'status', l: 'Status', type: 'select', o: STATUSES, req: 1 }, { k: 'code', l: 'Course code', req: 1 }, { k: 'ibmCode', l: 'IBM course codes', ph: 'e.g. 6X101G, W701G' }, { k: 'pmt', l: 'On IBM PMT', ph: 'e.g. Yes / No / Planned' }, { k: 'vendor', l: 'Vendor' }, { k: 'platform', l: 'Platform' }, { k: 'portfolio', l: 'Portfolio' }, { k: 'product', l: 'Product' }, { k: 'customFor', l: 'Custom version for (client)', ph: 'Leave empty for a standard course' }] },
  { t: 'Assigned Instructors & Faculty', i: 'people', picker: true },
  { t: 'Modality, Duration & Outline Tracking', i: 'cal', g: 'g4', f: [{ k: 'delivery', l: 'Modality', ph: 'ILT' }, { k: 'duration', l: 'Duration (days)', type: 'number', step: '0.05' }, { k: 'hours', l: 'Number of hours', type: 'number', step: '0.5' }, { k: 'outlineStatus', l: 'Course outline status', type: 'select', o: OUTLINE }, { k: 'outline', l: 'Link to course outline', w: 'wf', ph: 'https://… or document name' }] },
  { t: 'Course Topics & Objectives', i: 'list', g: 'g2', upload: true, f: [{ k: 'topics', l: 'Course topics', type: 'rich', ph: 'Add the topics covered, or upload a Word outline…' }, { k: 'objectives', l: 'Learning objectives', type: 'rich', ph: 'What learners will be able to do…' }] },
  { t: 'Curriculum, Audience & Lab Specifications', i: 'book', g: 'g3', f: [{ k: 'description', l: 'Course description', type: 'textarea', w: 'wf' },{ k: 'skill', l: 'Skill level', type: 'select', o: SKILLS }, { k: 'maxStudents', l: 'Max students', type: 'number', step: '1' }, { k: 'labConfig', l: 'Lab configuration' }, { k: 'prereqs', l: 'Pre reqs', type: 'textarea' }, { k: 'persona', l: 'Persona', type: 'textarea' }, { k: 'deliveryNotes', l: 'Delivery instruction notes', type: 'textarea' }] },
  { t: 'Operations, Schedule & Ownership', i: 'clock', g: 'g4', f: [{ k: 'labLocation', l: 'Lab location (ITZ, Hazdemy, Instructor owned, N/A)', type: 'select', o: LABLOC, w: 'w2' }, { k: 'ipOwner', l: 'IP owner (Hazdemy, SubK)', type: 'select', o: IPOWN }, { k: 'planned', l: 'Planned completion date', type: 'date' }, { k: 'release', l: 'Release date', type: 'date' }, { k: 'retire', l: 'Retire date', type: 'date' }, { k: 'ibmRetire', l: 'IBM retirement date', type: 'date' }] },
  { t: 'Financials, Credentials & Metadata', i: 'badge', g: 'g4', f: [{ k: 'dailyRate', l: 'Instructor daily rate' }, { k: 'materialsCost', l: 'Materials cost' }, { k: 'labCost', l: 'Lab cost' }, { k: 'learningPath', l: 'Learning path' }, { k: 'badge', l: 'Badge' }, { k: 'certification', l: 'Certification' }, { k: 'recordSource', l: 'Record source', w: 'w2' }, { k: 'notes', l: 'Notes', type: 'textarea', w: 'wf' }] }
];

/** The details form, card by card (the design's order). `k`: the fields counted for "filled / total". */
const CARDS = [
  { id: 'core', t: 'Core identification', s: 'Core identification', d: 'Name, codes and where the course sits in the catalog.', k: ['name', 'status', 'platform', 'code', 'ibmCode', 'pmt', 'vendor', 'portfolio', 'product'] },
  { id: 'people', t: 'People', s: 'People', d: 'Authors and IP owners are saved straight away. Instructors are saved with the course.', people: true },
  { id: 'delivery', t: 'Modality, duration & outline', s: 'Delivery & outline', d: 'How it’s delivered, how long it runs and where the outline stands.', k: ['delivery', 'duration', 'hours', 'outlineStatus', 'outline'] },
  { id: 'topics', t: 'Course topics', s: 'Course topics', d: 'Bold text, headings and bullet levels are kept when you paste from Word. Curriculum & Lessons follows these topics.', k: ['topics'] },
  { id: 'objectives', t: 'Learning objectives', s: 'Learning objectives', d: 'What learners will be able to do. One objective per bullet, e.g. “Title: description”.', k: ['objectives'] },
  { id: 'audience', t: 'Audience & lab', s: 'Audience & lab', d: 'Who it’s for, what they need first and how the lab is set up.', k: ['description', 'skill', 'maxStudents', 'persona', 'prereqs', 'labConfig', 'deliveryNotes'] },
  { id: 'ops', t: 'Operations, dates & ownership', s: 'Operations & dates', d: 'Where the lab runs, who owns the IP and the key dates.', k: ['labLocation', 'ipOwner', 'planned', 'release', 'retire', 'ibmRetire'] },
  { id: 'money', t: 'Financials, credentials & metadata', s: 'Financials & metadata', d: 'Learner price, costs, badges and where the record came from.', k: ['dailyRate', 'materialsCost', 'labCost', 'learningPath', 'badge', 'certification', 'recordSource', 'notes'] }
];
const LBL = { name: 'Course name', meetingLink: 'Zoom / meeting link for enrolled learners', status: 'Status', platform: 'Platform', code: 'Course code', ibmCode: 'IBM course codes', pmt: 'On IBM PMT', vendor: 'Vendor', portfolio: 'Portfolio', product: 'Product', customFor: 'Custom version for', delivery: 'Modality', duration: 'Duration (days)', hours: 'Number of hours', outlineStatus: 'Course outline status', outline: 'Link to course outline', topics: 'Course topics', objectives: 'Learning objectives', description: 'Course description', skill: 'Skill level', maxStudents: 'Max students', labConfig: 'Lab configuration', prereqs: 'Prerequisites', persona: 'Persona', deliveryNotes: 'Delivery instruction notes', labLocation: 'Lab location', ipOwner: 'IP owner', planned: 'Planned completion', release: 'Release date', retire: 'Retire date', ibmRetire: 'IBM retirement', dailyRate: 'Instructor daily rate', materialsCost: 'Materials cost', labCost: 'Lab cost', learningPath: 'Learning path', badge: 'Badge', certification: 'Certification', recordSource: 'Record source', notes: 'Notes' };

/**
 * "Course Author": the instructors who own this course's content. Kept in step with each instructor's Author list
 * (Instructors → their page → Author tab) and saved straight away, separately from "Save changes".
 * An author text from an import that isn't anyone in the instructor list shows as a separate chip.
 */
function CourseAuthors({ course, create }) {
  const { instructors, reload } = useData();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    const out = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', out); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', out); document.removeEventListener('keydown', esc); };
  }, []);
  const authors = course?.authors || [];
  const s = q.trim().toLowerCase();
  const byName = (n) => instructors.find((i) => low(i.name) === low(n));
  const options = instructors.filter((i) => !authors.some((n) => low(n) === low(i.name))
    && (!s || low(`${i.name || ''} ${i.email || ''} ${i.skills || ''} ${i.product || ''}`).includes(s))).slice(0, 40);
  const send = async (list, keepText, msg) => {
    setBusy(true);
    try { await api.put(`/api/courses/${course.id}/authors`, { authors: list, keepText }); await reload(['courses', 'instructors', 'activity']); toast(msg); }
    catch (x) { toast(x.message); } finally { setBusy(false); }
  };
  return (
    <div className="pbox" style={{ '--pc': '#c0267a' }}>
      <div className="pt"><i><Icon name="edit" small /></i>Course author<small>{authors.length + (course?.authorText ? 1 : 0)}</small></div>
      {create ? <p className="cd-lock"><Icon name="lock" small />Available once the course is created</p> : (<>
        <p className="note pd">Can edit this course from their portal, even if they don’t teach it. Saved straight away.</p>
        <div className="assigned">
          {authors.map((n) => { const i = byName(n); return (
            <span key={n} className="ichip ca-chip">
              {i ? <Link className="ichip-name" to={`/instructors/${i.id}`} title={`Open ${n}’s page`}>{n}</Link> : n}
              <button type="button" disabled={busy} onClick={() => send(authors.filter((x) => x !== n), true, `${n} is no longer an author of ${course.code}`)} aria-label={'Remove ' + n}><Icon name="x" small /></button></span>
          ); })}
          {course?.authorText && (
            <span className="ichip ext" title="From an import; not anyone in the instructor list">{course.authorText} <span className="note">(not an instructor)</span>
              <button type="button" disabled={busy} onClick={() => send(authors, false, 'Author text removed')} aria-label={'Remove ' + course.authorText}><Icon name="x" small /></button></span>
          )}
          {!authors.length && !course?.authorText && <span className="note">No authors yet.</span>}
        </div>
        <div className="picker" ref={box}>
          <label className="pick-in" htmlFor="caQ"><Icon name="plus" small /><span className="sr">Add an author</span>
            <input id="caQ" placeholder="Add an author" autoComplete="off" value={q} onFocus={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setOpen(true); }} /></label>
          {open && (
            <div className="pick-pop ca-pop"><div className="pick-list">
              {options.length ? options.map((i) => (
                <button key={i.id} type="button" className="iv-opt" disabled={busy} onClick={() => { setQ(''); setOpen(false); send([...authors, i.name], true, `${i.name} added as an author of ${course.code}`); }}>
                  <span className="iv-opt-n"><b>{i.name}</b> <span className="note">{[i.email, i.product].filter(Boolean).join(' · ')}</span></span><span />
                  <span className="iv-opt-a"><Icon name="plus" small />Add</span>
                </button>
              )) : <p className="note" style={{ padding: 14, margin: 0 }}>{s ? `No instructor matches “${q}”.` : 'Every instructor is already an author.'}</p>}
            </div></div>
          )}
        </div>
      </>)}
    </div>
  );
}


/**
 * "IP Owned by": the instructors who developed this course and own its IP (from their "IP Owned" lists; instructors can
 * add these themselves in their profile). Saved straight away, kept in step with each instructor's IP Owned tab.
 */
function CourseIpOwners({ course, create }) {
  const { instructors, reload } = useData();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    const out = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', out); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', out); document.removeEventListener('keydown', esc); };
  }, []);
  const owners = course?.ipOwners || [];
  const s = q.trim().toLowerCase();
  const byName = (n) => instructors.find((i) => low(i.name) === low(n));
  const options = instructors.filter((i) => !owners.some((n) => low(n) === low(i.name))
    && (!s || low(`${i.name || ''} ${i.email || ''} ${i.skills || ''} ${i.product || ''}`).includes(s))).slice(0, 40);
  const send = async (list, msg) => {
    setBusy(true);
    try { await api.put(`/api/courses/${course.id}/ip-owners`, { owners: list }); await reload(['courses', 'instructors', 'activity']); toast(msg); }
    catch (x) { toast(x.message); } finally { setBusy(false); }
  };
  return (
    <div className="pbox" style={{ '--pc': '#6d4fd8' }}>
      <div className="pt"><i><Icon name="shieldo" small /></i>IP owned by<small>{owners.length}</small></div>
      {create ? <p className="cd-lock"><Icon name="lock" small />Available once the course is created</p> : (<>
        <p className="note pd">Developed the course and own its IP: we may only use them to deliver it. Saved straight away.</p>
        <div className="assigned">
          {owners.map((n) => { const i = byName(n); return (
            <span key={n} className="ichip ip-chip">
              {i ? <Link className="ichip-name" to={`/instructors/${i.id}`} title={`Open ${n}’s page`}>{n}</Link> : n}
              <button type="button" disabled={busy} onClick={() => send(owners.filter((x) => x !== n), `${n} no longer listed as owning the IP of ${course.code}`)} aria-label={'Remove ' + n}><Icon name="x" small /></button></span>
          ); })}
          {!owners.length && <span className="note">No instructor listed yet.</span>}
        </div>
        <div className="picker" ref={box}>
          <label className="pick-in" htmlFor="ipQ"><Icon name="plus" small /><span className="sr">Add an IP owner</span>
            <input id="ipQ" placeholder="Add an IP owner" autoComplete="off" value={q} onFocus={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setOpen(true); }} /></label>
          {open && (
            <div className="pick-pop ca-pop"><div className="pick-list">
              {options.length ? options.map((i) => (
                <button key={i.id} type="button" className="iv-opt" disabled={busy} onClick={() => { setQ(''); setOpen(false); send([...owners, i.name], `${i.name} listed as owning the IP of ${course.code}`); }}>
                  <span className="iv-opt-n"><b>{i.name}</b> <span className="note">{[i.email, i.product].filter(Boolean).join(' · ')}</span></span><span />
                  <span className="iv-opt-a"><Icon name="plus" small />Add</span>
                </button>
              )) : <p className="note" style={{ padding: 14, margin: 0 }}>{s ? `No instructor matches “${q}”.` : 'Every instructor is already listed.'}</p>}
            </div></div>
          )}
        </div>
      </>)}
    </div>
  );
}

function InstructorPicker({ value, onChange }) {
  const { instructors } = useData();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [mode, setMode] = useState('all');
  const [adding, setAdding] = useState(null); // preset for the "New instructor" form
  const box = useRef(null);
  useEffect(() => {
    const out = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', out); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', out); document.removeEventListener('keydown', esc); };
  }, []);
  const matches = useMemo(() => {
    const s = q.trim().toLowerCase();
    return instructors.filter((i) => {
      if (!s) return true;
      const name = low(i.name), skill = low(`${i.skills || ''} ${i.canTeach || ''} ${i.qualified || ''}`), prod = low(`${i.product || ''} ${(i.platforms || []).join(' ')}`);
      return mode === 'name' ? name.includes(s) : mode === 'skill' ? skill.includes(s) : mode === 'product' ? prod.includes(s) : name.includes(s) || skill.includes(s) || prod.includes(s) || low(i.email).includes(s);
    });
  }, [instructors, q, mode]);
  const toggle = (n) => onChange(value.includes(n) ? value.filter((x) => x !== n) : [...value, n]);
  const known = (n) => instructors.find((i) => low(i.name) === low(n));
  return (
    <>
      <div className="assigned">
        {/* each name opens that instructor's page; a name not in the repository opens "New instructor" with it filled in */}
        {value.length ? value.map((n) => { const i = known(n); return (
          <span key={n} className={`ichip${i ? '' : ' ext'}`}>
            <Link className="ichip-name" to={i ? `/instructors/${i.id}` : `/instructors?new=1&name=${encodeURIComponent(n)}`}
              title={i ? `Open ${n}’s page${i.email ? ` (${i.email})` : ''}` : `${n} isn’t in the instructor repository yet: add them`}>{n}</Link>
            <button type="button" onClick={() => toggle(n)} aria-label={'Remove ' + n}><Icon name="x" small /></button></span>
        ); }) : <span className="note">No instructors assigned yet.</span>}
      </div>
      <div className="pick-head"><p className="note" style={{ margin: 0 }}>Search and link instructors by name, skill, or product.</p>
        <button type="button" className="btn sm" onClick={() => setAdding({})}><Icon name="plus" small />Add instructor</button></div>
      <div className="picker" ref={box}>
        <label className="pick-in" htmlFor="pickQ"><Icon name="search" small /><span className="sr">Add or change instructors</span>
          <input id="pickQ" placeholder="Search by instructor name, skill, or product…" autoComplete="off" value={q} onFocus={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setOpen(true); }} />
          <button type="button" className="linkbtn" onClick={() => { setQ(''); setOpen(true); }}>Clear</button>
        </label>
        {open && (
          <div className="pick-pop">
            <div className="pick-bar">Match {[['all', 'All'], ['name', 'Name'], ['skill', 'Skill'], ['product', 'Product']].map(([m, l]) => <button key={m} type="button" className="seg" aria-pressed={mode === m} onClick={() => setMode(m)}>{l}</button>)}</div>
            <div className="pick-list">
              {matches.length ? matches.map((i) => {
                const sk = splitList(i.skills);
                return (
                  <label key={i.id} htmlFor={'pk-' + i.id}>
                    <input type="checkbox" id={'pk-' + i.id} checked={value.includes(i.name)} onChange={() => toggle(i.name)} />
                    <span className="who2"><b>{i.name}</b><span>{i.email}{i.location && ` • ${i.location}`}</span>
                      <span className="chips">{sk.slice(0, 3).map((s) => <span key={s} className="tag">{s}</span>)}{sk.length > 3 && <span className="note">+{sk.length - 3} more</span>}</span></span>
                    {i.product && <span className="tag">{i.product}</span>}
                  </label>
                );
              }) : <p className="note" style={{ padding: 14, margin: 0 }}>No instructors match “{q}”.</p>}
            </div>
            <div className="pick-foot"><span>{value.length} instructor{value.length === 1 ? '' : 's'} selected</span>
              <button type="button" className="btn sm" onClick={() => { setOpen(false); setAdding(q.trim() && !q.includes('@') ? { name: q.trim() } : q.includes('@') ? { email: q.trim() } : {}); }}><Icon name="plus" small />{q.trim() && !matches.length ? `Add “${q.trim()}” as new` : 'New instructor'}</button>
              <button type="button" className="btn sm primary" onClick={() => setOpen(false)}>Done</button></div>
          </div>
        )}
      </div>
      <InstructorForm open={!!adding} preset={adding || {}} onClose={() => setAdding(null)}
        onSaved={(x) => { if (x?.name && !value.includes(x.name)) onChange([...value, x.name]); setQ(''); }} />
    </>
  );
}

const BULLET = /^\s*[•\-*]\s*/;
const EXERCISE = /^(exercise|lab|hands[- ]on(?: lab)?|activity|practical|workshop)\s*(\d+[a-z]?)?\s*[:.\-–—]\s*(.*)$/i;
const EX_DETAIL = /^(objective|goal|task|outcome|deliverable|scenario|steps?|duration)s?\s*[:\-–—]\s*(.*)$/i;

/** Lesson notes -> parts: { kind: 'head' | 'point' | 'exercise', ... }. An exercise collects the "Objective: …" lines after it. */
function noteParts(text) {
  const parts = [];
  for (const raw of String(text || '').split('\n')) {
    if (!raw.trim()) continue;
    const t = raw.replace(BULLET, '').trim(), last = parts[parts.length - 1];
    const ex = t.match(EXERCISE), det = t.match(EX_DETAIL);
    if (ex) parts.push({ kind: 'exercise', label: `${ex[1][0].toUpperCase()}${ex[1].slice(1).toLowerCase()}${ex[2] ? ' ' + ex[2] : ''}`, title: ex[3], details: [] });
    else if (last?.kind === 'exercise' && (det || /^\s{2,}/.test(raw))) last.details.push(det ? { label: det[1][0].toUpperCase() + det[1].slice(1).toLowerCase(), text: det[2] } : { text: t });
    else if (!BULLET.test(raw)) parts.push({ kind: 'head', text: t });
    else parts.push({ kind: 'point', text: t, sub: /^\s{2,}/.test(raw) });
  }
  return parts;
}
const noteCounts = (text) => { const p = noteParts(text); return { points: p.filter((x) => x.kind === 'point').length, exercises: p.filter((x) => x.kind === 'exercise').length }; };

/**
 * Lesson notes: plain lines become bold sub-headings (e.g. "Unit 1: …" inside a day), "•" lines become bullets,
 * and "Exercise N: …" with its "Objective: …" becomes a highlighted exercise box. `compact` shows just the sub-headings.
 */
export function LessonNotes({ text, compact }) {
  const parts = noteParts(text);
  if (compact) {
    const heads = parts.filter((p) => p.kind === 'head');
    if (heads.length) return <ul className="ln compact">{heads.map((h, i) => <li key={i} className="h">{h.text}</li>)}</ul>;
    const pts = parts.filter((p) => p.kind === 'point').slice(0, 3).map((p) => p.text);
    return <p className="note" style={{ margin: 0 }}>{pts.join(' · ')}{parts.length > 3 ? ' …' : ''}</p>;
  }
  return (
    <ul className="ln">{parts.map((p, i) => p.kind === 'exercise' ? (
      <li key={i} className="ex">
        <div className="ex-h"><span className="ex-tag"><Icon name="chip" small />{p.label}</span><b>{p.title}</b></div>
        {p.details.map((d, k) => <p key={k} className="ex-d">{d.label && <b>{d.label}: </b>}{d.text}</p>)}
      </li>
    ) : <li key={i} className={p.kind === 'head' ? 'h' : p.sub ? 'b sub' : 'b'}>{p.text}</li>)}</ul>
  );
}

/** A unit's questions and answers; each answer opens when its question is clicked. */
export function LessonQA({ items, title = 'Questions & answers' }) {
  if (!items?.length) return null;
  return (
    <div className="qa">
      <h4><Icon name="msg" small />{title} <span className="note">({items.length})</span></h4>
      {items.map((x, i) => (
        <details key={x.id || i} className="qa-item">
          <summary><span className="qa-q">Q{i + 1}</span>{x.q}</summary>
          <div className="qa-a">{x.a ? x.a.split('\n').map((line, k) => <p key={k}>{line}</p>) : <p className="note">No answer added yet.</p>}</div>
        </details>
      ))}
    </div>
  );
}

/** Edit a unit's questions and answers (inside the Edit lesson window). */
function QAEditor({ items, onChange }) {
  const list = items || [];
  const set = (i, k, v) => onChange(list.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const move = (i, d) => { const l = [...list]; [l[i], l[i + d]] = [l[i + d], l[i]]; onChange(l); };
  return (
    <fieldset className="qa-edit full">
      <legend>Questions &amp; answers <span className="note">({list.length})</span></legend>
      <p className="note" style={{ margin: 0 }}>Learners see these under the lesson; each answer opens when they click its question. Leave a question empty to remove it.</p>
      {list.map((x, i) => (
        <div key={x.id} className="qa-row">
          <span className="qa-q">Q{i + 1}</span>
          <div className="qa-fields">
            <label className="sr" htmlFor={'qa-q-' + x.id}>Question {i + 1}</label>
            <input id={'qa-q-' + x.id} placeholder="Question" value={x.q} onChange={(e) => set(i, 'q', e.target.value)} />
            <label className="sr" htmlFor={'qa-a-' + x.id}>Answer {i + 1}</label>
            <textarea id={'qa-a-' + x.id} rows={2} placeholder="Answer" value={x.a} onChange={(e) => set(i, 'a', e.target.value)} />
          </div>
          <div className="rowact">
            <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move question up" title="Move up"><Icon name="up" small /></button>
            <button type="button" onClick={() => move(i, 1)} disabled={i === list.length - 1} aria-label="Move question down" title="Move down"><Icon name="down" small /></button>
            <button type="button" className="del" onClick={() => onChange(list.filter((_, j) => j !== i))} aria-label={'Delete question ' + (i + 1)} title="Delete"><Icon name="trash" small /></button>
          </div>
        </div>
      ))}
      <div><button type="button" className="btn sm" onClick={() => onChange([...list, { id: 'new-' + Date.now(), q: '', a: '' }])} disabled={list.length >= 50}><Icon name="plus" small />Add question</button></div>
    </fieldset>
  );
}

/** Consecutive lessons that share a day form one group: [{ day, items: [{ l, i }] }] */
const groupByDay = (lessons) => lessons.reduce((g, l, i) => {
  const day = l.day || '', last = g[g.length - 1];
  if (last && last.day === day) last.items.push({ l, i }); else g.push({ day, items: [{ l, i }] });
  return g;
}, []);
const splitDay = (d) => { const m = d.match(/^(day\s*\d+)\s*[:\-–—]?\s*(.*)$/i); return m ? [m[1], m[2]] : ['', d]; };
const sumMins = (items) => items.reduce((a, { l }) => a + (+l.mins || 0), 0);

function Lessons({ lessons, onChange }) {
  const [title, setTitle] = useState('');
  const [mins, setMins] = useState('');
  const days = useMemo(() => [...new Set(lessons.map((l) => l.day || '').filter(Boolean))], [lessons]);
  const [newDay, setNewDay] = useState(null); // null = follow the last lesson's day
  const [err, setErr] = useState('');
  const [edit, setEdit] = useState(null); // { i, draft }
  const [del, setDel] = useState(null);
  const [closedDays, setClosedDays] = useState(() => new Set());
  const [openLessons, setOpenLessons] = useState(() => new Set());
  const total = lessons.reduce((a, l) => a + (+l.mins || 0), 0);
  const groups = groupByDay(lessons);
  const flip = (setter, key) => setter((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  // moving past the edge of a day moves the lesson into the neighbouring day instead of swapping
  const move = (i, d) => {
    const l = [...lessons], j = i + d;
    if ((l[j].day || '') !== (l[i].day || '')) l[i] = { ...l[i], day: l[j].day || '' }; else [l[i], l[j]] = [l[j], l[i]];
    onChange(l);
  };
  const dayForNew = newDay ?? (lessons[lessons.length - 1]?.day || '');
  const add = (e) => {
    e.preventDefault();
    if (!title.trim()) { setErr('Enter a lesson title.'); return; }
    const lesson = { id: 'new-' + Date.now(), day: dayForNew, title: title.trim(), mins: mins === '' ? '' : Math.max(0, +mins), video: '', attachment: '', article: '' };
    const lastOfDay = lessons.map((l) => l.day || '').lastIndexOf(dayForNew);
    const next = [...lessons];
    next.splice(lastOfDay < 0 ? next.length : lastOfDay + 1, 0, lesson); // keep it inside its day
    onChange(next);
    setTitle(''); setMins(''); setErr('');
  };
  const link = (url, label) => (isURL(url) ? <a href={url} target="_blank" rel="noopener noreferrer">{label}</a> : url);
  const allOpen = groups.every((g) => !closedDays.has(g.day)) && lessons.every((l) => openLessons.has(l.id));
  const toggleAll = () => {
    if (allOpen) { setOpenLessons(new Set()); setClosedDays(new Set(groups.map((g) => g.day))); }
    else { setOpenLessons(new Set(lessons.map((l) => l.id))); setClosedDays(new Set()); }
  };

  const lessonItem = ({ l, i }) => {
    const open = openLessons.has(l.id), { points: notes, exercises } = noteCounts(l.article);
    return (
      <article key={l.id} className={`acc-lesson${open ? ' open' : ''}`}>
        <div className="acc-lh">
          <button className="acc-toggle" onClick={() => flip(setOpenLessons, l.id)} aria-expanded={open}>
            <Icon name="right" small className="chev" />
            <span className="no">{i + 1}</span>
            <span className="tt"><b>{l.title}</b>
              <span className="meta"><span><Icon name="clock" small />{fmtMins(l.mins)}</span>{notes > 0 && <span><Icon name="file" small />{notes} point{notes > 1 ? 's' : ''}</span>}{exercises > 0 && <span className="m-ex"><Icon name="chip" small />{exercises} exercise{exercises > 1 ? 's' : ''}</span>}{l.qa?.length > 0 && <span><Icon name="msg" small />{l.qa.length} Q&amp;A</span>}{l.video && <span><Icon name="video" small />Video</span>}{l.attachment && <span><Icon name="clip" small />Attachment</span>}</span>
            </span>
          </button>
          <div className="rowact">
            <button onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move lesson up" title="Move up"><Icon name="up" small /></button>
            <button onClick={() => move(i, 1)} disabled={i === lessons.length - 1} aria-label="Move lesson down" title="Move down"><Icon name="down" small /></button>
            <button onClick={() => setEdit({ i, draft: { day: '', ...l, qa: (l.qa || []).map((x) => ({ ...x })) } })} aria-label="Edit lesson" title="Edit"><Icon name="edit" small /></button>
            <button className="del" onClick={() => setDel(i)} aria-label="Delete lesson" title="Delete"><Icon name="trash" small /></button>
          </div>
        </div>
        {open && (
          <div className="acc-lb">
            {l.article ? <LessonNotes text={l.article} /> : <p className="note" style={{ margin: 0 }}>No notes for this lesson yet. Use Edit to add them.</p>}
            {(l.video || l.attachment) && <div className="acc-links">{l.video && <span><Icon name="video" small />{link(l.video, 'Watch video')}</span>}{l.attachment && <span><Icon name="clip" small />{link(l.attachment, 'Attachment')}</span>}</div>}
            <LessonQA items={l.qa} />
          </div>
        )}
      </article>
    );
  };

  return (
    <section className="card">
      <form className="addrow" noValidate onSubmit={add}>
        <label className="sr" htmlFor="lTitle">New lesson or class title</label>
        <input className="t" id="lTitle" placeholder="New lesson / unit title…" autoComplete="off" value={title} onChange={(e) => setTitle(e.target.value)} />
        {days.length > 0 && (<>
          <label className="sr" htmlFor="lDay">Day</label>
          <select id="lDay" className="sel" value={dayForNew} onChange={(e) => setNewDay(e.target.value)}>
            {days.map((d) => <option key={d} value={d}>{splitDay(d)[0] || d}</option>)}<option value="">No day</option>
          </select>
        </>)}
        <label className="sr" htmlFor="lMins">Timeline in minutes</label>
        <input className="m" id="lMins" type="number" min="0" step="5" placeholder="Timeline (mins)" value={mins} onChange={(e) => setMins(e.target.value)} />
        <button className="btn primary" type="submit"><Icon name="plus" small />Add lesson</button>
      </form>
      <span className="err">{err}</span>
      {lessons.length ? (
        <>
          <div className="acc-bar">
            <div className="summary">{days.length > 0 && <span className="pill acc">{days.length} day{days.length > 1 ? 's' : ''}</span>}<span className="pill acc">{lessons.length} lesson{lessons.length > 1 ? 's' : ''}</span><span className="pill gone">{fmtMins(total)} total</span></div>
            <button className="linkbtn" onClick={toggleAll}>{allOpen ? 'Collapse all' : 'Expand all'}</button>
          </div>
          <div className="acc-list">{groups.map((g, gi) => {
            if (!g.day) return <div key={'nd' + gi} className="lessons">{g.items.map(lessonItem)}</div>;
            const open = !closedDays.has(g.day), [tag, name] = splitDay(g.day), m = sumMins(g.items);
            return (
              <section key={g.day + gi} className={`acc-day${open ? ' open' : ''}`}>
                <button className="acc-dh" onClick={() => flip(setClosedDays, g.day)} aria-expanded={open}>
                  <Icon name="right" small className="chev" />
                  {tag && <span className="dtag">{tag}</span>}
                  <b>{name || g.day}</b>
                  <span className="note">{g.items.length} lesson{g.items.length > 1 ? 's' : ''}{m ? ` · ${fmtMins(m)}` : ''}</span>
                </button>
                {open && <div className="lessons">{g.items.map(lessonItem)}</div>}
              </section>
            );
          })}</div>
        </>
      ) : <div className="empty"><b>No lessons defined for this course yet.</b><span>Add a lesson above, upload a Word outline, or import a Lessons sheet with Bulk import.</span></div>}
      <Dialog open={!!edit} wide title="Edit lesson" subtitle={edit ? `Lesson ${edit.i + 1} of ${lessons.length}` : ''} onClose={() => setEdit(null)}
        footer={<><button className="btn" onClick={() => setEdit(null)}>Cancel</button><button className="btn primary" type="submit" form="lessonForm">Save lesson</button></>}>
        {edit && (
          <form id="lessonForm" className="form" noValidate onSubmit={(e) => { e.preventDefault(); if (!edit.draft.title.trim()) return; const l = [...lessons]; l[edit.i] = { ...edit.draft, day: String(edit.draft.day || '').trim(), mins: edit.draft.mins === '' ? '' : Math.max(0, +edit.draft.mins), qa: (edit.draft.qa || []).map((x) => ({ ...x, q: x.q.trim(), a: x.a.trim() })).filter((x) => x.q) }; onChange(l); setEdit(null); }}>
            {[['title', 'Lesson / unit title', 'text', 'full'], ['day', 'Day (groups lessons, e.g. “Day 1: Foundations”)', 'text', 'full'], ['mins', 'Timeline (mins)', 'number', ''], ['video', 'Video link', 'text', ''], ['attachment', 'Attachment link', 'text', 'full'], ['article', 'Notes (one point per line, start with •)', 'textarea', 'full']].map(([k, label, type, cls]) => (
              <Field key={k} id={'le-' + k} label={label} type={type} className={cls} required={k === 'title'} value={edit.draft[k]} error={k === 'title' && !edit.draft.title.trim() ? 'Lesson title is required.' : ''}
                onChange={(v) => setEdit((s) => ({ ...s, draft: { ...s.draft, [k]: v } }))} />
            ))}
            <QAEditor items={edit.draft.qa} onChange={(qa) => setEdit((s) => ({ ...s, draft: { ...s.draft, qa } }))} />
          </form>
        )}
      </Dialog>
      <Confirm open={del != null} title="Delete lesson?" message={del != null ? `“${lessons[del]?.title}” will be removed when you save the course.` : ''} confirmLabel="Delete lesson"
        onClose={() => setDel(null)} onConfirm={() => { onChange(lessons.filter((_, i) => i !== del)); setDel(null); }} />
    </section>
  );
}

function Syllabus({ c, onGoLessons }) {
  const ls = c.lessons || [];
  if (!ls.length && !c.topics) return (
    <div className="cd-blank"><div className="bi"><Icon name="eye" /></div><h3>Syllabus preview</h3>
      <p>The syllabus is built from the topics, objectives and lessons. Add lessons in the Curriculum &amp; Lessons tab to see it here.</p>
      <button className="btn primary" onClick={onGoLessons}>Go to lessons</button></div>
  );
  const total = ls.reduce((a, l) => a + (+l.mins || 0), 0);
  const dayCount = new Set(ls.map((l) => l.day).filter(Boolean)).size;
  const lines = (t) => String(t || '').split('\n').map((x) => x.replace(/^[•\-*]\s*/, '').trim()).filter(Boolean);
  const tags = [c.delivery, c.duration !== '' && c.duration != null ? `${fmtDur(c.duration)}${c.hours ? ` · ${c.hours} h` : ''}` : '', c.skill, dayCount ? `${dayCount} days` : '', ls.length ? `${ls.length} lessons${total ? ` · ${fmtMins(total)}` : ""}` : ''].filter(Boolean);
  let run = 0;
  return (
    <section className="cd-syl">
      <div className="sh1">{c.code && <span className="ccode">{c.code}</span>}<span>Hazdemy · Learning Services</span></div>
      <h2>{c.name}</h2>
      <div className="meta"><span className="cd-spill" style={{ '--sc': STATUS_COLOR[c.status] || '#9a8f91' }}><i />{c.status || '—'}</span>{tags.map((t) => <span key={t} className="tagp">{t}</span>)}</div>
      {c.description && lines(c.description).map((p, i) => <p key={i}>{p}</p>)}
      {c.objectives && <><h4>What you’ll learn</h4>{isHtml(c.objectives) ? <RichView value={c.objectives} /> : <ol className="plain">{lines(c.objectives).map((o, i) => <li key={i}>{o}</li>)}</ol>}</>}
      {c.persona && <><h4>Who it’s for</h4><p style={{ whiteSpace: 'pre-line' }}>{c.persona}</p></>}
      {c.prereqs && <><h4>Prerequisites</h4><ul className="plain">{lines(c.prereqs).map((l, i) => <li key={i}>{isURL(l) ? <a href={l} target="_blank" rel="noopener noreferrer">{l}</a> : l}</li>)}</ul></>}
      <h4>Course outline</h4>
      {!ls.length && <RichView value={c.topics} />}
      {groupByDay(ls).map((g, gi) => {
        const [tag, name] = splitDay(g.day || '');
        return (
          <div key={g.day + gi} className="sd">
            {g.day && <b className="sdh">{tag ? `${tag} · ` : ''}{name || g.day}</b>}
            {g.items.map(({ l, i }) => {
              const begin = run; run += +l.mins || 0;
              return (
                <div key={l.id} className="sl">
                  <p className="slh"><b>{i + 1}. {l.title}</b>{+l.mins > 0 && <span className="tm">{fmtMins(l.mins)}{total ? ` · starts at ${begin ? fmtMins(begin) : '0 min'}` : ''}</span>}</p>
                  {l.article && <div className="art"><LessonNotes text={l.article} /></div>}
                  <LessonQA items={l.qa} />
                  {(l.video || l.attachment) && <div className="sll">
                    {l.video && (isURL(l.video) ? <a href={l.video} target="_blank" rel="noopener noreferrer"><Icon name="video" small /> Watch video</a> : <span>{l.video}</span>)}
                    {l.attachment && (isURL(l.attachment) ? <a href={l.attachment} target="_blank" rel="noopener noreferrer"><Icon name="clip" small /> Attachment</a> : <span>{l.attachment}</span>)}
                  </div>}
                </div>
              );
            })}
          </div>
        );
      })}
    </section>
  );
}

/** Learner reviews of this course, read live from the ratings feed. */
function Reviews({ id, r, batches }) {
  if (!r) {
    const next = (batches || []).filter((b) => b.status !== 'Cancelled' && b.startDate >= new Date().toISOString().slice(0, 10)).sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
    return (
      <div className="cd-blank"><div className="bi"><Icon name="star" /></div><h3>No learner reviews yet</h3>
        <p>Ratings show here as soon as a learner reviews this course.{next && <> The next batch starts <b>{new Date(next.startDate + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</b>.</>}</p>
        <div className="rv" aria-hidden="true">{[5, 4, 3, 2, 1].map((n) => <div key={n} className="rvr"><span>{n}★</span><span className="rvb"><i /></span><span>0</span></div>)}</div>
      </div>
    );
  }
  return (
    <section className="cd-rev">
      <div className="cd-rev-sum">
        <div className="avg"><b>{r.avg.toFixed(1)}</b><Feedback rating={r.avg} /><span className="note">{r.count} review{r.count === 1 ? '' : 's'}</span></div>
        <div className="rv">{r.stars.map((n, i) => (
          <div key={i} className="rvr"><span>{5 - i}★</span><span className="rvb on"><i style={{ width: (n / r.count) * 100 + '%' }} /></span><span>{n}</span></div>
        ))}</div>
      </div>
      <h3 className="crev-h3">Who rated this course</h3>
      <RaterList by={{ course: id }} />
    </section>
  );
}

/** An empty course with every field of the form, for "New course". Instructors start in Not Yet Developed. */
const emptyCourse = (admin) => ({
  ...Object.fromEntries(SECTIONS.flatMap((s) => s.f || []).map((f) => [f.k, ''])),
  id: '', status: admin ? 'Available' : 'Not Yet Developed', delivery: 'ILT', instructors: [], lessons: [], schedules: []
});
// a course's address next to the list page (keeps a ?as= on the instructor area)
const courseUrl = (back, id) => back.replace(/(\?|$)/, `/${id}$1`);

/**
 * The course page: every field, lessons, schedule, syllabus and reviews.
 * `create`: the same form for a new course; it's saved as a new course and then opens as a normal course page.
 * `back`: where Back / delete return to (the instructor area passes its own My Courses path).
 */
export default function CourseDetail({ back = '/courses', create = false }) {
  const isAdmin = useAuth().user?.role === 'Admin';
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const { courses, ratings, reload, loading } = useData();
  const rated = ratings.courses[id];
  const [blank] = useState(() => emptyCourse(isAdmin));
  const custom = useCustomFields().courses;
  const saved = create ? blank : courses.find((c) => c.id === id);
  const authorOnly = !isAdmin && saved?.teaching === false; // an instructor who doesn't teach this course: no batches
  // an instructor who isn't one of its Course Authors: the content is read-only (they can make a custom version, and manage their own batches if they teach it)
  const readOnly = !isAdmin && !create && saved?.canEdit === false;
  const leaving = useRef(false); // just created: open the new course without the unsaved-changes question
  // new course: a Word outline read into the form; its file is attached when the course is created
  const [outlineDoc, setOutlineDoc] = useState(null); // { token, filename }
  const [reading, setReading] = useState(false);
  const fileIn = useRef(null);
  const fillFromOutline = async (file) => {
    if (!file) return;
    setReading(true);
    try {
      const fd = new FormData(); fd.append('file', file);
      const r = await api.post('/api/outlines/fill', fd);
      setDraft((d) => {
        const next = { ...d };
        // what the outline says replaces the form, except a name or code already typed in
        for (const [k, v] of Object.entries(r.patch)) if (!((k === 'name' || k === 'code') && String(d[k] || '').trim())) next[k] = v;
        if (r.lessons.length) next.lessons = d.lessons.length ? [...d.lessons, ...r.lessons] : r.lessons;
        return next;
      });
      setDirty(true); setOutlineDoc({ token: r.token, filename: r.filename }); setTab('details');
      toast(`Filled from ${r.filename}${r.lessons.length ? ` · ${r.lessons.length} lessons` : ''}${r.warnings.length ? ` · ${r.warnings.join(' ')}` : ''}`);
    } catch (e) { toast(e.message); } finally { setReading(false); if (fileIn.current) fileIn.current.value = ''; }
  };
  const pickOutline = () => fileIn.current?.click();
  const [draft, setDraft] = useState(null);
  const [dirty, setDirty] = useState(false);
  const location = useLocation();
  const [tab, setTab] = useState(() => location.state?.tab || 'details'); // the Schedule page opens a course on its Schedule tab
  const [errors, setErrors] = useState({});
  // new course: show the code that will be made (the next in its platform's series, e.g. HAZ-DA-0073)
  const [autoCode, setAutoCode] = useState('');
  const platformNow = draft?.platform || '';
  useEffect(() => {
    if (!create) return undefined;
    if (!platformNow) { setAutoCode(''); return undefined; } // the code comes from the platform: none until one is chosen
    const t = setTimeout(() => api.get('/api/courses/next-code?platform=' + encodeURIComponent(platformNow)).then((r) => setAutoCode(r.code)).catch(() => setAutoCode('')), 250);
    return () => clearTimeout(t);
  }, [create, platformNow]);
  const [busy, setBusy] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(() => !!location.state?.custom); // "Create custom version" from My Courses opens it straight away
  const [pdfOpen, setPdfOpen] = useState(false);
  // learner sign-ins made for new emails on the batches (after creating, they come along with the page change)
  const [accounts, setAccounts] = useState(() => location.state?.accounts || null);

  useEffect(() => { if (saved && (!draft || draft.id !== saved.id)) { setDraft(structuredClone(saved)); setDirty(false); setErrors({}); setTab(location.state?.tab || 'details'); } }, [saved, draft]); // eslint-disable-line react-hooks/exhaustive-deps
  // the course changed on the server (another tab, an import…) and nothing is being edited here: show the new version
  useEffect(() => { if (saved && draft && draft.id === saved.id && !dirty) setDraft(structuredClone(saved)); }, [saved]); // eslint-disable-line react-hooks/exhaustive-deps
  const blocker = useBlocker(({ currentLocation, nextLocation }) => !leaving.current && dirty && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    const h = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', h); return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  // editing the Course Topics rebuilds Curriculum & Lessons from them (days, lessons and their points), shortly after
  // typing stops; lessons keep their videos and attachments. Topics with no days or lessons in them leave the lessons alone.
  const topicsTimer = useRef(null), draftRef = useRef(null);
  draftRef.current = draft;
  const [lessonsSynced, setLessonsSynced] = useState(0); // lessons made from the topics, for the note under the editor
  const syncLessons = (topics) => {
    clearTimeout(topicsTimer.current);
    topicsTimer.current = setTimeout(async () => {
      try {
        const r = await api.post('/api/courses/lessons-from-topics', { topics, lessons: draftRef.current?.lessons || [] });
        if (!r.lessons?.length) { setLessonsSynced(0); return; }
        setDraft((d) => (d && d.topics === topics ? { ...d, lessons: r.lessons } : d));
        setLessonsSynced(r.lessons.length);
      } catch { /* keep the lessons as they are */ }
    }, 700);
  };
  useEffect(() => () => clearTimeout(topicsTimer.current), []);
  const patch = (o) => { setDraft((d) => ({ ...d, ...o })); setDirty(true); };
  // the site's payment currency, shown next to the course price
  const [currency, setCurrency] = useState('USD');
  useEffect(() => { api.get('/api/learn/payments/config').then((r) => r?.currency && setCurrency(r.currency)).catch(() => {}); }, []);
  const set = (k) => (v) => {
    setDraft((d) => ({ ...d, [k]: v })); setDirty(true);
    if (k === 'topics' && v !== (draft?.topics ?? '')) syncLessons(v);
  };
  const save = async () => {
    // a new course needs its platform: the course code is made from it
    if (create && !draft.platform) { setErrors({ platform: 'Choose the platform: the course code is made from it.' }); setTab('details'); toast('Choose the platform first'); return false; }
    setBusy(true); setErrors({});
    try {
      if (create) {
        const c = await api.post('/api/courses', { ...draft, code: '', outlineToken: outlineDoc?.token }); // the server makes the code
        leaving.current = true; setDirty(false);
        await reload(['courses', 'instructors', 'activity']);
        toast('Created ' + c.name); nav(courseUrl(back, c.id), { replace: true, state: c.accounts?.length ? { accounts: c.accounts } : undefined }); return true;
      }
      const { author: _author, authors: _authors, authorText: _text, ...body } = draft; // authors are set in the Course Author card
      const r = await api.put('/api/courses/' + id, body);
      setDirty(false); await reload(['courses', 'instructors', 'activity', 'users']); setDraft(null); toast('Saved ' + draft.name);
      if (r.accounts?.length) setAccounts(r.accounts);
      return true;
    } catch (e) {
      setErrors(e.fields || {});
      const first = e.fields && Object.keys(e.fields)[0];
      if (first === 'schedules') { setTab('schedule'); toast(`Not ${create ? 'created' : 'saved'}. ` + e.fields.schedules); }
      else if (first) {
        setTab('details');
        const label = LBL[first] || first;
        toast(`Not ${create ? 'created' : 'saved'}. ${label}: ${e.fields[first]}`);
        // the field may be far down the page: bring it into view
        setTimeout(() => { const el = document.getElementById('d-' + first); el?.scrollIntoView({ behavior: 'smooth', block: 'center' }); el?.focus({ preventScroll: true }); }, 50);
      } else { setTab('details'); toast(e.message); }
      return false;
    } finally { setBusy(false); }
  };
  useEffect(() => {
    const k = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); if (dirty && !busy) save(); } };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  });

  const [custOn, setCustOn] = useState(false);
  const custShown = custOn || !!draft?.customFor;
  const [linkEdit, setLinkEdit] = useState(false);
  const active = useActiveSection([tab, !!draft]);

  if (loading && !create) return <p className="note">Loading…</p>;
  if (!saved) return <div className="empty"><b>Course not found</b><span>It may have been deleted.</span><button className="btn sm" onClick={() => nav(back)}>Back to courses</button></div>;
  if (!draft) return null;

  const code = create ? autoCode : draft.code;
  const peopleN = !isAdmin ? null : create ? [draft.instructors.length ? 1 : 0, 1]
    : [[(saved.authors || []).length || saved.authorText, (saved.ipOwners || []).length, draft.instructors.length].filter(Boolean).length, 3];
  const cards = CARDS.filter((c) => !c.people || isAdmin);
  const secs = cards.map((c) => ({ ...c, n: c.people ? peopleN : [c.k.filter((k) => filled(draft[k])).length, c.k.length] }));
  const gaps = cards.flatMap((c) => (c.people
    ? [['caQ', 'Course author', (saved.authors || []).length || saved.authorText], ['ipQ', 'IP owner (people)', (saved.ipOwners || []).length], ['pickQ', 'Instructors', draft.instructors.length]].filter((x) => !x[2]).map(([k, l]) => ({ k, l }))
    : c.k.filter((k) => !filled(draft[k])).map((k) => ({ k: 'd-' + k, l: LBL[k] }))));
  const reqs = [
    { l: 'Course name', ok: filled(draft.name), need: true, s: 'Required' },
    { l: 'Platform', ok: !!draft.platform, need: true, s: 'Sets the code' },
    { l: 'Instructor', ok: draft.instructors.length > 0, s: 'Optional' },
    { l: 'Outline status', ok: !!draft.outlineStatus, s: 'Optional' }
  ];
  const showRail = tab === 'details';
  const upcomingN = (draft.schedules || []).filter((b) => b.endDate >= new Date().toISOString().slice(0, 10)).length;
  const TABS = [['details', 'file', create ? 'Course details' : 'Details'], ['lessons', 'book', 'Curriculum & Lessons', draft.lessons.length], !authorOnly && ['schedule', 'clock', 'Schedule', upcomingN], ['syllabus', 'eye', create ? 'Syllabus preview' : 'Syllabus'], !create && ['reviews', 'star', 'Reviews', rated?.count]].filter(Boolean);
  const fld = (k, extra = {}) => <Field key={k} id={'d-' + k} labelClass="lbl" label={LBL[k]} value={draft[k]} onChange={set(k)} error={errors[k]} {...extra} />;
  const pdf = () => { if (dirty) toast('Save your changes first, so the PDF includes them'); else setPdfOpen(true); };
  const menu = [
    !readOnly && { l: 'Upload outline', i: 'file', on: () => setOutlineOpen(true), off: dirty, t: dirty ? 'Save your changes first' : 'Read a Word outline into this course' },
    { l: 'Download PDF', i: 'download', on: pdf, t: dirty ? 'Save your changes first so the PDF includes them' : 'Download this course as a PDF' },
    !readOnly && { l: 'Custom version', i: 'people', on: () => setCustomOpen(true), off: dirty, t: dirty ? 'Save your changes first' : 'Copy this course for one client' },
    isAdmin && { sep: true },
    isAdmin && { l: 'Delete course', i: 'trash', on: () => setConfirmDel(true), danger: true }
  ].filter(Boolean);

  const body = (id) => {
    switch (id) {
      case 'core': return (
        <div className="g3">
          {fld('name', { className: 'w2 cd-big', required: true, placeholder: create ? 'e.g. Data Quality Lifecycle using IBM Cloud Pak for Data' : '' })}
          <StatusSelect id="d-status" value={draft.status} options={STATUSES} onChange={set('status')} error={errors.status} />
          {create ? <PlatformCards value={draft.platform} onChange={set('platform')} error={errors.platform} />
            : fld('platform')}
          {create ? (
            <div className="fg"><span className="lbl">Course code</span>
              <div className="cd-code" id="d-code" aria-live="polite">{autoCode ? <b>{autoCode}</b> : <span className="ph">Choose the platform first</span>}</div>
              <span className="note">Made automatically when you create the course.</span></div>
          ) : fld('code', { required: true, className: 'cd-mono' })}
          <CodeTags id="d-ibmCode" label={LBL.ibmCode} value={draft.ibmCode} onChange={set('ibmCode')} />
          {fld('pmt', { placeholder: 'e.g. Yes / No / Planned' })}
          {fld('vendor', { placeholder: 'e.g. IBM' })}
          {fld('portfolio', { placeholder: 'e.g. watsonx' })}
          {fld('product', { placeholder: 'e.g. watsonx.data intelligence' })}
          <div className="fg wf"><span className="lbl">Custom version</span>
            <div className="cd-custrow">
              {!create && !saved?.customFor ? (<>
                {/* a standard course: the switch makes a custom copy for a client, same as the Custom version button */}
                <label className="cd-sw" title={dirty ? 'Save your changes first' : 'Copy this course for one client'}><input type="checkbox" checked={customOpen} disabled={dirty} onChange={() => setCustomOpen(true)} /><span />Custom version for a client</label>
                <span className="note">{dirty ? 'Save your changes first.' : 'Makes a copy of this course for one client.'}</span>
              </>) : (
              <label className="cd-sw"><input type="checkbox" checked={custShown} onChange={(e) => { setCustOn(e.target.checked); if (!e.target.checked && draft.customFor) set('customFor')(''); }} /><span />Custom version for a client</label>)}
              {custShown && (create || saved?.customFor) && <><label className="sr" htmlFor="d-customFor">Client name</label><input id="d-customFor" className="cd-in" placeholder="Client name" value={draft.customFor || ''} onChange={(e) => set('customFor')(e.target.value)} /></>}
            </div></div>
        </div>
      );
      case 'people': return (
        <div className="cd-ppl">
          <CourseAuthors course={saved} create={create} />
          <CourseIpOwners course={saved} create={create} />
          <div className="pbox" style={{ '--pc': '#0f9488' }}>
            <div className="pt"><i><Icon name="people" small /></i>Instructors &amp; faculty<small>{draft.instructors.length} assigned</small></div>
            <InstructorPicker value={draft.instructors} onChange={set('instructors')} />
          </div>
        </div>
      );
      case 'delivery': return (
        <div className="g4">
          <Seg id="d-delivery" className="w2" label={LBL.delivery} value={draft.delivery} options={['ILT', 'VILT', 'Self-paced', 'Blended']} onChange={set('delivery')} />
          <Stepper id="d-duration" label={LBL.duration} step={0.5} value={draft.duration} onChange={set('duration')} error={errors.duration} />
          <Stepper id="d-hours" label={LBL.hours} value={draft.hours} onChange={set('hours')} error={errors.hours} />
          <OutlineSteps value={draft.outlineStatus} onChange={set('outlineStatus')} />
          <div className="fg wf"><label className="lbl" htmlFor="d-outline">{LBL.outline}</label>
            {isURL(draft.outline) && !linkEdit ? (
              <div className="cd-file"><span className="fi">DOCX</span>
                <div style={{ minWidth: 0 }}><b>{decodeURIComponent(String(draft.outline).split('/').pop())}</b><small>Linked outline · used for topics and objectives</small></div>
                <a className="btn sm" href={draft.outline} target="_blank" rel="noopener noreferrer">Open</a>
                <button type="button" className="btn sm ghost" onClick={() => setLinkEdit(true)}>Change link</button>
              </div>
            ) : <input id="d-outline" className="cd-in" value={draft.outline || ''} placeholder="https://… or document name" onChange={(e) => set('outline')(e.target.value)} />}
          </div>
        </div>
      );
      case 'topics': return (<>
        {!readOnly && <OutlineDrop title={create && outlineDoc ? outlineDoc.filename : 'Drop a Word outline here'}
          sub={create && outlineDoc ? 'Attached · it becomes the course outline when you create the course' : '.docx or .doc · topics, objectives and lessons are filled from it'}
          onPick={create ? pickOutline : () => { if (dirty) toast('Save your changes first'); else setOutlineOpen(true); }} onFile={create ? fillFromOutline : undefined}
          disabled={create && reading} busyLabel={reading ? 'Reading…' : undefined} />}
        <RichText id="d-topics" labelClass="lbl" label={LBL.topics} placeholder="Add the topics covered, or upload a Word outline…" value={draft.topics} onChange={set('topics')} readOnly={readOnly} />
        {lessonsSynced > 0 && <p className="note topics-sync"><Icon name="check" small />Curriculum &amp; Lessons now follows these topics: {lessonsSynced} lesson{lessonsSynced === 1 ? '' : 's'}. Save to keep the change.</p>}
      </>);
      case 'objectives': return <RichText id="d-objectives" labelClass="lbl" label={LBL.objectives} placeholder="What learners will be able to do…" value={draft.objectives} onChange={set('objectives')} readOnly={readOnly} />;
      case 'audience': return (
        <div className="g3">
          {fld('description', { type: 'textarea', className: 'wf', placeholder: 'A short summary learners will see in the catalog' })}
          <Seg id="d-skill" label={LBL.skill} value={draft.skill} options={SKILLS} onChange={set('skill')} />
          <Stepper id="d-maxStudents" label={LBL.maxStudents} value={draft.maxStudents} onChange={set('maxStudents')} placeholder="Not set" error={errors.maxStudents} />
          {fld('persona', { type: 'textarea', className: 'cd-short', placeholder: 'e.g. Data engineer' })}
          {fld('prereqs', { type: 'textarea', className: 'w2 cd-short', placeholder: 'e.g. SQL basics' })}
          {fld('labConfig', { placeholder: 'e.g. 1 VM per learner, 16 GB' })}
          {fld('deliveryNotes', { type: 'textarea', className: 'wf cd-short', placeholder: 'Notes for the instructor' })}
        </div>
      );
      case 'ops': return (
        <div className="g4">
          <Seg id="d-labLocation" className="w2" label={LBL.labLocation} value={draft.labLocation} options={LABLOC} onChange={set('labLocation')} />
          <Seg id="d-ipOwner" className="w2" label={LBL.ipOwner} value={draft.ipOwner} options={IPOWN} onChange={set('ipOwner')} />
          {[['planned', '#e8a54b'], ['release', '#16a34a'], ['retire', '#8a8486'], ['ibmRetire', '#4f5fd8']].map(([k, col]) => (
            <DateField key={k} id={'d-' + k} label={LBL[k]} color={col} value={draft[k]} onChange={set(k)} error={errors[k]} />
          ))}
        </div>
      );
      case 'money': return (
        <div className="g3">
          <PriceBox c={draft} onPatch={patch} error={errors.price} readOnly={readOnly || !isAdmin} currency={currency} />
          {fld('meetingLink', { className: 'w2', type: 'url', placeholder: 'https://zoom.us/j/…' })}
          <p className="note cd-meetnote">Enrolled learners, free or paid, get a <b>Join class</b> button with this link. A batch’s own link (Schedule tab) is used instead for learners in that batch.</p>
          {fld('dailyRate', { placeholder: '0' })}{fld('materialsCost', { placeholder: '0' })}{fld('labCost', { placeholder: '0' })}
          <CostLine c={draft} />
          {fld('learningPath', { placeholder: 'e.g. Data Engineer path' })}{fld('badge', { placeholder: 'Badge name' })}{fld('certification', { placeholder: 'Certification name' })}
          {fld('recordSource', { className: 'w2', placeholder: 'e.g. Imported from catalog sheet' })}
          {fld('notes', { type: 'textarea', className: 'wf cd-short', placeholder: 'Anything else the team should know' })}
        </div>
      );
      default: return null;
    }
  };

  return (
    <div className={`cd${create ? ' cd-new' : ''}`}>
      {create && (
        <section className="cd-ph">
          <button className="cd-backp" onClick={() => nav(back)}><Icon name="back" small />Courses</button>
          <h1>New course</h1>
          <span className="cd-spill" style={{ '--sc': STATUS_COLOR[draft.status] || '#9a8f91' }}><i />{draft.status}</span>
          <span className="sp" />
          <input ref={fileIn} type="file" accept=".docx,.doc" hidden onChange={(e) => fillFromOutline(e.target.files[0])} />
          <button className="btn" onClick={pickOutline} disabled={reading} title="Fill this form from a Word outline (.docx, .doc)"><Icon name="file" small />{reading ? 'Reading…' : 'Upload outline'}</button>
          <button className="btn ghost" onClick={() => nav(back)}>Cancel</button>
          <button className="btn primary" onClick={save} disabled={busy}><Icon name="plus" small />{busy ? 'Creating…' : 'Create course'}</button>
        </section>
      )}
      {readOnly && (
        <div className="ro-note" role="note"><Icon name="eye" small />
          <span><b>View only.</b> {saved?.teaching ? 'You teach this course, but only its Course Authors edit the content.' : 'You’re qualified to teach this course, but only its Course Authors edit the content.'}
            {' '}To adapt it, <button type="button" className="linkbtn" onClick={() => setCustomOpen(true)}>create a custom version</button>: it’s yours to edit.{saved?.teaching ? ' You can still manage your batches on the Schedule tab.' : ''}</span>
        </div>
      )}
      {!create && <CustomVersions course={saved} back={back} />}
      <InstructorAccounts who="learner" accounts={accounts} onClose={() => { setAccounts(null); if (location.state?.accounts) nav(location.pathname, { replace: true }); }} />
      {!create && <CoursePdfDialog ids={pdfOpen ? [id] : null} onClose={() => setPdfOpen(false)} />}
      {create && outlineDoc && (
        <div className="cv-bar nc-doc"><span className="cv-for"><Icon name="file" small />Filled from <b>{outlineDoc.filename}</b> · the file is attached as the course outline when you create the course. Check the fields below.</span>
          <button type="button" className="linkbtn" onClick={() => setOutlineDoc(null)} title="Keep the filled-in fields but don't attach the file">Don't attach</button></div>
      )}

      <div className={`cd-main${showRail ? '' : ' full'}`}>
        <div className="cd-col">
          <div className="cd-trow">
            {!create && <button type="button" className="cd-back" onClick={() => nav(back)} aria-label="Back to courses" title="Back to courses"><Icon name="back" small /></button>}
            <div className="cd-tabs" role="tablist" aria-label="Course sections">
              {TABS.map(([t, ic, l, n]) => (
                <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}><Icon name={ic} small />{l}{n ? <span className="n">{n}</span> : null}</button>
              ))}
            </div>
            {!create && (
              <div className="cd-acts">
                {dirty && <span className="cd-dirty"><i />Unsaved changes</span>}
                {readOnly && <button className="btn primary" onClick={() => setCustomOpen(true)} disabled={dirty}><Icon name="people" small />Create custom version</button>}
                <MoreMenu items={menu} />
                {(!readOnly || saved?.teaching) && <button className={`btn${readOnly ? '' : ' primary'}`} onClick={save} disabled={busy || (readOnly && !dirty)}><Icon name="save" small />{readOnly ? 'Save batches' : 'Save changes'}</button>}
              </div>
            )}
          </div>

          {tab !== 'schedule' && tab !== 'details' && !authorOnly && <NextBatchBar batches={draft.schedules} onAll={() => setTab('schedule')} allLabel="Manage schedule"
            none={<button type="button" className="nb nb-none" onClick={() => setTab('schedule')}><Icon name="cal" small />No upcoming batch scheduled. <b>Add one</b></button>} />}

          {/* who teaches a course is the admin's to set and see: instructors don't get the People section */}
          <fieldset className="ro-fs" disabled={readOnly}>
            {tab === 'details' && (
              <div className="cd-form">
                {secs.map((s) => (
                  <Sec key={s.id} id={s.id} title={s.t} desc={s.people && create ? 'Instructors can be linked now. Authors and IP owners are added after the course is created.' : s.d} count={s.n} active={active === s.id}>{body(s.id)}</Sec>
                ))}
                {custom.length > 0 && (
                  <Sec id="extra" title="Additional fields" desc={`${custom.length} added from spreadsheet imports`}>
                    <div className="g3">{custom.map((f) => (
                      <Field key={f.key} id={'d-' + f.key} labelClass="lbl" label={f.label} value={draft.extra?.[f.key] || ''} onChange={(v) => { setDraft((d) => ({ ...d, extra: { ...(d.extra || {}), [f.key]: v } })); setDirty(true); }} />
                    ))}</div>
                  </Sec>
                )}
              </div>
            )}
            {tab === 'lessons' && <Lessons lessons={draft.lessons} onChange={set('lessons')} />}
          </fieldset>
          {tab === 'schedule' && !authorOnly && <ScheduleEditor course={draft} onChange={set('schedules')} error={errors.schedules} />}
          {tab === 'syllabus' && <Syllabus c={draft} onGoLessons={() => setTab('lessons')} />}
          {tab === 'reviews' && <Reviews id={id} r={rated} batches={draft.schedules} />}
        </div>

        {showRail && (
          <aside className="cd-rail" aria-label="Course summary">
            <PreviewCard c={draft} code={code} showBatch={!create && !authorOnly} onManage={() => setTab('schedule')} />
            <Completeness secs={secs.map((s) => ({ ...s, short: s.s }))} gaps={create ? null : gaps} reqs={create ? reqs : null} active={active}
              onJump={(sid) => document.getElementById('sec-' + sid)?.scrollIntoView({ behavior: 'smooth', block: 'start' })} onGap={jumpTo} />
          </aside>
        )}
      </div>

      {!create && <CustomVersionDialog open={customOpen} course={saved} back={back} onClose={() => setCustomOpen(false)} />}
      {!create && <OutlineDialog open={outlineOpen} courseId={id} onClose={() => setOutlineOpen(false)} onDone={() => { setDraft(null); }} />}
      <Confirm open={confirmDel} title="Delete course?" message={`This removes ${draft.name} from Hazdemy.${draft.lessons.length ? ` Its ${draft.lessons.length} lessons will be deleted too.` : ''}`} confirmLabel="Delete course" busy={busy}
        onClose={() => setConfirmDel(false)} onConfirm={async () => { setBusy(true); await api.del('/api/courses/' + id); setDirty(false); await reload(['courses', 'activity']); setBusy(false); toast('Deleted ' + draft.name); nav(back); }} />
      <Dialog open={blocker.state === 'blocked'} title={create ? 'Discard this new course?' : 'Discard unsaved changes?'} subtitle={create ? 'It hasn’t been created yet, so what you entered will be lost.' : `You have changes to ${draft.name} that aren’t saved.`} onClose={() => blocker.reset?.()}
        footer={<>
          <button className="btn" onClick={() => blocker.reset?.()}>Keep editing</button>
          <button className="btn" onClick={() => { setDirty(false); blocker.proceed?.(); }}>Discard changes</button>
          {!create && <button className="btn primary" onClick={async () => { if (await save()) blocker.proceed?.(); else blocker.reset?.(); }}><Icon name="save" small />Save and continue</button>}
        </>} />
    </div>
  );
}

/** "More" menu: the less-used course actions. */
function MoreMenu({ items }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const out = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', out); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', out); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div className="cd-menu" ref={box}>
      <button type="button" className="btn" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen((o) => !o)}>More<Icon name="down" small /></button>
      {open && (
        <div className="cd-mlist" role="menu">
          {items.map((x, i) => (x.sep ? <hr key={i} /> : (
            <button key={x.l} type="button" role="menuitem" className={x.danger ? 'danger' : ''} disabled={x.off} title={x.t} onClick={() => { setOpen(false); x.on(); }}><Icon name={x.i} small />{x.l}</button>
          )))}
        </div>
      )}
    </div>
  );
}
