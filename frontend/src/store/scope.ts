import { useAuth } from './authStore';
import { VEHICLES, SITES } from '@/sim/catalog';

/** Vehicles in the selected site scope (header site switcher). */
export function useScopedVehicles() {
  const siteId = useAuth((s) => s.siteId);
  const vehicles = siteId === 'all' ? VEHICLES : VEHICLES.filter((v) => v.siteId === siteId);
  const sites = siteId === 'all' ? SITES : SITES.filter((s) => s.id === siteId);
  return { siteId, vehicles, sites };
}
