import { useMemo, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { AlertTriangle, BellRing, CheckCircle2, ShieldAlert, Cpu, HelpCircle, FlaskConical, Save, Info } from 'lucide-react';
import { useFleet } from '@/store/useFleet';
import { useAuth } from '@/store/authStore';
import { useEngineStore } from '@/store/engineStore';
import { useThresholds } from '@/config/thresholds';
import { KpiCard } from '@/components/common/KpiCard';
import { Callout, Panel, Tabs } from '@/components/common/Panel';
import { AlertStateBadge, Badge, SeverityBadge } from '@/components/common/Badges';
import { Drawer } from '@/components/common/Drawer';
import { DtcTable } from '@/components/common/tables';
import { usePaged } from '@/components/common/usePaged';
import { Pager } from '@/components/common/Pager';
import { TimeSeries } from '@/components/common/TimeSeries';
import { CHART } from '@/components/common/status';
import type { AlertRecord, DtcRecord, Telemetry } from '@/domain/types';
import { VEHICLE_BY_ID } from '@/sim/catalog';
import { dtcCode, dtcDescription } from '@/sim/dtc';
import { DAY, formatDateTime, formatDuration, timeAgo } from '@/utils/time';
import { fmtNum } from '@/utils/format';
import { RULE_SIGNALS, backtest, type RuleSignal } from '@/domain/backtest';

type Tab = 'alerts' | 'dtcs' | 'summary' | 'rules';

export function DiagnosticsPage() {
  const { rows, engine, now } = useFleet();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<Tab>('alerts');
  const [state, setState] = useState('open');
  const [cat, setCat] = useState('all');
  const [vf, setVf] = useState('all');
  const [sev, setSev] = useState('all');
  const [dtcSel, setDtcSel] = useState<DtcRecord | null>(null);
  const ids = new Set(rows.map((r) => r.vehicle.id));
  const alerts = engine.alerts.filter((a) => ids.has(a.vehicleId)).slice().sort((a, b) => b.raisedAt - a.raisedAt);
  const shown = alerts.filter((a) =>
    (state === 'all' || (state === 'open' ? a.state !== 'CLEARED' : a.state === state)) &&
    (cat === 'all' || a.category === cat) && (vf === 'all' || a.vehicleId === vf) && (sev === 'all' || a.severity === sev));
  const page = usePaged(shown, 14);
  const openAlert = params.get('alert') ? engine.alerts.find((a) => a.id === params.get('alert')) ?? null : null;
  const dtcs = engine.dtcs.filter((d) => ids.has(d.vehicleId)).slice().sort((a, b) => Number(b.active) - Number(a.active) || b.lastSeen - a.lastSeen);
  const activeDtcs = dtcs.filter((d) => d.active);
  const faulting = new Set(activeDtcs.map((d) => d.vehicleId)).size;
  const last24 = alerts.filter((a) => a.raisedAt >= now - DAY);

  return (
    <div>
      <div className="ev-kpi-row" style={{ gridTemplateColumns: 'repeat(6, minmax(0,1fr))' }}>
        <KpiCard icon={BellRing} tone="red" label="Active (unacknowledged)" value={alerts.filter((a) => a.state === 'ACTIVE').length} sub="Need operator attention" onClick={() => { setTab('alerts'); setState('ACTIVE'); }} selected={tab === 'alerts' && state === 'ACTIVE'} />
        <KpiCard icon={AlertTriangle} tone="orange" label="Acknowledged" value={alerts.filter((a) => a.state === 'ACKNOWLEDGED').length} sub="Condition still present" onClick={() => { setTab('alerts'); setState('ACKNOWLEDGED'); }} selected={tab === 'alerts' && state === 'ACKNOWLEDGED'} />
        <KpiCard icon={CheckCircle2} tone="green" label="Raised in last 24 h" value={last24.length} sub={`${last24.filter((a) => a.state === 'CLEARED').length} already cleared`} />
        <KpiCard icon={ShieldAlert} tone="purple" label="Faulting vehicles" value={faulting} sub="≥ 1 active mapped or unmapped DTC" onClick={() => setTab('dtcs')} />
        <KpiCard icon={Cpu} tone="blue" label="Active DTCs" value={activeDtcs.length} sub={`${dtcs.length} distinct codes in 14 days`} onClick={() => setTab('dtcs')} />
        <KpiCard icon={HelpCircle} tone="slate" label="Unclassified codes" value={dtcs.filter((d) => d.def.severity === 'Unclassified').length} sub="No OEM severity – not inferred" />
      </div>

      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'alerts', label: 'Alerts', count: alerts.filter((a) => a.state !== 'CLEARED').length },
        { id: 'dtcs', label: 'Fault code register', count: dtcs.length },
        { id: 'summary', label: 'Vehicle fault summary' },
        { id: 'rules', label: 'Alert rule builder' },
      ]} />

      {tab === 'alerts' && (
        <Panel flush title="Alert register" sub="Lifecycle: Active → Acknowledged → Cleared, with a time-stamped audit trail"
          actions={<>
            <select className="ev-select" value={state} onChange={(e) => setState(e.target.value)}><option value="open">Open (active + ack.)</option><option value="ACTIVE">Active</option><option value="ACKNOWLEDGED">Acknowledged</option><option value="CLEARED">Cleared</option><option value="all">All</option></select>
            <select className="ev-select" value={cat} onChange={(e) => setCat(e.target.value)}><option value="all">All categories</option><option>Vehicle signal</option><option>ECU fault</option><option>Connectivity</option><option>Analytics</option></select>
            <select className="ev-select" value={sev} onChange={(e) => setSev(e.target.value)}><option value="all">All severities</option><option>Warning</option><option>Info</option><option>Unclassified</option></select>
            <select className="ev-select" value={vf} onChange={(e) => setVf(e.target.value)}><option value="all">All vehicles</option>{rows.map((r) => <option key={r.vehicle.id}>{r.vehicle.id}</option>)}</select>
          </>}>
          <div className="ev-table-wrap">
            <table className="ev-table">
              <thead><tr><th>Raised</th><th>Vehicle</th><th>Alert</th><th>Category</th><th>Severity</th><th>State</th><th>Condition</th><th>Last action</th></tr></thead>
              <tbody>
                {page.slice.map((a) => {
                  const last = a.audit[a.audit.length - 1];
                  return (
                    <tr key={a.id} className="click" onClick={() => setParams({ alert: a.id })}>
                      <td className="nowrap">{formatDateTime(a.raisedAt)}<span className="sub">{timeAgo(a.raisedAt, now)}</span></td>
                      <td><b>{a.vehicleId}</b><span className="sub">{VEHICLE_BY_ID[a.vehicleId].name}</span></td>
                      <td style={{ maxWidth: 380 }}><b style={{ fontWeight: 500 }}>{a.title}</b><span className="sub" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 380 }}>{a.detail}</span></td>
                      <td>{a.category}</td>
                      <td><SeverityBadge s={a.severity} /></td>
                      <td><AlertStateBadge s={a.state} /></td>
                      <td>{a.conditionActive ? <Badge tone="red" dot>Present</Badge> : <span className="faint">Cleared {a.clearedAt ? timeAgo(a.clearedAt, now) : ''}</span>}</td>
                      <td className="muted" style={{ fontSize: 12 }}>{last.action} · {last.actor}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {shown.length === 0 && <div className="ev-empty">No alerts match the filters.</div>}
          </div>
          <Pager {...page} />
        </Panel>
      )}

      {tab === 'dtcs' && (
        <div className="ev-stack">
          <Panel flush title="Diagnostic trouble codes" sub="Read from J1939 DM1 broadcasts (BMS, VCU, MCU) and charger stop codes. Click a code for its occurrence history and freeze-frame.">
            <DtcTable dtcs={dtcs} onSelect={setDtcSel} selected={dtcSel?.id} />
          </Panel>
          <Callout tone="slate" icon={<Info size={15} />}>Severity comes only from the OEM mapping. Codes without an OEM severity stay <b>Unclassified</b>. Codes without a description show “Pending OEM description”. Safety-critical severity is never inferred.</Callout>
        </div>
      )}

      {tab === 'summary' && (
        <Panel flush title="Vehicle-wise fault summary" sub="Last 14 days">
          <div className="ev-table-wrap">
            <table className="ev-table">
              <thead><tr><th>Vehicle</th><th className="r">Active DTCs</th><th className="r">Distinct codes</th><th className="r">Occurrences</th><th className="r">Alerts raised</th><th className="r">Open alerts</th><th>Most frequent</th><th>By ECU</th></tr></thead>
              <tbody>
                {rows.map((r) => {
                  const ds = dtcs.filter((d) => d.vehicleId === r.vehicle.id);
                  const as = alerts.filter((a) => a.vehicleId === r.vehicle.id);
                  const top = ds.slice().sort((a, b) => b.occurrences - a.occurrences)[0];
                  const byEcu = ds.reduce<Record<string, number>>((m, d) => ({ ...m, [d.def.ecu]: (m[d.def.ecu] ?? 0) + d.occurrences }), {});
                  return (
                    <tr key={r.vehicle.id}>
                      <td><b>{r.vehicle.id}</b><span className="sub">{r.vehicle.name}</span></td>
                      <td className="r">{ds.filter((d) => d.active).length ? <Badge tone="red">{ds.filter((d) => d.active).length}</Badge> : <span className="faint">0</span>}</td>
                      <td className="r num">{ds.length}</td>
                      <td className="r num">{ds.reduce((s, d) => s + d.occurrences, 0)}</td>
                      <td className="r num">{as.length}</td>
                      <td className="r num">{as.filter((a) => a.state !== 'CLEARED').length}</td>
                      <td style={{ fontSize: 12.5 }}>{top ? `${top.def.ecu} ${dtcCode(top.def)} ×${top.occurrences}` : <span className="faint">—</span>}</td>
                      <td>{Object.entries(byEcu).map(([e, n]) => <Badge key={e} tone="slate">{e} {n}</Badge>)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {tab === 'rules' && <RuleBuilder />}

      {openAlert && <AlertDrawer a={openAlert} onClose={() => setParams({})} />}
      {dtcSel && <DtcDrawer d={dtcSel} onClose={() => setDtcSel(null)} />}
    </div>
  );
}

function AlertDrawer({ a, onClose }: { a: AlertRecord; onClose: () => void }) {
  const user = useAuth((s) => s.user);
  const nav = useNavigate();
  const [note, setNote] = useState('');
  useEngineStore((s) => s.version);
  const { engine } = useFleet();
  const actor = user?.username ?? 'demo';
  const act = (fn: () => void) => { fn(); useEngineStore.getState().bump(); setNote(''); };
  return (
    <Drawer open onClose={onClose} width={520} title={a.title} sub={`${a.vehicleId} · ${VEHICLE_BY_ID[a.vehicleId].name} · ${a.id}`}>
      <div className="ev-stack">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><AlertStateBadge s={a.state} /><SeverityBadge s={a.severity} /><Badge tone="slate">{a.category}</Badge>{a.conditionActive ? <Badge tone="red" dot>Condition present</Badge> : <Badge tone="green">Condition cleared</Badge>}</div>
        <div style={{ fontSize: 13.5 }}>{a.detail}</div>
        <dl className="ev-kv">
          <dt>Raised</dt><dd>{formatDateTime(a.raisedAt)}</dd>
          <dt>Condition cleared</dt><dd>{a.clearedAt ? formatDateTime(a.clearedAt) : '—'}</dd>
          <dt>Duration</dt><dd>{formatDuration((a.clearedAt ?? engine.simTime) - a.raisedAt)}</dd>
        </dl>
        {a.state !== 'CLEARED' && (
          <div className="ev-card" style={{ padding: 14 }}>
            <label className="ev-label">Operator note (optional)</label>
            <input className="ev-input" style={{ width: '100%', marginBottom: 10 }} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Called site supervisor, vehicle sent to bay" />
            <div style={{ display: 'flex', gap: 8 }}>
              {a.state === 'ACTIVE' && <button className="ev-btn ev-btn--primary" onClick={() => act(() => engine.acknowledge(a.id, actor, note || undefined))}>Acknowledge</button>}
              <button className="ev-btn" disabled={a.conditionActive} title={a.conditionActive ? 'Cannot clear while the condition is still present' : undefined} onClick={() => act(() => engine.clear(a.id, actor))}>Clear</button>
              <button className="ev-btn ev-btn--ghost" onClick={() => nav(`/app/vehicles/${a.vehicleId}`)}>Open vehicle</button>
            </div>
          </div>
        )}
        <div>
          <div className="ev-label">Audit trail</div>
          <div style={{ borderLeft: '2px solid var(--ev-border)', marginLeft: 6, paddingLeft: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {a.audit.slice().sort((x, y) => x.t - y.t).map((e, i) => (
              <div key={i} style={{ position: 'relative' }}>
                <span style={{ position: 'absolute', left: -20, top: 4, width: 10, height: 10, borderRadius: '50%', background: e.action.includes('Ack') ? 'var(--ev-orange)' : e.action.includes('Clear') ? 'var(--ev-green)' : 'var(--ev-red)' }} />
                <div style={{ fontSize: 13, fontWeight: 500 }}>{e.action} <span className="muted" style={{ fontWeight: 400 }}>by {e.actor}</span></div>
                <div className="faint" style={{ fontSize: 11.5 }}>{formatDateTime(e.t)}{e.note ? ` · ${e.note}` : ''}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Drawer>
  );
}

function DtcDrawer({ d, onClose }: { d: DtcRecord; onClose: () => void }) {
  const { engine } = useFleet();
  const occ = engine.occurrences.filter((o) => o.dtcId === d.id).slice(-20).reverse();
  const snap = d.snapshot;
  return (
    <Drawer open onClose={onClose} width={640} title={`${d.def.ecu} · ${dtcCode(d.def)}`} sub={`${d.vehicleId} · ${VEHICLE_BY_ID[d.vehicleId].name}`}>
      <div className="ev-stack">
        <div style={{ display: 'flex', gap: 8 }}>{d.active ? <Badge tone="red" dot>Active</Badge> : <Badge tone="slate">Inactive</Badge>}<SeverityBadge s={d.def.severity} />{d.def.lamp && <Badge tone="orange">Lamp: {d.def.lamp}</Badge>}</div>
        <div style={{ fontSize: 14 }}>{d.def.description ?? <i className="faint">{dtcDescription(d.def)}</i>}</div>
        <dl className="ev-kv">
          <dt>SPN / FMI</dt><dd className="mono">{d.def.spn} / {d.def.fmi}</dd>
          <dt>First seen</dt><dd>{formatDateTime(d.firstSeen)}</dd>
          <dt>Last seen</dt><dd>{formatDateTime(d.lastSeen)}</dd>
          <dt>Occurrences</dt><dd>{d.occurrences}</dd>
        </dl>
        <Panel title="Freeze-frame snapshot" sub="Decoded signals ±5 minutes around the latest occurrence (feature: fault context)" flush>
          {snap.length > 1 ? (
            <div style={{ padding: '8px 10px 0' }}>
              <TimeSeries height={170} data={snap as unknown as Record<string, number | null>[]} series={[{ key: 'speed', name: 'Speed', color: CHART.green, unit: 'km/h' }, { key: 'inverterTemp', name: 'Inverter', color: CHART.red, unit: '°C' }, { key: 'battTmax', name: 'Batt max', color: CHART.purple, unit: '°C' }, { key: 'soc', name: 'SOC', color: CHART.blue, unit: '%', axis: 'right' }]} digits={0} />
              <table className="ev-table ev-table--compact" style={{ marginTop: 6 }}>
                <thead><tr><th>Time</th><th className="r">SOC</th><th className="r">Pack V</th><th className="r">Pack I</th><th className="r">Speed</th><th className="r">Inv °C</th><th className="r">Batt max</th><th>VCU</th></tr></thead>
                <tbody>{snap.map((s: Telemetry) => <tr key={s.t}><td className="nowrap">{formatDateTime(s.t)}</td><td className="r num">{fmtNum(s.soc, 1)}</td><td className="r num">{fmtNum(s.packV, 0)}</td><td className="r num">{fmtNum(s.packI, 0)}</td><td className="r num">{fmtNum(s.speed, 1)}</td><td className="r num">{s.inverterTemp ?? '—'}</td><td className="r num">{s.battTmax ?? '—'}</td><td className="mono">{s.vcuState}</td></tr>)}</tbody>
              </table>
            </div>
          ) : <div className="ev-empty">No snapshot captured</div>}
        </Panel>
        <div>
          <div className="ev-label">Occurrence history (latest 20)</div>
          <table className="ev-table ev-table--compact"><thead><tr><th>Start</th><th>End</th><th className="r">Duration</th></tr></thead>
            <tbody>{occ.map((o, i) => <tr key={i}><td>{formatDateTime(o.start)}</td><td>{o.end ? formatDateTime(o.end) : <Badge tone="red" dot>Active</Badge>}</td><td className="r">{formatDuration((o.end ?? engine.simTime) - o.start)}</td></tr>)}</tbody>
          </table>
        </div>
      </div>
    </Drawer>
  );
}

function RuleBuilder() {
  const { rows } = useFleet();
  const th = useThresholds((s) => s.thresholds);
  const update = useThresholds((s) => s.update);
  const [sig, setSig] = useState<RuleSignal>('soc');
  const def = RULE_SIGNALS.find((s) => s.key === sig)!;
  const preset: Record<RuleSignal, [number, number]> = { soc: [th.lowSoc, th.lowSocClear], battTmax: [th.battTempHigh, th.battTempClear], inverterTemp: [th.inverterTempHigh, th.inverterTempClear], motorTemp: [th.motorTempHigh, th.motorTempClear], packV: [560, 570], packI: [400, 380] };
  const [threshold, setThreshold] = useState(preset[sig][0]);
  const [clear, setClear] = useState(preset[sig][1]);
  const [minDur, setMinDur] = useState(0);
  const [focus, setFocus] = useState(rows[0].vehicle.id);
  const [saved, setSaved] = useState('');
  const pickSig = (s: RuleSignal) => { setSig(s); setThreshold(preset[s][0]); setClear(preset[s][1]); setSaved(''); };
  const result = useMemo(() => rows.map((r) => ({
    r,
    with: backtest(r.rt.detail, sig, def.dir, threshold, clear, minDur),
    without: backtest(r.rt.detail, sig, def.dir, threshold, threshold + (def.dir === 'below' ? 0.001 : -0.001), 0),
  })), [rows.length, sig, threshold, clear, minDur]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = result.reduce((s, x) => s + x.with.length, 0);
  const totalNo = result.reduce((s, x) => s + x.without.length, 0);
  const fr = rows.find((r) => r.vehicle.id === focus)!;
  const focusEvents = result.find((x) => x.r.vehicle.id === focus)?.with ?? [];
  const canSave = ['soc', 'battTmax', 'inverterTemp', 'motorTemp'].includes(sig);
  const save = () => {
    const map: Record<string, [keyof typeof th, keyof typeof th]> = { soc: ['lowSoc', 'lowSocClear'], battTmax: ['battTempHigh', 'battTempClear'], inverterTemp: ['inverterTempHigh', 'inverterTempClear'], motorTemp: ['motorTempHigh', 'motorTempClear'] };
    const [a, b] = map[sig];
    update({ [a]: threshold, [b]: clear });
    setSaved('Saved. New thresholds apply to live data from now on; history is not rewritten.');
  };
  const invalidHyst = def.dir === 'below' ? clear < threshold : clear > threshold;

  return (
    <div className="ev-grid" style={{ gridTemplateColumns: '360px minmax(0,1fr)' }}>
      <Panel title="Rule definition" sub="Backtested against the last 48 h of decoded data" icon={<FlaskConical size={15} />}>
        <div className="ev-stack" style={{ gap: 12 }}>
          <div><label className="ev-label">Signal</label><select className="ev-select" style={{ width: '100%' }} value={sig} onChange={(e) => pickSig(e.target.value as RuleSignal)}>{RULE_SIGNALS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select></div>
          <div><label className="ev-label">Trigger when value is {def.dir} ({def.unit})</label><input className="ev-input" type="number" style={{ width: '100%' }} value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} /></div>
          <div><label className="ev-label">Clear when value returns {def.dir === 'below' ? 'to or above' : 'to or below'} ({def.unit}) · hysteresis</label><input className="ev-input" type="number" style={{ width: '100%', borderColor: invalidHyst ? 'var(--ev-red)' : undefined }} value={clear} onChange={(e) => setClear(Number(e.target.value))} /></div>
          <div><label className="ev-label">Minimum duration (minutes)</label><input className="ev-input" type="number" min={0} style={{ width: '100%' }} value={minDur} onChange={(e) => setMinDur(Number(e.target.value))} /></div>
          <div className="ev-card" style={{ padding: 12, background: 'var(--ev-surface-soft)' }}>
            <div style={{ fontSize: 12, color: 'var(--ev-text-muted)' }}>Would have raised</div>
            <div style={{ font: '700 26px var(--ev-font)' }}>{total} alerts</div>
            <div className="muted" style={{ fontSize: 12 }}>without hysteresis: <b>{totalNo}</b> ({totalNo > total ? `${totalNo - total} fewer flapping alerts` : 'no flapping'})</div>
          </div>
          <button className="ev-btn ev-btn--primary" disabled={!canSave || invalidHyst} onClick={save}><Save size={14} /> Save as fleet threshold</button>
          {!canSave && <div className="faint" style={{ fontSize: 11.5 }}>Voltage and current limits need OEM-approved operating ranges before they can be saved (brief §10).</div>}
          {saved && <div style={{ color: 'var(--ev-green)', fontSize: 12.5 }}>{saved}</div>}
        </div>
      </Panel>
      <div className="ev-stack">
        <Panel title="Backtest by vehicle" flush>
          <div className="ev-table-wrap">
            <table className="ev-table ev-table--compact">
              <thead><tr><th>Vehicle</th><th className="r">Alerts (with hysteresis)</th><th className="r">Without hysteresis</th><th className="r">Total time in alert</th><th className="r">Worst value</th></tr></thead>
              <tbody>
                {result.map((x) => (
                  <tr key={x.r.vehicle.id} className={`click ${focus === x.r.vehicle.id ? 'sel' : ''}`} onClick={() => setFocus(x.r.vehicle.id)}>
                    <td><b>{x.r.vehicle.id}</b> <span className="faint">{x.r.model.id}</span></td>
                    <td className="r num">{x.r.tel?.[sig] === null ? <span className="faint">signal N/A</span> : x.with.length}</td>
                    <td className="r num">{x.without.length}</td>
                    <td className="r num">{formatDuration(x.with.reduce((s, e) => s + ((e.end ?? x.r.rt.detail[x.r.rt.detail.length - 1]?.t ?? e.start) - e.start), 0))}</td>
                    <td className="r num">{x.with.length ? `${fmtNum(def.dir === 'below' ? Math.min(...x.with.map((e) => e.peak)) : Math.max(...x.with.map((e) => e.peak)), 1)} ${def.unit}` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel title={`${focus} · ${def.label}`} sub="Shaded bands = periods the rule would have been in alert">
          <TimeSeries height={220} multiDay data={fr.rt.detail as unknown as Record<string, number | null>[]} series={[{ key: sig, name: def.label, color: CHART.primary, unit: def.unit }]}
            refLines={[{ y: threshold, label: `Trigger ${threshold}` }, { y: clear, label: `Clear ${clear}`, color: CHART.green }]}
            bands={focusEvents.map((e) => ({ x1: e.start, x2: e.end ?? fr.rt.detail[fr.rt.detail.length - 1].t, color: CHART.red }))} />
        </Panel>
      </div>
    </div>
  );
}
