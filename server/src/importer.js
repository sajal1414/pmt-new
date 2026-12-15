// Reads Excel (.xlsx/.xls) or CSV files and turns them into ATLAS courses, lessons or instructors.
import * as XLSX from 'xlsx';
import { STATUSES, currentStatus, OLD_STATUSES as OLD, OUTLINE, SKILLS, LABLOC, IPOWN, TRAVEL, EMAIL, blankCourse, splitList, today, customKey, customFieldsOf, cleanOwned } from './constants.js';

const COURSE_ALIAS = {
  'course code': 'code', code: 'code', 'ibm course codes': 'ibmCode', 'ibm course code': 'ibmCode', 'ibm code': 'ibmCode', 'course name': 'name', title: 'name', 'on ibm pmt': 'pmt',
  vendor: 'vendor', platform: 'platform', portfolio: 'portfolio', product: 'product', status: 'status', instructor: 'instructors', instructors: 'instructors', 'instructor name': 'instructors', 'instructor names': 'instructors', 'instructor(s)': 'instructors', trainer: 'instructors', trainers: 'instructors', 'trainer name': 'instructors', faculty: 'instructors', 'skill level': 'skill',
  'duration (days)': 'duration', duration: 'duration', 'number of hours': 'hours', hours: 'hours', modality: 'delivery', 'course outline status': 'outlineStatus', 'link to course outline': 'outline',
  'course outline': 'outline', 'course description': 'description', description: 'description', 'course author email': 'author', 'planned completion date': 'planned', 'release date': 'release',
  'retire date': 'retire', 'ibm retirement date': 'ibmRetire', 'max students': 'maxStudents', 'pre reqs': 'prereqs', prerequisites: 'prereqs', objectives: 'objectives', 'learning objectives': 'objectives', 'course objectives': 'objectives', topics: 'topics', 'course topics': 'topics', 'topics covered': 'topics', persona: 'persona', 'lab configuration': 'labConfig',
  'delivery instruction notes': 'deliveryNotes', 'instructor daily rate': 'dailyRate', 'materials cost': 'materialsCost', 'lab cost': 'labCost', price: 'price', 'course price': 'price', 'list price': 'price', 'learner price': 'price', 'price per learner': 'price', 'learning path': 'learningPath', badge: 'badge',
  certification: 'certification', notes: 'notes', 'record source': 'recordSource', 'create date': 'created', 'created date': 'created',
  // the headers of Hazdemy's own CSV export (and the field names older exports used), so an export imports back as it is
  'course author': 'author', 'course authors': 'author', author: 'author', 'ip owned by': '_skip', ipowners: '_skip',
  name: 'name', outline: 'outline', ibmcode: 'ibmCode', delivery: 'delivery', outlinestatus: 'outlineStatus', skill: 'skill', planned: 'planned', release: 'release', retire: 'retire', created: 'created'
};
const INSTR_ALIAS = {
  name: 'name', 'full name': 'name', instructor: 'name', 'instructor name': 'name', 'name & contact': 'name', email: 'email', 'e-mail': 'email', 'email address': 'email', phone: 'phone', telephone: 'phone', 'telephone no': 'phone', 'phone number': 'phone', 'phone no': 'phone', mobile: 'phone', 'mobile number': 'phone', 'mobile no': 'phone', 'contact number': 'phone', 'contact no': 'phone', location: 'location',
  country: 'location', 'travel preference': 'travel', travel: 'travel', vendor: 'vendor', platform: 'platforms', platforms: 'platforms', portfolio: 'portfolio', product: 'product', 'primary product': 'product',
  'skills / products': 'skills', skills: 'skills', 'skills/products': 'skills', 'products & can teach': 'skills', 'courses can teach': 'canTeach', 'course author': 'canTeach', 'course authors': 'canTeach', 'author of': 'canTeach', 'authorised to teach': 'qualified', 'authorized to teach': 'qualified', 'courses ip owned': 'ipOwned', 'ip owned': 'ipOwned', 'ip owned courses': 'ipOwned', 'courses owned': 'ipOwned', 'ip owner of': 'ipOwned', 'qualified to teach': 'qualified', 'qualified': 'qualified', 'courses qualified to teach': 'qualified', 'can teach': 'canTeach', courses: 'canTeach',
  canteach: 'canTeach', ipowned: 'ipOwned', // field names older CSV exports used as headers
  languages: 'languages', 'delivery languages': 'languages', language: 'languages', feedback: 'rating', 'client feedback': 'rating', rating: 'rating', comments: 'comments', notes: 'comments'
};
const LESSON_ALIAS = {
  'course code': 'code', code: 'code', course: 'code', 'lesson title': 'title', lesson: 'title', 'class title': 'title', 'lesson / class title': 'title', 'lesson/class title': 'title', title: 'title',
  'lesson name': 'title', 'timeline (mins)': 'mins', timeline: 'mins', 'duration (mins)': 'mins', minutes: 'mins', mins: 'mins', duration: 'mins', 'video link': 'video', video: 'video', 'video url': 'video',
  attachment: 'attachment', attachments: 'attachment', 'attachment link': 'attachment', article: 'article', 'article text': 'article', content: 'article', order: 'order', sequence: 'order', '#': 'order', 'lesson #': 'order'
};
const norm = (h) => String(h ?? '').replace(/^﻿/, '').trim().toLowerCase().replace(/\s+/g, ' ');
const mapCourse = (h) => { const k = norm(h); if (!k) return null; if (COURSE_ALIAS[k]) return COURSE_ALIAS[k]; if (k.startsWith('lab location')) return 'labLocation'; if (k.startsWith('ip owner')) return 'ipOwner'; return null; };
// instructor sheets come from many places: also accept "Email ID", "E-mail Address", "Languages They Teach", "Mobile No." …
const mapInstr = (h) => {
  const k = norm(h).replace(/[*:.]+$/, '').trim();
  if (!k) return null;
  if (INSTR_ALIAS[k]) return INSTR_ALIAS[k];
  if (/\be-?mail\b|\bmail id\b/.test(k)) return 'email';
  if (/^(instructor|trainer|faculty)?\s*(full\s*)?name$/.test(k)) return 'name';
  if (/language/.test(k)) return 'languages';
  if (/phone|mobile|contact (no|number)/.test(k)) return 'phone';
  if (/^travel/.test(k)) return 'travel';
  return null;
};
const mapLesson = (h) => LESSON_ALIAS[norm(h)] || null;
const pad = (n) => String(n).padStart(2, '0');
// UTF-8 text that was read as Windows-1252 and saved again (Excel does this to CSVs): "â€¢" is "•", "â€™" is "’", "Ã©" is "é"
const CP1252 = { '€': 0x80, '‚': 0x82, 'ƒ': 0x83, '„': 0x84, '…': 0x85, '†': 0x86, '‡': 0x87, 'ˆ': 0x88, '‰': 0x89, 'Š': 0x8a, '‹': 0x8b, 'Œ': 0x8c, 'Ž': 0x8e,
  '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '˜': 0x98, '™': 0x99, 'š': 0x9a, '›': 0x9b, 'œ': 0x9c, 'ž': 0x9e, 'Ÿ': 0x9f };
const BYTE_CHAR = Object.fromEntries(Object.entries(CP1252).map(([ch, b]) => [b, ch])); // 0x95 -> "•"
const TAIL = '[\u0080-\u00bf€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]';
const MOJI = new RegExp(`[\u00c2-\u00f4]${TAIL}`), MOJI_RUN = new RegExp(`[\u00c2-\u00f4]${TAIL}{1,3}`, 'g');
export function unmangle(s) {
  if (!MOJI.test(s)) return s;
  // fix each run of suspect characters on its own, so text that's already right around it isn't touched
  return s.replace(MOJI_RUN, (run) => {
    const bytes = [...run].map((ch) => CP1252[ch] ?? ch.charCodeAt(0));
    if (bytes.some((b) => b > 255)) return run;
    const out = Buffer.from(bytes).toString('utf8');
    return out.includes('\uFFFD') ? run : out;
  });
}
const str = (v) => (v instanceof Date ? (isNaN(v) ? '' : `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`) : unmangle(String(v ?? '').trim()));
/** A Price cell: a number above 0 is the price, "Free" or 0 makes the course free, "Price on request" (or anything else) clears the price. Blank: no price set. */
const priceCell = (v) => {
  const s = str(v).trim();
  if (!s) return { price: '', pricing: '' };
  if (/^free$/i.test(s)) return { price: '', pricing: 'free' };
  const n = parseFloat(s.replace(/[^0-9.,-]/g, '').replace(/,(?=\d{3}\b)/g, '').replace(',', '.'));
  return isNaN(n) || n < 0 ? { price: '', pricing: '' } : n === 0 ? { price: '', pricing: 'free' } : { price: Math.round(n * 100) / 100, pricing: '' };
};
/** How a course's price reads, to compare a sheet with what's saved. */
export const priceLabel = (c) => (c?.pricing === 'free' ? 'Free' : +c?.price > 0 ? String(+c.price) : 'Price on request');
const num = (v) => { const s = str(v); if (s === '') return ''; const n = parseFloat(s.replace(',', '.')); return isNaN(n) ? '' : n; };
// dates as Excel writes them in different countries: 2026-08-30, 30-08-2026, 30/08/2026, 30.08.2026, 8/30/2026, 30-08-26.
// "05-08-2026" could be either way round: day first is the default (how Excel shows dates here); `monthFirst` reads it the other way
const DMY = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/;
const isoParts = (y, m, d) => { y = y.length === 2 ? '20' + y : y; return +m >= 1 && +m <= 12 && +d >= 1 && +d <= 31 ? `${y}-${pad(+m)}-${pad(+d)}` : ''; };
const iso = (v, monthFirst = false) => {
  const s = str(v);
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  if (!s) return '';
  const m = s.match(DMY);
  if (m) {
    const [, a, b, y] = m, dayFirst = +a > 12 ? true : +b > 12 ? false : !monthFirst;
    return (dayFirst ? isoParts(y, b, a) : isoParts(y, a, b)) || s;
  }
  const d = new Date(s);
  return isNaN(d) ? s : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const DATE_FIELDS = new Set(['planned', 'release', 'retire', 'ibmRetire', 'created']);
const titleCase = (s) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
// older inventory sheets say "nFolks" where the options now say Hazdemy
const rebrand = (v) => (/^\s*nfolks\s*$/i.test(v) ? 'Hazdemy' : v);
// a cell holding several addresses ("a@x.com, b@y.org") gives the first one
const firstEmail = (v) => (v.split(/[\s,;]+/).find((x) => x.includes('@')) || v).replace(/^mailto:/i, ''); // links copied from Outlook start with mailto:
// "Travel preference" answered Yes / No in some sheets
const travelOpt = (v) => (/^(y|yes|willing)$/i.test(v) ? 'Can Travel' : /^(n|no)$/i.test(v) ? 'Virtual Only' : pickOpt(v, TRAVEL));
function pickOpt(v, opts) {
  if (!v) return '';
  const f = opts.find((o) => o.toLowerCase() === v.toLowerCase());
  if (f) return f;
  if (/^foundation$/i.test(v)) return 'Foundational';
  if (/instructor.?owned/i.test(v)) return 'Instructor owned';
  if (/^n\/?a$/i.test(v)) return 'N/A';
  return v;
}
// "Courses IP Owned" cells: "HAZ-DA-0073 Testing Testing; IBM-101 · Intro" -> [{ code, title }]. Entries are split on ";" or new
// lines (titles can hold commas), or on commas when there's neither. An entry starts with its code when the first word looks
// like one (has a digit, or is capitals with a dash); otherwise the whole entry is a title.
const CODE_WORD = /^(?=[\w.-]*\d|[A-Z]{2,}[-_])[A-Za-z0-9][\w.-]*$/;
export function parseOwned(v) {
  if (Array.isArray(v)) return cleanOwned(v);
  const s = String(v ?? '').trim();
  if (!s) return [];
  const parts = (/[;\n]/.test(s) ? s.split(/[;\n]/) : s.split(',')).map((x) => x.trim()).filter(Boolean);
  return cleanOwned(parts.map((p) => {
    const m = p.match(/^(\S+)(?:\s*[·:|–—-]\s*|\s+)(.+)$/);
    if (m && CODE_WORD.test(m[1])) return { code: m[1], title: m[2].trim() };
    return CODE_WORD.test(p) ? { code: p } : { title: p };
  }));
}
// comparing a saved value with a sheet cell: lists ignore order and case, rich text is compared as plain text
const LIST_FIELDS = new Set(['instructors', 'platforms', 'canTeach', 'qualified', 'skills', 'languages']);
const plain = (v) => String(v ?? '').replace(/<br\s*\/?>|<\/(p|li|div|h\d)>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/[•▪◦·]/g, ' ').replace(/\s+/g, ' ').trim();
export function comparable(k, v) {
  if (k === 'ipOwned') return parseOwned(v).map((o) => String(o.code || o.title || '').toLowerCase()).sort().join('|');
  if (LIST_FIELDS.has(k) || Array.isArray(v)) return (Array.isArray(v) ? v : String(v ?? '').split(/[,;\n]/)).map((x) => String(x).trim().toLowerCase()).filter(Boolean).sort().join('|');
  // text: spacing and line breaks don't count (an export turns lists into lines, and older exports ran them together)
  const t = plain(unmangle(String(v ?? '')));
  return t !== '' && !isNaN(Number(t)) ? String(Number(t)) : t.replace(/\s+/g, '');
}
const shown = (k, v) => (k === 'ipOwned' && Array.isArray(v) ? v.map((o) => [o.code, o.title].filter(Boolean).join(' ')).join('; ') : Array.isArray(v) ? v.join(', ') : plain(v)).slice(0, 20000); // whole: the page shows only the changed words

function headerAt(rows, map, need) {
  for (let i = 0; i < Math.min(20, rows.length); i++) {
    const k = (rows[i] || []).map(map);
    if (need.every((n) => k.includes(n))) return i;
  }
  return -1;
}

export function readWorkbook(buffer, filename) {
  const isCsv = /\.csv$/i.test(filename || '');
  // a CSV is read as UTF-8 (with or without a byte-order mark); one Excel saved as "CSV" in Windows-1252 falls back to that
  let wb;
  if (isCsv) {
    let text = new TextDecoder('utf-8').decode(buffer);
    // not UTF-8: Windows-1252 (Node decodes that label as Latin-1, so bytes 0x80-0x9F are mapped here: 0x95 is "•")
    if (text.includes('\uFFFD')) text = [...buffer].map((b) => BYTE_CHAR[b] || String.fromCharCode(b)).join('');
    wb = XLSX.read(text.replace(/^\uFEFF/, ''), { type: 'string', raw: true }); // cells stay as typed: the import reads dates and numbers itself
  } else wb = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  return wb.SheetNames.map((n) => ({ name: n, rows: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }) }));
}

/** Build an import preview. Nothing is saved here. */
export function analyse(kind, sheets, db, { replace = false, sheet = null, filename = '', addFields = [], fixes = {}, force = [], prefer = [] } = {}) {
  const forced = new Set((Array.isArray(force) ? force : []).map(Number)); // rows to import even though a required cell is empty
  const isC = kind === 'courses';
  // fields added earlier (and the new columns ticked on the import page) are read into `extra`
  const custom = [...customFieldsOf(db, kind)];
  for (const label of addFields) if (String(label).trim() && !custom.some((f) => f.key === customKey(label))) custom.push({ key: customKey(label), label: String(label).trim(), isNew: true });
  const byLabel = new Map(custom.map((f) => [norm(f.label), f.key]));
  const base = isC ? mapCourse : mapInstr;
  const map = (h) => base(h) || (byLabel.has(norm(h)) ? 'cf:' + byLabel.get(norm(h)) : null);
  const need = isC ? ['code', 'name'] : ['name', 'email'];
  const lessonSheets = isC ? sheets.map((s, i) => ({ i, name: s.name, h: headerAt(s.rows, mapLesson, ['code', 'title']) }))
    .filter((s) => s.h >= 0 && (/lesson|class|module/i.test(s.name) || headerAt([sheets[s.i].rows[s.h]], mapCourse, ['name']) < 0)) : [];
  const mains = sheets.map((s, i) => ({ i, name: s.name, h: headerAt(s.rows, map, need), rows: s.rows.length }))
    .filter((s) => s.h >= 0 && !lessonSheets.some((l) => l.i === s.i)).sort((a, b) => b.rows - a.rows);
  if (!mains.length) {
    return { error: `No sheet has a header row with ${isC ? '“Course Code” and “Course Name”' : '“Name” and “Email”'} columns. Rename the headers, or start from the sample spreadsheet.` };
  }
  const main = (sheet && mains.find((m) => m.name === sheet)) || mains[0];
  const rows = sheets[main.i].rows.slice(main.h);
  const hdr = rows[0].map(map);
  const ignored = rows[0].filter((h, i) => String(h).trim() && !hdr[i]).length;
  // columns Hazdemy doesn't know yet, with a few of their values, so the page can offer to add them as fields
  const unknown = rows[0].map((h, i) => ({ header: String(h ?? '').trim(), i })).filter((c) => c.header && !hdr[c.i])
    .map((c) => ({ header: c.header, samples: [...new Set(rows.slice(1).map((r) => str(r[c.i])).filter(Boolean))].slice(0, 3), filled: rows.slice(1).filter((r) => str(r[c.i])).length }));
  const cfKeys = hdr.filter((k) => k && k.startsWith('cf:')).map((k) => k.slice(3));
  const withExtra = (o, raw) => { if (cfKeys.length) o.extra = Object.fromEntries(cfKeys.map((k) => [k, str(raw['cf:' + k])]).filter(([, v]) => v)); return o; };
  const existing = new Map(replace ? [] : isC ? db.courses.map((c) => [String(c.code).toLowerCase(), c]) : db.instructors.filter((x) => x.email).map((x) => [String(x.email).toLowerCase(), x]));
  const inFile = new Map(); // key -> the spreadsheet row it first appeared on
  // the sheet's own heading for a field, so a message can say "Email ID is empty"
  const heading = (k, fallback) => String(rows[0][hdr.indexOf(k)] ?? '').trim() || fallback;
  /** A skipped row: `kind` is missing | exists | duplicate | invalid; `why` is the message shown; `field` the column at fault. */
  const skip = (kind, why, field, extra = {}) => ({ kind, why, field, ...extra });
  const snap = (rec) => Object.fromEntries([...new Set(hdr.filter((k) => k && k[0] !== '_'))].map((k) => [k, k.startsWith('cf:') ? str(rec.extra?.[k.slice(3)]) : Array.isArray(rec[k]) ? rec[k].join(', ') : str(rec[k])]));
  const good = [], bad = [], goodRows = []; // goodRows: the spreadsheet row of each good record (for the preview)
  const fixedRows = {}; // row -> fields filled in on the import page
  const incompleteRows = {}; // row -> required fields imported empty (or as a placeholder) because the row was ticked anyway
  let blank = 0, noStatus = 0;
  const changed = []; // rows already in Hazdemy whose cells differ: { row, id, rec, changes: { field: { from, to } } }

  // duplicates in the file: normally the first row wins; a row picked on the Compare window ("import this row instead") wins instead
  const preferred = new Set((Array.isArray(prefer) ? prefer : []).map(Number)), winner = new Map();
  if (preferred.size) rows.slice(1).forEach((r, idx) => {
    const row = main.h + idx + 2;
    if (!preferred.has(row)) return;
    const val = (k) => (typeof fixes[row]?.[k] === 'string' ? fixes[row][k] : r[hdr.indexOf(k)]);
    const key = isC ? str(val('code')).toLowerCase() : firstEmail(str(val('email'))).toLowerCase();
    if (key) winner.set(key, row);
  });
  const dupOf = (key, row) => (winner.has(key) ? (winner.get(key) !== row ? winner.get(key) : 0) : inFile.get(key) || 0);
  rows.slice(1).forEach((r, idx) => {
    const raw = {};
    hdr.forEach((k, i) => { if (k && (raw[k] == null || str(raw[k]) === '')) raw[k] = r[i]; });
    if (!Object.values(raw).some((v) => str(v) !== '')) { blank++; return; }
    const row = main.h + idx + 2;
    // values typed in on the import page for this row (a missing email, a corrected code…) win over the sheet
    const fixed = fixes[row] && typeof fixes[row] === 'object' ? Object.keys(fixes[row]).filter((k) => typeof fixes[row][k] === 'string') : [];
    for (const k of fixed) raw[k] = fixes[row][k].trim().slice(0, 2000);
    let o, why = '', incomplete = [];
    if (isC) {
      o = { code: str(raw.code), name: str(raw.name) };
      if (!o.code && !o.name) { blank++; return; }
      const key = o.code.toLowerCase();
      const ex = existing.get(key);
      if (!o.code) why = skip('missing', `${heading('code', 'Course Code')} is empty`, 'code');
      else if (!o.name) why = skip('missing', `${heading('name', 'Course Name')} is empty`, 'name');
      if (why?.kind === 'missing' && forced.has(row)) {
        incomplete = [why.field];
        if (!o.code) { let c = `NO-CODE-${row}`; while (existing.has(c.toLowerCase()) || inFile.has(c.toLowerCase())) c += '-2'; o.code = c; }
        if (!o.name) o.name = o.code;
        why = '';
      }
      else if (dupOf(key, row)) why = skip('duplicate', `Same course code as row ${dupOf(key, row)} in this file`, 'code', { dupOf: dupOf(key, row) });
      else if (ex) why = skip('exists', `Matches ${ex.code} · ${ex.name}`, 'code', { existingId: ex.id, existingName: ex.name, existing: snap(ex) });
      if (!why || why.kind === 'exists') {
        const st = str(raw.status);
        if (!st) noStatus++;
        o = blankCourse({
          ...o, ibmCode: str(raw.ibmCode), pmt: str(raw.pmt), vendor: str(raw.vendor), platform: str(raw.platform), portfolio: str(raw.portfolio), product: str(raw.product),
          status: st ? currentStatus(STATUSES.find((x) => x.toLowerCase() === st.toLowerCase()) || Object.keys(OLD).find((x) => x.toLowerCase() === st.toLowerCase()) || titleCase(st)) : 'Pipeline', instructors: splitList(str(raw.instructors)), delivery: str(raw.delivery) || 'ILT',
          duration: num(raw.duration), hours: num(raw.hours), outlineStatus: pickOpt(str(raw.outlineStatus), OUTLINE), outline: str(raw.outline), description: str(raw.description),
          skill: pickOpt(str(raw.skill), SKILLS), maxStudents: num(raw.maxStudents), prereqs: str(raw.prereqs), objectives: str(raw.objectives), topics: str(raw.topics), persona: str(raw.persona), labConfig: str(raw.labConfig), deliveryNotes: str(raw.deliveryNotes),
          labLocation: pickOpt(rebrand(str(raw.labLocation)), LABLOC), ipOwner: pickOpt(rebrand(str(raw.ipOwner)), IPOWN), author: str(raw.author), planned: iso(raw.planned), release: iso(raw.release), retire: iso(raw.retire),
          ibmRetire: iso(raw.ibmRetire), dailyRate: str(raw.dailyRate), materialsCost: str(raw.materialsCost), labCost: str(raw.labCost), ...priceCell(raw.price), learningPath: str(raw.learningPath), badge: str(raw.badge),
          certification: str(raw.certification), recordSource: str(raw.recordSource) || filename, notes: str(raw.notes), created: iso(raw.created) || today()
        });
      }
    } else {
      o = { name: str(raw.name), email: firstEmail(str(raw.email)) };
      let sameName = null;
      const key = o.email.toLowerCase();
      const ex = existing.get(key), raw2 = str(raw.email);
      if (!o.name) why = skip('missing', `${heading('name', 'Name')} is empty`, 'name');
      // no email: an instructor already in Hazdemy without one, with the same name, is that person (Hazdemy's own export has such rows)
      else if (!o.email && !replace && (sameName = db.instructors.find((x) => !x.email && String(x.name).trim().toLowerCase() === o.name.toLowerCase())))
        why = skip('exists', `Matches ${sameName.name} (no email in Hazdemy)`, 'name', { existingId: sameName.id, existingName: sameName.name, existing: snap(sameName) });
      else if (!o.email) why = skip('missing', `${heading('email', 'Email')} is empty`, 'email');
      else if (!EMAIL.test(o.email)) why = skip('invalid', `${heading('email', 'Email')} isn’t a valid address: “${raw2.slice(0, 60)}”`, 'email');
      else if (dupOf(key, row)) why = skip('duplicate', `Same email as row ${dupOf(key, row)} in this file`, 'email', { dupOf: dupOf(key, row) });
      else if (ex) why = skip('exists', `Matches ${ex.name} (${ex.email})`, 'email', { existingId: ex.id, existingName: ex.name, existing: snap(ex) });
      // same name as someone in Hazdemy but another (or no saved) email: shown as an update, so the email changes only if ticked
      else if (!replace && (sameName = db.instructors.find((x) => String(x.name).trim().toLowerCase() === o.name.toLowerCase())))
        why = skip('exists', `Same name as ${sameName.name} in Hazdemy, ${sameName.email ? `whose email is ${sameName.email}` : 'who has no email yet'}`, 'email', { existingId: sameName.id, existingName: sameName.name, existing: snap(sameName), byName: true });
      if (why?.kind === 'missing' && forced.has(row)) {
        incomplete = [!o.name && 'name', !o.email && 'email'].filter(Boolean);
        if (!o.name) o.name = `Unnamed instructor (row ${row})`;
        why = '';
      }
      if (!why || why.kind === 'exists') {
        const n = num(raw.rating);
        o = { ...o, phone: str(raw.phone), location: str(raw.location), travel: travelOpt(str(raw.travel)), vendor: str(raw.vendor), platforms: splitList(str(raw.platforms)), portfolio: str(raw.portfolio), product: str(raw.product),
          skills: str(raw.skills), canTeach: str(raw.canTeach), qualified: str(raw.qualified), ipOwned: parseOwned(str(raw.ipOwned)), languages: str(raw.languages), rating: n === '' ? '' : Math.min(5, Math.max(0, n)), comments: str(raw.comments) };
      }
    }
    // a row already in Hazdemy: which of its columns differ from what's saved (blank cells never clear a value)
    if (why?.kind === 'exists') {
      const ex = (isC ? db.courses : db.instructors).find((x) => x.id === why.existingId), rec = withExtra(o, raw), diff = {};
      const fixedKeys = new Set(isC ? ['code', 'author'] : why.byName ? ['name'] : ['email', 'name']); // matched by name: the email can change // the match key; authors (and instructor names, which link courses) change elsewhere
      for (const k of new Set(hdr)) {
        if (!k || k[0] === '_' || fixedKeys.has(k) || str(raw[k]) === '') continue;
        const cf = k.startsWith('cf:'), was = cf ? ex?.extra?.[k.slice(3)] : ex?.[k], now = cf ? rec.extra?.[k.slice(3)] : rec[k];
        if (k === 'price') { if (priceLabel(ex) !== priceLabel(rec)) diff.price = { from: priceLabel(ex), to: priceLabel(rec) }; continue; }
        // an ambiguous date ("05-08-2026") is unchanged if either reading is the saved date
        if (DATE_FIELDS.has(k) && iso(raw[k], true) === comparable(k, was)) continue;
        if (comparable(k, was) !== comparable(k, now)) diff[k] = { from: shown(k, was), to: shown(k, now) };
      }
      why.changes = diff;
      if (Object.keys(diff).length) { why.why = `Already in Hazdemy · ${Object.keys(diff).length} column${Object.keys(diff).length === 1 ? '' : 's'} changed`; changed.push({ row, id: why.existingId, rec, changes: diff }); }
    }
    // a skipped row keeps everything it had, so the preview can show the whole row
    if (why) { bad.push({ row, ...Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, str(v)])), code: o.code, name: o.name, email: o.email, ...why }); return; }
    if ((isC || o.email) && !inFile.has(isC ? o.code.toLowerCase() : o.email.toLowerCase())) inFile.set(isC ? o.code.toLowerCase() : o.email.toLowerCase(), row);
    good.push(withExtra(o, raw)); goodRows.push(row); if (fixed.length) fixedRows[row] = fixed; if (incomplete.length) incompleteRows[row] = incomplete;
  });

  let lessons = null;
  if (isC && lessonSheets[0]) {
    const ls = sheets[lessonSheets[0].i].rows.slice(lessonSheets[0].h);
    const lh = ls[0].map(mapLesson);
    const known = new Set(good.map((c) => c.code.toLowerCase()).concat(replace ? [] : db.courses.map((c) => String(c.code).toLowerCase())));
    const by = {}; let orphan = 0, count = 0;
    ls.slice(1).forEach((r) => {
      const raw = {};
      lh.forEach((k, i) => { if (k && raw[k] == null) raw[k] = r[i]; });
      const code = str(raw.code), title = str(raw.title);
      if (!title) return;
      if (!known.has(code.toLowerCase())) { orphan++; return; }
      (by[code.toLowerCase()] ||= []).push({ order: num(raw.order), title, mins: num(raw.mins), video: str(raw.video), attachment: str(raw.attachment), article: str(raw.article) });
      count++;
    });
    Object.values(by).forEach((a) => a.sort((x, y) => (x.order === '' ? 1e9 : x.order) - (y.order === '' ? 1e9 : y.order)));
    lessons = { sheet: lessonSheets[0].name, by, count, courses: Object.keys(by).length, orphan };
  }

  return {
    sheets: mains.map((m) => ({ name: m.name, rows: Math.max(0, m.rows - m.h - 1) })), sheet: main.name,
    columns: [...new Set(hdr.filter((k) => k && k[0] !== '_'))], // the fields this sheet has, in its column order (added fields as cf:key)
    customFields: custom.filter((f) => cfKeys.includes(f.key)).map(({ key, label, isNew }) => ({ key: 'cf:' + key, label, isNew: !!isNew })), unknown,
    good, goodRows, fixedRows, incompleteRows, bad, blank, noStatus, ignored, replace, lessons, changed, existingCount: isC ? db.courses.length : db.instructors.length
  };
}

/** Sample workbooks offered from the import dialog. */
export function sampleWorkbook(kind) {
  const wb = XLSX.utils.book_new();
  if (kind === 'courses') {
    const C = [['Vendor', 'Platform', 'Portfolio', 'Product', 'Course Code', 'IBM Course Codes', 'Status', 'Course Name', 'Course Outline Status', 'Modality', 'Duration (days)', 'Number of Hours', 'on IBM PMT', 'Lab Location (ITZ , Hazdemy, Instructor owned, N/A)', 'IBM retirement date', 'IP Owner (Hazdemy, SubK)', 'Course Author Email', 'Planned Completion Date', 'Release Date', 'Retire Date', 'Course Description', 'Link to Course Outline', 'Skill Level', 'Max students', 'Pre Reqs', 'Persona', 'Lab Configuration', 'Delivery Instruction Notes', 'Instructor Daily rate', 'Materials Cost', 'Lab Cost', 'Learning Path', 'Badge', 'Certification', 'Notes', 'Record Source', 'Instructor'],
      ['IBM', 'Automation', 'Integration', 'webMethods Integration', 'HAZ-XX-101', 'V0100XXG', 'Available', 'Example: webMethods Integration Developer', 'Validated', 'ILT', 3, 24, 'Yes', 'ITZ', '', 'Hazdemy', 'author@example.com', '2026-12-15', '', '', 'Three-day hands-on course for integration developers.', 'https://example.com/outline.pdf', 'Intermediate', 12, '1–2 years of development experience', 'Developers', 'ITZ reservation', 'Bring a laptop', '', '', '', 'Integration Developer', '', '', '', 'Sample', 'Example Instructor']];
    const L = [['Course Code', 'Order', 'Lesson Title', 'Timeline (mins)', 'Video Link', 'Attachment', 'Article'],
      ['HAZ-XX-101', 1, 'Introduction and architecture', 45, 'https://example.com/video1', '', 'Overview of the platform and its components.'],
      ['HAZ-XX-101', 2, 'Building your first integration', 90, '', 'https://example.com/lab1.pdf', 'Guided lab.']];
    C[0].push('Price'); C[1].push(499); // a number, Free, or blank for price on request
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(C), 'Courses');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(L), 'Lessons');
  } else {
    const I = [['Name', 'Email', 'Telephone', 'Location', 'Platform', 'Portfolio', 'Product', 'Skills / products', 'Courses can teach', 'Vendor', 'Travel preference', 'Delivery languages', 'Comments'],
      ['Example Instructor', 'example.instructor@example.com', '+91 98765 43210', 'India', 'Data & AI, Security', 'Data Integration', 'DataStage', 'DataStage, Guardium', 'HAZ-XX-101', 'IBM', 'Can Travel', 'English, Hindi', '']];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(I), 'Instructors');
  }
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}
