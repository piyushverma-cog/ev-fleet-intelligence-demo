import clsx from 'clsx';
import type { ReactNode } from 'react';
import type { AlertState, DtcSeverity, FleetStatus, Freshness, Source } from '@/domain/types';
import { ALERT_STATE_META, FRESH_META, SEVERITY_META, STATUS_META, type Tone } from './status';
import { useUi } from '@/store/uiStore';
import type { Metric } from '@/domain/calc';

export function Badge({ tone, children, dot, title }: { tone: Tone; children: ReactNode; dot?: boolean; title?: string }) {
  return <span className={clsx('ev-badge', `tone-${tone}`)} title={title}>{dot && <span className="dot" />}{children}</span>;
}

export const StatusBadge = ({ status }: { status: FleetStatus }) => <Badge tone={STATUS_META[status].tone} dot>{STATUS_META[status].label}</Badge>;
export const FreshnessBadge = ({ f, title }: { f: Freshness; title?: string }) => <Badge tone={FRESH_META[f].tone} dot title={title}>{FRESH_META[f].label}</Badge>;
export const SeverityBadge = ({ s }: { s: DtcSeverity }) => <Badge tone={SEVERITY_META[s].tone} title={SEVERITY_META[s].note}>{s}</Badge>;
export const AlertStateBadge = ({ s }: { s: AlertState }) => <Badge tone={ALERT_STATE_META[s].tone}>{ALERT_STATE_META[s].label}</Badge>;

const SRC_TITLE: Record<Source, string> = {
  CAN: 'CAN-reported: decoded directly from an ECU signal',
  GPS: 'GPS-reported by the telematics device',
  CALC: 'Calculated by Cognecto – click to see the method and inputs',
  NA: 'Unavailable: not exposed by this vehicle / pending OEM signal mapping',
};

/** Provenance tag. CALC tags open the "show the math" drawer when a metric is given. */
export function SourceTag({ source, metric }: { source: Source; metric?: Metric }) {
  const showMath = useUi((s) => s.showMath);
  const click = source === 'CALC' && metric ? (e: React.MouseEvent) => { e.stopPropagation(); showMath(metric); } : undefined;
  return <span className={`ev-src ev-src--${source}`} title={SRC_TITLE[source]} onClick={click}>{source === 'NA' ? 'N/A' : source}</span>;
}

export const EstimateTag = () => <span className="ev-est" title="Estimate – not a measured value">Estimate</span>;
