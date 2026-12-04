import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, LogOut } from 'lucide-react';
import clsx from 'clsx';
import { NAV } from './nav';
import { ClientLogo } from './ClientLogo';
import { canAccess, useAuth } from '@/store/authStore';
import { useEngineSlow } from '@/store/engineStore';
import { useScopedVehicles } from '@/store/scope';

export function Sidebar() {
  const [collapsed, setCollapsed] = useState(false);
  const user = useAuth((s) => s.user);
  const logout = useAuth((s) => s.logout);
  const navigate = useNavigate();
  const { engine } = useEngineSlow(5);
  const { vehicles } = useScopedVehicles();
  const ids = new Set(vehicles.map((v) => v.id));
  const activeAlerts = engine.alerts.filter((a) => a.state === 'ACTIVE' && ids.has(a.vehicleId)).length;
  const initials = user?.name.split(' ').map((p) => p[0]).join('').slice(0, 2) ?? '?';

  return (
    <aside className={clsx('ev-sidebar', collapsed && 'ev-sidebar--collapsed')}>
      <button className="ev-collapse-btn" onClick={() => setCollapsed((c) => !c)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
        {collapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
      </button>
      <div className="ev-sidebar-brand">
        <ClientLogo height={collapsed ? 34 : 40} width={collapsed ? 44 : 92} />
        {!collapsed && (
          <div className="ev-brand-text">
            <div className="ev-brand-name">EV Fleet Intelligence</div>
            <div className="ev-brand-sub">CAN telematics · prototype</div>
          </div>
        )}
      </div>
      <nav className="ev-sidebar-nav">
        {NAV.map((g) => ({ ...g, items: g.items.filter((i) => canAccess(user?.role, i.path)) })).filter((g) => g.items.length).map((g) => (
          <div key={g.title}>
            <div className="ev-sidebar-group-title">{g.title}</div>
            {g.items.map((i) => (
              <NavLink key={i.path} to={i.path} title={collapsed ? i.label : undefined} className={({ isActive }) => clsx('ev-sidebar-link', isActive && 'ev-sidebar-link--active')}>
                <i.icon size={18} strokeWidth={1.6} />
                {!collapsed && <span>{i.label}</span>}
                {!collapsed && i.badge === 'alerts' && activeAlerts > 0 && <span className="ev-nav-badge">{activeAlerts}</span>}
                {!collapsed && i.isNew && !i.badge && <span className="ev-nav-new">NEW</span>}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      <div className="ev-sidebar-footer">
        <div className="ev-sidebar-user" style={{ justifyContent: collapsed ? 'center' : undefined }}>
          <div className="ev-avatar">{initials}</div>
          {!collapsed && (
            <div style={{ minWidth: 0 }}>
              <div className="ev-sidebar-user-name">{user?.name}</div>
              <div className="ev-sidebar-user-role">{user?.title} · demo</div>
            </div>
          )}
          {!collapsed && <button className="ev-sidebar-logout" title="Sign out" onClick={() => { logout(); navigate('/login'); }}><LogOut size={16} /></button>}
        </div>
        {!collapsed && <div className="ev-powered">Powered by Cognecto</div>}
      </div>
    </aside>
  );
}
