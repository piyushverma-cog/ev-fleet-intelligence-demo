import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { BatteryCharging, Binary, ShieldCheck, Route, Lock } from 'lucide-react';
import { DEMO_USERS, useAuth } from '@/store/authStore';
import { SITES } from '@/sim/catalog';
import { ClientLogo } from '@/components/layout/ClientLogo';
import { DemoBanner } from '@/components/layout/DemoBanner';

export function LoginPage() {
  const user = useAuth((s) => s.user);
  const login = useAuth((s) => s.login);
  const nav = useNavigate();
  const loc = useLocation() as { state?: { from?: string } };
  const [username, setU] = useState('admin');
  const [password, setP] = useState('admin');
  const [site, setSite] = useState('all');
  const [err, setErr] = useState('');
  if (user) return <Navigate to="/app/fleet" replace />;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (login(username, password, site)) nav(loc.state?.from ?? '/app/fleet', { replace: true });
    else setErr('Invalid demo credentials');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      <DemoBanner />
      <div className="ev-login" style={{ flex: 1, minHeight: 0 }}>
        <div className="ev-login-brand">
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <ClientLogo height={56} width={150} />
            <div>
              <div style={{ font: '600 12px var(--ev-font)', letterSpacing: '0.1em', color: 'var(--ev-primary)', textTransform: 'uppercase' }}>Customer demonstration</div>
              <div style={{ color: 'var(--ev-text-muted)', fontSize: 13 }}>Prepared by Cognecto</div>
            </div>
          </div>
          <div style={{ maxWidth: 520, position: 'relative', zIndex: 1 }}>
            <h1 style={{ font: '700 38px/1.15 var(--ev-font)', margin: '0 0 14px', letterSpacing: '-0.02em' }}>EV Fleet Intelligence</h1>
            <p style={{ color: 'var(--ev-text-muted)', fontSize: 15.5, lineHeight: 1.6, margin: '0 0 28px' }}>
              EV CAN telematics, battery and energy monitoring, and fleet operations intelligence. Built from the signals your vehicles actually expose.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="ev-login-feature"><BatteryCharging size={18} /><div><b style={{ color: 'var(--ev-text)' }}>Battery, energy &amp; charging</b><br />SOC, pack V/I, temperatures, kWh, km/kWh and charging sessions per vehicle.</div></div>
              <div className="ev-login-feature"><Binary size={18} /><div><b style={{ color: 'var(--ev-text)' }}>J1939 decoding, transparently</b><br />Every value tagged CAN, GPS, calculated or unavailable, with the method shown.</div></div>
              <div className="ev-login-feature"><Route size={18} /><div><b style={{ color: 'var(--ev-text)' }}>Operations &amp; utilisation</b><br />Trips, geofences, operating time and downloadable reports.</div></div>
              <div className="ev-login-feature"><ShieldCheck size={18} /><div><b style={{ color: 'var(--ev-text)' }}>Read-only by design</b><br />Passive CAN listening. No commands, no ECU changes, no charging control.</div></div>
            </div>
          </div>
          <div style={{ color: '#64748B', fontSize: 12 }}>Prototype · sample data only · subject to OEM CAN signal confirmation</div>
        </div>
        <div className="ev-login-form-wrap">
          <form className="ev-login-form" onSubmit={submit}>
            <div>
              <h2 style={{ font: '600 22px var(--ev-font)', margin: '0 0 4px' }}>Sign in</h2>
              <div className="muted" style={{ fontSize: 13 }}>Use a demo account to explore the prototype.</div>
            </div>
            <div className="ev-demo-users">
              {Object.entries(DEMO_USERS).map(([k, u]) => (
                <button type="button" key={k} className="ev-demo-user" onClick={() => { setU(k); setP(u.password); }} style={{ borderColor: username === k ? 'var(--ev-primary)' : undefined }}>
                  <b>{u.user.title}</b><span>{k} / {u.password}</span>
                </button>
              ))}
            </div>
            <div><label className="ev-label">Username</label><input className="ev-input" value={username} onChange={(e) => setU(e.target.value)} autoComplete="username" /></div>
            <div><label className="ev-label">Password</label><input className="ev-input" type="password" value={password} onChange={(e) => setP(e.target.value)} autoComplete="current-password" /></div>
            <div>
              <label className="ev-label">Customer / site</label>
              <select className="ev-select" value={site} onChange={(e) => setSite(e.target.value)}>
                <option value="all">All demo sites</option>
                {SITES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            {err && <div style={{ color: 'var(--ev-red)', fontSize: 13 }}>{err}</div>}
            <button className="ev-btn ev-btn--primary" type="submit"><Lock size={15} /> Sign in to demo</button>
            <div className="faint" style={{ fontSize: 11.5, textAlign: 'center' }}>Demo authentication only. Role-based navigation: Admin, Operations, Maintenance.</div>
          </form>
        </div>
      </div>
    </div>
  );
}
