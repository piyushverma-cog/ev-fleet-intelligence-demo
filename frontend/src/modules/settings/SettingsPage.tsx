import { useState } from 'react';
import { RotateCcw, SlidersHorizontal, Users, MapPinned, Database, Info } from 'lucide-react';
import { useThresholds, DEFAULT_THRESHOLDS, type Thresholds } from '@/config/thresholds';
import { Callout, Panel, Tabs } from '@/components/common/Panel';
import { Badge } from '@/components/common/Badges';
import { DEMO_USERS } from '@/store/authStore';
import { SITES, VEHICLES } from '@/sim/catalog';
import { runtimeConfig } from '@/config/runtimeConfig';
import { FENCE_COLORS } from '@/components/map/types';

type Tab = 'thresholds' | 'users' | 'sites' | 'data';
const FIELDS: { key: keyof Thresholds; label: string; unit: string; group: string; help: string }[] = [
  { key: 'lowSoc', label: 'Low SOC – trigger', unit: '%', group: 'Battery', help: 'Alert when SOC falls below' },
  { key: 'lowSocClear', label: 'Low SOC – clear', unit: '%', group: 'Battery', help: 'Hysteresis: clears at or above' },
  { key: 'battTempHigh', label: 'Battery temp – trigger', unit: '°C', group: 'Battery', help: 'OEM limit required for production' },
  { key: 'battTempClear', label: 'Battery temp – clear', unit: '°C', group: 'Battery', help: '' },
  { key: 'motorTempHigh', label: 'Motor temp – trigger', unit: '°C', group: 'Powertrain', help: '' },
  { key: 'motorTempClear', label: 'Motor temp – clear', unit: '°C', group: 'Powertrain', help: '' },
  { key: 'inverterTempHigh', label: 'Inverter temp – trigger', unit: '°C', group: 'Powertrain', help: '' },
  { key: 'inverterTempClear', label: 'Inverter temp – clear', unit: '°C', group: 'Powertrain', help: '' },
  { key: 'delayedMinutes', label: 'Data “delayed” after', unit: 'min', group: 'Connectivity', help: 'Freshness: Live → Delayed' },
  { key: 'offlineMinutes', label: 'Device “offline” after', unit: 'min', group: 'Connectivity', help: 'Raises a device-offline alert' },
  { key: 'energyAnomalyPct', label: 'Unexpected energy use', unit: '% over peers', group: 'Analytics', help: 'Daily kWh/km vs same-model median' },
  { key: 'movingSpeedKmh', label: 'Movement threshold', unit: 'km/h', group: 'Operations', help: 'Moving vs stopped; trip logic' },
  { key: 'rangeWindowHours', label: 'Range estimate window', unit: 'h', group: 'Operations', help: 'Rolling consumption window' },
];

export function SettingsPage() {
  const [tab, setTab] = useState<Tab>('thresholds');
  const th = useThresholds((s) => s.thresholds);
  const update = useThresholds((s) => s.update);
  const reset = useThresholds((s) => s.reset);
  const groups = [...new Set(FIELDS.map((f) => f.group))];
  return (
    <div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'thresholds', label: <><SlidersHorizontal size={14} /> Alert thresholds</> }, { id: 'users', label: <><Users size={14} /> Users & roles</> }, { id: 'sites', label: <><MapPinned size={14} /> Sites & geofences</> }, { id: 'data', label: <><Database size={14} /> Data source</> }]} />
      {tab === 'thresholds' && (
        <div className="ev-stack">
          <Callout tone="orange" icon={<Info size={15} />}>These are <b>demo defaults</b>. Production limits must come from the OEM or customer: safe operating limits depend on chemistry, pack design and calibration (brief §10). Changes apply to live evaluation from now on.</Callout>
          <div className="ev-grid ev-grid-2">
            {groups.map((g) => (
              <Panel key={g} title={g}>
                <div className="ev-stack" style={{ gap: 12 }}>
                  {FIELDS.filter((f) => f.group === g).map((f) => (
                    <div key={f.key} style={{ display: 'grid', gridTemplateColumns: '1fr 110px 90px', gap: 10, alignItems: 'center' }}>
                      <div><div style={{ fontSize: 13, fontWeight: 500 }}>{f.label}</div>{f.help && <div className="faint" style={{ fontSize: 11.5 }}>{f.help}</div>}</div>
                      <input className="ev-input" type="number" value={th[f.key]} onChange={(e) => update({ [f.key]: Number(e.target.value) })} />
                      <span className="muted" style={{ fontSize: 12 }}>{f.unit}{th[f.key] !== DEFAULT_THRESHOLDS[f.key] && <Badge tone="primary">edited</Badge>}</span>
                    </div>
                  ))}
                </div>
              </Panel>
            ))}
          </div>
          <div><button className="ev-btn" onClick={reset}><RotateCcw size={14} /> Reset to demo defaults</button></div>
        </div>
      )}
      {tab === 'users' && (
        <Panel flush title="Demo users" sub="Basic role-based navigation for the prototype">
          <table className="ev-table">
            <thead><tr><th>User</th><th>Role</th><th>Login</th><th>Can access</th><th>Hidden screens</th></tr></thead>
            <tbody>{Object.entries(DEMO_USERS).map(([k, u]) => (
              <tr key={k}><td><b>{u.user.name}</b></td><td><Badge tone="primary">{u.user.title}</Badge></td><td className="mono">{k} / {u.password}</td>
                <td style={{ fontSize: 12.5 }}>{u.user.role === 'admin' ? 'Everything' : u.user.role === 'operations' ? 'Fleet, energy, charging, health, operations, reports' : 'Fleet, energy, charging, health, trips, console'}</td>
                <td style={{ fontSize: 12.5 }} className="muted">{u.user.role === 'admin' ? '—' : u.user.role === 'operations' ? 'Settings, Signal Register' : 'Settings, Reports, Fleet Analytics'}</td></tr>
            ))}</tbody>
          </table>
        </Panel>
      )}
      {tab === 'sites' && (
        <div className="ev-grid ev-grid-2">
          {SITES.map((s) => (
            <Panel key={s.id} title={s.name} sub={`${s.location} · ${VEHICLES.filter((v) => v.siteId === s.id).length} vehicles`} flush>
              <table className="ev-table ev-table--compact">
                <thead><tr><th>Geofence</th><th>Type</th><th>Centre</th></tr></thead>
                <tbody>{s.geofences.map((f) => <tr key={f.id}><td><span style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 2, background: FENCE_COLORS[f.kind], marginRight: 7 }} />{f.name}</td><td>{f.kind}</td><td className="mono" style={{ fontSize: 11.5 }}>{f.center.lat.toFixed(5)}, {f.center.lng.toFixed(5)}</td></tr>)}</tbody>
              </table>
            </Panel>
          ))}
        </div>
      )}
      {tab === 'data' && (
        <Panel title="Data source">
          <dl className="ev-kv" style={{ gridTemplateColumns: '220px 1fr' }}>
            <dt>Data mode</dt><dd><Badge tone="orange">{runtimeConfig.dataMode === 'demo' ? 'DEMO – simulated CAN feed' : 'API'}</Badge></dd>
            <dt>History</dt><dd>14 days at 1-minute resolution, then live at 1 Hz (deterministic seed)</dd>
            <dt>Google Maps</dt><dd>{runtimeConfig.googleMapsApiKey ? <Badge tone="green">Key configured</Badge> : <Badge tone="slate">No key – schematic site plans</Badge>}</dd>
            <dt>Time zone</dt><dd>Asia/Kolkata (IST)</dd>
            <dt>Write / control commands</dt><dd><Badge tone="green">None – read-only by design</Badge></dd>
          </dl>
        </Panel>
      )}
    </div>
  );
}
