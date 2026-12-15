// Shared vocabularies, taken from the live Hazdemy app.
// course statuses (in this order on the course form); Retired courses are kept but hidden from learners
export const STATUSES = ['Available', 'In Development', 'Pending', 'Not Yet Developed', 'Backlog', 'Pipeline', 'Retired'];
// statuses that were in the list before 2026-12: what each became (courses are moved on start-up; imports map them too)
export const OLD_STATUSES = { Draft: 'Not Yet Developed', 'For Review': 'Pending', 'In Progress': 'In Development', 'Updated Version': 'In Development',
  Custom: 'In Development', Lockheed: 'In Development', Published: 'Available' };
/** A status as it's kept now: an old name becomes its replacement. */
export const currentStatus = (s) => OLD_STATUSES[s] || s;
export const OUTLINE = ['Missing', 'Not Yet Scoped', 'Draft', 'Partially Complete', 'Validated'];
export const SKILLS = ['Foundational', 'Intermediate', 'Advanced'];
export const LABLOC = ['ITZ', 'Hazdemy', 'Instructor owned', 'N/A'];
export const IPOWN = ['Hazdemy', 'SubK'];
export const TRAVEL = ['Can Travel', 'Virtual Only', 'In Person Only', 'Both'];
export const ROLES = ['Admin', 'Instructor', 'Manager', 'Learner'];

export const COURSE_FIELDS = ['code', 'ibmCode', 'pmt', 'name', 'status', 'vendor', 'platform', 'portfolio', 'product', 'instructors', 'delivery', 'duration', 'hours', 'outlineStatus', 'outline', 'description', 'objectives', 'topics', 'skill', 'maxStudents', 'prereqs', 'persona', 'labConfig', 'deliveryNotes', 'labLocation', 'ipOwner', 'author', 'planned', 'release', 'retire', 'ibmRetire', 'dailyRate', 'materialsCost', 'labCost', 'price', 'pricing', 'meetingLink', 'learningPath', 'badge', 'certification', 'recordSource', 'notes', 'lessons', 'schedules', 'customFor', 'baseCourse', 'extra', 'created'];
export const INSTRUCTOR_FIELDS = ['name', 'email', 'phone', 'location', 'travel', 'vendor', 'platforms', 'portfolio', 'product', 'skills', 'canTeach', 'qualified', 'ipOwned', 'languages', 'rating', 'comments', 'extra'];

export const today = () => new Date().toISOString().slice(0, 10);
export const uniq = (a) => [...new Set(a.filter((x) => x != null && x !== ''))];
export const splitList = (s) => uniq(String(s ?? '').split(/[,;|\n]/).map((x) => x.trim()));
export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Phone numbers: digits with optional +, spaces, dashes, dots or brackets; 7 to 15 digits. */
export const phoneOk = (v) => !v || (/^\+?[\d\s().-]+$/.test(v) && (v.match(/\d/g) || []).length >= 7 && (v.match(/\d/g) || []).length <= 15);
export const PHONE_MSG = 'Enter a phone number like +91 98765 43210.';

export function blankCourse(o = {}) {
  const c = {};
  for (const k of COURSE_FIELDS) c[k] = k === 'instructors' || k === 'lessons' || k === 'schedules' ? [] : '';
  c.status = 'Available';
  c.delivery = 'ILT';
  c.created = today();
  return Object.assign(c, o);
}

/**
 * Fields an admin added, for example from a new spreadsheet column: { key: 'cf_lab_vendor', label: 'Lab Vendor' }.
 * Their values live in each record's `extra` object under the key.
 */
export const customKey = (label) => 'cf_' + String(label).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40);
export const customFieldsOf = (d, kind) => ((d.customFields ||= { courses: [], instructors: [] })[kind] ||= []);
/** Keeps only known extra fields, as trimmed text. */
export const cleanExtra = (extra, fields) => Object.fromEntries(fields.map((f) => [f.key, String(extra?.[f.key] ?? '').trim().slice(0, 5000)]).filter(([, v]) => v));

/** Names that are probably the same person: the same letters ("ArturoSantos"), a typo or two swapped letters
 *  ("Mansih Ladha"), or one name inside the other ("Dan Ani Manish Ladha"). */
const nameKey = (n) => String(n || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]/g, '');
function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
export const namesLookAlike = (x, y) => {
  const a = nameKey(x), b = nameKey(y), short = Math.min(a.length, b.length);
  if (!a || !b || String(x).trim().toLowerCase() === String(y).trim().toLowerCase()) return false;
  return a === b || (short >= 6 && editDistance(a, b) <= 2) || (short >= 8 && (a.includes(b) || b.includes(a)));
};

/**
 * An instructor's "IP Owned" list: the courses they developed and own the IP for, entered by them or an admin.
 * Stored as [{ code, title }] (a course may not be in Hazdemy at all). Accepts that, plain codes, or "A, B" text.
 */
export function cleanOwned(v) {
  const list = Array.isArray(v) ? v : splitList(String(v || '')).map((code) => ({ code }));
  const seen = new Set(), out = [];
  for (const e of list) {
    const o = typeof e === 'string' ? { code: e } : e || {};
    const code = String(o.code || '').trim().slice(0, 60), title = String(o.title || '').trim().slice(0, 200);
    const key = (code || title).toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key); out.push({ code, title });
  }
  return out.slice(0, 300);
}

/** How a course is sold: 'free' (enrol without paying), 'paid' (a price above 0, paid through Stripe) or 'request' (no price yet: learners ask for details). */
export const priceKind = (c) => (c?.pricing === 'free' ? 'free' : +c?.price > 0 ? 'paid' : 'request');

/* Course categories, as in course codes: HAZ-<category>-<number>, four digits, one series per category
   (HAZ-DA-0001, HAZ-SU-0001, …). A course's platform decides its category; any platform not listed here is Other (OT).
   The learner dashboard's shelf shows these categories too. */
export const CODE_CATEGORIES = [
  ['DA', 'Data & AI', ['data & ai', 'data and ai', 'data', 'ai', 'data ai']],
  ['SU', 'Sustainability', ['sustainability']],
  ['SC', 'Security', ['security']],
  ['AT', 'Automation', ['automation']],
  ['IT', 'IT Infrastructure', ['it infrastructure', 'infrastructure', 'it']]
];
export const codeCategory = (platform) => {
  const p = String(platform || '').trim().toLowerCase();
  return CODE_CATEGORIES.find(([, , names]) => names.includes(p))?.[0] || 'OT';
};
/** The category's name: Data & AI, Sustainability, …, or Other. */
export const categoryName = (platform) => CODE_CATEGORIES.find(([k]) => k === codeCategory(platform))?.[1] || 'Other';
export const CATEGORY_ORDER = [...CODE_CATEGORIES.map(([, n]) => n), 'Other'];
