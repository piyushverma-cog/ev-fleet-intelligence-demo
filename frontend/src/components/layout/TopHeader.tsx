import { useLocation } from 'react-router-dom';
import { MapPin, ShieldCheck } from 'lucide-react';
import clsx from 'clsx';
import { titleFor } from './nav';
import { useAuth } from '@/store/authStore';
import { SITES } from '@/sim/catalog';
import { useEngineStore } from '@/store/engineStore';
import { formatDayLong, formatTimeS } from '@/utils/time';

export function TopHeader() {
  const { pathname } = useLocation();
  const { title, group } = titleFor(pathname);
  const siteId = useAuth((s) => s.siteId);
  const setSite = useAuth((s) => s.setSite);
  const now = useEngineStore((s) => s.now);
  return (
    <header className="ev-header">
      <div style={{ minWidth: 0 }}>
        <div className="ev-header-crumb">{group}</div>
        <h2 className="ev-header-title">{title}</h2>
      </div>
      <div className="ev-header-right">
        <span className="ev-badge tone-green" title="The platform only reads CAN data. It never sends commands to vehicle ECUs.">
          <ShieldCheck size={12} /> Read-only CAN
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <MapPin size={15} color="var(--ev-text-faint)" />
          <select className="ev-select" value={siteId} onChange={(e) => setSite(e.target.value)} aria-label="Site">
            <option value="all">All demo sites</option>
            {SITES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </span>
        <span className="ev-clock" title="Simulation clock (IST)">
          <span className="ev-live-dot" /> {formatDayLong(now)} · {formatTimeS(now)} IST
        </span>
      </div>
    </header>
  );
}
