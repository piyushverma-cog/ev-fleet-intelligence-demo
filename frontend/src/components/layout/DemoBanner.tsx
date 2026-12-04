import { FlaskConical } from 'lucide-react';
import { runtimeConfig } from '@/config/runtimeConfig';

/** Permanent, non-dismissable demo-data banner (brief §12: cannot be mistaken for live customer data). */
export function DemoBanner() {
  if (runtimeConfig.dataMode !== 'demo') return null;
  return (
    <div className="ev-demo-banner" role="status">
      <FlaskConical size={13} />
      <b>Demo data</b>
      <span className="sep">|</span>
      <span>Simulated CAN feed · Not live vehicle data</span>
      <span className="sep">|</span>
      <span>Signal map pending OEM DBC confirmation</span>
    </div>
  );
}
