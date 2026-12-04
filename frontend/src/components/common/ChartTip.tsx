import type { TooltipProps } from 'recharts';
import { fmtNum } from '@/utils/format';

/** Shared Recharts tooltip. */
export function ChartTip({ active, payload, label, labelFormatter, unit, digits = 1 }: TooltipProps<number, string> & { unit?: string | Record<string, string>; digits?: number }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="ev-chart-tip">
      <div className="t">{labelFormatter ? labelFormatter(label, payload) : label}</div>
      {payload.map((p) => (
        <div className="row" key={String(p.dataKey)}>
          <i style={{ background: p.color }} />
          <span className="muted">{p.name}</span>
          <b style={{ marginLeft: 'auto', paddingLeft: 10 }} className="num">
            {p.value === null || p.value === undefined ? '—' : fmtNum(Number(p.value), digits)}{' '}
            {typeof unit === 'string' ? unit : unit?.[String(p.dataKey)] ?? ''}
          </b>
        </div>
      ))}
    </div>
  );
}
