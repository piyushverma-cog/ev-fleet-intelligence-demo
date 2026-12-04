import { create } from 'zustand';

export type Role = 'admin' | 'operations' | 'maintenance';
export interface DemoUser { username: string; name: string; role: Role; title: string }

export const DEMO_USERS: Record<string, { password: string; user: DemoUser }> = {
  admin: { password: 'admin', user: { username: 'admin', name: 'Fleet Admin', role: 'admin', title: 'Administrator' } },
  ops: { password: 'ops', user: { username: 'ops', name: 'Shift Supervisor', role: 'operations', title: 'Operations' } },
  maint: { password: 'maint', user: { username: 'maint', name: 'Maintenance Lead', role: 'maintenance', title: 'Maintenance' } },
};

/** Role-based navigation (basic prototype, brief §6 screen 1). */
const DENY: Record<Role, string[]> = {
  admin: [],
  operations: ['/app/settings', '/app/signals'],
  maintenance: ['/app/settings', '/app/reports', '/app/analytics'],
};
export const canAccess = (role: Role | undefined, path: string) => !!role && !DENY[role].some((p) => path.startsWith(p));

const KEY = 'ev-fleet-session';
interface Session { user: DemoUser | null; siteId: string }
function load(): Session {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* ignore */ }
  return { user: null, siteId: 'all' };
}

interface AuthState extends Session {
  login: (username: string, password: string, siteId: string) => boolean;
  logout: () => void;
  setSite: (siteId: string) => void;
}

export const useAuth = create<AuthState>((set, get) => {
  const persist = (s: Session) => { try { sessionStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ } };
  return {
    ...load(),
    login: (username, password, siteId) => {
      const u = DEMO_USERS[username.trim().toLowerCase()];
      if (!u || u.password !== password) return false;
      const s = { user: u.user, siteId };
      persist(s);
      set(s);
      return true;
    },
    logout: () => { persist({ user: null, siteId: 'all' }); set({ user: null, siteId: 'all' }); },
    setSite: (siteId) => { persist({ user: get().user, siteId }); set({ siteId }); },
  };
});
