// Brand assets: meeting backgrounds, visiting-card templates, logos and other branded files.
// Admins upload and manage them; admins and instructors browse and download them (and the instructor portal makes a
// personal visiting card and meeting background from them in the browser). Files live next to the data, in data/brand.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import multer from 'multer';

export const BRAND_CATEGORIES = ['background', 'card', 'logo', 'other'];
const ALLOWED = /\.(png|jpe?g|webp|gif|svg|pdf|pptx?|potx|docx?|xlsx?|zip|ai|eps|psd)$/i;
const INLINE = /\.(png|jpe?g|webp|gif|pdf)$/i; // safe to show in the page; anything else is downloaded
const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml', pdf: 'application/pdf' };
const safeName = (n) => path.basename(String(n)).replace(/[^\w.\-() ]+/g, '_').slice(-120) || 'file';
const here = path.dirname(fileURLToPath(import.meta.url));
const LOGO_DIR = path.join(here, '..', 'assets', 'logos');

export function mountBrand(app, { wrap, HttpError, load, save, uid, log, dataDir }) {
  const DIR = path.join(dataDir, 'brand');
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });
  const list = (d) => (d.brandAssets ||= []);
  const out = (a) => ({ ...a, url: `/api/brand/${a.id}/file` });
  const admin = (req) => { if (req.user.role !== 'Admin') throw new HttpError(403, 'Only admins can manage brand assets.'); };
  const order = (a, b) => BRAND_CATEGORIES.indexOf(a.category) - BRAND_CATEGORIES.indexOf(b.category) || b.added.localeCompare(a.added);

  // everyone who works in Hazdemy (admins and instructors; learners never reach /api/brand)
  app.get('/api/brand', wrap(() => list(load()).slice().sort(order).map(out)));

  app.post('/api/admin/brand', upload.single('file'), wrap((req, res) => {
    admin(req);
    const d = load(), f = {};
    const category = BRAND_CATEGORIES.includes(req.body.category) ? req.body.category : '';
    const original = req.file ? Buffer.from(req.file.originalname, 'latin1').toString('utf8') : '';
    if (!req.file) f.file = 'Choose a file to upload.';
    else if (!ALLOWED.test(original)) f.file = 'Use an image (PNG, JPG, WebP, GIF, SVG), a PDF, or an Office, ZIP or design file.';
    if (!category) f.category = 'Choose a category.';
    if (Object.keys(f).length) throw new HttpError(422, 'Fix the highlighted fields.', f);
    const a = {
      id: uid('ba'), category, title: (String(req.body.title || '').trim() || original.replace(/\.[^.]+$/, '')).slice(0, 160),
      description: String(req.body.description || '').trim().slice(0, 500), filename: safeName(original), size: req.file.size,
      added: new Date().toISOString(), addedBy: req.user.name || req.user.email
    };
    fs.mkdirSync(path.join(DIR, a.id), { recursive: true });
    fs.writeFileSync(path.join(DIR, a.id, a.filename), req.file.buffer);
    list(d).push(a); log(`Brand asset “${a.title}” added`); save();
    res.status(201); return out(a);
  }));

  app.put('/api/admin/brand/:id', wrap((req) => {
    admin(req);
    const d = load(), a = list(d).find((x) => x.id === req.params.id);
    if (!a) throw new HttpError(404, 'Asset not found.');
    if ('title' in req.body) { const t = String(req.body.title || '').trim().slice(0, 160); if (!t) throw new HttpError(422, 'Fix the highlighted fields.', { title: 'Give it a title.' }); a.title = t; }
    if ('description' in req.body) a.description = String(req.body.description || '').trim().slice(0, 500);
    if ('category' in req.body && BRAND_CATEGORIES.includes(req.body.category)) a.category = req.body.category;
    save(); return out(a);
  }));

  app.delete('/api/admin/brand/:id', wrap((req, res) => {
    admin(req);
    const d = load(), i = list(d).findIndex((x) => x.id === req.params.id);
    if (i < 0) throw new HttpError(404, 'Asset not found.');
    const [a] = list(d).splice(i, 1);
    fs.rmSync(path.join(DIR, path.basename(a.id)), { recursive: true, force: true });
    log(`Brand asset “${a.title}” deleted`); save(); res.status(204).end();
  }));

  // the file itself: images and PDFs can be shown in the page (previews, the card and background makers), the rest download
  app.get('/api/brand/:id/file', (req, res, next) => {
    try {
      const a = list(load()).find((x) => x.id === req.params.id);
      const file = a && path.join(DIR, path.basename(a.id), safeName(a.filename));
      if (!file || !fs.existsSync(file)) throw new HttpError(404, 'File not found.');
      const ext = (a.filename.split('.').pop() || '').toLowerCase();
      const inline = INLINE.test(a.filename) && req.query.download !== '1';
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Type', TYPES[ext] && (inline || ext !== 'svg') ? TYPES[ext] : 'application/octet-stream');
      res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${a.filename.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(a.filename)}`);
      fs.createReadStream(file).pipe(res);
    } catch (e) { next(e); }
  });

  // meeting backgrounds for the live classroom: anyone signed in, learners too (they reach /api/meet but not /api/brand);
  // only the background images, nothing else from the brand library
  const isBackground = (a) => a && a.category === 'background' && /\.(png|jpe?g|webp)$/i.test(a.filename || '');
  app.get('/api/meet/backgrounds', wrap(() => list(load()).filter(isBackground).sort(order).map((a) => ({ id: a.id, title: a.title, url: `/api/meet/backgrounds/${a.id}` }))));
  app.get('/api/meet/backgrounds/:id', (req, res, next) => {
    try {
      const a = list(load()).find((x) => x.id === req.params.id);
      const file = isBackground(a) && path.join(DIR, path.basename(a.id), safeName(a.filename));
      if (!file || !fs.existsSync(file)) throw new HttpError(404, 'Background not found.');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Type', TYPES[(a.filename.split('.').pop() || '').toLowerCase()]);
      res.setHeader('Cache-Control', 'private, max-age=3600');
      fs.createReadStream(file).pipe(res);
    } catch (e) { next(e); }
  });

  // the built-in logos, for the visiting card and meeting background makers
  app.get('/api/brand/logo/:name', (req, res, next) => {
    const name = String(req.params.name || '').toLowerCase();
    if (!['hazdemy', 'nfolks'].includes(name)) return next(new HttpError(404, 'Logo not found.'));
    res.setHeader('Content-Type', 'image/png'); res.setHeader('Cache-Control', 'public, max-age=86400');
    fs.createReadStream(path.join(LOGO_DIR, `${name}.png`)).on('error', next).pipe(res);
  });
}
