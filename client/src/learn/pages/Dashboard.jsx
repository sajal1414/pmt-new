import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import { api } from '../../api.js';
import { useToast } from '../../lib/store.jsx';
import { AREA_COLOR, platformTone } from '../../lib/constants.js';
import { Loading, ErrorNote, shortDate, platformIconOf } from '../shared.jsx';
import { useLearn, useLearnData, HeroArt, CourseThumb, LevelBadge, firstName, hoursLabel } from '../lib.jsx';


const BOOK_FALLBACK = ['#8E1B1E', '#14A36B', '#7C3AED', '#FF7A45', '#E5484D', '#0E8A8A'];
const LEVELS = [['Beginner', '#14A36B'], ['Intermediate', '#FF7A45'], ['Advanced', '#7C3AED']];

const PER_PAGE = 5;
const CODE_TONES = ['blue', 'violet', 'green'];
const toneOf = (code) => CODE_TONES[[...String(code || '')].reduce((a, ch) => a + ch.charCodeAt(0), 0) % CODE_TONES.length];
/** 1 2 3 4 5 … 10: the pages around this one, the first and the last. */
function pageList(page, pages) {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const from = Math.max(1, Math.min(page - 2, pages - 5)), out = [];
  for (let i = from; i < from + 5; i++) out.push(i);
  if (from > 1) out.unshift(1, ...(from > 2 ? ['…'] : []));
  if (from + 5 <= pages) out.push(...(from + 5 < pages ? ['…'] : []), pages);
  return out;
}

/** The open book's course list: every course of the category, five a page, with wishlist stars and a level filter. */
function BookCourses({ b, q }) {
  const nav = useNavigate();
  const toast = useToast();
  const [level, setLevel] = useState('');
  const [page, setPage] = useState(1);
  const [picked, setPicked] = useState(() => new Set());
  const [wish, setWish] = useState(() => new Set(b.courses.filter((c) => c.wishlisted).map((c) => c.id)));
  const [menu, setMenu] = useState(null);
  useEffect(() => { if (!menu) return; const close = () => setMenu(null); document.addEventListener('click', close); return () => document.removeEventListener('click', close); }, [menu]);
  const list = level ? b.courses.filter((c) => c.level === level) : b.courses;
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE)), at = Math.min(page, pages);
  const rows = list.slice((at - 1) * PER_PAGE, at * PER_PAGE);
  const allOn = rows.length > 0 && rows.every((c) => picked.has(c.id));
  const open = (c) => nav(q('/learn/courses/' + c.id));
  const flip = (id, on) => setPicked((p) => { const n = new Set(p); on ? n.add(id) : n.delete(id); return n; });
  const toggleWish = async (c, want) => {
    if (want !== undefined && wish.has(c.id) === want) return;
    try {
      const r = await api.post(q(`/api/learn/wishlist/${c.id}`));
      setWish(new Set(r.wishlist));
      return r.wishlist.includes(c.id);
    } catch (x) { toast(x.message); }
  };
  const wishPicked = async () => {
    const ids = [...picked].filter((id) => !wish.has(id));
    for (const id of ids) await toggleWish({ id }, true);
    toast(ids.length ? `Added ${ids.length} course${ids.length === 1 ? '' : 's'} to your wishlist` : 'Already in your wishlist');
    setPicked(new Set());
  };
  const filter = (lv) => { setLevel(lv); setPage(1); };
  return (
    <div className="l-bt">
      <div className="l-bt-top">
        <div className="l-bt-levels" role="group" aria-label="Level">
          <button className={!level ? 'on' : ''} onClick={() => filter('')}>All <span>{b.count}</span></button>
          {LEVELS.map(([k]) => b.levels[k] > 0 && <button key={k} className={level === k ? 'on' : ''} onClick={() => filter(k)}>{k} <span>{b.levels[k]}</span></button>)}
        </div>
        {picked.size > 0 && <div className="l-bt-bulk"><b>{picked.size} selected</b><button className="btn sm" onClick={wishPicked}><Icon name="star" small />Add to wishlist</button><button className="linkbtn" onClick={() => setPicked(new Set())}>Clear</button></div>}
      </div>
      <div className="l-bt-wrap">
        <table className="l-bt-table">
          <thead><tr>
            <th className="ck"><input type="checkbox" checked={allOn} onChange={(e) => rows.forEach((c) => flip(c.id, e.target.checked))} aria-label="Select the courses on this page" /></th>
            <th className="st" aria-label="Wishlist" />
            <th>Course Code</th><th>Course Title</th><th>Level</th><th>Duration</th><th>Status</th><th className="ac">Actions</th>
          </tr></thead>
          <tbody>{rows.map((c) => {
            const starred = wish.has(c.id);
            return (
              <tr key={c.id} className={picked.has(c.id) ? 'on' : ''}>
                <td className="ck"><input type="checkbox" checked={picked.has(c.id)} onChange={(e) => flip(c.id, e.target.checked)} aria-label={`Select ${c.name}`} /></td>
                <td className="st"><button className={`l-bt-star${starred ? ' on' : ''}`} onClick={() => toggleWish(c).then((on) => on !== undefined && toast(on ? 'Added to wishlist' : 'Removed from wishlist'))} aria-pressed={starred} title={starred ? 'Remove from wishlist' : 'Add to wishlist'}><Icon name="star" small /></button></td>
                <td><span className={`l-bt-code ${toneOf(c.code)}`}>{c.code || '—'}</span></td>
                <td className="ti"><button className="l-bt-name" onClick={() => open(c)}>{c.name}</button>{c.about && <span className="l-bt-about">{c.about}</span>}</td>
                <td><span className={`l-bt-lvl ${c.level.toLowerCase()}`}><i aria-hidden="true"><b /><b /><b /></i>{c.level}</span></td>
                <td className="du"><Icon name="clock" small />{c.hours ? hoursLabel(c.hours) : '—'}</td>
                <td>{c.enrolled
                  ? <span className={`l-bt-status ${c.completed ? 'done' : 'on'}`}><Icon name="check" small />{c.completed ? 'Completed' : c.progress ? `Enrolled · ${c.progress}%` : 'Enrolled'}</span>
                  : <span className="l-bt-status"><i aria-hidden="true" />Not Enrolled</span>}</td>
                <td className="ac">
                  <button className="l-bt-play" onClick={() => open(c)} title={c.enrolled ? 'Continue' : 'Open course'} aria-label={`Open ${c.name}`}><Icon name="play" small /></button>
                  <span className="l-bt-more">
                    <button onClick={(e) => { e.stopPropagation(); setMenu(menu === c.id ? null : c.id); }} aria-label="More" aria-expanded={menu === c.id}><Icon name="dots" small /></button>
                    {menu === c.id && <span className="l-bt-menu" role="menu">
                      <button role="menuitem" onClick={() => open(c)}><Icon name="book" small />View course</button>
                      <button role="menuitem" onClick={() => toggleWish(c).then((on) => on !== undefined && toast(on ? 'Added to wishlist' : 'Removed from wishlist'))}><Icon name="star" small />{starred ? 'Remove from wishlist' : 'Add to wishlist'}</button>
                      <button role="menuitem" onClick={() => nav(q('/learn/advisor', { course: c.id }))}><Icon name="msg" small />Ask Hazdemy</button>
                    </span>}
                  </span>
                </td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
      <div className="l-bt-foot">
        <span>Showing <b>{list.length ? (at - 1) * PER_PAGE + 1 : 0} – {Math.min(at * PER_PAGE, list.length)}</b> of <b>{list.length}</b> courses</span>
        {pages > 1 && <nav className="l-bt-pages" aria-label="Pages">
          <button onClick={() => setPage(at - 1)} disabled={at === 1} aria-label="Previous page"><Icon name="left" small /></button>
          {pageList(at, pages).map((n, k) => n === '…' ? <span key={'e' + k}>…</span> : <button key={n} className={n === at ? 'on' : ''} onClick={() => setPage(n)} aria-current={n === at ? 'page' : undefined}>{n}</button>)}
          <button onClick={() => setPage(at + 1)} disabled={at === pages} aria-label="Next page"><Icon name="right" small /></button>
        </nav>}
      </div>
    </div>
  );
}

/** Explore the catalog as a shelf of books: every category is a spine; the open one shows what is inside. */
function BookShelf({ books, q }) {
  const [open, setOpen] = useState(0);
  const nav = useNavigate();
  return (
    <section className="l-shelf">
      <div className="l-sh"><h2>Explore Course Categories</h2><Link className="linkbtn" to={q('/learn/explore', { view: 'categories' })}>View All Categories →</Link></div>
      <div className="l-books">{books.map((b, i) => {
        const color = AREA_COLOR[platformTone(b.name)] || BOOK_FALLBACK[i % BOOK_FALLBACK.length];
        const no = String(i + 1).padStart(2, '0');
        if (i !== open) return (
          <button key={b.name} type="button" className="l-spine" style={{ '--bk': color }} onClick={() => setOpen(i)} aria-label={`Open ${b.name}`}>
            <span className="l-bk-ic"><Icon name={platformIconOf(b.name)} />{b.enrolled > 0 && <i className="l-bk-tick" title={`${b.enrolled} of your courses`}><Icon name="check" small /></i>}</span>
            <span className="l-bk-no">{no}</span>
            <b className="l-bk-title">{b.name}</b>
            <span className="l-bk-sub">{b.count} course{b.count === 1 ? '' : 's'}{b.enrolled ? ` · ${b.enrolled} yours` : ''}</span>
            <span className="l-bk-open">Open<Icon name="right" small /></span>
          </button>
        );
        const mineDone = b.enrolled ? Math.round((b.completed / b.enrolled) * 100) : 0;
        return (
          <article key={b.name} className="l-book" style={{ '--bk': color }}>
            <header>
              <div><span className="l-bk-no">{no}</span><h3>{b.name}</h3></div>
              <span className="l-bk-ic sm"><Icon name={platformIconOf(b.name)} /></span>
            </header>
            <p className="l-bk-meta">{b.count} course{b.count === 1 ? '' : 's'}{b.hours ? ` · ${hoursLabel(b.hours)} of learning` : ''}{b.enrolled ? ` · ${b.enrolled} enrolled` : ''}</p>
            <BookCourses key={b.name} b={b} q={q} />
            {b.enrolled > 0 && <div className="l-bk-prog"><span>Completed <b>{b.completed} / {b.enrolled}</b> of your courses here</span><span className="tr"><i style={{ width: `${Math.max(mineDone, 1.5)}%` }} /></span></div>}
            <div className="l-bk-acts">
              <button className="btn" onClick={() => nav(q('/learn/explore', { view: 'categories' }))}>All categories</button>
              <button className="btn primary" onClick={() => nav(q('/learn/explore', { group: b.name }))}>Explore {b.count} course{b.count === 1 ? '' : 's'}<Icon name="arrow" small /></button>
            </div>
          </article>
        );
      })}</div>
    </section>
  );
}

function Stats({ s, fresh }) {
  const tiles = fresh
    ? [['book', 'blue', s.enrolled, 'Enrolled Courses'], ['clock', 'orange', `${s.hours}h`, 'Learning Time'], ['award', 'green', s.certificates, 'Certificates'], ['flame', 'red', s.streak, 'Day Streak']]
    : [['book', 'blue', s.enrolled, s.assigned === s.enrolled ? `Assigned Course${s.enrolled === 1 ? '' : 's'}` : 'Enrolled Courses'], ['clock', 'orange', `${s.progress}%`, 'Overall Progress'], ['award', 'green', s.certificates, 'Certificates'], ['flame', 'red', s.streak, 'Day Streak']];
  return <div className="l-stats">{tiles.map(([ic, tone, v, l]) => <div key={l} className={`l-stat ${tone}`}><span className="l-stat-h"><span className={`l-sic ${tone}`}><Icon name={ic} /></span><span>{l}</span></span><b className="num">{v}</b></div>)}</div>;
}

export default function Dashboard() {
  const { q, summary } = useLearn();
  const nav = useNavigate();
  const { data, loading, error, reload } = useLearnData('/api/learn/overview');
  const advisor = () => nav(q('/learn/advisor', { act: 'choose' }));
  const name = firstName(summary?.student?.name);
  if (error) return <ErrorNote error={error} retry={reload} />;
  if (!data) return loading && <Loading />;
  const fresh = data.fresh, cur = data.current;

  return (
    <>
      {/* hero */}
      <section className="l-hero fresh">
        <div className="l-hero-tx">
          <h1>Hello, {name || 'there'}! <span aria-hidden="true">👋</span></h1>
          <p>Welcome to Hazdemy! Discover courses, gain new skills and grow your career at your own pace.</p>
          <ul className="l-feats">{[['target', 'Learn', 'at your pace'], ['play', 'Expert', 'instructors'], ['award', 'Get', 'certificates'], ['trendup', 'Grow', 'your career']].map(([ic, a, b]) => <li key={a}><Icon name={ic} /><span>{a}<br />{b}</span></li>)}</ul>
          <div className="l-choose">
            <div className="actions"><button className="btn primary" onClick={() => advisor()}>Let us help you to choose<Icon name="arrow" small /></button><button className="btn" onClick={() => nav(q('/learn/explore'))}><Icon name="home" small />Browse All Courses</button></div>
          </div>
        </div>
        <HeroArt />
        <blockquote className="l-quote"><span className="script">Small steps<br />lead to big results!</span></blockquote>
      </section>

      <div className="t-grid">
        <div className="t-col">
          {!fresh && cur && (
            <section className="card l-current">
              <div className="l-cur-top">
                <div className="l-cur-cover"><CourseThumb course={cur.course} /></div>
                <div className="l-cur-info">
                  <span className={`l-src ${cur.source}`}>{cur.source === 'assigned' ? 'Instructor Assigned' : cur.completed ? 'Completed' : cur.source === 'batch' ? 'Batch' : 'Enrolled'}</span>
                  {cur.course.code && <span className="l-code">{cur.course.code}</span>}
                  <h2>{cur.course.name}</h2>
                  <span className="l-inst"><span className="l-inst-av" aria-hidden="true">{(cur.course.instructor.name || '?')[0]}</span><b>{cur.course.instructor.name}</b><span className="note">| {cur.course.instructor.title}</span></span>
                  <span className="l-meta"><span><Icon name="book" small />{cur.course.lessons} lessons</span><span><Icon name="clock" small />{hoursLabel(cur.course.hours)}</span>{cur.deadline && <span><Icon name="cal" small />Deadline: {shortDate(cur.deadline)}</span>}<LevelBadge level={cur.course.level} /></span>
                  {cur.course.description && <p className="note" style={{ margin: 0 }}>{cur.course.description}</p>}
                </div>
                <button className="btn primary l-start" onClick={() => nav(q('/learn/courses/' + cur.course.id))}><Icon name="play" small />{cur.completed ? 'Review Course' : cur.progress ? 'Continue' : 'Start Course'}<Icon name="arrow" small /></button>
              </div>
              <div className="l-progress"><span>Your Progress</span><span className="tr"><i style={{ width: `${Math.max(cur.progress, 1.5)}%` }} /></span><b className="num">{cur.progress}%</b></div>
              {data.enrollments.length > 1 && <Link className="linkbtn" to={q('/learn/my-learning')} style={{ alignSelf: 'flex-start' }}>All my courses ({data.enrollments.length}) →</Link>}
            </section>
          )}


          {!fresh && (
            <section className="l-goalbar"><Icon name="target" /><span><b>Set your learning goals</b> and get personalized recommendations.</span><button className="btn sm" onClick={() => advisor()}>Set Goals<Icon name="arrow" small /></button></section>
          )}
        </div>

        <aside className="t-col t-aside">
          {!fresh && (
            <section className="card">
              <div className="chead"><h2>Your Learning Stats</h2><Link className="linkbtn" to={q('/learn/my-learning')}>View Details →</Link></div>
              <Stats s={data.stats} fresh={fresh} />
            </section>
          )}
          {!fresh && (
            <section className="card">
              <div className="chead"><h2>Upcoming Deadlines</h2><Link className="linkbtn" to={q('/learn/my-learning')}>View All →</Link></div>
              {data.deadlines.length ? <ul className="l-dead">{data.deadlines.map((x) => (
                <li key={x.id}><Link to={q('/learn/courses/' + x.courseId)}><span className="l-dic"><Icon name="cal" /></span><span className="tx"><b>{x.name}</b><span>Course completion deadline</span></span><time className={x.deadline < new Date().toISOString().slice(0, 10) ? 'late' : ''}>{shortDate(x.deadline)}</time></Link></li>
              ))}</ul> : <p className="note" style={{ margin: 0 }}>No deadlines. Learn at your own pace.</p>}
            </section>
          )}
          {fresh && (
            <section className="card l-journey">
              <span className="l-trophy" aria-hidden="true">🏆</span>
              <div><h2>Start Your Learning Journey</h2><p className="note">Choose courses, set your goals and track your progress.</p></div>
              <button className="btn primary" onClick={() => advisor()}>Set Learning Goals<Icon name="arrow" small /></button>
            </section>
          )}
        </aside>
      </div>

      {/* every category, across the whole page */}
      {data.shelf?.length > 0 && <BookShelf books={data.shelf} q={q} />}
    </>
  );
}
