import React, { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { AppLayout } from '@/components/layout/AppLayout';
import { Login } from '@/pages/Login';
import { Schedule } from '@/pages/Schedule';
import { MyCalendar } from '@/pages/MyCalendar';
import { ResourceDetail } from '@/pages/ResourceDetail';
import { MyBookings } from '@/pages/MyBookings';
import { Profile } from '@/pages/Profile';
import { HelpCenter } from '@/pages/HelpCenter';

const Dashboard = lazy(() => import('@/pages/Dashboard').then(module => ({ default: module.Dashboard })));
const Analytics = lazy(() => import('@/pages/Analytics').then(module => ({ default: module.Analytics })));
const Administration = lazy(() => import('@/pages/Administration').then(module => ({ default: module.Administration })));

// Role-protected route wrapper
const RoleRoute: React.FC<{
  allowedRoles: string[];
  children: React.ReactElement;
}> = ({ allowedRoles, children }) => {
  const { role, isAuthenticated } = useAuth();
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (!allowedRoles.includes(role)) return <Navigate to="/" replace />;
  return children;
};

// Everything under the app shell needs a signed-in user.
const RequireAuth: React.FC<{ children: React.ReactElement }> = ({ children }) => {
  const { isAuthenticated } = useAuth();
  return isAuthenticated ? children : <Navigate to="/login" replace />;
};

export const AppRoutes: React.FC = () => {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />

      {/* Main Authenticated Layout */}
      <Route
        path="/"
        element={
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        }
      >
        <Route index element={<Schedule />} />
        <Route path="schedule" element={<Navigate to="/" replace />} />
        <Route path="my-calendar" element={<MyCalendar />} />
        <Route path="overview" element={
          <Suspense fallback={<p className="planner-message" role="status">Loading overview…</p>}><Dashboard /></Suspense>
        } />
        <Route path="find-resource" element={<Navigate to="/" replace />} />
        <Route path="resources/:id" element={<ResourceDetail />} />
        <Route path="profile" element={<Profile />} />
        <Route path="help" element={<HelpCenter />} />
        <Route path="my-bookings" element={<MyBookings />} />

        {/* Manager & Admin Only */}
        <Route
          path="analytics"
          element={
            <RoleRoute allowedRoles={['MANAGER', 'ADMIN']}>
              <Suspense fallback={<p className="planner-message" role="status">Loading analytics…</p>}><Analytics /></Suspense>
            </RoleRoute>
          }
        />

        {/* Admin Only */}
        <Route
          path="administration"
          element={
            <RoleRoute allowedRoles={['ADMIN']}>
              <Suspense fallback={<p className="planner-message" role="status">Loading administration…</p>}><Administration /></Suspense>
            </RoleRoute>
          }
        />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AuthProvider>
  );
}
