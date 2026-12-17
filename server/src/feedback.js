// End-of-training feedback: the questions learners answer when a training ends (in the live class when the instructor
// ends it, or on the course page). Answering it is what unlocks the certificate: it also writes the learner's course
// review (stars from the answers), so ratings, instructor reviews and certificates keep working as before.
// Admins edit the questions and see every answer with names; instructors see their own batches without names.
import { isoDay, teachingCourses } from './learning.js';
import { batchOf } from './schedule.js';

export const AGREE = [['5', 'Strongly agree'], ['4', 'Agree'], ['3', 'Neutral'], ['2', 'Disagree'], ['1', 'Strongly disagree'], ['na', 'Not applicable']];
export const TYPES = ['agree', 'scale10', 'text'];
export const DEFAULT_QUESTIONS = [
  ['Instructor', 'I am satisfied with the instructor overall.', 'agree'],
  ['Instructor', 'The instructor knew the subject well and was well prepared.', 'agree'],
  ['Instructor', 'The instructor encouraged participants to take part and ask questions.', 'agree'],
  ['Instructor', 'The instructor helped me when I needed it during the exercises.', 'agree'],
  ['Content and learning', 'The training objectives were clear.', 'agree'],
  ['Content and learning', 'The training materials (slides, handouts, exercises) were helpful and the content was easy to understand.', 'agree'],
  ['Content and learning', 'I feel more confident in this subject after the training.', 'agree'],
  ['Overall', 'I would recommend this training to a colleague.', 'scale10'],
  ['Open comments', 'What questions or difficulties do you still have after this training?', 'text'],
  ['Open comments', 'Do you have any other comments or suggestions?', 'text']
].map(([section, text, type], i) => ({ id: 'q' + (i + 1), section, text, type }));

export const questionsOf = (d) => (d.feedbackForm?.questions?.length ? d.feedbackForm.questions : DEFAULT_QUESTIONS);
const isInstructorSection = (q) => /instructor|trainer|facilitator/i.test(q.section);
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const stars = (v) => Math.min(5, Math.max(1, Math.round(v)));

/** Checks and tidies a learner's answers to `qs`: agree questions 1–5 or 'na', 0–10 scales, text up to 2000 characters. */
function cleanAnswers(qs, body) {
  const out = {}, f = {};
  for (const q of qs) {
    const v = body?.[q.id];
    if (q.type === 'agree') { if (AGREE.some(([k]) => k === String(v))) out[q.id] = String(v); else f[q.id] = 'Choose an answer.'; }
    else if (q.type === 'scale10') { const n = Number(v); if (v !== '' && v != null && Number.isInteger(n) && n >= 0 && n <= 10) out[q.id] = n; else f[q.id] = 'Choose a number from 0 to 10.'; }
    else { const t = String(v ?? '').trim().slice(0, 2000); if (t) out[q.id] = t; }
  }
  return { answers: out, fields: f };
}
/** The course review the answers stand for: course stars from the content questions (or the 0–10 answer), instructor stars from the instructor questions. */
function reviewFrom(qs, a) {
  const score = (list) => avg(list.filter((q) => q.type === 'agree' && a[q.id] && a[q.id] !== 'na').map((q) => +a[q.id]));
  const ten = qs.find((q) => q.type === 'scale10' && a[q.id] != null);
  const content = score(qs.filter((q) => !isInstructorSection(q))) ?? (ten ? a[ten.id] / 2 : null);
  const inst = score(qs.filter(isInstructorSection)) ?? content;
  const texts = qs.filter((q) => q.type === 'text' && a[q.id]);
  return { rating: stars(content ?? 4), instructorRating: stars(inst ?? 4), comment: (texts.at(-1) && a[texts.at(-1).id]) || '', instructorComment: texts.length > 1 ? a[texts[0].id] : '' };
}

/** Totals for a set of answers: per question, and the headline figures. `named` keeps who wrote the comments. */
function summarise(list, qs, d, named) {
  const student = new Map((d.students || []).map((s) => [s.id, s]));
  const questions = qs.map((q) => {
    const got = list.map((r) => ({ r, v: r.answers[q.id] })).filter((x) => x.v != null && x.v !== '');
    if (q.type === 'agree') {
      const counts = Object.fromEntries(AGREE.map(([k]) => [k, got.filter((x) => String(x.v) === k).length]));
      const rated = got.filter((x) => x.v !== 'na').map((x) => +x.v);
      return { ...q, answered: got.length, counts, average: rated.length ? Math.round(avg(rated) * 100) / 100 : null, agree: rated.length ? Math.round((rated.filter((v) => v >= 4).length / rated.length) * 100) : null };
    }
    if (q.type === 'scale10') {
      const n = got.map((x) => +x.v), promoters = n.filter((v) => v >= 9).length, detractors = n.filter((v) => v <= 6).length;
      return { ...q, answered: n.length, counts: Object.fromEntries([...Array(11)].map((_, i) => [i, n.filter((v) => v === i).length])), average: n.length ? Math.round(avg(n) * 10) / 10 : null,
        nps: n.length ? Math.round(((promoters - detractors) / n.length) * 100) : null, promoters, passives: n.length - promoters - detractors, detractors };
    }
    return { ...q, answered: got.length, comments: got.map((x) => ({ text: x.v, at: x.r.at, ...(named ? { name: student.get(x.r.studentId)?.name || 'Learner' } : {}) })).sort((a, b) => (b.at || '').localeCompare(a.at || '')) };
  });
  const agreeQs = questions.filter((q) => q.type === 'agree' && q.average != null);
  const ten = questions.find((q) => q.type === 'scale10');
  return {
    responses: list.length, questions,
    satisfaction: agreeQs.length ? Math.round((agreeQs.reduce((a, q) => a + q.agree, 0) / agreeQs.length)) : null, // average % who agree
    instructorScore: (() => { const x = agreeQs.filter(isInstructorSection); return x.length ? Math.round(avg(x.map((q) => q.average)) * 100) / 100 : null; })(),
    contentScore: (() => { const x = agreeQs.filter((q) => !isInstructorSection(q)); return x.length ? Math.round(avg(x.map((q) => q.average)) * 100) / 100 : null; })(),
    nps: ten?.nps ?? null, recommend: ten?.average ?? null
  };
}

export function mountFeedback(app, { wrap, HttpError, load, save, uid, log }) {
  const course = (d, id) => d.courses.find((c) => c.id === id);
  const batchName = (b) => (b ? `${b.startDate} – ${b.endDate}` : 'Self-paced');

  /* ---------- learners ---------- */
  const learner = (req) => {
    if (req.user.role !== 'Learner') throw new HttpError(403, 'Only learners answer the feedback form.');
    const d = load(), s = (d.students || []).find((x) => x.id === req.user.studentId);
    if (!s) throw new HttpError(404, 'Your learner profile wasn’t found.');
    return { d, s };
  };
  const mineFor = (d, s, c) => {
    const e = d.enrollments.find((x) => x.studentId === s.id && x.courseId === c.id);
    if (!e) throw new HttpError(403, 'You can only give feedback on trainings you’re enrolled in.');
    return { e, b: batchOf(c, e, s.email) };
  };
  app.get('/api/learn/feedback/:courseId', wrap((req) => {
    const { d, s } = learner(req), c = course(d, req.params.courseId);
    if (!c) throw new HttpError(404, 'Course not found.');
    const { b } = mineFor(d, s, c);
    // one answer per batch: the same course taken again in a later batch gets its own feedback
    const done = (d.feedback || []).find((f) => f.studentId === s.id && f.courseId === c.id && (f.batchId || '') === (b?.id || ''));
    return { course: { id: c.id, code: c.code || '', name: c.name }, batch: b ? { id: b.id, name: batchName(b), instructor: b.instructor || '' } : null,
      questions: done ? done.questions : questionsOf(d), agree: AGREE, answers: done?.answers || null, at: done?.at || '' };
  }));
  app.post('/api/learn/feedback/:courseId', wrap((req) => {
    const { d, s } = learner(req), c = course(d, req.params.courseId);
    if (!c) throw new HttpError(404, 'Course not found.');
    const { b } = mineFor(d, s, c);
    d.feedback ||= [];
    let f = d.feedback.find((x) => x.studentId === s.id && x.courseId === c.id && (x.batchId || '') === (b?.id || ''));
    const qs = f ? f.questions : questionsOf(d);
    const { answers, fields } = cleanAnswers(qs, req.body?.answers);
    if (Object.keys(fields).length) throw new HttpError(422, 'Answer every question (you can choose Not applicable).', fields);
    if (!f) { f = { id: uid('fb'), studentId: s.id, courseId: c.id, questions: qs }; d.feedback.push(f); }
    const inst = b?.instructor || (c.instructors || [])[0] || '';
    Object.assign(f, { batchId: b?.id || '', instructor: inst, answers, at: new Date().toISOString() });
    // the course review these answers stand for (it unlocks the certificate)
    const rv = reviewFrom(qs, answers), ins = d.instructors.find((i) => i.name.trim().toLowerCase() === String(inst).trim().toLowerCase());
    d.reviews ||= [];
    let v = d.reviews.find((x) => x.studentId === s.id && x.courseId === c.id);
    if (!v) { v = { id: uid('rv'), studentId: s.id, courseId: c.id, reply: '' }; d.reviews.push(v); }
    Object.assign(v, rv, { instructorId: ins?.id || v.instructorId || '', instructorName: ins?.name || inst || v.instructorName || '', date: isoDay(Date.now()), feedbackId: f.id });
    const t = isoDay(Date.now()); if (!(s.activeDays ||= []).includes(t)) s.activeDays.push(t);
    log(`${s.name} gave feedback on ${c.name}`); save();
    return { ok: true, at: f.at };
  }));

  /* ---------- results ---------- */
  /** The answers `list`, grouped: all of them, per batch, and the filters to choose from. */
  const results = (d, list, named, q) => {
    const qs = questionsOf(d);
    const pick = list.filter((f) => (!q.courseId || f.courseId === q.courseId) && (!q.batchId || f.batchId === q.batchId) && (!q.instructor || f.instructor === q.instructor));
    const groups = new Map();
    for (const f of pick) { const k = `${f.courseId}|${f.batchId}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(f); }
    const student = new Map((d.students || []).map((s) => [s.id, s]));
    return {
      agree: AGREE,
      summary: summarise(pick, qs, d, named),
      batches: [...groups.values()].map((g) => {
        const c = course(d, g[0].courseId), b = (c?.schedules || []).find((x) => x.id === g[0].batchId), sm = summarise(g, qs, d, named);
        return { courseId: g[0].courseId, batchId: g[0].batchId, code: c?.code || '', course: c?.name || '(deleted course)', batch: batchName(b), endDate: b?.endDate || '', instructor: g[0].instructor || '',
          invited: b ? (b.learners || []).length : null, responses: g.length, satisfaction: sm.satisfaction, nps: sm.nps, instructorScore: sm.instructorScore, contentScore: sm.contentScore, last: g.map((f) => f.at).sort().at(-1) };
      }).sort((a, b) => (b.last || '').localeCompare(a.last || '')),
      responses: named ? pick.map((f) => ({ id: f.id, name: student.get(f.studentId)?.name || 'Learner', email: student.get(f.studentId)?.email || '', courseId: f.courseId, code: course(d, f.courseId)?.code || '', batchId: f.batchId, at: f.at, questions: f.questions, answers: f.answers }))
        .sort((a, b) => (b.at || '').localeCompare(a.at || '')) : undefined,
      filters: {
        courses: [...new Map(list.map((f) => [f.courseId, course(d, f.courseId)]).filter(([, c]) => c).map(([id, c]) => [id, { id, code: c.code || '', name: c.name }])).values()],
        instructors: [...new Set(list.map((f) => f.instructor).filter(Boolean))].sort()
      }
    };
  };
  app.get('/api/admin/feedback', wrap((req) => { const d = load(); return results(d, d.feedback || [], true, req.query); }));
  app.get('/api/teach/feedback', wrap((req) => {
    const d = load(), inst = d.instructors.find((i) => i.id === req.user.instructorId);
    if (!inst) throw new HttpError(403, 'Your account isn’t linked to an instructor profile yet.');
    const me = inst.name.trim().toLowerCase(), mine = new Set(teachingCourses(d, inst).map((c) => c.id));
    // their batches (named on the batch), or courses they teach when the answer has no batch instructor
    const list = (d.feedback || []).filter((f) => (f.instructor ? f.instructor.trim().toLowerCase() === me : mine.has(f.courseId)));
    return results(d, list, false, req.query);
  }));

  /* ---------- the questions (admins) ---------- */
  app.get('/api/admin/feedback/questions', wrap(() => { const d = load(); return { questions: questionsOf(d), custom: !!d.feedbackForm?.questions?.length, types: TYPES, defaults: DEFAULT_QUESTIONS }; }));
  app.put('/api/admin/feedback/questions', wrap((req) => {
    const d = load(), list = Array.isArray(req.body?.questions) ? req.body.questions : [], f = {}, seen = new Set();
    if (!list.length) f.questions = 'Keep at least one question.';
    if (list.length > 40) f.questions = 'Use 40 questions at most.';
    const qs = list.map((q, i) => {
      let id = String(q.id || '').replace(/[^a-z0-9_-]/gi, '').slice(0, 20);
      if (!id || seen.has(id)) id = 'q' + Date.now().toString(36) + i;
      seen.add(id);
      const text = String(q.text || '').trim().slice(0, 300), section = String(q.section || '').trim().slice(0, 60) || 'General', type = TYPES.includes(q.type) ? q.type : 'agree';
      if (!text) f[`q${i}`] = `Question ${i + 1} needs some text.`;
      return { id, section, text, type };
    });
    if (Object.keys(f).length) throw new HttpError(422, Object.values(f)[0], f);
    d.feedbackForm = { questions: qs, updated: new Date().toISOString() };
    log('Training feedback questions updated'); save();
    return { questions: qs, custom: true };
  }));
  app.delete('/api/admin/feedback/questions', wrap(() => { const d = load(); delete d.feedbackForm; log('Training feedback questions reset to the defaults'); save(); return { questions: DEFAULT_QUESTIONS, custom: false }; }));
}
