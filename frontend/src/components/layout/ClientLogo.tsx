import { useState } from 'react';

/** Client logo slot: public/clients/rljain.png, with a text mark if the file is missing. */
const LOGO = '/clients/rljain.png';

export function ClientLogo({ height = 40, width = 118 }: { height?: number; width?: number }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="ev-client-logo" style={{ height, width }}>
      {failed ? <span className="ev-logo-fallback">R.L. Jain</span> : <img src={LOGO} alt="R.L. Jain Equipments Pvt. Ltd." onError={() => setFailed(true)} />}
    </div>
  );
}
