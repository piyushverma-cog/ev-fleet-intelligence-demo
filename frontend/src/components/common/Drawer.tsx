import { X } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';

export function Drawer({ open, onClose, title, sub, width = 520, children, actions }: { open: boolean; onClose: () => void; title: ReactNode; sub?: ReactNode; width?: number; children: ReactNode; actions?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <>
      <div className="ev-overlay" onClick={onClose} />
      <aside className="ev-drawer" style={{ width }} role="dialog" aria-modal>
        <div className="ev-drawer-head">
          <div style={{ minWidth: 0 }}>
            <h2 className="ev-drawer-title">{title}</h2>
            {sub && <div className="ev-drawer-sub">{sub}</div>}
          </div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            {actions}
            <button className="ev-icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
          </div>
        </div>
        <div className="ev-drawer-body">{children}</div>
      </aside>
    </>
  );
}
