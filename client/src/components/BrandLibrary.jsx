import { useState } from 'react';
import Icon from './Icon.jsx';
import { Confirm, Field } from './ui.jsx';
import { api } from '../api.js';
import { useToast } from '../lib/store.jsx';

export const BRAND_CATEGORIES = [
  ['background', 'Meeting backgrounds', 'globe', 'Backgrounds for Teams, Zoom or Webex. Images here also appear in the background maker.'],
  ['card', 'Visiting cards', 'badge', 'Visiting card designs and print-ready files.'],
  ['logo', 'Logos', 'target', 'Hazdemy and partner logos in every format.'],
  ['other', 'Templates & other', 'folder', 'Slide templates, email signatures, brand guidelines and more.']
];
const IMG = /\.(png|jpe?g|webp|gif)$/i;
const size = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const ext = (f) => (String(f).split('.').pop() || 'file').toUpperCase().slice(0, 4);

/** The brand files, grouped by category. Admins also upload, rename and delete (`admin`). */
export default function BrandLibrary({ assets, admin = false, onChanged }) {
  const toast = useToast();
  const [form, setForm] = useState({ category: 'background', title: '', description: '' });
  const [file, setFile] = useState(null);
  const [err, setErr] = useState({});
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState(null);
  const [inputKey, setInputKey] = useState(0);
  const upload = async (e) => {
    e.preventDefault(); setBusy(true); setErr({});
    try {
      const fd = new FormData();
      fd.append('category', form.category); fd.append('title', form.title); fd.append('description', form.description);
      if (file) fd.append('file', file);
      const a = await api.post('/api/admin/brand', fd);
      toast(`Added “${a.title}”`); setForm((s) => ({ ...s, title: '', description: '' })); setFile(null); setInputKey((k) => k + 1); onChanged?.();
    } catch (x) { setErr(x.fields || {}); if (!x.fields || !Object.keys(x.fields).length) toast(x.message); } finally { setBusy(false); }
  };
  return (
    <>
      {admin && (
        <form className="card bl-up" onSubmit={upload} noValidate>
          <h2><Icon name="plus" small />Add a brand file</h2>
          <div className="form">
            <Field id="bl-cat" label="Category" type="select" hideEmpty value={form.category} onChange={(v) => setForm((s) => ({ ...s, category: v }))}
              options={BRAND_CATEGORIES.map(([value, label]) => ({ value, label }))} error={err.category} />
            <Field id="bl-title" label="Title" value={form.title} onChange={(v) => setForm((s) => ({ ...s, title: v }))} placeholder="e.g. Hazdemy background, dark" />
            <Field id="bl-desc" className="full" label="Note (optional)" value={form.description} onChange={(v) => setForm((s) => ({ ...s, description: v }))} placeholder="e.g. For client-facing sessions" />
            <div className="fg full"><label htmlFor="bl-file">File</label>
              <input key={inputKey} id="bl-file" type="file" accept=".png,.jpg,.jpeg,.webp,.gif,.svg,.pdf,.ppt,.pptx,.potx,.doc,.docx,.xls,.xlsx,.zip,.ai,.eps,.psd" onChange={(e) => setFile(e.target.files[0] || null)} />
              <span className="note">Images (PNG, JPG, WebP), PDF, Office, ZIP or design files, up to 25 MB. Meeting backgrounds work best at 1920 × 1080.</span>
              {err.file && <span className="err">{err.file}</span>}</div>
          </div>
          <div><button className="btn primary" disabled={busy}><Icon name="upload" small />{busy ? 'Uploading…' : 'Upload'}</button></div>
        </form>
      )}
      {BRAND_CATEGORIES.map(([key, label, icon, blurb]) => {
        const list = (assets || []).filter((a) => a.category === key);
        if (!admin && !list.length) return null;
        return (
          <section key={key} className="card bl-sec">
            <h2><Icon name={icon} small />{label} <span className="note">({list.length})</span></h2>
            <p className="note" style={{ margin: 0 }}>{blurb}</p>
            {list.length ? (
              <ul className="bl-grid">{list.map((a) => (
                <li key={a.id} className="bl-item">
                  <a className="bl-thumb" href={a.url} target="_blank" rel="noopener" title="Open">
                    {IMG.test(a.filename) ? <img src={a.url} alt="" loading="lazy" /> : <span className="bl-ext">{ext(a.filename)}</span>}
                  </a>
                  <div className="bl-meta"><b title={a.title}>{a.title}</b><span className="note">{ext(a.filename)} · {size(a.size)}</span>{a.description && <span className="note bl-desc">{a.description}</span>}</div>
                  <div className="bl-act">
                    <a className="btn sm" href={`${a.url}?download=1`} download={a.filename}><Icon name="download" small />Download</a>
                    {admin && <button type="button" className="icon-btn" onClick={() => setDel(a)} aria-label={`Delete ${a.title}`} title="Delete"><Icon name="trash" small /></button>}
                  </div>
                </li>
              ))}</ul>
            ) : <p className="note" style={{ margin: 0 }}>Nothing here yet.</p>}
          </section>
        );
      })}
      {!admin && !(assets || []).length && <p className="note">No brand files have been shared yet.</p>}
      <Confirm open={!!del} title="Delete this file?" message={del ? `“${del.title}” is removed for everyone.` : ''} confirmLabel="Delete"
        onClose={() => setDel(null)} onConfirm={async () => { try { await api.del('/api/admin/brand/' + del.id); toast('Deleted'); setDel(null); onChanged?.(); } catch (x) { toast(x.message); } }} />
    </>
  );
}
