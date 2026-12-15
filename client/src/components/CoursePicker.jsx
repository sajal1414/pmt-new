import { useEffect, useMemo, useRef, useState } from 'react';
import Icon from './Icon.jsx';

/**
 * Filter by one course: a button ("All courses", or the chosen course's code) that opens a searchable list.
 * courses: [{ id, code, name, n }] (n: how many batches it has) · value: a course id or '' · onChange(id)
 */
export default function CoursePicker({ courses, value, onChange }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [hi, setHi] = useState(0); // the highlighted row, for the arrow keys
  const box = useRef(null), input = useRef(null), listRef = useRef(null);
  const chosen = courses.find((c) => c.id === value);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? courses.filter((c) => `${c.code} ${c.name}`.toLowerCase().includes(s)) : courses;
  }, [courses, q]);
  const rows = [{ id: '', code: '', name: 'All courses', n: courses.reduce((a, c) => a + c.n, 0) }, ...shown];

  useEffect(() => {
    if (!open) return;
    setHi(Math.max(0, rows.findIndex((r) => r.id === value)));
    setTimeout(() => input.current?.focus(), 0);
    const off = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', off);
    return () => document.removeEventListener('mousedown', off);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { listRef.current?.querySelector('.hi')?.scrollIntoView({ block: 'nearest' }); }, [hi]);

  const pick = (id) => { onChange(id); setOpen(false); setQ(''); };
  const keys = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(rows.length - 1, h + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(0, h - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); if (rows[hi]) pick(rows[hi].id); }
    else if (e.key === 'Escape') setOpen(false);
  };

  return (
    <div className="cpk" ref={box}>
      <button type="button" className={`btn cpk-btn${chosen ? ' on' : ''}`} onClick={() => setOpen((v) => !v)} aria-haspopup="listbox" aria-expanded={open} title={chosen ? `${chosen.code} · ${chosen.name}` : 'Show one course'}>
        <Icon name="book" small />
        <span className="cpk-v">{chosen ? <><b>{chosen.code}</b><span>{chosen.name}</span></> : 'All courses'}</span>
        <Icon name="down" small />
      </button>
      {chosen && <button type="button" className="cpk-x" onClick={() => pick('')} aria-label="Show all courses" title="Show all courses"><Icon name="x" small /></button>}
      {open && (
        <div className="cpk-pop">
          <label className="cpk-q"><Icon name="search" small /><input ref={input} value={q} onChange={(e) => { setQ(e.target.value); setHi(e.target.value ? 1 : 0); }} onKeyDown={keys} placeholder="Search course code or name…" aria-label="Search courses" /></label>
          <ul ref={listRef} role="listbox" aria-label="Courses">
            {rows.map((c, i) => (
              <li key={c.id || 'all'} role="option" aria-selected={c.id === value} className={`${c.id === value ? 'on' : ''}${i === hi ? ' hi' : ''}`} onMouseEnter={() => setHi(i)} onClick={() => pick(c.id)}>
                {c.code ? <span className="code">{c.code}</span> : <Icon name="layers" small />}
                <span className="nm">{c.name}</span>
                <span className="n">{c.n}</span>
                {c.id === value && <Icon name="check" small />}
              </li>
            ))}
            {rows.length === 1 && <li className="none">No course matches “{q}”</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
