import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import Icon from './Icon.jsx';
import { Dialog } from './ui.jsx';
import { api } from '../api.js';
import { useAuth } from '../lib/auth.jsx';

/* 2-step verification with an authenticator app: setup (QR code → first code → backup codes) and managing it. */

const APPS = 'Google Authenticator, Microsoft Authenticator or Authy';

/** The ten one-time backup codes, shown once, with copy and download. */
export function BackupCodes({ codes, email }) {
  const [copied, setCopied] = useState(false);
  const text = `Hazdemy 2-step backup codes for ${email}\nEach code works once. Keep them somewhere safe.\n\n${codes.join('\n')}\n`;
  const copy = async () => { try { await navigator.clipboard.writeText(codes.join('\n')); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* clipboard blocked */ } };
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    const a = document.createElement('a'); a.href = url; a.download = 'hazdemy-backup-codes.txt'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  return (
    <div className="ts-codes">
      <p className="note" style={{ margin: 0 }}>If you lose your phone, sign in with one of these. <b>Each code works once.</b> Save them now: they won’t be shown again.</p>
      <ol>{codes.map((c) => <li key={c}><code>{c}</code></li>)}</ol>
      <div className="ts-row"><button type="button" className="btn sm" onClick={copy}><Icon name={copied ? 'check' : 'clip'} small />{copied ? 'Copied' : 'Copy'}</button>
        <button type="button" className="btn sm" onClick={download}><Icon name="download" small />Download .txt</button></div>
    </div>
  );
}

/** A 6-digit code box (also takes a pasted code with spaces). */
export function CodeInput({ id, value, onChange, error, autoFocus, backup }) {
  return (
    <div className={`af${error ? ' bad' : ''}`}>
      <div className="af-top"><label htmlFor={id}>{backup ? 'Backup code' : '6-digit code'}</label></div>
      <div className="af-in ts-in">
        <Icon name={backup ? 'lock' : 'shield'} small />
        <input id={id} value={value} autoFocus={autoFocus} autoComplete="one-time-code" inputMode={backup ? 'text' : 'numeric'} spellCheck="false"
          placeholder={backup ? 'XXXX-XXXX' : '123 456'} maxLength={backup ? 12 : 7} aria-invalid={error ? 'true' : 'false'} aria-describedby={error ? id + '-note' : undefined}
          onChange={(e) => onChange(backup ? e.target.value.toUpperCase() : e.target.value.replace(/[^\d ]/g, ''))} />
      </div>
      {error && <span className="af-note err" id={id + '-note'}>{error}</span>}
    </div>
  );
}

/** Setup: scan the QR code, type the first code, save the backup codes. `onDone(user)` when finished. */
export function TwoStepSetup({ onDone, onCancel, cancelLabel = 'Cancel' }) {
  const { user } = useAuth();
  const [s, setS] = useState(null); // { key, uri, qr }
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null); // { codes, user }
  const start = async () => {
    setErr('');
    try { const r = await api.post('/api/me/2step/setup'); setS({ ...r, qr: await QRCode.toDataURL(r.uri, { margin: 1, width: 200, color: { dark: '#2B0A0B' } }) }); }
    catch (x) { setErr(x.message); }
  };
  useEffect(() => { start(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const enable = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { setDone(await api.post('/api/me/2step/enable', { code })); }
    catch (x) { setErr(x.fields?.code || x.message); if (x.status === 409) { setS(null); setCode(''); start(); } }
    finally { setBusy(false); }
  };
  if (done) return (
    <div className="ts-setup">
      <p className="ts-ok"><Icon name="check" small />2-step verification is on. From now on you’ll enter a code from your app when you sign in.</p>
      <BackupCodes codes={done.codes} email={user.email} />
      <button type="button" className="btn primary af-submit" onClick={() => onDone(done.user)}>I’ve saved my backup codes</button>
    </div>
  );
  return (
    <form className="ts-setup" noValidate onSubmit={enable}>
      <ol className="ts-steps">
        <li><b>Install an authenticator app</b> on your phone, if you don’t have one: {APPS}. They’re free.</li>
        <li><b>Scan this QR code</b> with the app (tap + or “Add account”).
          <div className="ts-qr">{s ? <img src={s.qr} width="180" height="180" alt="QR code to add Hazdemy to your authenticator app" /> : <span className="spin" aria-label="Making the QR code" />}
            {s && <div className="ts-key"><span className="note">Can’t scan? Choose “Enter a setup key” in the app and type:</span><code>{s.key}</code><span className="note">Account: {user.email} · Time-based</span></div>}</div></li>
        <li><b>Enter the 6-digit code</b> the app shows for Hazdemy.</li>
      </ol>
      <CodeInput id="ts-code" value={code} onChange={setCode} error={err} />
      <div className="ts-row">
        <button className="btn primary" type="submit" disabled={busy || !s || code.replace(/\D/g, '').length !== 6}>{busy ? 'Checking…' : 'Turn on 2-step verification'}</button>
        {onCancel && <button className="btn ghost" type="button" onClick={onCancel}>{cancelLabel}</button>}
      </div>
    </form>
  );
}

/** "2-step verification" from the account menu: turn it on, see it's on, new backup codes, turn it off. */
export function TwoStepDialog({ open, onClose }) {
  const { refresh, user } = useAuth();
  const [info, setInfo] = useState(null);
  const [mode, setMode] = useState(''); // '' | 'setup' | 'codes' | 'off'
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [codes, setCodes] = useState(null);
  const load = () => api.get('/api/me/2step').then(setInfo).catch((x) => setErr(x.message));
  useEffect(() => { if (open) { setMode(''); setPw(''); setErr(''); setCodes(null); load(); } }, [open]);
  const withPw = async (url, after) => {
    setErr('');
    try { const r = await api.post(url, { password: pw }); setPw(''); await after(r); }
    catch (x) { setErr(x.fields?.password || x.message); }
  };
  const close = () => { onClose(); };
  return (
    <Dialog open={open} onClose={close} title="2-step verification" subtitle="Sign in with your password and a code from an authenticator app on your phone." wide={mode === 'setup'}>
      {!info ? <p className="note" role="status">{err || 'Loading…'}</p> : mode === 'setup' ? (
        <TwoStepSetup onCancel={() => setMode('')} onDone={async () => { await refresh(); await load(); setMode(''); }} />
      ) : codes ? (<>
        <BackupCodes codes={codes} email={user.email} />
        <button type="button" className="btn primary" onClick={() => { setCodes(null); load(); }}>Done</button>
      </>) : info.on ? (
        <div className="ts-manage">
          <p className="ts-ok"><Icon name="check" small />On since {new Date(info.since).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}. {info.backupLeft} backup code{info.backupLeft === 1 ? '' : 's'} left.</p>
          {info.backupLeft <= 3 && <p className="note" style={{ margin: 0 }}>You’re running low on backup codes. Make new ones.</p>}
          {mode ? (
            <form className="ts-pw" noValidate onSubmit={(e) => { e.preventDefault(); if (mode === 'codes') withPw('/api/me/2step/backup', (r) => setCodes(r.codes)); else withPw('/api/me/2step/disable', async () => { await refresh(); await load(); setMode(''); }); }}>
              <div className="fg"><label htmlFor="ts-pw">Your password, to confirm</label>
                <input id="ts-pw" type="password" autoComplete="current-password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} aria-invalid={err ? 'true' : 'false'} />
                {err && <span className="err">{err}</span>}</div>
              <div className="ts-row"><button type="submit" className={`btn ${mode === 'off' ? 'danger' : 'primary'}`}>{mode === 'off' ? 'Turn off 2-step verification' : 'Make new backup codes'}</button>
                <button type="button" className="btn ghost" onClick={() => { setMode(''); setErr(''); }}>Cancel</button></div>
              {mode === 'codes' && <p className="note" style={{ margin: 0 }}>Your old backup codes stop working.</p>}
            </form>
          ) : (
            <div className="ts-row">
              <button type="button" className="btn" onClick={() => setMode('codes')}><Icon name="lock" small />New backup codes</button>
              {!info.required && <button type="button" className="btn ad-no" onClick={() => setMode('off')}><Icon name="x" small />Turn off</button>}
            </div>
          )}
          {info.required && !mode && <p className="note" style={{ margin: 0 }}>Required for your account by the site’s settings. New phone? Ask an admin to reset your 2-step verification, then set it up again at your next sign-in.</p>}
        </div>
      ) : (
        <div className="ts-manage">
          <p className="note" style={{ margin: 0 }}>Even if someone learns your password, they can’t sign in without your phone. You need a free authenticator app: {APPS}.</p>
          <button type="button" className="btn primary" onClick={() => setMode('setup')}><Icon name="shield" small />Set up 2-step verification</button>
        </div>
      )}
    </Dialog>
  );
}
