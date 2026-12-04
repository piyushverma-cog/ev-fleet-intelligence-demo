import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell, PageLoader } from './AppShell';
import { ProtectedRoute, RoleGuard } from './ProtectedRoute';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L = (f: () => Promise<any>, name: string) => lazy(() => f().then((m) => ({ default: m[name] as React.ComponentType })));

const LoginPage = L(() => import('@/modules/auth/LoginPage'), 'LoginPage');
const FleetOverviewPage = L(() => import('@/modules/fleet/FleetOverviewPage'), 'FleetOverviewPage');
const VehicleDetailPage = L(() => import('@/modules/vehicle/VehicleDetailPage'), 'VehicleDetailPage');
const ConsolePage = L(() => import('@/modules/console/ConsolePage'), 'ConsolePage');
const EnergyPage = L(() => import('@/modules/energy/EnergyPage'), 'EnergyPage');
const MileagePage = L(() => import('@/modules/mileage/MileagePage'), 'MileagePage');
const ChargingPage = L(() => import('@/modules/charging/ChargingPage'), 'ChargingPage');
const PowertrainPage = L(() => import('@/modules/powertrain/PowertrainPage'), 'PowertrainPage');
const DiagnosticsPage = L(() => import('@/modules/diagnostics/DiagnosticsPage'), 'DiagnosticsPage');
const TripsPage = L(() => import('@/modules/trips/TripsPage'), 'TripsPage');
const AnalyticsPage = L(() => import('@/modules/analytics/AnalyticsPage'), 'AnalyticsPage');
const ReportsPage = L(() => import('@/modules/reports/ReportsPage'), 'ReportsPage');
const SignalsPage = L(() => import('@/modules/signals/SignalsPage'), 'SignalsPage');
const ReadinessPage = L(() => import('@/modules/readiness/ReadinessPage'), 'ReadinessPage');
const SettingsPage = L(() => import('@/modules/settings/SettingsPage'), 'SettingsPage');

export function AppRouter() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<ProtectedRoute />}>
          <Route element={<AppShell />}>
            <Route element={<RoleGuard />}>
              <Route path="/app/fleet" element={<FleetOverviewPage />} />
              <Route path="/app/vehicles" element={<VehicleDetailPage />} />
              <Route path="/app/vehicles/:vehicleId" element={<VehicleDetailPage />} />
              <Route path="/app/console" element={<ConsolePage />} />
              <Route path="/app/console/:vehicleId" element={<ConsolePage />} />
              <Route path="/app/energy" element={<EnergyPage />} />
              <Route path="/app/mileage" element={<MileagePage />} />
              <Route path="/app/charging" element={<ChargingPage />} />
              <Route path="/app/powertrain" element={<PowertrainPage />} />
              <Route path="/app/diagnostics" element={<DiagnosticsPage />} />
              <Route path="/app/trips" element={<TripsPage />} />
              <Route path="/app/analytics" element={<AnalyticsPage />} />
              <Route path="/app/reports" element={<ReportsPage />} />
              <Route path="/app/signals" element={<SignalsPage />} />
              <Route path="/app/readiness" element={<ReadinessPage />} />
              <Route path="/app/settings" element={<SettingsPage />} />
            </Route>
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/app/fleet" replace />} />
      </Routes>
    </Suspense>
  );
}
