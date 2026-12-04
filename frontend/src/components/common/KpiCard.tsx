import clsx from 'clsx';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Tone } from './status';

const TONE: Record<Tone, string> = { primary: '--ev-primary', green: '--ev-green', orange: '--ev-orange', red: '--ev-red', blue: '--ev-blue', purple: '--ev-purple', teal: '--ev-teal', slate: '--ev-slate' };

export function KpiCard({ icon: Icon, tone = 'primary', label, value, unit, sub, tag, onClick, selected }: {
  icon: LucideIcon; tone?: Tone; label: string; value: ReactNode; unit?: string; sub?: ReactNode; tag?: ReactNode; onClick?: () => void; selected?: boolean;
}) {
  const c = TONE[tone];
  return (
    <div className={clsx('ev-card ev-kpi', onClick && 'ev-kpi--click', selected && 'ev-kpi--on')} onClick={onClick} role={onClick ? 'button' : undefined} tabIndex={onClick ? 0 : undefined}>
      <div className="ev-kpi-top">
        <div className="ev-kpi-icon" style={{ color: `var(${c})`, background: `color-mix(in srgb, var(${c}) 13%, transparent)` }}><Icon size={17} strokeWidth={1.8} /></div>
        {tag}
      </div>
      <div className="ev-kpi-value">{value}{unit && <small>{unit}</small>}</div>
      <div className="ev-kpi-label">{label}</div>
      {sub && <div className="ev-kpi-sub">{sub}</div>}
    </div>
  );
}
