import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Pause, Play, ShieldCheck, ListTree, ScrollText, WifiOff } from 'lucide-react';
import '@/theme/console.css';
import { getEngine } from '@/sim/engine';
import { FrameGenerator, type CanFrame } from '@/sim/frames';
import { ECU_BY_SA, MESSAGE_BY_KEY, SUBNETS, busLoadPct, type Subnet } from '@/sim/dbc';
import { hex, parseId, unpackRaw, decodeDtc } from '@/sim/j1939';
import { useScopedVehicles } from '@/store/scope';
import { useThresholds } from '@/config/thresholds';
import { freshnessOf } from '@/domain/calc';
import { fmtNum } from '@/utils/format';
import { DTCS } from '@/sim/dtc';

interface MonRow { key: string; frame: CanFrame; count: number; first: number; last: number; period: number; changedMask: number }

const dataHex = (d: Uint8Array) => Array.from(d).map((b) => hex(b)).join(' ');

export function ConsolePage() {
  const { vehicleId } = useParams();
  const nav = useNavigate();
  const { vehicles } = useScopedVehicles();
  const vid = vehicleId && vehicles.some((v) => v.id === vehicleId) ? vehicleId : vehicles[0].id;
  const th = useThresholds((s) => s.thresholds);
  const [mode, setMode] = useState<'monitor' | 'trace'>('monitor');
  const [net, setNet] = useState<Subnet | 'ALL'>('ALL');
  const [paused, setPaused] = useState(false);
  const [selKey, setSelKey] = useState<string | null>(null);
  const [, force] = useState(0);
  const mon = useRef(new Map<string, MonRow>());
  const trace = useRef<CanFrame[]>([]);
  const rate = useRef<{ t: number; subnet: Subnet }[]>([]);
  const total = useRef(0);
  const gen = useRef<FrameGenerator | null>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  useEffect(() => {
    const engine = getEngine();
    const r = engine.runtime(vid);
    gen.current = new FrameGenerator(r);
    mon.current.clear();
    trace.current = [];
    rate.current = [];
    total.current = 0;
    setSelKey(null);
    const id = window.setInterval(() => {
      const now = Date.now();
      const offline = freshnessOf(r, engine.simTime, useThresholds.getState().thresholds) === 'OFFLINE';
      if (!offline && r.live && gen.current) {
        const frames = gen.current.poll(now, r.live);
        total.current += frames.length;
        for (const f of frames) {
          rate.current.push({ t: f.t, subnet: f.subnet });
          const key = `${f.subnet}|${f.id}`;
          const prev = mon.current.get(key);
          if (prev) {
            let mask = 0;
            f.data.forEach((b, i) => { if (b !== prev.frame.data[i]) mask |= 1 << i; });
            const dt = f.t - prev.last;
            mon.current.set(key, { key, frame: f, count: prev.count + 1, first: prev.first, last: f.t, period: prev.period ? prev.period * 0.85 + dt * 0.15 : dt, changedMask: mask });
          } else {
            mon.current.set(key, { key, frame: f, count: 1, first: f.t, last: f.t, period: 0, changedMask: 0 });
          }
          if (!pausedRef.current) {
            trace.current.push(f);
          }
        }
        if (trace.current.length > 400) trace.current.splice(0, trace.current.length - 400);
        const cutoff = now - 2000;
        while (rate.current.length && rate.current[0].t < cutoff) rate.current.shift();
      }
      if (!pausedRef.current) force((x) => x + 1);
    }, 250);
    return () => window.clearInterval(id);
  }, [vid]);

  const engine = getEngine();
  const r = engine.runtime(vid);
  const offline = freshnessOf(r, engine.simTime, th) === 'OFFLINE';
  const rows = [...mon.current.values()].filter((m) => net === 'ALL' || m.frame.subnet === net).sort((a, b) => (a.frame.subnet + hex(a.frame.id, 8)).localeCompare(b.frame.subnet + hex(b.frame.id, 8)));
  const traceRows = trace.current.filter((f) => net === 'ALL' || f.subnet === net).slice(-160).reverse();
  const selected = selKey ? mon.current.get(selKey)?.frame ?? null : null;
  const fps = rate.current.length / 2;
  const measured = (s: Subnet) => (rate.current.filter((x) => x.subnet === s).length / 2 * 160) / SUBNETS.find((n) => n.id === s)!.bitrate * 100;
  const charging = r.st.mode === 'CHARGING';
  const ecuRates = useMemo(() => {
    const m = new Map<number, number>();
    for (const row of mon.current.values()) {
      const sa = parseId(row.frame.id).sa;
      if (row.period > 0) m.set(sa, (m.get(sa) ?? 0) + 1000 / row.period);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mon.current.size, Math.floor(Date.now() / 1000)]);

  return (
    <div className="cc-root">
      <div className="cc-top">
        <select className="cc-select" value={vid} onChange={(e) => nav(`/app/console/${e.target.value}`)}>
          {vehicles.map((v) => <option key={v.id} value={v.id}>{v.id} · {v.name} ({v.modelId})</option>)}
        </select>
        {(['ALL', 'PT', 'BODY', 'CHG'] as const).map((n) => (
          <button key={n} className={`cc-btn ${net === n ? 'on' : ''}`} onClick={() => setNet(n)}>{n === 'ALL' ? 'All subnets' : SUBNETS.find((s) => s.id === n)!.name.split(' · ')[0]}</button>
        ))}
        <span className="spacer" />
        <button className={`cc-btn ${mode === 'monitor' ? 'on' : ''}`} onClick={() => setMode('monitor')}><ListTree size={14} /> Monitor</button>
        <button className={`cc-btn ${mode === 'trace' ? 'on' : ''}`} onClick={() => setMode('trace')}><ScrollText size={14} /> Trace</button>
        <button className="cc-btn" onClick={() => setPaused((p) => !p)}>{paused ? <><Play size={14} /> Resume</> : <><Pause size={14} /> Pause</>}</button>
      </div>

      <div className="cc-kpis">
        <div className="cc-kpi"><div className="l">Frames / s</div><div className="v">{offline ? '0' : fmtNum(fps, 0)}</div><div className="s">{total.current.toLocaleString('en-IN')} frames this session</div></div>
        <div className="cc-kpi"><div className="l">Distinct IDs</div><div className="v">{mon.current.size}</div><div className="s">{r.model.messages.length} messages in signal map</div></div>
        {SUBNETS.map((s) => (
          <div className="cc-kpi" key={s.id}><div className="l">{s.id} bus load</div><div className="v">{offline ? '—' : `${fmtNum(measured(s.id), 1)}%`}</div><div className="s">{s.bitrate / 1000} kbit/s · DBC est. {fmtNum(busLoadPct(r.model.messages, s.id, charging), 1)}%</div></div>
        ))}
        <div className="cc-kpi"><div className="l">Telematics TX</div><div className="v" style={{ color: 'var(--ev-green)' }}>0</div><div className="s">Listen-only · no frames sent</div></div>
      </div>

      <div className="cc-body">
        <div className="cc-panel">
          <div className="cc-panel-head">
            <span>{mode === 'monitor' ? 'Monitor · latest frame per identifier' : 'Trace · newest first (last 160)'}</span>
            <span className="cc-muted" style={{ fontWeight: 400 }}>Extended 29-bit J1939 IDs · changed bytes highlighted</span>
          </div>
          <div className="cc-scroll">
            {offline ? (
              <div className="ev-empty" style={{ paddingTop: 80 }}><WifiOff size={28} />Telematics device offline – no CAN frames received for {r.vehicle.id}.<br />Last valid message {r.prevRx ? new Date(r.prevRx.t).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }) : '—'} IST.</div>
            ) : (
              <table className="cc-table">
                <thead><tr><th>Net</th><th>CAN ID</th><th>PGN</th><th>Source</th><th>Message</th><th>DLC</th><th>Data</th>{mode === 'monitor' ? <><th>Cycle</th><th>Count</th></> : <th>Time</th>}</tr></thead>
                <tbody>
                  {(mode === 'monitor' ? rows.map((m) => ({ f: m.frame, m })) : traceRows.map((f) => ({ f, m: null as MonRow | null }))).map(({ f, m }, i) => {
                    const p = parseId(f.id);
                    const key = `${f.subnet}|${f.id}`;
                    return (
                      <tr key={mode === 'monitor' ? key : `${key}|${f.t}|${i}`} className={selKey === key ? 'sel' : ''} onClick={() => setSelKey(key)}>
                        <td><span className={`cc-net ${f.subnet}`}>{f.subnet}</span></td>
                        <td className="cc-id">0x{hex(f.id, 8)}</td>
                        <td>{p.pgn} <span className="cc-muted">0x{hex(p.pgn, 4)}</span></td>
                        <td className="cc-ecu">{ECU_BY_SA[p.sa]?.short ?? `0x${hex(p.sa)}`}</td>
                        <td style={{ fontFamily: 'var(--ev-font)', color: f.msgKey ? 'var(--ev-text)' : '#B45309' }}>{f.msgKey ? MESSAGE_BY_KEY[f.msgKey].name : f.label}</td>
                        <td>8</td>
                        <td className="cc-data">{Array.from(f.data).map((b, j) => (m && m.changedMask & (1 << j) ? <b key={j}>{hex(b)} </b> : <span key={j}>{hex(b)} </span>))}</td>
                        {m ? <><td>{m.period ? `${fmtNum(m.period, 0)} ms` : '—'}</td><td>{m.count.toLocaleString('en-IN')}</td></> : <td className="cc-muted">{new Date(f.t).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false })}.{String(Math.floor(f.t % 1000)).padStart(3, '0')}</td>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <div className="cc-panel">
          <div className="cc-panel-head"><span>{selected ? 'Frame decode' : 'Bus & ECU activity'}</span>{selected && <button className="cc-btn" style={{ height: 26 }} onClick={() => setSelKey(null)}>Close</button>}</div>
          <div className="cc-scroll">
            {selected ? <FrameDecode f={selected} /> : (
              <div className="cc-bus">
                <div className="cc-muted" style={{ fontSize: 11.5 }}>Three CAN subnets, as in a typical J1939 EV architecture. Measured load (bar) vs DBC estimate.</div>
                {SUBNETS.map((s) => {
                  const v = offline ? 0 : measured(s.id);
                  return (
                    <div key={s.id}>
                      <div className="cc-bus-row"><span>{s.id}</span><div className="cc-bus-track"><div className="cc-bus-fill" style={{ width: `${Math.min(100, v * 2)}%`, background: s.id === 'PT' ? '#6C9CFF' : s.id === 'BODY' ? '#5CC8BA' : '#F59B4E' }} /></div><span style={{ textAlign: 'right', fontFamily: 'var(--ev-mono)' }}>{fmtNum(v, 1)}%</span></div>
                      <div className="cc-muted" style={{ fontSize: 11, marginTop: 3 }}>{s.description}</div>
                    </div>
                  );
                })}
                <div style={{ marginTop: 6, fontWeight: 600, fontSize: 12, color: 'var(--ev-text)' }}>Transmitting ECUs</div>
                {ecuRates.map(([sa, hz]) => (
                  <div key={sa} className="cc-bus-row"><span className="cc-ecu" style={{ fontFamily: 'var(--ev-mono)' }}>0x{hex(sa)} {ECU_BY_SA[sa]?.short}</span><div className="cc-bus-track"><div className="cc-bus-fill" style={{ width: `${Math.min(100, hz / 3)}%`, background: '#7A7BFF' }} /></div><span style={{ textAlign: 'right', fontFamily: 'var(--ev-mono)' }}>{fmtNum(hz, 0)} Hz</span></div>
                ))}
                <div className="cc-bus-row"><span className="cc-ecu" style={{ fontFamily: 'var(--ev-mono)' }}>0x4A TCU</span><div className="cc-bus-track" /><span style={{ textAlign: 'right', fontFamily: 'var(--ev-mono)', color: 'var(--ev-green)' }}>0 Hz</span></div>
                <div className="cc-muted" style={{ fontSize: 11.5, marginTop: 4 }}>Click any frame to decode its identifier and signals bit by bit.</div>
              </div>
            )}
          </div>
          <div className="cc-ro"><ShieldCheck size={14} /> Passive, read-only acquisition. The platform never transmits on the vehicle bus.</div>
        </div>
      </div>
    </div>
  );
}

function FrameDecode({ f }: { f: CanFrame }) {
  const p = parseId(f.id);
  const m = f.msgKey ? MESSAGE_BY_KEY[f.msgKey] : null;
  const bin = (n: number, w: number) => n.toString(2).padStart(w, '0');
  return (
    <div className="cc-decode">
      <div>
        <div className="cc-muted" style={{ fontSize: 11, marginBottom: 6 }}>29-bit identifier 0x{hex(f.id, 8)}</div>
        <div className="cc-idbits">
          <div className="p">P<br />{bin(p.priority, 3)}</div>
          <div className="r">R<br />{p.edp}</div>
          <div className="r">DP<br />{p.dp}</div>
          <div className="pf">PF<br />0x{hex(p.pf)}</div>
          <div className="ps">{p.pdu === 'PDU1' ? 'DA' : 'GE'}<br />0x{hex(p.ps)}</div>
          <div className="sa">SA<br />0x{hex(p.sa)}</div>
        </div>
        <dl className="ev-kv" style={{ gridTemplateColumns: '110px 1fr', marginTop: 10, fontSize: 12 }}>
          <dt>Priority</dt><dd>{p.priority}</dd>
          <dt>PGN</dt><dd>{p.pgn} (0x{hex(p.pgn, 4)}) · {p.pdu}{p.pdu === 'PDU1' ? ' – peer-to-peer' : ' – broadcast'}</dd>
          <dt>Source</dt><dd>0x{hex(p.sa)} · {ECU_BY_SA[p.sa]?.name ?? 'Unknown'}</dd>
          {p.da !== null && <><dt>Destination</dt><dd>0x{hex(p.da)} · {p.da === 0xff ? 'Global' : ECU_BY_SA[p.da]?.name ?? 'Unknown'}</dd></>}
          {m && <><dt>Message</dt><dd>{m.name}</dd><dt>Standard</dt><dd>{m.standard}</dd><dt>Cycle / timeout</dt><dd>{m.cycleMs} ms / {m.timeoutMs} ms</dd></>}
        </dl>
      </div>
      <div className="cc-bytes">{Array.from(f.data).map((b, i) => <div key={i} className="cc-byte">{hex(b)}<span>B{i}</span></div>)}</div>
      {m ? m.signals.map((s) => {
        const raw = unpackRaw(f.data, s);
        const phys = raw * s.factor + s.offset;
        const notAvail = raw === 2 ** s.length - 1 && !s.signed && s.length >= 8;
        return (
          <div key={s.name} className="cc-sig">
            <span className="n">{s.name}{s.spn ? <span className="cc-muted"> · SPN {s.spn}</span> : null}</span>
            <span className="v">{notAvail ? 'n/a' : s.enumMap ? s.enumMap[raw] ?? raw : `${fmtNum(phys, s.factor < 1 ? 2 : 0)} ${s.unit}`}</span>
            <span className="m">bits {s.startBit}–{s.startBit + s.length - 1} · raw {raw} × {s.factor < 0.01 ? s.factor.toExponential(2) : s.factor} + ({s.offset}) {s.signed ? '· signed' : ''}</span>
          </div>
        );
      }) : <TpDecode f={f} />}
    </div>
  );
}

function TpDecode({ f }: { f: CanFrame }) {
  const p = parseId(f.id);
  if (p.pf === 0xec) {
    const pgn = f.data[5] | (f.data[6] << 8) | (f.data[7] << 16);
    return <div className="cc-sig"><span className="n">Transport Protocol – Connection Management (BAM)</span><span className="v">0x{hex(f.data[0])}</span><span className="m">Announces {f.data[1] | (f.data[2] << 8)} bytes in {f.data[3]} packets for PGN {pgn} (DM1). Multi-DTC payloads exceed 8 bytes, so J1939-21 BAM transport is used.</span></div>;
  }
  const seq = f.data[0];
  const first = seq === 1;
  const dtc = first ? decodeDtc([f.data[3], f.data[4], f.data[5], f.data[6]]) : null;
  const def = dtc ? Object.values(DTCS).find((d) => d.spn === dtc.spn && d.fmi === dtc.fmi) : null;
  return <div className="cc-sig"><span className="n">Transport Protocol – Data Transfer #{seq}</span><span className="v">7 B</span><span className="m">{first && dtc ? `Contains lamp status + DTC1: SPN ${dtc.spn} / FMI ${dtc.fmi} (${def?.description ?? 'Pending OEM description'})` : 'Continuation of the reassembled DM1 payload'}</span></div>;
}
