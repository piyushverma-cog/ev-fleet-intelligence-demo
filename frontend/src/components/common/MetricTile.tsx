import clsx from 'clsx';
import type { Metric } from '@/domain/calc';
import { fmtNum } from '@/utils/format';
import { EstimateTag, SourceTag } from './Badges';
import { useUi } from '@/store/uiStore';

export function MetricTile({ m, foot }: { m: Metric; foot?: string }) {
  const showMath = useUi((s) => s.showMath);
  const clickable = m.source === 'CALC' && !!m.formula;
  return (
    <div className={clsx('ev-metric', clickable && 'ev-metric--click')} onClick={clickable ? () => showMath(m) : undefined} title={clickable ? 'Show calculation' : m.unavailableReason}>
      <div className="ev-metric-head">
        <span className="ev-metric-label">{m.label}</span>
        <span style={{ display: 'inline-flex', gap: 4 }}>{m.estimate && m.value !== null && <EstimateTag />}<SourceTag source={m.source} metric={m} /></span>
      </div>
      {m.value === null ? (
        <div className="ev-metric-na">{m.unavailableReason ?? 'Not available from vehicle'}</div>
      ) : (
        <div className="ev-metric-value">{typeof m.value === 'number' ? fmtNum(m.value, m.digits ?? 1) : m.value}{m.unit && <small>{m.unit}</small>}</div>
      )}
      {foot && <div className="ev-metric-foot">{foot}</div>}
    </div>
  );
}

/** Inline value + tag, for tables. */
export function MetricInline({ m }: { m: Metric }) {
  if (m.value === null) return <span className="faint" title={m.unavailableReason} style={{ fontStyle: 'italic', fontSize: 12 }}>N/A <SourceTag source="NA" /></span>;
  return (
    <span className="nowrap num">
      {fmtNum(m.value, m.digits ?? 1)}{m.unit && <span className="muted" style={{ fontSize: 11.5 }}> {m.unit}</span>} <SourceTag source={m.source} metric={m} />
    </span>
  );
}
