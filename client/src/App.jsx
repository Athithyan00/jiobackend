import React from 'react';
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { NotificationProvider } from './context/NotificationContext';
import Layout from './components/Layout';
import MoreMenuPage from './pages/MoreMenuPage';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import OwnerStockPage from './pages/OwnerStockPage';
import CategoriesPage from './pages/CategoriesPage';
import ProductsPage from './pages/ProductsPage';
import SuppliersPage from './pages/SuppliersPage';
import SupplierDetailsPage from './pages/SupplierDetailsPage';
import OwnerStockInPage from './pages/OwnerStockInPage';
import SupplierStockUpdatePage from './pages/SupplierStockUpdatePage';
import TransactionsPage from './pages/TransactionsPage';
import ReportsHubPage from './pages/ReportsHubPage';
import DailyReportPage from './pages/DailyReportPage';
import WeeklyReportPage from './pages/WeeklyReportPage';
import MonthlyReportPage from './pages/MonthlyReportPage';
import LowStockAlertsPage from './pages/LowStockAlertsPage';
import AuditLogsPage from './pages/AuditLogsPage';
import BackupRestorePage from './pages/BackupRestorePage';
import PermissionsPage from './pages/PermissionsPage';
import SettingsPage from './pages/SettingsPage';

function ProtectedRoute({ children }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <NotificationProvider>
        <HashRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <Layout />
              </ProtectedRoute>
            }
          >
            <Route index element={<DashboardPage />} />
            <Route path="owner-stock" element={<OwnerStockPage />} />
            <Route path="categories" element={<CategoriesPage />} />
            <Route path="products" element={<ProductsPage />} />
            <Route path="suppliers" element={<SuppliersPage />} />
            <Route path="suppliers/:id" element={<SupplierDetailsPage />} />
            <Route path="owner-stock-in" element={<OwnerStockInPage />} />
            <Route path="supplier-stock-update" element={<SupplierStockUpdatePage />} />
            <Route path="transactions" element={<TransactionsPage />} />
            <Route path="reports" element={<ReportsHubPage />} />
            <Route path="reports/daily" element={<DailyReportPage />} />
            <Route path="reports/weekly" element={<WeeklyReportPage />} />
            <Route path="reports/monthly" element={<MonthlyReportPage />} />
            <Route path="low-stock" element={<LowStockAlertsPage />} />
            <Route path="audit-logs" element={<AuditLogsPage />} />
            <Route path="backup" element={<BackupRestorePage />} />
            <Route path="permissions" element={<PermissionsPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="more" element={<MoreMenuPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </HashRouter>
      </NotificationProvider>
    </AuthProvider>
  );
}
