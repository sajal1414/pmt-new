import { useEffect, useState } from 'react';
import { PageHead, Field } from '../../components/ui.jsx';
import BrandKit from '../../components/BrandKit.jsx';
import BrandLibrary from '../../components/BrandLibrary.jsx';
import { api } from '../../api.js';
import { useData } from '../../lib/store.jsx';
import { useAuth } from '../../lib/auth.jsx';

/** Admin: brand files (meeting backgrounds, visiting cards, logos, templates) and the maker, for any instructor. */
export default function Brand() {
  const { instructors } = useData();
  const { user } = useAuth();
  const [assets, setAssets] = useState(null);
  const [error, setError] = useState('');
  const [who, setWho] = useState(''); // an instructor's id, or '' for the signed-in admin
  const load = () => api.get('/api/brand').then(setAssets, (e) => setError(e.message));
  useEffect(() => { load(); }, []);
  // the admin's own card uses their instructor record (same email) for phone and location, when there is one
  const self = instructors.find((i) => i.email && user?.email && i.email.toLowerCase() === user.email.toLowerCase());
  const inst = instructors.find((i) => i.id === who);
  const person = inst ? { name: inst.name, email: inst.email, phone: inst.phone, location: inst.location } : { name: user?.name || '', email: user?.email || '', phone: self?.phone || '', location: self?.location || '' };
  return (
    <>
      <PageHead eyebrow="Administration" title="Brand Assets" />
      <p className="note" style={{ margin: 0 }}>Meeting backgrounds, visiting cards, logos and templates. Instructors see the same files and make their own background and card in their portal (Brand Assets).</p>
      <section className="card bk-who">
        <Field id="bk-who" label="Make a background and card for" type="select" hideEmpty value={who} onChange={setWho}
          options={[{ value: '', label: `Me (${user?.name || user?.email || 'admin'})` }, ...[...instructors].sort((a, b) => a.name.localeCompare(b.name)).map((i) => ({ value: i.id, label: i.name }))]} />
      </section>
      <BrandKit person={person} backgrounds={(assets || []).filter((a) => a.category === 'background' && /\.(png|jpe?g|webp)$/i.test(a.filename))} />
      {error && <p className="err">{error}</p>}
      <BrandLibrary admin assets={assets || []} onChanged={load} />
    </>
  );
}
