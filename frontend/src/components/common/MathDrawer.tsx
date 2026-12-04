import { Calculator, Info } from 'lucide-react';
import { useUi } from '@/store/uiStore';
import { Drawer } from './Drawer';
import { EstimateTag, SourceTag } from './Badges';
import { fmtNum } from '@/utils/format';
import { Callout } from './Panel';

/** "Show the math": every calculated metric can be reproduced from its displayed inputs (brief §12). */
export function MathDrawer() {
  const m = useUi((s) => s.metric);
  const close = useUi((s) => s.closeMath);
  if (!m) return null;
  return (
    <Drawer open onClose={close} width={480} title={<span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}><Calculator size={18} color="var(--ev-purple)" />{m.label}</span>} sub="How this value is calculated">
      <div className="ev-stack">
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
          <div className="ev-math-result num">{m.value === null ? 'N/A' : fmtNum(m.value, m.digits ?? 1)}<span className="muted" style={{ fontSize: 15, fontWeight: 500, marginLeft: 6 }}>{m.unit}</span></div>
          <SourceTag source={m.source} />
          {m.estimate && <EstimateTag />}
        </div>
        {m.formula && (
          <div>
            <div className="ev-label">Method</div>
            <div className="ev-formula">{m.formula}</div>
          </div>
        )}
        {m.inputs && m.inputs.length > 0 && (
          <div>
            <div className="ev-label">Inputs (as displayed)</div>
            <table className="ev-table ev-table--compact">
              <tbody>
                {m.inputs.map((i) => (
                  <tr key={i.label}><td>{i.label}</td><td className="r num nowrap"><b>{i.value}</b></td><td className="r" style={{ width: 50 }}><SourceTag source={i.source} /></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <dl className="ev-kv">
          {m.basis && (<><dt>Measurement basis</dt><dd>{m.basis}</dd></>)}
          {m.window && (<><dt>Calculation window</dt><dd>{m.window}</dd></>)}
          {m.coverage !== undefined && (<><dt>Data coverage</dt><dd>{fmtNum(m.coverage, 1)}% of expected samples valid</dd></>)}
          {m.confidence && (<><dt>Confidence</dt><dd>{m.confidence}</dd></>)}
        </dl>
        {m.note && <Callout tone="orange" icon={<Info size={15} />}>{m.note}</Callout>}
        <Callout tone="purple" icon={<Info size={15} />}>
          Calculated values are tagged <b>CALC</b> and are never shown as CAN-reported facts. Inputs tagged <b>CAN</b> are decoded ECU signals from the vehicle’s signal map.
        </Callout>
      </div>
    </Drawer>
  );
}
