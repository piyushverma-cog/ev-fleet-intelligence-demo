import { useMemo, useState } from 'react';
import { FileText, Download, Printer, CalendarDays, Zap, PlugZap, ShieldAlert, Gauge } from 'lucide-react';
import clsx from 'clsx';
import { useFleet } from '@/store/useFleet';
import { Panel, Seg } from '@/components/common/Panel';
import { Badge } from '@/components/common/Badges';
import { dailyFor, dayKeys, fleetTotals } from '@/domain/calc';
import { downloadCsv } from '@/utils/csv';
import { fmtNum, sum } from '@/utils/format';
import { DAY, formatDateTime, formatDayKey, formatDuration } from '@/utils/time';
import { DTCS, dtcCode, dtcDescription } from '@/sim/dtc';
import { useAuth } from '@/store/authStore';
import { SITE_BY_ID } from '@/sim/catalog';

type ReportId = 'daily' | 'energy' | 'faultcharge' | 'util' | 'signals';
const REPORTS: { id: ReportId; name: string; desc: string; icon: typeof FileText }[] = [
  { id: 'daily', name: 'Daily EV Summary', desc: 'Per vehicle and day: distance, energy, SOC low point, operating time, trips, sessions, faults, data availability.', icon: CalendarDays },
  { id: 'energy', name: 'Energy & Efficiency', desc: 'Distance, energy consumed, regen, stationary consumption, km/kWh with measurement basis and coverage.', icon: Zap },
  { id: 'faultcharge', name: 'Fault & Charging Summary', desc: 'Charging sessions (SOC before/after, energy added, interruptions) and ECU fault occurrences.', icon: ShieldAlert },
  { id: 'util', name: 'Fleet Utilisation', desc: 'Moving, stopped, charging, off and no-data hours with utilisation % per vehicle.', icon: Gauge },
  { id: 'signals', name: 'Charging Sessions (detail)', desc: 'Session-level export: start/end, duration, SOC, kWh, peak/avg kW, status and fault code.', icon: PlugZap },
];

interface Table { header: string[]; rows: (string | number)[][] }

export function ReportsPage() {
  const { rows, engine, now, siteId } = useFleet();
  const user = useAuth((s) => s.user);
  const [rep, setRep] = useState<ReportId>('daily');
  const [period, setPeriod] = useState<'1' | '7' | '14'>('7');
  const days = dayKeys(now, Number(period));
  const ids = rows.map((r) => r.vehicle.id);
  const periodLabel = period === '1' ? `${formatDayKey(days[0])} (today, to ${formatDateTime(now)})` : `${formatDayKey(days[0])} – ${formatDayKey(days[days.length - 1])}`;

  const table: Table = useMemo(() => {
    const D = dailyFor(engine, ids, days);
    switch (rep) {
      case 'daily':
        return {
          header: ['Date', 'Vehicle', 'Model', 'Distance km', 'Energy kWh', 'km/kWh', 'Min SOC %', 'Operating h', 'Charging h', 'Trips', 'Sessions', 'Fault occurrences', 'Data availability %'],
          rows: D.map((d) => {
            const m = rows.find((r) => r.vehicle.id === d.vehicleId)!.model;
            return [d.day, d.vehicleId, m.id, fmtNum(d.distanceKm, 1), fmtNum(d.energyOutKwh, 1), d.energyCoverage >= 80 && d.energyOutKwh > 0.5 && d.distanceKm > 0.5 ? fmtNum(d.distanceKm / d.energyOutKwh, 3) : 'N/A', d.socMin === null ? 'N/A' : fmtNum(d.socMin, 0), fmtNum(d.minutes.operating / 60, 1), fmtNum(d.minutes.charging / 60, 1), d.trips, d.sessions, d.faults, fmtNum((d.received / Math.max(1, d.expected)) * 100, 1)];
          }),
        };
      case 'energy':
        return {
          header: ['Vehicle', 'Model', 'Distance km', 'Energy consumed kWh', 'Regen kWh', 'Stationary kWh', 'km/kWh', 'kWh/km', 'Energy basis', 'Energy coverage %'],
          rows: rows.map((r) => {
            const ds = D.filter((d) => d.vehicleId === r.vehicle.id);
            const t = fleetTotals(ds, '');
            const cov = sum(ds.map((d) => d.energyCoverage * d.received)) / Math.max(1, sum(ds.map((d) => d.received)));
            return [r.vehicle.id, r.model.id, fmtNum(t.distanceKm, 1), fmtNum(t.energyKwh, 1), fmtNum(t.regenKwh, 1), fmtNum(t.stationaryKwh, 1), cov >= 80 && t.energyKwh > 0 ? fmtNum(t.distanceKm / t.energyKwh, 3) : 'N/A', t.distanceKm > 0 ? fmtNum(t.energyKwh / t.distanceKm, 2) : 'N/A', r.model.signals.includes('cumDischarge') ? 'BMS discharge counter (CAN)' : 'Integrated V×I (calculated)', fmtNum(cov, 1)];
          }),
        };
      case 'faultcharge': {
        const from = now - Number(period) * DAY;
        const sess = engine.allSessions().filter((s) => ids.includes(s.vehicleId) && s.start >= from);
        const occ = engine.occurrences.filter((o) => o.start >= from).map((o) => ({ o, d: engine.dtcs.find((x) => x.id === o.dtcId)! })).filter((x) => ids.includes(x.d.vehicleId));
        return {
          header: ['Vehicle', 'Charging sessions', 'Complete', 'Interrupted', 'Charging duration h', 'Energy added kWh', 'Fault occurrences', 'Distinct codes', 'Codes (ECU SPN/FMI ×count)'],
          rows: rows.map((r) => {
            const ss = sess.filter((s) => s.vehicleId === r.vehicle.id);
            const os = occ.filter((x) => x.d.vehicleId === r.vehicle.id);
            const codes = new Map<string, number>();
            os.forEach((x) => { const k = `${x.d.def.ecu} ${dtcCode(x.d.def)}`; codes.set(k, (codes.get(k) ?? 0) + 1); });
            return [r.vehicle.id, ss.length, ss.filter((s) => s.status === 'COMPLETE').length, ss.filter((s) => s.status === 'INTERRUPTED').length, fmtNum(sum(ss.map((s) => (s.end ?? now) - s.start)) / 3600000, 1), fmtNum(sum(ss.map((s) => s.energyAddedKwh ?? 0)), 1), os.length, codes.size, [...codes.entries()].map(([k, n]) => `${k} ×${n}`).join('; ') || '—'];
          }),
        };
      }
      case 'util':
        return {
          header: ['Vehicle', 'Model', 'Moving h', 'Operating-stopped h', 'Charging h', 'Key-off h', 'No-data h', 'Utilisation %', 'Data availability %'],
          rows: rows.map((r) => {
            const t = fleetTotals(D.filter((d) => d.vehicleId === r.vehicle.id), '');
            const h = (m: number) => fmtNum(m / 60, 1);
            return [r.vehicle.id, r.model.id, h(t.minutes.moving), h(t.minutes.stopped), h(t.minutes.charging), h(t.minutes.off), h(t.minutes.noData), fmtNum(t.utilisationPct, 1), fmtNum(t.availabilityPct, 1)];
          }),
        };
      case 'signals': {
        const from = now - Number(period) * DAY;
        return {
          header: ['Vehicle', 'Start', 'End', 'Duration', 'SOC start %', 'SOC end %', 'Energy added kWh', 'Energy basis', 'Peak kW', 'Avg kW', 'Status', 'Fault'],
          rows: engine.allSessions().filter((s) => ids.includes(s.vehicleId) && s.start >= from).sort((a, b) => a.start - b.start).map((s) => [s.vehicleId, formatDateTime(s.start), s.end ? formatDateTime(s.end) : 'In progress', formatDuration((s.end ?? now) - s.start), fmtNum(s.socStart, 0), s.socEnd === null ? '' : fmtNum(s.socEnd, 0), fmtNum(s.energyAddedKwh, 1), s.energyBasis, fmtNum(s.peakKw, 0), fmtNum(s.avgKw, 0), s.status, s.faultKey ? (DTCS[s.faultKey] ? `${dtcCode(DTCS[s.faultKey])} ${dtcDescription(DTCS[s.faultKey])}` : s.faultKey) : '']),
        };
      }
    }
  }, [rep, period, engine.version, ids.join()]); // eslint-disable-line react-hooks/exhaustive-deps

  const meta = REPORTS.find((r) => r.id === rep)!;
  const scope = siteId === 'all' ? 'All demo sites' : SITE_BY_ID[siteId].name;
  const csv = () => downloadCsv(`EV-Fleet-${meta.name.replace(/[^A-Za-z]+/g, '-')}-${days[0]}_${days[days.length - 1]}.csv`, table.header, table.rows, [`Report: ${meta.name}`, `Period: ${periodLabel}`, `Scope: ${scope}`, `Prepared for: Demo fleet by ${user?.name ?? ''}`]);

  return (
    <div className="ev-grid" style={{ gridTemplateColumns: '320px minmax(0,1fr)' }}>
      <div className="ev-stack ev-noprint">
        {REPORTS.map((r) => (
          <div key={r.id} className={clsx('ev-card ev-kpi ev-kpi--click', rep === r.id && 'ev-kpi--on')} onClick={() => setRep(r.id)} style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
            <div className="ev-kpi-icon" style={{ color: 'var(--ev-primary)', background: 'var(--ev-primary-soft)', flexShrink: 0 }}><r.icon size={17} /></div>
            <div><div style={{ fontWeight: 600, fontSize: 14 }}>{r.name}</div><div className="muted" style={{ fontSize: 12.5, lineHeight: 1.45, marginTop: 2 }}>{r.desc}</div></div>
          </div>
        ))}
      </div>
      <Panel flush title={<>{meta.name} <Badge tone="orange">Demo data</Badge></>} sub={`${periodLabel} · ${scope} · ${table.rows.length} rows`}
        actions={<span className="ev-noprint" style={{ display: 'flex', gap: 8 }}>
          <Seg value={period} onChange={setPeriod} options={[{ id: '1', label: 'Today' }, { id: '7', label: '7 days' }, { id: '14', label: '14 days' }]} />
          <button className="ev-btn" onClick={() => window.print()}><Printer size={14} /> Print / PDF</button>
          <button className="ev-btn ev-btn--primary" onClick={csv}><Download size={14} /> Download CSV</button>
        </span>}>
        <div className="ev-print-watermark">DEMO DATA</div>
        <div className="ev-table-wrap" style={{ maxHeight: 'calc(100vh - 260px)' }}>
          <table className="ev-table ev-table--compact">
            <thead><tr>{table.header.map((h) => <th key={h} className={/km|kWh|%|h$|Trips|Sessions|count|occurrences|Complete|Interrupted|kW/i.test(h) ? 'r' : undefined}>{h}</th>)}</tr></thead>
            <tbody>{table.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={/km|kWh|%|h$|Trips|Sessions|count|occurrences|Complete|Interrupted|kW/i.test(table.header[j]) ? 'r num' : undefined} style={{ fontSize: 12.5 }}>{c}</td>)}</tr>)}</tbody>
          </table>
        </div>
        <div className="ev-pager" style={{ justifyContent: 'flex-start' }}>Every export carries a DEMO DATA watermark. N/A means the value was suppressed (missing signal or data coverage below 80%), not zero.</div>
      </Panel>
    </div>
  );
}
