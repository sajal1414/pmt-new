import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Icon from './Icon.jsx';
import { groupOf } from '../lib/constants.js';

/* Admin dashboard, below the KPI cards: Explore & Manage, then the Course pipeline: courses flowing from their
   platform into each stage (a ribbon chart), with Catalog by portfolio, People and Recent activity underneath. */

const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const num = (n) => (n ?? 0).toLocaleString('en-US');
const F = (n) => n.toFixed(1);

// stages on the right, top to bottom
const STAGES = [
  { id: 'available', name: 'Live', color: '#16a34a' },
  { id: 'dev', name: 'In development', color: '#e87c84' },
  { id: 'pipeline', name: 'Backlog & pipeline', color: '#e8a54b' },
  { id: 'retired', name: 'Retired', color: '#8a8486' }
];
const PCOLORS = ['#8f1d24', '#c0267a', '#6d4fd8', '#d9671a', '#0f9488', '#4f5fd8', '#a39a9c'];
const PICONS = {
  data: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3"/>',
  leaf: '<path d="M20 4c-9 0-15 5-15 12 0 2 1 4 1 4s2-1 4-1c7 0 10-6 10-15zM5 20c3-5 7-8 11-10"/>',
  chip: '<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9.5" y="9.5" width="5" height="5"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1"/>',
  net: '<circle cx="12" cy="5" r="2.2"/><circle cx="5" cy="19" r="2.2"/><circle cx="19" cy="19" r="2.2"/><circle cx="12" cy="13" r="2.2"/><path d="M12 7.2v3.6M10.3 14.5l-3.8 3M13.7 14.5l3.8 3"/>',
  cloud: '<path d="M7 18a5 5 0 0 1-.6-10A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9z"/>'
};
const iconFor = (name) => (/data/i.test(name) ? 'data' : /sustain/i.test(name) ? 'leaf' : /^ai\b|artificial/i.test(name) ? 'chip' : /secur/i.test(name) ? 'shield'
  : /autom/i.test(name) ? 'gear' : /infra|network/i.test(name) ? 'net' : 'cloud');
// the stage pictures: a stack of layers, code on a screen, a play button, an archive box
const STAGE_ART = {
  pipeline: '<path d="M32 46 54 36 32 26 10 36z" fill="#fde4bf"/><path d="M32 40 54 30 32 20 10 30z" fill="#f6c77d"/><g class="pd-drop"><path d="M32 33 54 23 32 13 10 23z" fill="#e8a54b"/></g>',
  dev: '<rect x="8" y="12" width="48" height="36" rx="7" fill="#fde6e8" stroke="#e87c84" stroke-width="2.5"/><path d="M22 24l-6 6 6 6M42 24l6 6-6 6M35 21l-6 18" fill="none" stroke="#c94a54" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><rect class="pd-blink" x="44" y="38" width="6" height="3" rx="1" fill="#c94a54"/>',
  available: '<circle class="pd-ring" cx="32" cy="30" r="16" fill="none" stroke="#86efac" stroke-width="2"/><circle cx="32" cy="30" r="12" fill="#16a34a"/><path d="M27 24v12l10-6z" fill="#fff"/>',
  retired: '<g class="pd-lid"><rect x="10" y="16" width="44" height="10" rx="3" fill="#c9c3c4"/></g><path d="M14 28h36v18a4 4 0 0 1-4 4H18a4 4 0 0 1-4-4z" fill="#e6e1e2" stroke="#8a8486" stroke-width="2.5"/><path d="M26 36h12" stroke="#8a8486" stroke-width="3" stroke-linecap="round"/>'
};

const EXPLORE = [
  ['book', 'Browse Courses', 'Search and filter the whole catalog', '/courses', '#8f1d24'],
  ['layers', 'Manage Catalog', 'Live courses learners can see', '/courses?status=grp:available', '#6d4fd8'],
  ['user', 'Manage Instructors', 'Profiles, courses and availability', '/instructors', '#0f9488'],
  ['file', 'Course Outlines', 'Upload Word outlines into courses', '/courses?outlines=1', '#d9671a']
];
/** Welcome line with the New Course button, then the four shortcuts. */
export function ExploreManage({ name }) {
  const nav = useNavigate();
  return (
    <section className="pd-explore">
      <div className="pd-welcome">
        <div><h1>Welcome back, {name}!</h1><p>Here’s an overview of your learning platform. Manage users, courses, instructors and track performance.</p></div>
        <button type="button" className="pd-new" onClick={() => nav('/courses/new')}><Icon name="plus" />New Course</button>
      </div>
      <div className="pd-ex-lbl"><Icon name="globe" small />Explore &amp; Manage</div>
      <div className="pd-acts">{EXPLORE.map(([ic, t, sub, to, c], d) => (
        <Link key={t} to={to} className="pd-act-t" style={{ '--d': d, '--tc': c }}>
          <span className="pd-ti"><Icon name={ic} /></span>
          <span className="pd-tt"><b>{t}</b><small>{sub}</small></span>
          <span className="pd-ar">→</span>
        </Link>
      ))}</div>
    </section>
  );
}

/** Everything the pipeline card shows, worked out from the courses, instructors and users. */
function usePipeline(courses, instructors, users) {
  return useMemo(() => {
    const total = courses.length;
    const by = new Map();
    for (const c of courses) {
      const p = (c.platform || '').trim() || 'Other';
      const r = by.get(p) || { name: p, n: 0, available: 0, dev: 0, pipeline: 0, retired: 0 };
      r[groupOf(c.status).id]++; r.n++; by.set(p, r);
    }
    const all = [...by.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
    // six platforms by size, the rest folded into one
    let platforms = all.slice(0, 6);
    const rest = all.slice(6);
    if (rest.length) {
      const m = { name: rest.length <= 2 ? rest.map((r) => r.name).join(', ') : 'Other platforms', title: rest.map((r) => `${r.name} (${r.n})`).join(', '), n: 0, available: 0, dev: 0, pipeline: 0, retired: 0, rest: true };
      for (const r of rest) for (const k of ['n', 'available', 'dev', 'pipeline', 'retired']) m[k] += r[k];
      platforms = [...platforms, m];
    }
    platforms = platforms.map((p, i) => ({ ...p, color: p.rest ? PCOLORS[6] : PCOLORS[i % 6], icon: p.rest ? 'cloud' : iconFor(p.name) }));
    const count = (id) => courses.filter((c) => groupOf(c.status).id === id).length;
    const backlog = courses.filter((c) => c.status === 'Backlog').length, pipe = count('pipeline') - backlog;

    // flags shown on the stage cards
    const open = courses.filter((c) => groupOf(c.status).id !== 'retired');
    const noInst = open.filter((c) => !(c.instructors || []).length);
    const byP = new Map(); for (const c of noInst) byP.set(c.platform || 'Other', (byP.get(c.platform || 'Other') || 0) + 1);
    const topNo = [...byP].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([p, n]) => `${p} (${n})`).join(' and ');
    const noInstPipe = noInst.filter((c) => groupOf(c.status).id === 'pipeline').length;
    const low = all.filter((r) => r.n >= 10).map((r) => ({ ...r, share: r.available / r.n })).sort((a, b) => a.share - b.share)[0];
    const noOutline = courses.filter((c) => !c.outlineStatus || ['Missing', 'no outline'].includes(c.outlineStatus));
    const flags = {
      pipeline: noInst.length ? { tone: 'red', n: num(noInst.length), text: `courses have no instructor · mostly ${topNo}${noInstPipe ? `; ${noInstPipe} are in pipeline` : ''}`, to: '/courses?instructor=-' } : null,
      dev: low && low.share < 0.2 ? { tone: 'gry', n: `${pct(low.available, low.n)}%`, text: `${low.name} barely live · ${low.available} of ${low.n} available, ${low.dev} in development`, to: '/courses?platform=' + encodeURIComponent(low.name) } : null,
      available: noOutline.length ? { tone: 'amb', n: num(noOutline.length), text: `courses have no outline status · includes ${noOutline.filter((c) => groupOf(c.status).id === 'available').length} live`, to: '/courses?outline=-' } : null,
      retired: null
    };
    const stages = STAGES.map((s) => {
      const v = count(s.id);
      const desc = s.id === 'pipeline' ? `${pct(v, total)}% of courses · ${pipe} pipeline · ${backlog} backlog`
        : `${pct(v, total)}% of courses · ${s.id === 'available' ? 'available' : s.id === 'dev' ? 'being built' : 'archived'}`;
      return { ...s, v, desc, flag: flags[s.id] };
    });
    const life = [['Live', count('available'), '#16a34a'], ['In development', count('dev'), '#e87c84'], ['Pipeline', pipe, '#e8a54b'], ['Backlog', backlog, '#b98a8f'], ['Retired', count('retired'), '#8a8486']];

    // portfolios
    const pf = new Map(); for (const c of courses) { const p = (c.portfolio || '').trim(); if (p) pf.set(p, (pf.get(p) || 0) + 1); }
    const portfolios = [...pf].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

    // people
    const per = new Map(); for (const c of courses) for (const n of c.instructors || []) { const k = n.trim(); if (k) per.set(k, (per.get(k) || 0) + 1); }
    const ranked = [...per].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const teaching = instructors.filter((i) => per.has(String(i.name || '').trim())).length;
    const others = ranked.slice(6);
    return {
      total, platforms, stages, life, portfolios,
      people: {
        top: ranked.slice(0, 6), teaching, idle: instructors.length - teaching, others: others.length, othersCourses: others.reduce((a, r) => a + r[1], 0),
        locations: new Set(instructors.map((i) => i.location).filter(Boolean)).size,
        noPassword: users.filter((u) => u.role === 'Instructor' && /password pending/i.test(u.status || '')).length,
        active: users.filter((u) => u.status === 'Active').length, users: users.length,
        ids: new Map(instructors.map((i) => [String(i.name || '').trim(), i.id]))
      }
    };
  }, [courses, instructors, users]);
}

/** Ribbons from each platform (left) to each stage (right); width = number of courses. */
function Ribbons({ platforms, stages, total, sel }) {
  const box = useRef(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = box.current; if (!el) return undefined;
    const ro = new ResizeObserver(() => { const r = el.getBoundingClientRect(); setSize({ w: r.width, h: r.height }); });
    ro.observe(el); return () => ro.disconnect();
  }, []);
  const { w: W, h: H } = size;
  let body = null;
  if (W > 40 && H > 60 && total) {
    const NW = 12, T = 40, B = H - 6, gL = 8, gR = 26, P = platforms.length, S = stages.length;
    const k = Math.max(0.1, Math.min((B - T - gL * (P - 1)) / total, (B - T - gR * (S - 1)) / total));
    let y = T + ((B - T) - (total * k + gL * (P - 1))) / 2;
    const LN = platforms.map((p) => { const n = { y, h: p.n * k }; y += n.h + gL; return n; });
    y = T + ((B - T) - (total * k + gR * (S - 1))) / 2;
    const RN = stages.map((s) => { const n = { y, h: s.v * k }; y += n.h + gR; return n; });
    const lo = LN.map((n) => n.y), ro = RN.map((n) => n.y), rb = [];
    platforms.forEach((p, i) => stages.forEach((s, j) => { const v = p[s.id]; if (!v) return; const t = v * k; rb.push({ i, j, v, t, a: lo[i], b: ro[j] }); lo[i] += t; ro[j] += t; }));
    const xa = NW + 2, xb = W - NW - 2, mx = W / 2;
    const hl = (r) => sel && ((sel.t === 'p' && r.i === sel.v) || (sel.t === 's' && r.j === sel.v));
    body = (
      <svg className={`pd-svg${sel ? ' dim' : ''}`} viewBox={`0 0 ${F(W)} ${F(H)}`} width={W} height={H} aria-hidden="true">
        <defs>
          <clipPath id="pdClip"><rect x="0" y="0" height={H} width={W}><animate attributeName="width" from="0" to={W} dur="1.5s" fill="freeze" /></rect></clipPath>
          {rb.map((r, q) => (
            <linearGradient key={q} id={`pdg${q}`} gradientUnits="userSpaceOnUse" x1={xa} y1="0" x2={F(xb)} y2="0">
              <stop offset="0" stopColor={platforms[r.i].color} /><stop offset=".45" stopColor={platforms[r.i].color} /><stop offset="1" stopColor={stages[r.j].color} />
            </linearGradient>
          ))}
        </defs>
        <g clipPath="url(#pdClip)">
          {rb.map((r, q) => (
            <path key={'r' + q} className={`pd-rib${hl(r) ? ' hl' : ''}`} fill={`url(#pdg${q})`}
              d={`M${xa} ${F(r.a)}C${F(mx)} ${F(r.a)} ${F(mx)} ${F(r.b)} ${F(xb)} ${F(r.b)}L${F(xb)} ${F(r.b + r.t)}C${F(mx)} ${F(r.b + r.t)} ${F(mx)} ${F(r.a + r.t)} ${xa} ${F(r.a + r.t)}Z`}>
              <title>{`${platforms[r.i].name} → ${stages[r.j].name}: ${r.v}`}</title>
            </path>
          ))}
          {rb.flatMap((r, q) => {
            const n = Math.max(r.t > 6 ? 2 : 1, Math.round(r.t / 4));
            return Array.from({ length: n }, (_, m) => {
              const f = n === 1 ? 0 : ((m + 0.5) / n - 0.5) * 0.86, ya = r.a + r.t / 2 + f * r.t, yb = r.b + r.t / 2 + f * r.t;
              return <path key={`l${q}-${m}`} className={`pd-line${hl(r) ? ' hl' : ''}`} d={`M${xa} ${F(ya)}C${F(mx)} ${F(ya)} ${F(mx)} ${F(yb)} ${F(xb)} ${F(yb)}`}
                strokeDasharray={`${8 + (m % 3) * 4} ${10 + (m % 4) * 3}`} style={{ animationDuration: `${(1.1 + (m % 5) * 0.18).toFixed(2)}s`, animationDelay: `-${((m * 0.37) % 1.5).toFixed(2)}s` }} />;
            });
          })}
        </g>
        {platforms.map((p, i) => <rect key={'p' + i} x="0" y={F(LN[i].y)} width={NW} height={F(Math.max(LN[i].h, 3))} rx="4" fill={p.color} />)}
        {stages.map((s, j) => <rect key={'s' + j} x={F(W - NW)} y={F(RN[j].y)} width={NW} height={F(Math.max(RN[j].h, 3))} rx="4" fill={s.color} />)}
      </svg>
    );
  }
  return <div className="pd-mid" ref={box}>{body}</div>;
}

export default function CoursePipeline({ courses, instructors, users, kpis, activity, actIcon, when }) {
  const nav = useNavigate();
  const d = usePipeline(courses, instructors, users);
  const [hover, setHover] = useState(null), [pinned, setPinned] = useState(null);
  const sel = pinned || hover;
  const [on, setOn] = useState(false);
  useEffect(() => { const t = setTimeout(() => setOn(true), 60); return () => clearTimeout(t); }, []);
  const bind = (t, v) => ({
    onMouseEnter: () => setHover({ t, v }), onMouseLeave: () => setHover(null),
    onClick: () => setPinned((p) => (p && p.t === t && p.v === v ? null : { t, v }))
  });
  const pOn = (i) => sel && ((sel.t === 'p' && sel.v === i) || (sel.t === 's' && d.platforms[i][d.stages[sel.v].id] > 0));
  const sOn = (j) => sel && ((sel.t === 's' && sel.v === j) || (sel.t === 'p' && d.platforms[sel.v][d.stages[j].id] > 0));
  const pf = d.portfolios, big = pf.slice(0, 3), small = pf.slice(3, 7), other = pf.slice(7);
  const pp = d.people, topMax = Math.max(1, ...pp.top.map((t) => t[1]));

  return (
    <section className={`pd-cp${on ? ' on' : ''}`}>

      <div className="pd-mx">
        <div className="pd-mx-head">
          <div className="pd-headrow">
            <div className="pd-title"><span className="pd-bar" /><div><h2>Course pipeline</h2><p>How every course flows from its platform into each stage · live first</p></div></div>
            <div className="pd-stats">
              {[['book', num(d.total), 'Courses', '/courses', '#8f1d24'],
                ['layers', num(new Set(courses.map((c) => c.platform).filter(Boolean)).size), 'Platforms', '/courses', '#6d4fd8'],
                ['check', num(d.stages[0].v), `Available · ${pct(d.stages[0].v, d.total)}%`, '/courses?status=grp:available', '#16a34a'],
                ['edit', num(kpis?.custom?.value), 'Custom', '/courses?custom=1', '#d9671a']].map(([ic, v, l, to, c]) => (
                <Link key={l} to={to} className="pd-stat" style={{ '--st': c }}><span className="pd-st-i"><Icon name={ic} /></span><span><b>{v}</b><small>{l}</small></span></Link>
              ))}
            </div>
          </div>
        </div>

        <div className="pd-ec">
          <div className="pd-col">
            <div className="pd-colh">Platforms ({new Set(courses.map((c) => (c.platform || '').trim()).filter(Boolean)).size})</div>
            {d.platforms.map((p, i) => (
              <button key={p.name} type="button" className={`pd-pc${pOn(i) ? ' on' : sel ? ' off' : ''}`} style={{ '--pc': p.color, '--k': i }} {...bind('p', i)} aria-pressed={pinned?.t === 'p' && pinned.v === i}>
                <span className="pd-pi"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: PICONS[p.icon] }} /></span>
                <span className="pd-pn" title={p.title || p.name}>{p.name}</span><b className="pd-pb">{p.n}</b>
              </button>
            ))}
          </div>
          <Ribbons platforms={d.platforms} stages={d.stages} total={d.total} sel={sel} />
          <div className="pd-col">
            <div className="pd-colh">Course Stages</div>
            {d.stages.map((s, j) => (
              <div key={s.id} role="button" tabIndex={0} className={`pd-sc${s.id === 'available' ? ' live' : ''}${sOn(j) ? ' on' : sel ? ' off' : ''}`} style={{ '--sc': s.color, '--k': j }} {...bind('s', j)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); bind('s', j).onClick(); } }}>
                <span className="pd-sic"><svg viewBox="0 0 64 64" aria-hidden="true" dangerouslySetInnerHTML={{ __html: STAGE_ART[s.id] }} /></span>
                <span className="pd-sb">
                  <span className="pd-sn"><strong>{s.name}</strong><b>{sel?.t === 'p' ? `${d.platforms[sel.v][s.id]} of ${s.v}` : s.v}</b></span>
                  <span className="pd-sd">{s.desc}</span>
                  {s.flag ? <Link to={s.flag.to} className={`pd-sf ${s.flag.tone}`} onClick={(e) => e.stopPropagation()}><b>{s.flag.n}</b>{s.flag.text}</Link>
                    : <span className="pd-sf ok"><b>✓</b>No issues flagged</span>}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="pd-cards">
        <div className="pd-card pf">
          <div className="pd-cch"><Icon name="layers" /><strong>Catalog by portfolio</strong></div>
          {pf.length ? <div className="pd-tm">
            {big.map(([n, v], i) => <button key={n} type="button" className={`b${i}`} style={{ '--d': i }} onClick={() => nav('/courses?portfolio=' + encodeURIComponent(n))} title={`${n}: ${v} courses`}><b>{v}</b><span>{n}</span></button>)}
            {small.map(([n, v], i) => <button key={n} type="button" className="lt" style={{ '--d': i + 3 }} onClick={() => nav('/courses?portfolio=' + encodeURIComponent(n))} title={`${n}: ${v} courses`}><b>{v}</b><span>{n}</span></button>)}
            {other.length > 0 && <div className="ot" style={{ '--d': 7 }}><b>{other.reduce((a, r) => a + r[1], 0)}</b><span className="h">Other portfolios</span><span className="l">{other.slice(0, 6).map((r) => r[0]).join(', ')}{other.length > 6 ? ' and more' : ''}</span></div>}
          </div> : <p className="note">No portfolios set on courses yet.</p>}
        </div>

        <div className="pd-card pp">
          <div className="pd-cch"><Icon name="people" /><strong>People</strong><span className="r">{num(instructors.length)} instructors · {pp.locations} locations</span></div>
          <div className="pd-pp">
            <div className="pd-ins">{pp.top.map(([n, v]) => (
              <div key={n} title={`${n}: ${v} courses`}><Link to={pp.ids.get(n) ? '/instructors/' + pp.ids.get(n) : '/courses?instructor=' + encodeURIComponent(n)}>{n}</Link>
                <span className="bar"><i style={{ width: on ? `${(v / topMax) * 100}%` : 0 }} /></span><b>{v}</b></div>
            ))}</div>
            <div className="pd-side">
              <div><b>{num(pp.teaching)}</b><span>teaching · <Link to="/instructors"><em>{pp.idle} no course</em></Link></span></div>
              <div><b>{num(pp.users)}</b><span>users · {num(pp.active)} active</span></div>
              <div><b>{num(kpis?.enrollments?.value)}</b><span>enrollments · +{num(kpis?.enrollments?.added)} this period</span></div>
            </div>
          </div>
          {pp.noPassword > 0 && <Link to="/users" className="pd-flag amb"><b>{num(pp.noPassword)}</b>instructors haven’t set a password{pp.others ? ` · ${pp.others} others teach ${pp.othersCourses} courses` : ''}</Link>}
        </div>

        <div className="pd-card ra">
          <div className="pd-cch"><Icon name="pulse" /><strong>Recent Activity</strong><Link className="r va" to="/reports">View All →</Link></div>
          {activity.length ? <ul className="pd-act">{activity.slice(0, 4).map((a, i) => { const [ic, tone] = actIcon(a.kind); return (
            <li key={i} style={{ animationDelay: `${0.6 + i * 0.1}s` }}><span className={`pd-ai ${tone} ${a.kind === 'add' ? 'add' : a.kind === 'update' ? 'upd' : ''}`}><Icon name={ic} small /></span>
              <div className="tx"><strong>{a.title}</strong><p title={a.text}>{a.text}</p></div><time>{when(a)}</time></li>
          ); })}</ul> : <p className="note">Nothing yet.</p>}
        </div>
      </div>
      <p className="pd-note">Point at or click a platform or a stage to follow its courses; click again to see all. Ribbon width = number of courses. Backlog and pipeline flow together per platform.</p>
    </section>
  );
}
