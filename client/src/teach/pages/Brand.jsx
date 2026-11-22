import { useEffect, useState } from 'react';
import BrandKit from '../../components/BrandKit.jsx';
import BrandLibrary from '../../components/BrandLibrary.jsx';
import { api } from '../../api.js';
import { useTeachData, Loading, ErrorNote } from '../lib.jsx';

/** Instructor: their own meeting background and visiting card (from their profile), and the shared brand files. */
export default function Brand() {
  const { data: me, loading, error, reload } = useTeachData('/api/teach/profile');
  const [assets, setAssets] = useState(null);
  useEffect(() => { api.get('/api/brand').then(setAssets, () => setAssets([])); }, []);
  if (error) return <ErrorNote error={error} retry={reload} />;
  if (!me) return loading && <Loading />;
  return (
    <>
      <section className="t-head">
        <div><h1>Brand Assets</h1><p>Your Hazdemy meeting background and visiting card, plus logos and templates to download.</p></div>
      </section>
      <BrandKit person={{ name: me.name, email: me.email, phone: me.phone, location: me.location }}
        backgrounds={(assets || []).filter((a) => a.category === 'background' && /\.(png|jpe?g|webp)$/i.test(a.filename))} />
      <BrandLibrary assets={assets || []} />
    </>
  );
}
