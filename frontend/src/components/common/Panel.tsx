import type { ReactNode } from 'react';
import clsx from 'clsx';

export function Panel({ title, sub, actions, children, flush, className, style, icon }: { title?: ReactNode; sub?: ReactNode; actions?: ReactNode; children: ReactNode; flush?: boolean; className?: string; style?: React.CSSProperties; icon?: ReactNode }) {
  return (
    <section className={clsx('ev-card', className)} style={style}>
      {(title || actions) && (
        <div className="ev-panel-head">
          <div style={{ minWidth: 0 }}>
            {title && <h3 className="ev-panel-title">{icon}{title}</h3>}
            {sub && <div className="ev-panel-sub">{sub}</div>}
          </div>
          {actions && <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexShrink: 0 }}>{actions}</div>}
        </div>
      )}
      <div className={flush ? 'ev-panel-body--flush' : 'ev-panel-body'}>{children}</div>
    </section>
  );
}

export function PageHead({ title, sub, actions }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="ev-page-head">
      <div>
        <h1 className="ev-page-title">{title}</h1>
        {sub && <div className="ev-page-sub">{sub}</div>}
      </div>
      {actions && <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>{actions}</div>}
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: ReactNode; count?: number }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div className="ev-tabs">
      {tabs.map((t) => (
        <button key={t.id} className={clsx('ev-tab', value === t.id && 'on')} onClick={() => onChange(t.id)}>
          {t.label}{t.count !== undefined && <span className="count">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Seg<T extends string>({ options, value, onChange }: { options: { id: T; label: ReactNode }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div className="ev-seg">
      {options.map((o) => <button key={o.id} className={value === o.id ? 'on' : ''} onClick={() => onChange(o.id)}>{o.label}</button>)}
    </div>
  );
}

export function Callout({ tone = 'blue', icon, children }: { tone?: 'blue' | 'orange' | 'purple' | 'green' | 'slate' | 'red'; icon?: ReactNode; children: ReactNode }) {
  return <div className={`ev-callout tone-${tone}`} style={{ color: 'var(--ev-text)' }}><span style={{ color: `var(--ev-${tone === 'slate' ? 'slate' : tone})` }}>{icon}</span><div>{children}</div></div>;
}

export function Empty({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return <div className="ev-empty">{icon}{children}</div>;
}
