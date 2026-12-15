// The manager area (/manage): a manager sees the learners an admin put on their team, and enrols them on courses.
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { TwoStepDialog } from '../components/TwoStep.jsx';
import { useAuth } from '../lib/auth.jsx';
import { Avatar } from '../teach/lib.jsx';

const NAV = [['/manage', 'home', 'Team Dashboard'], ['/manage/learners', 'people', 'Learners'], ['/manage/classes', 'cal', 'Live Classes'], ['/manage/enrol', 'plus', 'Enrol Learners']];
const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage blocked */ } };
const applyTheme = (t) => (t === 'system' ? document.documentElement.removeAttribute('data-theme') : document.documentElement.setAttribute('data-theme', t));

export default function ManageLayout() {
  const { user, logout } = useAuth();
  const loc = useLocation();
  const [pop, setPop] = useState(false);
  const [twoStep, setTwoStep] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [collapsed, setCollapsed] = useState(read('atlas-collapsed') === '1');
  useEffect(() => { write('atlas-collapsed', collapsed ? '1' : '0'); }, [collapsed]);
  const [theme, setTheme] = useState(read('atlas-theme') || 'system');
  useEffect(() => { applyTheme(theme); write('atlas-theme', theme); }, [theme]);
  const top = useRef(null);
  useEffect(() => { setDrawer(false); setPop(false); window.scrollTo(0, 0); }, [loc.pathname]);
  useEffect(() => { const out = (e) => { if (top.current && !top.current.contains(e.target)) setPop(false); }; document.addEventListener('mousedown', out); return () => document.removeEventListener('mousedown', out); }, []);
  const toggleSide = () => { if (window.innerWidth <= 860) setDrawer((d) => !d); else setCollapsed((c) => !c); };
  const pageName = loc.pathname.startsWith('/manage/learners/') ? 'Learner' : ([...NAV].sort((a, b) => b[0].length - a[0].length).find(([to]) => loc.pathname === to || (to !== '/manage' && loc.pathname.startsWith(to + '/'))) || NAV[0])[2];

  return (
    <div className={`tapp lapp mapp${drawer ? ' open' : ''}${collapsed ? ' collapsed' : ''}`}>
      <aside className="t-side" aria-label="Manager navigation">
        <Link to="/manage" className="t-brand">
          <span className="logo logo-img" aria-hidden="true"><img src="/brand/hazdemy-icon.svg" alt="" /></span>
          <span><img className="brand-img" src="/brand/hazdemy-logo-white.svg" alt="Hazdemy Learning Services" /></span>
        </Link>
        <nav className="t-nav">
          {NAV.map(([to, icon, label]) => (
            <NavLink key={to} to={to} end={to === '/manage'} className={({ isActive }) => (isActive ? 'active' : '')}><Icon name={icon} /><span>{label}</span></NavLink>
          ))}
        </nav>
        <div className="l-sidecard help">
          <span className="l-sc-ic"><Icon name="help" /></span>
          <b>Someone missing?</b><p>Your admin chooses who is on your team.</p>
          <a className="btn primary" href="mailto:support@hazdemy.com?subject=Hazdemy%20manager%20team">Contact Support</a>
        </div>
      </aside>
      <div className="t-scrim" onClick={() => setDrawer(false)} />
      <div className="t-main">
        <header className="t-top" ref={top}>
          <button className="icon-btn tb-toggle" onClick={toggleSide} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
            <svg className="i" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M9 4v16" /></svg>
          </button>
          <div className="tb-title"><h1 title={pageName}>{pageName}</h1></div>
          <div className="t-top-r">
            <div className="t-pos">
              <button className="t-user" onClick={() => setPop((p) => !p)} aria-expanded={pop}>
                <Avatar name={user.name || user.email} size={38} />
                <span className="who"><b>{user.name || user.email}</b><span>Manager</span></span>
                <Icon name="down" small />
              </button>
              <TwoStepDialog open={twoStep} onClose={() => setTwoStep(false)} />
              {pop && (
                <div className="t-pop right menu">
                  <div style={{ padding: '6px 8px 8px' }}><b>{user.name || user.email}</b><div className="note">{user.email}</div></div><hr />
                  {[['light', 'sun', 'Light'], ['dark', 'moon', 'Dark'], ['system', 'monitor', 'Match system']].map(([t, ic, l]) => <button key={t} aria-pressed={theme === t} onClick={() => setTheme(t)}><Icon name={ic} small />{l}</button>)}
                  <button onClick={() => { setPop(false); setTwoStep(true); }}><Icon name="shield" small />2-step verification{user.twoStep ? <span className="ts-on">On</span> : null}</button>
                  <hr /><button onClick={logout}><Icon name="out" small />Sign out</button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="t-content"><Outlet /></main>
      </div>
    </div>
  );
}
