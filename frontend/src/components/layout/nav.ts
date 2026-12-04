import {
  LayoutDashboard, Fuel, Truck, RadioTower, BatteryCharging, PlugZap, Gauge, ShieldAlert, Route, BarChart3, FileText, Binary, ClipboardCheck, Settings, type LucideIcon,
} from 'lucide-react';

export interface NavItem { label: string; path: string; icon: LucideIcon; badge?: 'alerts'; isNew?: boolean }
export interface NavGroup { title: string; items: NavItem[] }

export const NAV: NavGroup[] = [
  { title: 'Fleet', items: [
    { label: 'Fleet Overview', path: '/app/fleet', icon: LayoutDashboard },
    { label: 'Vehicle Mileage', path: '/app/mileage', icon: Fuel, isNew: true },
    { label: 'Vehicle Detail', path: '/app/vehicles', icon: Truck },
    { label: 'Live CAN Console', path: '/app/console', icon: RadioTower, isNew: true },
  ] },
  { title: 'Energy', items: [
    { label: 'Battery & Energy', path: '/app/energy', icon: BatteryCharging },
    { label: 'Charging', path: '/app/charging', icon: PlugZap },
  ] },
  { title: 'Vehicle Health', items: [
    { label: 'Motor & Powertrain', path: '/app/powertrain', icon: Gauge },
    { label: 'Diagnostics & Alerts', path: '/app/diagnostics', icon: ShieldAlert, badge: 'alerts' },
  ] },
  { title: 'Operations', items: [
    { label: 'Trips & Utilisation', path: '/app/trips', icon: Route },
    { label: 'Fleet Analytics', path: '/app/analytics', icon: BarChart3, isNew: true },
    { label: 'Reports', path: '/app/reports', icon: FileText },
  ] },
  { title: 'Integration', items: [
    { label: 'Signal Register', path: '/app/signals', icon: Binary, isNew: true },
    { label: 'OEM Readiness', path: '/app/readiness', icon: ClipboardCheck },
  ] },
  { title: 'Admin', items: [
    { label: 'Settings', path: '/app/settings', icon: Settings },
  ] },
];

export function titleFor(path: string): { title: string; group: string } {
  for (const g of NAV) for (const i of g.items) if (path.startsWith(i.path)) return { title: i.label, group: g.title };
  return { title: 'EV Fleet Intelligence', group: '' };
}
