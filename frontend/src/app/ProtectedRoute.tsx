import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { canAccess, useAuth } from '@/store/authStore';

export function ProtectedRoute() {
  const user = useAuth((s) => s.user);
  const loc = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  return <Outlet />;
}

export function RoleGuard() {
  const user = useAuth((s) => s.user);
  const { pathname } = useLocation();
  if (!canAccess(user?.role, pathname)) return <Navigate to="/app/fleet" replace />;
  return <Outlet />;
}
