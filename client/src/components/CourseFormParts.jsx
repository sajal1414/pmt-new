import { useEffect, useState } from 'react';
import Icon from './Icon.jsx';
import { upcoming } from './BatchList.jsx';
import { timesIn } from '../lib/timezones.js';
import { AREA_COLOR, CODE_PLATFORMS, OUTLINE, platformIcon, platformTone } from '../lib/constants.js';

/* Pieces of the course page (details form + right-hand summary), from the Hazdemy course designs. */

export const STATUS_COLOR = { Backlog: '#b98a8f', Pipeline: '#e8a54b', 'In Development': '#e87c84', Available: '#16a34a', Retired: '#8a8486', Draft: '#9a8f91', 'In Progress': '#2f7fd8', 'For Review': '#6d4fd8', 'Updated Version': '#0f9488', Published: '#15803d', Custom: '#4f5fd8', Lockheed: '#475569' };
const PLAT_COLOR = { 'Data & AI': '#8f1d24', Sustainability: '#c0267a', Security: '#d9671a', Automation: '#0f9488', 'IT Infrastructure': '#4f5fd8', Other: '#a39a9c' };
export const platColor = (p) => PLAT_COLOR[p] || AREA_COLOR[platformTone(p)] || '#8f1d24';
const OUTLINE_COLOR = ['#d62f3a', '#e87c84', '#e8a54b', '#4f5fd8', '#16a34a'];

/** Is a field filled? Rich text counts only when it has words. */
export const filled = (v) => (Array.isArray(v) ? v.length > 0 : String(v ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').trim() !== '');
const num = (v) => { const n = parseFloat(String(v ?? '').replace(/[^0-9.]/g, '')); return Number.isFinite(n) ? n : 0; };
const money = (n) => '$' + Math.round(n).toLocaleString('en-US');

/** A card of the form: title, one line on what it holds, and "filled / total" on the right. */
export function Sec({ id, title, desc, count, children, active }) {
  return (
    <section className={`cd-sec${active ? ' act' : ''}`} id={'sec-' + id} data-sec={id}>
      <div className="cd-sh"><div><h2>{title}</h2>{desc && <p>{desc}</p>}</div>
        {count && <span className={`cd-cnt${count[0] === count[1] ? ' full' : ''}`}>{count[0]} / {count[1]}</span>}</div>
      {children}
    </section>
  );
}

/** Pill buttons for a short list of choices. A value not in the list (from an import) is shown too. Click the chosen one again to clear it. */
export function Seg({ id, label, value, options, onChange, clear = true, error, className = "" }) {
  const list = value && !options.includes(value) ? [...options, value] : options;
  return (
    <div className={`fg ${className}`}>
      <span className="lbl" id={id + '-l'}>{label}</span>
      <div className="cd-seg" role="group" aria-labelledby={id + '-l'} id={id}>
        {list.map((o) => <button key={o} type="button" aria-pressed={value === o} onClick={() => onChange(value === o && clear ? '' : o)}>{o}</button>)}
      </div>
      {error && <span className="err">{error}</span>}
    </div>
  );
}

/** A number with − / + buttons. */
export function Stepper({ id, label, value, step = 1, onChange, placeholder = '0', error }) {
  const bump = (d) => { const n = Math.max(0, Math.round(((+value || 0) + d * step) * 100) / 100); onChange(String(n)); };
  return (
    <div className="fg">
      <label className="lbl" htmlFor={id}>{label}</label>
      <div className="cd-num">
        <button type="button" onClick={() => bump(-1)} aria-label={`Less: ${label}`}>−</button>
        <input id={id} type="number" min="0" step="any" value={value ?? ''} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} aria-invalid={error ? 'true' : 'false'} />
        <button type="button" onClick={() => bump(1)} aria-label={`More: ${label}`}>+</button>
      </div>
      {error && <span className="err">{error}</span>}
    </div>
  );
}

/** Course outline status as five steps; click the current step again to clear it. */
export function OutlineSteps({ value, onChange }) {
  const at = OUTLINE.findIndex((o) => o.toLowerCase() === String(value || '').toLowerCase());
  return (
    <div className="fg wf">
      <span className="lbl" id="d-outlineStatus-l">Course outline status{at < 0 && value ? <span className="note"> · now “{value}”</span> : null}</span>
      <div className="cd-ost" role="group" aria-labelledby="d-outlineStatus-l" id="d-outlineStatus">
        <span className="bar" style={{ width: at <= 0 ? 0 : `${(at / 4) * 80}%` }} />
        {OUTLINE.map((o, i) => (
          <button key={o} type="button" style={{ '--oc': OUTLINE_COLOR[i] }} className={`${at >= 0 && i <= at ? 'done' : ''}${i === at ? ' cur' : ''}`} aria-pressed={i === at} onClick={() => onChange(i === at ? '' : o)}>
            <i>{i + 1}</i>{o}
          </button>
        ))}
      </div>
    </div>
  );
}

/** IBM course codes as tags (stored as "A, B, C"). */
export function CodeTags({ id, label, value, onChange }) {
  const [q, setQ] = useState('');
  const tags = String(value || '').split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean);
  const put = (list) => onChange([...new Set(list)].join(', '));
  const add = () => { const n = q.split(/[,\s]+/).map((s) => s.trim().toUpperCase()).filter(Boolean); if (n.length) put([...tags, ...n]); setQ(''); };
  return (
    <div className="fg">
      <label className="lbl" htmlFor={id}>{label}</label>
      <div className="cd-tags" onClick={(e) => { if (e.target === e.currentTarget) document.getElementById(id)?.focus(); }}>
        {tags.map((t) => <span key={t} className="cd-tag">{t}<button type="button" onClick={() => put(tags.filter((x) => x !== t))} aria-label={'Remove ' + t}><Icon name="x" small /></button></span>)}
        <input id={id} value={q} placeholder={tags.length ? 'Add code' : 'e.g. 6X101G, then Enter'} autoComplete="off" onChange={(e) => setQ(e.target.value)} onBlur={add}
          onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ',') && q.trim()) { e.preventDefault(); add(); } else if (e.key === 'Backspace' && !q && tags.length) put(tags.slice(0, -1)); }} />
      </div>
    </div>
  );
}

/** Status select with its colour dot. */
export function StatusSelect({ id, value, options, onChange, error }) {
  return (
    <div className="fg">
      <label className="lbl" htmlFor={id}>Status<i aria-hidden="true"> *</i></label>
      <div className="cd-dsel" style={{ '--sc': STATUS_COLOR[value] || '#9a8f91' }}><i />
        <select id={id} value={value || ''} onChange={(e) => onChange(e.target.value)} aria-invalid={error ? 'true' : 'false'}>
          {(value && !options.includes(value) ? [value, ...options] : options).map((o) => <option key={o}>{o}</option>)}
        </select>
      </div>
      {error && <span className="err">{error}</span>}
    </div>
  );
}

/** New course: the platform as six cards; picking one makes the course code. */
export function PlatformCards({ value, onChange, error }) {
  return (
    <div className="fg wf">
      <span className="lbl" id="d-platform-l">Platform<i aria-hidden="true"> *</i></span>
      <div className="cd-plats" role="radiogroup" aria-labelledby="d-platform-l" id="d-platform">
        {CODE_PLATFORMS.map(([p, k]) => (
          <button key={p} type="button" role="radio" aria-checked={value === p} className="cd-plat" style={{ '--pc': platColor(p) }} onClick={() => onChange(p)}>
            <span className="pi"><Icon name={platformIcon(p)} small /></span><b>{p}</b><small>HAZ-{k}-…</small>
            <span className="tick"><Icon name="check" small /></span>
          </button>
        ))}
      </div>
      {error && <span className="err">{error}</span>}
    </div>
  );
}

/** A date with a colour dot. */
export function DateField({ id, label, value, onChange, color, error }) {
  return (
    <div className="fg">
      <label className="lbl" htmlFor={id}>{label}</label>
      <div className="cd-dt" style={{ '--mc': color }}><input id={id} type="date" value={value || ''} onChange={(e) => onChange(e.target.value)} aria-invalid={error ? 'true' : 'false'} /></div>
      {error && <span className="err">{error}</span>}
    </div>
  );
}

/** "Estimated cost per run" from the daily rate, days and the two costs. */
export function CostLine({ c }) {
  const r = num(c.dailyRate), d = num(c.duration), m = num(c.materialsCost), l = num(c.labCost);
  return (
    <p className="cd-costl wf">Estimated cost per run <b>{money(r * d + m + l)}</b>
      <span>{r || m || l ? `${money(r)} × ${d} day${d === 1 ? '' : 's'} + ${money(m)} materials + ${money(l)} lab` : 'Add a daily rate and costs to estimate a run'}</span></p>
  );
}

/** A drop zone for a Word outline. */
export function OutlineDrop({ title, sub, onPick, onFile, disabled, busyLabel }) {
  const [over, setOver] = useState(false);
  const drop = (e) => { e.preventDefault(); setOver(false); if (disabled) return; const f = e.dataTransfer.files?.[0]; if (f) (onFile || onPick)(f); };
  return (
    <div className={`cd-drop${over ? ' over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
      <span className="di"><Icon name="upload" small /></span>
      <div><b>{title}</b><p>{sub}</p></div>
      <button className="btn sm" type="button" onClick={() => onPick()} disabled={disabled}>{busyLabel || 'Upload from Word'}</button>
    </div>
  );
}

/* ---------- right-hand summary ---------- */

const WAVES = Array.from({ length: 5 }, (_, k) => {
  let d = '';
  for (let x = 0; x <= 300; x += 8) d += `${x ? 'L' : 'M'}${x} ${(18 + k * 13 + 7 * Math.sin(x * 0.025 + k * 1.2)).toFixed(1)}`;
  return d;
});

function NextBatch({ batches, onManage }) {
  const b = upcoming(batches)[0];
  if (!b) return <div className="cd-nb none"><span>No upcoming batch scheduled.</span><button type="button" className="linkbtn" onClick={onManage}>Add one</button></div>;
  const s = new Date(b.startDate + 'T00:00:00'), e = new Date((b.endDate || b.startDate) + 'T00:00:00');
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const dl = Math.round((s - today) / 864e5);
  const when = dl > 1 ? `in ${dl} days` : dl === 1 ? 'tomorrow' : dl === 0 ? 'today' : 'running now';
  const f = (d, o) => d.toLocaleDateString('en-US', o);
  const range = s.getMonth() === e.getMonth() && s.getFullYear() === e.getFullYear()
    ? `${f(s, { month: 'short', day: 'numeric' })}${+e !== +s ? ` – ${e.getDate()}` : ''}, ${e.getFullYear()}`
    : `${f(s, { month: 'short', day: 'numeric' })} – ${f(e, { month: 'short', day: 'numeric', year: 'numeric' })}`;
  const t = timesIn(b, b.timeZone);
  return (
    <div className="cd-nb">
      <div className="nbh"><span className="k">Next batch <span className="cd-cd">{when}</span></span><button type="button" className="linkbtn" onClick={onManage}>Manage</button></div>
      <div className="nbd"><div className="cal" aria-hidden="true"><b>{f(s, { month: 'short' }).toUpperCase()}</b><strong>{s.getDate()}</strong></div>
        <div style={{ minWidth: 0 }}><h3>{range}</h3><p>{t.times} {t.abbr}</p></div></div>
      <p className="nbx">{[b.instructor, b.mode, b.status].filter(Boolean).join(' · ')}</p>
    </div>
  );
}

/** The catalog preview card (with the next batch), shown at the top of the summary. */
export function PreviewCard({ c, code, showBatch, onManage }) {
  const pc = platColor(c.platform);
  const meta = [c.platform, c.delivery, (c.duration !== '' && c.duration != null) || c.hours ? `${c.duration || 0} d · ${c.hours || 0} h` : '', c.skill, c.customFor && `Custom · ${c.customFor}`].filter(Boolean);
  return (
    <div className="cd-card cd-pv" style={{ '--pc': pc }}>
      <div className="pv-top">
        <svg viewBox="0 0 300 86" preserveAspectRatio="none" aria-hidden="true"><g fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth="1.2" strokeDasharray="2 7" strokeLinecap="round">{WAVES.map((d, i) => <path key={i} d={d} style={{ animationDuration: `${3 + i * 0.6}s` }} />)}</g></svg>
        <span className="pv-ic"><Icon name={platformIcon(c.platform)} /></span>
        <span className="pv-code">{code || 'HAZ-··-···'}</span>
        <h3 className={c.name?.trim() ? '' : 'ph'}>{c.name?.trim() || 'Untitled course'}</h3>
      </div>
      <div className="pv-b">
        <div className="pv-meta"><span className="st" style={{ '--sc': STATUS_COLOR[c.status] || '#9a8f91' }}>● {c.status || '—'}</span>{meta.map((m) => <span key={m}>{m}</span>)}</div>
        <div className="pv-sub">{[c.vendor, c.portfolio, c.product].filter(Boolean).join(' · ') || 'Catalog preview · updates as you type'}</div>
      </div>
      {showBatch && <NextBatch batches={c.schedules} onManage={onManage} />}
    </div>
  );
}

/** Completeness: ring, the sections with their progress, and (existing courses) the empty fields, or (new) what's needed to create. */
export function Completeness({ secs, gaps, reqs, active, onJump, onGap }) {
  const F = secs.reduce((a, s) => a + s.n[0], 0), T = secs.reduce((a, s) => a + s.n[1], 0) || 1, p = Math.round((F / T) * 100);
  const C = 2 * Math.PI * 22;
  return (
    <div className="cd-card cd-health">
      <div className="hh">
        <div className="ring"><svg width="52" height="52" viewBox="0 0 52 52" aria-hidden="true"><defs><linearGradient id="cdRg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#e0525c" /><stop offset="1" stopColor="#8f1d24" /></linearGradient></defs>
          <circle className="bgc" cx="26" cy="26" r="22" /><circle className="fgc" cx="26" cy="26" r="22" strokeDasharray={C} strokeDashoffset={C * (1 - F / T)} /></svg><b>{p}%</b></div>
        <div style={{ minWidth: 0 }}><h4>{reqs ? (reqs[0].ok ? (p < 60 ? 'Ready to create' : 'Looking good') : 'Add a course name to create') : p < 50 ? 'Record needs work' : p < 80 ? 'Mostly complete' : p < 100 ? 'Nearly complete' : 'Everything filled'}</h4><p>{F} of {T} fields filled</p></div>
      </div>
      {reqs && <ul className="cd-req">{reqs.map((r) => <li key={r.l} className={r.ok ? 'ok' : r.need ? 'need' : ''}><i><Icon name="check" small /></i>{r.l}<small>{r.s}</small></li>)}</ul>}
      <nav className="cd-toc" aria-label="Form sections">
        {secs.map((s, i) => (
          <a key={s.id} href={'#sec-' + s.id} className={`${active === s.id ? 'on' : ''}${s.n[0] === s.n[1] ? ' full' : ''}`} onClick={(e) => { e.preventDefault(); onJump(s.id); }}>
            <em>{i + 1}</em>{s.short}<span className="mb"><i style={{ width: `${s.n[1] ? (s.n[0] / s.n[1]) * 100 : 0}%` }} /></span>
          </a>
        ))}
      </nav>
      {gaps && (
        <div className="cd-gaps"><h4><Icon name="alert" small />Still empty<small>{gaps.length} field{gaps.length === 1 ? '' : 's'}</small></h4>
          <div className="gl">{gaps.length ? gaps.map((g) => <button key={g.k} type="button" onClick={() => onGap(g.k)}>{g.l}</button>) : <span className="note">Nothing missing.</span>}</div></div>
      )}
    </div>
  );
}

/** Which form section is on screen, for the summary's list. */
export function useActiveSection(deps) {
  const [active, setActive] = useState('');
  useEffect(() => {
    if (!('IntersectionObserver' in window)) return undefined;
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) setActive(e.target.dataset.sec); }), { rootMargin: '-35% 0px -55% 0px' });
    document.querySelectorAll('[data-sec]').forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return active;
}

/** Scroll a field (or its section) into view and flash it. */
export function jumpTo(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const box = el.closest('.cd-num,.cd-dt,.cd-seg,.cd-tags,.cd-ost,.rt,.fg') || el;
  box.classList.remove('cd-flash'); void box.offsetWidth; box.classList.add('cd-flash');
  setTimeout(() => { const f = el.matches('input,select,textarea,button,[contenteditable]') ? el : el.querySelector('input,select,textarea,button,[contenteditable]'); f?.focus({ preventScroll: true }); }, 350);
}


/** How learners get the course: a price (paid through Stripe), Free (enrol straight away) or Price on request (they ask for details). */
const PRICE_MODES = [
  ['paid', 'Paid', 'dollar', 'Learners pay online, then they’re enrolled'],
  ['free', 'Free', 'check', 'Learners enroll straight away, no payment'],
  ['request', 'Price on request', 'msg', 'Learners ask, you reply with a price'],
];
export function PriceBox({ c, onPatch, error, readOnly, currency = 'USD' }) {
  const [paidPick, setPaidPick] = useState(false); // "Paid" chosen, amount not typed yet
  const mode = c.pricing === 'free' ? 'free' : +c.price > 0 || paidPick ? 'paid' : 'request';
  const pick = (m) => {
    if (readOnly || m === mode) return;
    setPaidPick(m === 'paid');
    onPatch(m === 'free' ? { pricing: 'free', price: '' } : m === 'paid' ? { pricing: '' } : { pricing: '', price: '' });
    if (m === 'paid') setTimeout(() => document.getElementById('d-price')?.focus(), 0);
  };
  return (
    <div className="fg wf cd-price">
      <span className="lbl" id="d-pricing-l">Price for learners</span>
      <div className="cd-pmodes" role="radiogroup" aria-labelledby="d-pricing-l">
        {PRICE_MODES.map(([k, l, ic, sub]) => (
          <button key={k} type="button" role="radio" aria-checked={mode === k} className={mode === k ? 'on' : ''} disabled={readOnly && mode !== k} onClick={() => pick(k)}>
            <Icon name={ic} small /><span><b>{l}</b><small>{sub}</small></span>
          </button>
        ))}
      </div>
      {mode === 'paid' && (
        <div className="cd-pamount">
          <label htmlFor="d-price">Price per learner</label>
          <div className={`cd-pin${error ? ' bad' : ''}`}><span>{currency}</span>
            <input id="d-price" type="number" min="0" step="any" inputMode="decimal" placeholder="e.g. 499" value={c.price ?? ''} readOnly={readOnly}
              aria-invalid={error ? 'true' : 'false'} onChange={(e) => onPatch({ price: e.target.value === '' ? '' : e.target.value, pricing: '' })} /></div>
          {error ? <span className="err">{error}</span> : !(+c.price > 0) && <span className="note">Enter an amount above 0. Until then learners see “Price on request”.</span>}
        </div>
      )}
    </div>
  );
}
