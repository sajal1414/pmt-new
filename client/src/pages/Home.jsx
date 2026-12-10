import { useCallback, useEffect, useState } from 'react';
import CoursePipeline, { ExploreManage } from '../components/CoursePipeline.jsx';
import { api } from '../api.js';
import { useData } from '../lib/store.jsx';
import { useAuth } from '../lib/auth.jsx';
import { ago } from '../lib/constants.js';

/* ---------- date range ---------- */
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const PRESETS = [
  ['month', 'This month', 'this month', () => { const n = new Date(); return [new Date(n.getFullYear(), n.getMonth(), 1), new Date(n.getFullYear(), n.getMonth() + 1, 0)]; }],
  ['last', 'Last month', 'last month', () => { const n = new Date(); return [new Date(n.getFullYear(), n.getMonth() - 1, 1), new Date(n.getFullYear(), n.getMonth(), 0)]; }],
  ['30', 'Last 30 days', 'in 30 days', () => { const n = new Date(); return [new Date(n.getFullYear(), n.getMonth(), n.getDate() - 29), n]; }],
  ['90', 'Last 90 days', 'in 90 days', () => { const n = new Date(); return [new Date(n.getFullYear(), n.getMonth(), n.getDate() - 89), n]; }],
  ['year', 'This year', 'this year', () => { const n = new Date(); return [new Date(n.getFullYear(), 0, 1), new Date(n.getFullYear(), 11, 31)]; }]
];
const num = (n) => (n ?? 0).toLocaleString('en-US');

/* ---------- pieces ---------- */
const ACT = { user: ['user', 'ad-blue'], enroll: ['people', 'ad-violet'], assign: ['people', 'ad-violet'], cert: ['award', 'ad-green'], review: ['star', 'ad-orange'], ok: ['check', 'ad-green'], remove: ['trash', 'ad-red'], add: ['plus', 'ad-blue'], update: ['edit', 'ad-blue'] };
const whenDay = (t) => { const days = Math.floor((Date.now() - t) / 864e5); return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : days < 30 ? `${days} days ago` : new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };


/* ---------- page ---------- */
export default function Home() {
  const { courses, instructors, users } = useData();
  const { user } = useAuth();
  const [range] = useState(() => { const [, , word, fn] = PRESETS[0]; const [a, b] = fn(); return { id: 'month', word, from: iso(a), to: iso(b) }; });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    api.get(`/api/admin/dashboard?from=${range.from}&to=${range.to}`).then((d) => { setData(d); setError(''); }, (e) => setError(e.message));
  }, [range]);
  useEffect(() => { load(); }, [load]);

  const k = data?.kpis;

  return (
    <div className="ad">
      <ExploreManage name={(user.name || 'Admin').split(' ')[0]} />
      {error && <div className="card" role="alert"><b style={{ color: 'var(--red-ink)' }}>{error}</b><button className="btn sm" onClick={load}>Try again</button></div>}
      {!data ? !error && <p className="note" role="status">Loading the dashboard…</p> : (<>

        <CoursePipeline courses={courses} instructors={instructors} users={users} kpis={k} activity={data.activity}
          actIcon={(kind) => ACT[kind] || ACT.update} when={(a) => (a.day ? whenDay(a.at) : ago(a.at))} />
      </>)}
    </div>
  );
}
