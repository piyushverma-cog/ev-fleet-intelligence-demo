import { Outlet, useLocation } from 'react-router-dom';
import { useEffect, useState } from 'react';
import clsx from 'clsx';
import { Sidebar } from '@/components/layout/Sidebar';
import { TopHeader } from '@/components/layout/TopHeader';
import { DemoBanner } from '@/components/layout/DemoBanner';
import { MathDrawer } from '@/components/common/MathDrawer';
import { startEngineLoop } from '@/store/engineStore';
import { getEngine } from '@/sim/engine';

export function AppShell() {
  const { pathname } = useLocation();
  const flush = pathname.startsWith('/app/console');
  const [ready, setReady] = useState(false);
  useEffect(() => {
    // build 14 days of demo history off the first paint, then start the 1 Hz live loop
    const id = window.setTimeout(() => { getEngine(); startEngineLoop(); setReady(true); }, 30);
    return () => window.clearTimeout(id);
  }, []);
  return (
    <div className="ev-shell">
      {ready && <Sidebar />}
      <div className="ev-main">
        <DemoBanner />
        {ready && <TopHeader />}
        <main className={clsx('ev-page', flush && 'ev-page--flush')}>
          {ready ? <Outlet /> : (
            <div className="ev-loader"><div className="ev-spinner" />Decoding 14 days of demo CAN history…</div>
          )}
        </main>
      </div>
      <MathDrawer />
    </div>
  );
}

export function PageLoader() {
  return <div className="ev-loader"><div className="ev-spinner" /></div>;
}
