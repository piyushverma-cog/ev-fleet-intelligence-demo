import { useMemo, useRef, useState } from 'react';
import { Binary, Download, Upload, CheckCircle2, Clock, HelpCircle, Network, Search, FileCode2, Info } from 'lucide-react';
import { KpiCard } from '@/components/common/KpiCard';
import { Callout, Panel, Tabs } from '@/components/common/Panel';
import { Badge } from '@/components/common/Badges';
import { Drawer } from '@/components/common/Drawer';
import { MESSAGES, SUBNETS, ECU_BY_SA, type MessageDef, type SignalDef, type Validation } from '@/sim/dbc';
import { buildId, hex, unpackRaw } from '@/sim/j1939';
import { MODELS, VEHICLES } from '@/sim/catalog';
import { encodeMessage } from '@/sim/frames';
import { exportDbc, parseDbc, type ParsedMessage } from '@/sim/dbcText';
import { getEngine } from '@/sim/engine';
import { fmtNum } from '@/utils/format';
import type { SignalKey } from '@/domain/types';

type Tab = 'register' | 'matrix' | 'dbc';
const VAL_TONE: Record<Validation, 'green' | 'orange' | 'slate'> = { 'Validated (sample log)': 'green', 'Decoded – awaiting OEM sign-off': 'orange', 'Pending OEM definition': 'slate' };

interface Row { m: MessageDef; s: SignalDef }

export function SignalsPage() {
  const [tab, setTab] = useState<Tab>('register');
  const [q, setQ] = useState('');
  const [net, setNet] = useState('all');
  const [val, setVal] = useState('all');
  const [sel, setSel] = useState<Row | null>(null);
  const all: Row[] = MESSAGES.flatMap((m) => m.signals.map((s) => ({ m, s })));
  const shown = all.filter((r) => (net === 'all' || r.m.subnet === net) && (val === 'all' || r.s.validation === val) && (!q || `${r.m.name} ${r.m.key} ${r.s.name} ${ECU_BY_SA[r.m.sa]?.short} ${r.m.pgn}`.toLowerCase().includes(q.toLowerCase())));
  const count = (v: Validation) => all.filter((r) => r.s.validation === v).length;

  return (
    <div>
      <div className="ev-kpi-row" style={{ gridTemplateColumns: 'repeat(6, minmax(0,1fr))' }}>
        <KpiCard icon={Network} tone="primary" label="CAN subnets" value={SUBNETS.length} sub="PT 500k · BODY 250k · CHG 250k" />
        <KpiCard icon={FileCode2} tone="blue" label="Messages" value={MESSAGES.length} sub={`${MESSAGES.filter((m) => m.standard.startsWith('SAE')).length} SAE J1939 standard PGNs`} />
        <KpiCard icon={Binary} tone="purple" label="Signals" value={all.length} sub={`${all.filter((r) => r.s.key).length} used by the platform`} />
        <KpiCard icon={CheckCircle2} tone="green" label="Validated" value={count('Validated (sample log)')} sub="Against sample CAN log" onClick={() => setVal('Validated (sample log)')} selected={val === 'Validated (sample log)'} />
        <KpiCard icon={Clock} tone="orange" label="Awaiting OEM sign-off" value={count('Decoded – awaiting OEM sign-off')} sub="Decoded, not yet confirmed" onClick={() => setVal('Decoded – awaiting OEM sign-off')} selected={val === 'Decoded – awaiting OEM sign-off'} />
        <KpiCard icon={HelpCircle} tone="slate" label="Pending OEM definition" value={count('Pending OEM definition')} sub="Not displayed in dashboards" onClick={() => setVal('Pending OEM definition')} selected={val === 'Pending OEM definition'} />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'register', label: 'Signal mapping register' }, { id: 'matrix', label: 'Availability matrix' }, { id: 'dbc', label: 'DBC import / export' }]} />

      {tab === 'register' && (
        <Panel flush title="CAN signal mapping register" sub="Brief §8 fields for every signal · DEMO mapping – replace with the OEM DBC / signal list"
          actions={<>
            <span className="ev-input-search"><Search size={14} /><input className="ev-input" placeholder="Search signal, message, PGN…" value={q} onChange={(e) => setQ(e.target.value)} /></span>
            <select className="ev-select" value={net} onChange={(e) => setNet(e.target.value)}><option value="all">All subnets</option>{SUBNETS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
            <select className="ev-select" value={val} onChange={(e) => setVal(e.target.value)}><option value="all">All validation states</option>{(Object.keys(VAL_TONE) as Validation[]).map((v) => <option key={v}>{v}</option>)}</select>
          </>}>
          <div className="ev-table-wrap" style={{ maxHeight: 'calc(100vh - 330px)' }}>
            <table className="ev-table ev-table--compact">
              <thead><tr><th>Net</th><th>ECU</th><th>CAN ID</th><th>PGN</th><th>Message</th><th>Signal</th><th className="r">Start|Len</th><th>Order</th><th className="r">Factor</th><th className="r">Offset</th><th>Unit</th><th>Range</th><th className="r">Cycle</th><th>Availability</th><th>Validation</th></tr></thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={`${r.m.key}.${r.s.name}`} className="click" onClick={() => setSel(r)}>
                    <td><Badge tone={r.m.subnet === 'PT' ? 'blue' : r.m.subnet === 'BODY' ? 'teal' : 'orange'}>{r.m.subnet}</Badge></td>
                    <td><b>{ECU_BY_SA[r.m.sa]?.short}</b></td>
                    <td className="mono">0x{hex(buildId(r.m.priority, r.m.pgn, r.m.sa, r.m.da), 8)}</td>
                    <td className="mono">{r.m.pgn}</td>
                    <td style={{ fontSize: 12.5 }}>{r.m.name}</td>
                    <td><b style={{ fontWeight: 500 }}>{r.s.name}</b>{r.s.spn && <span className="sub">SPN {r.s.spn}</span>}</td>
                    <td className="r mono">{r.s.startBit}|{r.s.length}</td>
                    <td style={{ fontSize: 12 }}>Intel {r.s.signed ? 'signed' : 'unsigned'}</td>
                    <td className="r mono">{+r.s.factor.toPrecision(4)}</td>
                    <td className="r mono">{r.s.offset}</td>
                    <td>{r.s.unit}</td>
                    <td className="mono" style={{ fontSize: 11.5 }}>{r.s.min}…{r.s.max}</td>
                    <td className="r mono">{r.m.cycleMs} ms</td>
                    <td style={{ fontSize: 12 }}>{r.s.availability}</td>
                    <td><Badge tone={VAL_TONE[r.s.validation]}>{r.s.validation.split(' (')[0].split(' –')[0]}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {tab === 'matrix' && <Matrix />}
      {tab === 'dbc' && <DbcTools />}
      {sel && <SignalDrawer r={sel} onClose={() => setSel(null)} />}
    </div>
  );
}

function SignalDrawer({ r, onClose }: { r: Row; onClose: () => void }) {
  // sample raw frame from the first live vehicle whose model carries this message
  const v = VEHICLES.find((x) => MODELS.find((m) => m.id === x.modelId)!.messages.includes(r.m.key) && getEngine().runtime(x.id).live);
  const rt = v ? getEngine().runtime(v.id) : null;
  const sample = useMemo(() => {
    if (!rt?.live) return null;
    const data = encodeMessage(r.m, Object.fromEntries(r.m.signals.map((s) => [s.name, s.key && rt.live && typeof rt.live[s.key as keyof typeof rt.live] === 'number' ? (rt.live[s.key as keyof typeof rt.live] as number) : s.min])));
    return data;
  }, [r, rt]);
  const raw = sample ? unpackRaw(sample, r.s) : null;
  return (
    <Drawer open onClose={onClose} width={560} title={r.s.name} sub={`${r.m.name} · ${r.m.standard}`}>
      <div className="ev-stack">
        <div style={{ display: 'flex', gap: 8 }}><Badge tone={VAL_TONE[r.s.validation]}>{r.s.validation}</Badge>{r.s.key ? <Badge tone="primary">Platform field: {r.s.key}</Badge> : <Badge tone="slate">Not used in dashboards</Badge>}</div>
        <dl className="ev-kv">
          <dt>ECU / network</dt><dd>{ECU_BY_SA[r.m.sa]?.name} · {SUBNETS.find((s) => s.id === r.m.subnet)!.name}</dd>
          <dt>CAN ID / frame</dt><dd className="mono">0x{hex(buildId(r.m.priority, r.m.pgn, r.m.sa, r.m.da), 8)} · extended 29-bit</dd>
          <dt>PGN / priority</dt><dd className="mono">{r.m.pgn} (0x{hex(r.m.pgn, 4)}) · P{r.m.priority}</dd>
          {r.s.spn && <><dt>SPN</dt><dd className="mono">{r.s.spn}</dd></>}
          <dt>Bit layout</dt><dd className="mono">start {r.s.startBit}, length {r.s.length}, Intel (little-endian), {r.s.signed ? 'signed' : 'unsigned'}</dd>
          <dt>Scaling</dt><dd className="mono">physical = raw × {r.s.factor} + ({r.s.offset}) {r.s.unit}</dd>
          <dt>Valid range</dt><dd className="mono">{r.s.min} … {r.s.max} {r.s.unit}</dd>
          <dt>Cycle / timeout</dt><dd>{r.m.cycleMs} ms / {r.m.timeoutMs} ms</dd>
          <dt>Availability</dt><dd>{r.s.availability}</dd>
          <dt>Document ref.</dt><dd>{r.m.docRef} · decoding v0.3</dd>
          {r.s.enumMap && <><dt>States</dt><dd>{Object.entries(r.s.enumMap).map(([k, v]) => `${k} = ${v}`).join(' · ')}</dd></>}
          {r.s.comment && <><dt>Note</dt><dd>{r.s.comment}</dd></>}
        </dl>
        <Panel title="Sample raw frame → decoded value" sub={v ? `Live encoding from ${v.id}` : 'No live vehicle carries this message'}>
          {sample ? (
            <div className="ev-stack" style={{ gap: 10 }}>
              <div className="mono" style={{ fontSize: 15, letterSpacing: '0.05em' }}>{Array.from(sample).map((b) => hex(b)).join(' ')}</div>
              <div className="ev-formula">raw = {raw} → {raw} × {r.s.factor} + ({r.s.offset}) = <b>{r.s.enumMap ? r.s.enumMap[raw!] ?? raw : `${fmtNum(raw! * r.s.factor + r.s.offset, 3)} ${r.s.unit}`}</b></div>
            </div>
          ) : <div className="faint">—</div>}
        </Panel>
      </div>
    </Drawer>
  );
}

const PLATFORM_SIGNALS: { key: SignalKey; label: string; states: [boolean, boolean, boolean, boolean] }[] = [
  { key: 'soc', label: 'SOC', states: [true, true, true, true] },
  { key: 'soh', label: 'SOH', states: [true, true, true, true] },
  { key: 'packV', label: 'Pack voltage', states: [true, true, true, true] },
  { key: 'packI', label: 'Pack current', states: [true, true, true, true] },
  { key: 'battTmax', label: 'Battery temp (min/max)', states: [true, true, true, true] },
  { key: 'speed', label: 'Vehicle speed', states: [true, true, false, false] },
  { key: 'odometer', label: 'Odometer', states: [true, true, false, true] },
  { key: 'vehicleState', label: 'Vehicle / ready state', states: [true, true, true, true] },
  { key: 'driveMode', label: 'Drive mode', states: [true, true, false, false] },
  { key: 'motorRpm', label: 'Motor speed', states: [true, true, false, false] },
  { key: 'motorTorque', label: 'Motor torque', states: [true, true, false, false] },
  { key: 'motorTemp', label: 'Motor / inverter temp', states: [true, true, false, true] },
  { key: 'energyRemaining', label: 'Remaining energy', states: [true, true, true, true] },
  { key: 'cumDischarge', label: 'Energy counters', states: [true, true, true, true] },
  { key: 'cumRegen', label: 'Regen counter', states: [true, false, false, false] },
  { key: 'chargeState', label: 'Charging state / V / I', states: [false, false, false, true] },
  { key: 'isolation', label: 'Isolation resistance', states: [true, true, false, true] },
];

function Matrix() {
  const yes = <span style={{ color: 'var(--ev-green)', fontWeight: 700 }}>✓</span>;
  const no = <span className="faint">—</span>;
  return (
    <div className="ev-stack">
      <Panel flush title="Signal availability by vehicle model" sub="Each model has its own signal map. Unexposed signals are shown as unavailable, never simulated.">
        <table className="ev-table">
          <thead><tr><th>Platform signal</th>{MODELS.map((m) => <th key={m.id} className="c">{m.id}<span style={{ display: 'block', fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}>{m.type}</span></th>)}<th className="c">Driving</th><th className="c">Stationary</th><th className="c">Key-off</th><th className="c">Charging</th></tr></thead>
          <tbody>{PLATFORM_SIGNALS.map((s) => (
            <tr key={s.key}><td><b style={{ fontWeight: 500 }}>{s.label}</b></td>{MODELS.map((m) => <td key={m.id} className="c">{m.signals.includes(s.key) ? yes : <Badge tone="slate">N/A</Badge>}</td>)}{s.states.map((x, i) => <td key={i} className="c">{x ? yes : no}</td>)}</tr>
          ))}</tbody>
        </table>
      </Panel>
      <Callout tone="blue" icon={<Info size={15} />}>Vehicle-state availability is a <b>demo assumption</b>. It must be confirmed from OEM sample logs captured during key-on, driving, charging and fault conditions (brief §14).</Callout>
    </div>
  );
}

function DbcTools() {
  const file = useRef<HTMLInputElement>(null);
  const [parsed, setParsed] = useState<{ name: string; msgs: ParsedMessage[] } | null>(null);
  const download = () => {
    const blob = new Blob([exportDbc()], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'cognecto_ev_fleet_demo_v0.3.dbc';
    a.click();
  };
  const onFile = async (f: File) => setParsed({ name: f.name, msgs: parseDbc(await f.text()) });
  const known = new Set(MESSAGES.map((m) => buildId(m.priority, m.pgn, m.sa, m.da)));
  return (
    <div className="ev-stack">
      <div className="ev-grid ev-grid-2">
        <Panel title="Export current register" sub="Vector DBC format · use it to review the demo mapping with the OEM" icon={<Download size={15} />}>
          <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>Generates a DBC with all {MESSAGES.length} messages, scaling, ranges, units and value tables. Load it into CANalyzer, SavvyCAN or cantools to cross-check against OEM tools.</p>
          <button className="ev-btn ev-btn--primary" onClick={download}><Download size={14} /> Download .dbc</button>
        </Panel>
        <Panel title="Import OEM DBC" sub="Parsed in the browser · nothing is uploaded" icon={<Upload size={15} />}>
          <div onClick={() => file.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (e.dataTransfer.files[0]) onFile(e.dataTransfer.files[0]); }}
            style={{ border: '2px dashed var(--ev-border-strong)', borderRadius: 12, padding: 28, textAlign: 'center', cursor: 'pointer', background: 'var(--ev-surface-soft)' }}>
            <Upload size={22} color="var(--ev-primary)" />
            <div style={{ fontWeight: 600, marginTop: 6 }}>Drop a .dbc file or click to browse</div>
            <div className="faint" style={{ fontSize: 12 }}>Messages and signals are diffed against the current register</div>
            <input ref={file} type="file" accept=".dbc,.txt" hidden onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          </div>
        </Panel>
      </div>
      {parsed && (
        <Panel flush title={`Parsed ${parsed.name}`} sub={`${parsed.msgs.length} messages · ${parsed.msgs.reduce((s, m) => s + m.signals.length, 0)} signals · ${parsed.msgs.filter((m) => known.has(m.id)).length} match existing IDs`}>
          <div className="ev-table-wrap" style={{ maxHeight: 420 }}>
            <table className="ev-table ev-table--compact">
              <thead><tr><th>CAN ID</th><th>Message</th><th>Sender</th><th className="r">Signals</th><th>Status vs register</th><th>Signals (start|len, scale)</th></tr></thead>
              <tbody>{parsed.msgs.map((m) => (
                <tr key={m.id + m.name}><td className="mono">0x{hex(m.id, 8)}</td><td><b>{m.name}</b></td><td>{m.sender}</td><td className="r">{m.signals.length}</td>
                  <td>{known.has(m.id) ? <Badge tone="green">Matches ID</Badge> : <Badge tone="blue">New message</Badge>}</td>
                  <td className="mono" style={{ fontSize: 11 }}>{m.signals.slice(0, 4).map((s) => `${s.name} ${s.startBit}|${s.length} ×${s.factor}`).join(' · ')}{m.signals.length > 4 ? ' …' : ''}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </Panel>
      )}
      <Callout tone="slate" icon={<Info size={15} />}>In production, an imported DBC goes through review. Each signal needs an OEM-approved definition, a sample raw frame with its decoded test value, and sign-off before dashboards use it.</Callout>
    </div>
  );
}
