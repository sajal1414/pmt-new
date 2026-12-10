import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { api } from '../api.js';

const AuthCtx = createContext(null);

/** Knows who is signed in. user: undefined while checking, null when signed out. */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined);
  const [error, setError] = useState('');
  useEffect(() => {
    api.get('/api/me').then(setUser).catch((e) => { setUser(null); if (e.status !== 401) setError(e.message); });
    const out = () => setUser(null);
    const again = () => api.get('/api/me').then(setUser).catch(() => {});
    window.addEventListener('atlas:signed-out', out); window.addEventListener('atlas:twostep', again);
    return () => { window.removeEventListener('atlas:signed-out', out); window.removeEventListener('atlas:twostep', again); };
  }, []);
  // with 2-step on, the password returns { codeNeeded, ticket } instead of the user: finish with verifyCode
  const login = useCallback(async (email, password, remember = false) => { const u = await api.post('/api/login', { email, password, remember }); setError(''); if (!u.codeNeeded) setUser(u); return u; }, []);
  const verifyCode = useCallback(async (ticket, code, { backup = false, trust = false } = {}) => { const u = await api.post('/api/login/2step', { ticket, code, backup, trust }); setUser(u); return u; }, []);
  const refresh = useCallback(() => api.get('/api/me').then((u) => { setUser(u); return u; }), []);
  const logout = useCallback(async () => { await api.post('/api/logout').catch(() => {}); setUser(null); }, []);
  const changePassword = useCallback(async (current, password) => { const u = await api.post('/api/me/password', { current, password }); setUser(u); return u; }, []);
  const value = useMemo(() => ({ user, error, login, verifyCode, refresh, logout, changePassword }), [user, error, login, verifyCode, refresh, logout, changePassword]);
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}
export const useAuth = () => useContext(AuthCtx);

/** Shows children only to a signed-in user who has set their own password; everyone else goes to /login. */
export function RequireAuth({ children }) {
  const { user } = useAuth();
  const loc = useLocation();
  if (user === undefined) return <div className="boot" aria-busy="true" />;
  if (!user || user.status === 'Password pending' || user.twoStepSetup) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  return children;
}
