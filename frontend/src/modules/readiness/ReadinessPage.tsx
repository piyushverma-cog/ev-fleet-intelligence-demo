import { useState } from 'react';
import { CheckCircle2, Circle, Clock, CircleDashed, ArrowRight, Truck, Cpu, Binary, CloudUpload, Server, LayoutDashboard, Ban, Info } from 'lucide-react';
import { Callout, Panel } from '@/components/common/Panel';
import { Badge } from '@/components/common/Badges';

type St = 'done' | 'review' | 'pending' | 'demo';
const ST: Record<St, { label: string; tone: 'green' | 'orange' | 'slate' | 'purple'; icon: typeof Circle }> = {
  done: { label: 'Received', tone: 'green', icon: CheckCircle2 },
  review: { label: 'In review', tone: 'orange', icon: Clock },
  pending: { label: 'Pending', tone: 'slate', icon: CircleDashed },
  demo: { label: 'Demo assumption', tone: 'purple', icon: Circle },
};

const INITIAL: { id: string; item: string; owner: string; why: string; status: St }[] = [
  { id: 'make', item: 'EV make, model, variant and equipment application', owner: 'Customer', why: 'Selects the signal map and the operating context per vehicle model.', status: 'review' },
  { id: 'arch', item: 'CAN architecture diagram & accessible connector / gateway', owner: 'Customer / OEM', why: 'Confirms which subnets (powertrain, body, charging) the telematics device can listen to.', status: 'pending' },
  { id: 'dbc', item: 'DBC file or complete signal list (BMS, VCU, MCU, inverter, charger)', owner: 'OEM', why: 'Replaces the demo mapping. Nothing is shown as live until it is mapped.', status: 'pending' },
  { id: 'bitrate', item: 'Bitrate, CAN / CAN-FD, IDs, scaling, units, message frequencies', owner: 'OEM', why: 'Device configuration, timeout rules and data-quality checks.', status: 'demo' },
  { id: 'dtc', item: 'DTC list with descriptions and severity mapping', owner: 'OEM', why: 'Without it codes stay “Pending OEM description / Unclassified”.', status: 'pending' },
  { id: 'avail', item: 'Signal availability matrix: driving, stationary, key-off, charging', owner: 'OEM', why: 'Sets what “unavailable” means in each vehicle state.', status: 'demo' },
  { id: 'perm', item: 'Permission for passive CAN acquisition & device installation', owner: 'Customer / OEM', why: 'Read-only, listen-only installation approval.', status: 'review' },
  { id: 'log', item: 'Sample CAN logs: key-on, driving, charging, fault', owner: 'Customer', why: 'Validates every decoded signal against a known value.', status: 'pending' },
  { id: 'cap', item: 'Battery capacity / chemistry & OEM operating thresholds', owner: 'OEM', why: 'Needed for range estimates and alert limits. Demo defaults until supplied.', status: 'done' },
];

const PATH = [
  { icon: Truck, t: 'Vehicle CAN network', d: 'BMS · VCU · MCU · charger', s: 'pending' as St },
  { icon: Cpu, t: 'Approved CAN interface', d: 'Listen-only telematics device', s: 'review' as St },
  { icon: Binary, t: 'Signal decoding', d: 'DBC / OEM signal map', s: 'demo' as St },
  { icon: CloudUpload, t: 'Secure transport', d: 'TLS, store-and-forward buffering', s: 'done' as St },
  { icon: Server, t: 'Validation & calculations', d: 'Range checks · energy · trips', s: 'done' as St },
  { icon: LayoutDashboard, t: 'Dashboards, alerts, reports', d: 'This prototype', s: 'done' as St },
];

const PHASES = [
  { n: 1, t: 'Demo foundation', d: 'Fleet overview, vehicle detail, sample CAN feed, SOC, V/I, temperature, speed, odometer, status, map, basic alerts.', s: 'Shown in demo' },
  { n: 2, t: 'Energy & charging', d: 'Energy counters / power integration, km/kWh, range estimate, charging state and session history.', s: 'Shown in demo' },
  { n: 3, t: 'Fleet operations', d: 'Trips, operating/stopped/charging time, utilisation, site/geofence view, downloadable reports.', s: 'Shown in demo' },
  { n: 4, t: 'Advanced analytics', d: 'Historical trends, anomaly rules, vehicle benchmarking, battery trend analytics. Predictive claims need validated data.', s: 'Preview (rule-based)' },
];

const EXCLUDED = [
  'Individual cell voltages / cell temperatures (unless the BMS exposes them on the accessible CAN network)',
  'True SOH, remaining useful life, cycle count or degradation % (unless BMS-provided or validated long-term)',
  'Exact remaining range (Cognecto range is an estimate)',
  'Payload, load weight, hydraulic work, attachment status, productivity',
  'Driver identity, driver behaviour, operator authentication',
  'Grid energy, tariffs, charging losses, billing-grade energy (needs charger / meter API)',
  'Predictive failure diagnosis or guaranteed breakdown prevention',
  'Remote charging control, balancing, ECU parameter changes, firmware updates, immobilisation – any write command',
  'Safety-critical battery protection or replacing OEM BMS/VCU warnings',
];

export function ReadinessPage() {
  const [items, setItems] = useState(INITIAL);
  const done = items.filter((i) => i.status === 'done').length;
  const cycle = (id: string) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, status: (['pending', 'review', 'done', 'demo'] as St[])[((['pending', 'review', 'done', 'demo'] as St[]).indexOf(x.status) + 1) % 4] } : x)));
  return (
    <div className="ev-stack">
      <Panel title="Integration data path" sub="From vehicle CAN to dashboards: status of each link">
        <div style={{ display: 'flex', alignItems: 'stretch', gap: 8, overflowX: 'auto' }}>
          {PATH.map((p, i) => (
            <div key={p.t} style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 160 }}>
              <div className="ev-card" style={{ padding: 14, flex: 1, height: '100%' }}>
                <p.icon size={20} color="var(--ev-primary)" />
                <div style={{ fontWeight: 600, fontSize: 13.5, marginTop: 6 }}>{p.t}</div>
                <div className="muted" style={{ fontSize: 12, margin: '2px 0 8px' }}>{p.d}</div>
                <Badge tone={ST[p.s].tone}>{ST[p.s].label === 'Received' ? 'Ready' : ST[p.s].label}</Badge>
              </div>
              {i < PATH.length - 1 && <ArrowRight size={16} color="var(--ev-text-faint)" style={{ flexShrink: 0 }} />}
            </div>
          ))}
        </div>
      </Panel>
      <div className="ev-grid ev-grid-main">
        <Panel flush title="Inputs required from customer / OEM" sub={`Brief §14 · ${done} of ${items.length} received · click a status to update (demo)`}
          actions={<div style={{ width: 160 }}><div className="ev-soc-track" style={{ height: 8 }}><div className="ev-soc-fill" style={{ width: `${(done / items.length) * 100}%`, background: 'var(--ev-green)' }} /></div></div>}>
          {items.map((i) => {
            const S = ST[i.status];
            return (
              <div key={i.id} className="ev-check">
                <S.icon size={18} color={`var(--ev-${S.tone === 'slate' ? 'text-faint' : S.tone})`} style={{ marginTop: 2, flexShrink: 0 }} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 500, fontSize: 13.5 }}>{i.item}</div>
                  <div className="muted" style={{ fontSize: 12 }}>{i.why}</div>
                </div>
                <Badge tone="slate">{i.owner}</Badge>
                <span style={{ cursor: 'pointer' }} onClick={() => cycle(i.id)}><Badge tone={S.tone}>{S.label}</Badge></span>
              </div>
            );
          })}
        </Panel>
        <div className="ev-stack">
          <Panel title="Build phases" sub="Brief §13">
            <div className="ev-stack" style={{ gap: 12 }}>
              {PHASES.map((p) => (
                <div key={p.n} style={{ display: 'flex', gap: 12 }}>
                  <div className="ev-avatar" style={{ background: p.n < 4 ? 'var(--ev-green)' : 'var(--ev-purple)' }}>{p.n}</div>
                  <div><div style={{ fontWeight: 600, fontSize: 13.5 }}>{p.t} <Badge tone={p.n < 4 ? 'green' : 'purple'}>{p.s}</Badge></div><div className="muted" style={{ fontSize: 12.5 }}>{p.d}</div></div>
                </div>
              ))}
            </div>
          </Panel>
          <Callout tone="blue" icon={<Info size={15} />}>Until the OEM DBC is received, every value in this demo comes from the simulated feed and carries the DEMO DATA label.</Callout>
        </div>
      </div>
      <Panel title="Not promised in this prototype" sub="Brief §11 · shown only if separately confirmed and integrated" icon={<Ban size={15} />}>
        <div className="ev-grid ev-grid-3" style={{ gap: 10 }}>
          {EXCLUDED.map((e) => <div key={e} style={{ display: 'flex', gap: 8, fontSize: 13 }}><Ban size={14} color="var(--ev-red)" style={{ flexShrink: 0, marginTop: 3 }} />{e}</div>)}
        </div>
      </Panel>
    </div>
  );
}
