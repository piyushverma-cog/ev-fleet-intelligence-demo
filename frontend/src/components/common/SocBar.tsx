import { socColor } from './status';
import { fmtNum } from '@/utils/format';

export function SocBar({ soc, low = 20 }: { soc: number | null; low?: number }) {
  if (soc === null) return <span className="faint" style={{ fontSize: 12, fontStyle: 'italic' }}>Not available</span>;
  return (
    <span className="ev-soc">
      <span className="ev-soc-track"><span className="ev-soc-fill" style={{ display: 'block', width: `${soc}%`, background: socColor(soc, low) }} /></span>
      <span className="ev-soc-val" style={{ color: soc < low ? 'var(--ev-red)' : undefined }}>{fmtNum(soc, 0)}%</span>
    </span>
  );
}

export function SocGauge({ soc, size = 150, label = 'State of charge', low = 20 }: { soc: number | null; size?: number; label?: string; low?: number }) {
  const r = size / 2 - 10;
  const c = 2 * Math.PI * r;
  const arc = 0.75;
  const v = soc ?? 0;
  return (
    <div className="ev-gauge" style={{ width: size, height: size }}>
      <svg width={size} height={size} style={{ transform: 'rotate(135deg)' }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--ev-surface-sunk)" strokeWidth={11} strokeDasharray={`${c * arc} ${c}`} strokeLinecap="round" />
        {soc !== null && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={socColor(soc, low)} strokeWidth={11} strokeDasharray={`${(c * arc * v) / 100} ${c}`} strokeLinecap="round" style={{ transition: 'stroke-dasharray 0.6s' }} />}
      </svg>
      <div className="ev-gauge-center">
        <div className="ev-gauge-val">{soc === null ? '—' : `${fmtNum(soc, 1)}%`}</div>
        <div className="ev-gauge-lbl">{label}</div>
      </div>
    </div>
  );
}
