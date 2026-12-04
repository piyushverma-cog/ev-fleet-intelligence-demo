import { useEffect, useState } from 'react';
import { runtimeConfig } from '@/config/runtimeConfig';

type State = { ready: boolean; error: string | null };
let promise: Promise<void> | null = null;
let authFailed = false;

function load(key: string): Promise<void> {
  if (window.google?.maps) return Promise.resolve();
  if (promise) return promise;
  promise = new Promise((resolve, reject) => {
    (window as unknown as Record<string, unknown>).__evMapsReady = () => resolve();
    (window as unknown as Record<string, unknown>).gm_authFailure = () => { authFailed = true; window.dispatchEvent(new Event('ev-maps-auth-failed')); };
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&callback=__evMapsReady`;
    s.async = true;
    s.onerror = () => { promise = null; reject(new Error('Failed to load Google Maps')); };
    document.head.appendChild(s);
  });
  return promise;
}

/** Loads the Maps JS API once. Without a key the caller falls back to the schematic map. */
export function useGoogleMaps(): State {
  const key = runtimeConfig.googleMapsApiKey;
  const [state, setState] = useState<State>(() => ({ ready: !!window.google?.maps && !authFailed, error: key ? null : 'missing-key' }));
  useEffect(() => {
    if (!key) return;
    let alive = true;
    const onAuth = () => alive && setState({ ready: false, error: 'auth' });
    window.addEventListener('ev-maps-auth-failed', onAuth);
    if (authFailed) onAuth();
    else load(key).then(() => alive && !authFailed && setState({ ready: true, error: null })).catch(() => alive && setState({ ready: false, error: 'load' }));
    return () => { alive = false; window.removeEventListener('ev-maps-auth-failed', onAuth); };
  }, [key]);
  return state;
}
