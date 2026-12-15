// Manager area API (/api/manage/*). A manager is a user with role "Manager"; an admin picks their learners
// (student.managerId = the manager's user id). Managers see how their learners are doing (courses, progress, the lesson
// each is on, activity, certificates, live classes), export it, and enrol them on courses and batches.
import { isoDay, certNumber, certSigners } from './learning.js';
import { certificatePdf } from './pdf.js';
import { learnerSees } from './settings.js';
import { upcomingBatches, batchOf, batchTimes } from './schedule.js';

const DAY = 864e5;
const WEEKEND = /sat|sun|weekend/i;

/** The next day the batch meets, from today on ('' once it has ended). Weekends are skipped unless it's a weekend batch. */
function nextClass(b, today) {
  if (!b || b.status === 'Cancelled' || !b.endDate || b.endDate < today) return '';
  const weekend = WEEKEND.test(String(b.days || ''));
  let t = new Date((b.startDate > today ? b.startDate : today) + 'T00:00:00Z').getTime();
  const end = new Date(b.endDate + 'T00:00:00Z').getTime();
  for (; t <= end; t += DAY) {
    const wd = new Date(t).getUTCDay(), isWeekend = wd === 0 || wd === 6;
    if (weekend ? isWeekend : !isWeekend) return isoDay(t);
  }
  return '';
}

export function mountManage(app, { wrap, HttpError, load, save, log, uid }) {
  const manager = (req) => {
    if (req.user.role !== 'Manager' && req.user.role !== 'Admin') throw new HttpError(403, 'Only managers can see this.');
    const d = load();
    // admins can look at a manager's page with ?as=<manager user id>
    const id = req.user.role === 'Admin' && req.query.as ? String(req.query.as) : req.user.id;
    const m = d.users.find((u) => u.id === id && u.role === 'Manager') || (req.user.role === 'Manager' ? req.user : null);
    if (!m) throw new HttpError(404, 'Manager not found.');
    return { d, m, team: (d.students || []).filter((s) => s.managerId === m.id) };
  };
  const reviewed = (d, s, cid) => (d.reviews || []).some((v) => v.studentId === s.id && v.courseId === cid);
  const progressOf = (e, c) => {
    if (e.completed) return 100;
    const total = (c?.lessons || []).length, done = Array.isArray(e.done) ? e.done.filter((id) => c.lessons.some((l) => l.id === id)).length : 0;
    return total && done ? Math.round((done / total) * 100) : +e.progress || 0;
  };

  /** One course a learner is on: progress, the lesson they're on, the batch and its next class, certificate. */
  const courseRow = (d, s, e, today) => {
    const c = d.courses.find((x) => x.id === e.courseId);
    if (!c) return null;
    const lessons = c.lessons || [], done = new Set(e.done || []);
    const at = e.completed ? null : lessons.find((l) => !done.has(l.id));
    const b = batchOf(c, e, s.email);
    const progress = progressOf(e, c);
    const status = e.completed ? 'Completed' : e.deadline && e.deadline < today ? 'Overdue' : progress > 0 ? 'In progress' : 'Not started';
    return {
      id: e.id, courseId: c.id, code: c.code || '', course: c.name, platform: c.platform || '', hours: +c.hours || 0,
      enrolled: e.enrolled || '', lastActive: e.lastActive || '', completed: e.completed || '', deadline: e.deadline || '', progress, status,
      lessons: { done: lessons.filter((l) => done.has(l.id)).length, total: lessons.length },
      // "where they are": the first lesson not yet done
      current: at ? { title: at.title, day: at.day || '', number: lessons.indexOf(at) + 1 } : null,
      batch: b ? { id: b.id, startDate: b.startDate, endDate: b.endDate, times: b.startTime && b.endTime ? batchTimes(b) : '', mode: b.mode || '', status: b.status || '', next: nextClass(b, today) } : null,
      certificate: e.completed && reviewed(d, s, c.id) ? certNumber(e) : '',
      reviewNeeded: !!e.completed && !reviewed(d, s, c.id)
    };
  };
  const learnerRow = (d, s, today) => {
    const courses = (d.enrollments || []).filter((e) => e.studentId === s.id).map((e) => courseRow(d, s, e, today)).filter(Boolean);
    const since = isoDay(Date.now() - 29 * DAY);
    const last = [s.activeDays?.at?.(-1), ...courses.map((c) => c.lastActive)].filter(Boolean).sort().at(-1) || '';
    const next = courses.map((c) => c.batch?.next).filter(Boolean).sort()[0] || '';
    const account = d.users.some((u) => u.studentId === s.id || u.email.toLowerCase() === s.email.toLowerCase());
    return {
      id: s.id, name: s.name, email: s.email, location: s.location || '', joined: s.joined || '', account,
      lastActive: last, activeDays30: (s.activeDays || []).filter((x) => x >= since).length,
      courses: courses.length, completed: courses.filter((c) => c.completed).length, inProgress: courses.filter((c) => c.status === 'In progress').length,
      overdue: courses.filter((c) => c.status === 'Overdue').length, notStarted: courses.filter((c) => c.status === 'Not started').length,
      progress: courses.length ? Math.round(courses.reduce((a, c) => a + c.progress, 0) / courses.length) : 0,
      certificates: courses.filter((c) => c.certificate).length, nextClass: next,
      // the course they're most into right now (not finished, most recently active)
      focus: courses.filter((c) => !c.completed).sort((a, b) => (b.lastActive || '').localeCompare(a.lastActive || '') || b.progress - a.progress)[0] || null,
      list: courses
    };
  };

  app.get('/api/manage/team', wrap((req) => {
    const { d, m, team } = manager(req), today = isoDay(Date.now());
    const learners = team.map((s) => learnerRow(d, s, today)).sort((a, b) => a.name.localeCompare(b.name));
    const all = learners.flatMap((l) => l.list);
    const weekAgo = isoDay(Date.now() - 6 * DAY);
    return {
      manager: { id: m.id, name: m.name || m.email, email: m.email },
      stats: {
        learners: learners.length, enrolments: all.length, completed: all.filter((c) => c.completed).length, inProgress: all.filter((c) => c.status === 'In progress').length,
        overdue: all.filter((c) => c.status === 'Overdue').length, certificates: all.filter((c) => c.certificate).length,
        activeThisWeek: learners.filter((l) => l.lastActive && l.lastActive >= weekAgo).length,
        progress: all.length ? Math.round(all.reduce((a, c) => a + c.progress, 0) / all.length) : 0
      },
      learners: learners.map(({ list, ...l }) => l),
      classes: all.filter((c) => c.batch?.next).map((c) => ({ ...c, learner: learners.find((l) => l.list.includes(c))?.name || '' })).sort((a, b) => a.batch.next.localeCompare(b.batch.next)).slice(0, 12)
    };
  }));

  app.get('/api/manage/learners/:id', wrap((req) => {
    const { d, team } = manager(req), s = team.find((x) => x.id === req.params.id);
    if (!s) throw new HttpError(404, 'This learner isn’t on your team.');
    const row = learnerRow(d, s, isoDay(Date.now()));
    const since = isoDay(Date.now() - 83 * DAY);
    return { ...row, activeDays: (s.activeDays || []).filter((x) => x >= since) };
  }));

  // the courses (and open batches) a manager can enrol their learners on
  app.get('/api/manage/courses', wrap((req) => {
    const { d } = manager(req), today = isoDay(Date.now());
    return d.courses.filter((c) => learnerSees(d, c)).map((c) => ({
      id: c.id, code: c.code || '', name: c.name, platform: c.platform || '', hours: +c.hours || 0,
      batches: upcomingBatches(c, today).filter((b) => b.status !== 'Full').map((b) => ({ id: b.id, startDate: b.startDate, endDate: b.endDate, times: b.startTime && b.endTime ? batchTimes(b) : '', mode: b.mode || '', seats: +b.seats || 0, booked: (b.learners || []).length }))
    })).sort((a, b) => (a.code || a.name).localeCompare(b.code || b.name));
  }));

  // enrol some of the team on a course (optionally a batch, and a date to finish by)
  app.post('/api/manage/enrol', wrap((req, res) => {
    const { d, m, team } = manager(req), f = {};
    const ids = [...new Set((Array.isArray(req.body.learners) ? req.body.learners : []).map(String))];
    const people = ids.map((id) => team.find((s) => s.id === id)).filter(Boolean);
    const c = d.courses.find((x) => x.id === String(req.body.courseId || '') && learnerSees(d, x));
    const b = c && req.body.batchId ? upcomingBatches(c).find((x) => x.id === String(req.body.batchId)) : null;
    const deadline = /^\d{4}-\d{2}-\d{2}$/.test(req.body.deadline || '') ? req.body.deadline : '';
    if (!people.length) f.learners = 'Choose at least one learner from your team.';
    if (!c) f.courseId = 'Choose a course.';
    if (c && req.body.batchId && !b) f.batchId = 'That batch is no longer open. Choose another.';
    if (deadline && deadline < isoDay(Date.now())) f.deadline = 'Pick a date from today on.';
    if (b && +b.seats && (b.learners || []).length + people.length > +b.seats) f.batchId = `Only ${Math.max(0, +b.seats - (b.learners || []).length)} seats left on this batch.`;
    if (Object.keys(f).length) throw new HttpError(422, 'Fix the highlighted fields.', f);
    const out = { enrolled: 0, updated: 0 };
    const stored = b && c.schedules.find((x) => x.id === b.id);
    for (const s of people) {
      let e = d.enrollments.find((x) => x.studentId === s.id && x.courseId === c.id);
      if (e) out.updated++;
      else {
        e = { id: uid('en'), studentId: s.id, courseId: c.id, enrolled: isoDay(Date.now()), progress: 0, completed: '', lastActive: isoDay(Date.now()), amount: 0, done: [], source: 'assigned', assignedBy: 'manager', managerId: m.id };
        d.enrollments.push(e); out.enrolled++;
      }
      if (deadline) e.deadline = deadline;
      if (stored) {
        const mail = s.email.toLowerCase();
        for (const other of c.schedules) if (other !== stored) other.learners = (other.learners || []).filter((x) => x !== mail); // one batch per course
        e.batchId = stored.id; if (!(stored.learners ||= []).includes(mail)) stored.learners.push(mail);
      }
    }
    log(`${m.name || m.email} (manager) enrolled ${people.length} learner${people.length > 1 ? 's' : ''} on ${c.name}`); save();
    res.status(201); return out;
  }));

  // everything on one sheet: a row per learner per course
  app.get('/api/manage/export.csv', wrap((req, res) => {
    const { d, team } = manager(req), today = isoDay(Date.now());
    const cell = (v) => { const t = String(v ?? ''); return /[",\n]/.test(t) || /^[=+\-@]/.test(t) ? `"${(/^[=+\-@]/.test(t) ? "'" : '') + t.replace(/"/g, '""')}"` : t; };
    const rows = [['Learner', 'Email', 'Course code', 'Course', 'Status', 'Progress %', 'Lessons done', 'Current lesson', 'Enrolled', 'Last active', 'Completed', 'Finish by', 'Batch', 'Next class', 'Certificate']];
    for (const s of team) {
      const l = learnerRow(d, s, today);
      if (!l.list.length) rows.push([s.name, s.email, '', '', 'No courses', '', '', '', '', l.lastActive, '', '', '', '', '']);
      for (const c of l.list) rows.push([s.name, s.email, c.code, c.course, c.status, c.progress, `${c.lessons.done}/${c.lessons.total}`, c.current ? `${c.current.number}. ${c.current.title}` : '', c.enrolled, c.lastActive, c.completed, c.deadline,
        c.batch ? `${c.batch.startDate} – ${c.batch.endDate}` : '', c.batch?.next || '', c.certificate]);
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="Team progress ${today}.csv"`);
    res.send('﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n'));
  }));

  // a team member's certificate, as the PDF they got
  app.get('/api/manage/certificates/:id/pdf', (req, res, next) => {
    try {
      const { d, team } = manager(req), e = d.enrollments.find((x) => x.id === req.params.id);
      const s = e && team.find((x) => x.id === e.studentId), c = e && d.courses.find((x) => x.id === e.courseId);
      if (!s || !c || !e.completed || !reviewed(d, s, c.id)) throw new HttpError(404, 'Certificate not found.');
      certificatePdf({ id: e.id, number: certNumber(e), course: c.name, code: c.code, courseId: c.id, completed: e.completed, hours: c.hours, instructor: (c.instructors || [])[0] || '', student: s.name, signers: certSigners(d, c.id) }, res);
    } catch (x) { next(x); }
  });
}

/** Admin side: the learners on a manager's team, and every learner to choose from. */
export function mountManageAdmin(app, { wrap, HttpError, load, save, log }) {
  app.get('/api/users/:id/team', wrap((req) => {
    const d = load(), m = d.users.find((u) => u.id === req.params.id);
    if (!m) throw new HttpError(404, 'User not found.');
    const managers = new Map(d.users.filter((u) => u.role === 'Manager').map((u) => [u.id, u.name || u.email]));
    return {
      team: (d.students || []).filter((s) => s.managerId === m.id).map((s) => s.id),
      learners: (d.students || []).filter((s) => !s.sample).map((s) => ({ id: s.id, name: s.name, email: s.email, manager: s.managerId && s.managerId !== m.id ? managers.get(s.managerId) || '' : '' }))
        .sort((a, b) => a.name.localeCompare(b.name))
    };
  }));
  app.put('/api/users/:id/team', wrap((req) => {
    const d = load(), m = d.users.find((u) => u.id === req.params.id);
    if (!m) throw new HttpError(404, 'User not found.');
    if (m.role !== 'Manager') throw new HttpError(422, 'Give this user the Manager role first.');
    const want = new Set((Array.isArray(req.body.team) ? req.body.team : []).map(String));
    let n = 0;
    for (const s of d.students || []) {
      if (want.has(s.id)) { if (s.managerId !== m.id) { s.managerId = m.id; n++; } }
      else if (s.managerId === m.id) { delete s.managerId; n++; }
    }
    if (n) { log(`${m.name || m.email}'s team updated (${want.size} learner${want.size === 1 ? '' : 's'})`); save(); }
    return { team: [...want] };
  }));
}

