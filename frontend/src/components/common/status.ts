import type { AlertState, DtcSeverity, FleetStatus, Freshness } from '@/domain/types';

export type Tone = 'green' | 'orange' | 'red' | 'blue' | 'purple' | 'teal' | 'slate' | 'primary';

export const STATUS_META: Record<FleetStatus, { label: string; tone: Tone; color: string }> = {
  RUNNING: { label: 'Running', tone: 'green', color: '#43A566' },
  STOPPED: { label: 'Stopped', tone: 'slate', color: '#64748B' },
  CHARGING: { label: 'Charging', tone: 'blue', color: '#4F7FF0' },
  FAULT: { label: 'Fault / Warning', tone: 'orange', color: '#E77A2D' },
  OFFLINE: { label: 'Offline', tone: 'red', color: '#D85850' },
  UNKNOWN: { label: 'Unknown', tone: 'slate', color: '#9AA4B2' },
};

export const FRESH_META: Record<Freshness, { label: string; tone: Tone }> = {
  LIVE: { label: 'Live', tone: 'green' },
  DELAYED: { label: 'Delayed', tone: 'orange' },
  OFFLINE: { label: 'Offline', tone: 'red' },
};

export const SEVERITY_META: Record<DtcSeverity, { tone: Tone; note: string }> = {
  Critical: { tone: 'red', note: 'OEM severity mapping' },
  Warning: { tone: 'orange', note: 'OEM severity mapping' },
  Info: { tone: 'blue', note: 'OEM severity mapping' },
  Unclassified: { tone: 'slate', note: 'No OEM severity supplied – not inferred' },
};

export const ALERT_STATE_META: Record<AlertState, { label: string; tone: Tone }> = {
  ACTIVE: { label: 'Active', tone: 'red' },
  ACKNOWLEDGED: { label: 'Acknowledged', tone: 'orange' },
  CLEARED: { label: 'Cleared', tone: 'green' },
};

export const socColor = (soc: number | null, low = 20) =>
  soc === null ? '#9AA4B2' : soc < low ? '#D85850' : soc < 40 ? '#E77A2D' : soc < 70 ? '#4F7FF0' : '#43A566';

export const CHART = {
  primary: '#5B5CF6', blue: '#4F7FF0', green: '#43A566', orange: '#E77A2D', red: '#D85850', purple: '#9A62E8', teal: '#43988E', slate: '#94A3B8', grid: '#EEF1F6',
};
