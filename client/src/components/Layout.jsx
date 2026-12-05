import React, { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  LayoutDashboard,
  Boxes,
  Users,
  ReceiptText,
  FileBarChart2,
  AlertTriangle,
  DatabaseBackup,
  ClipboardList,
  Settings,
  LogOut,
  Menu,
  X,
  ArrowLeft
} from 'lucide-react';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, perm: 'view_dashboard' },
  { to: '/owner-stock', label: 'Owner Stock', icon: Boxes, perm: 'view_dashboard' },
  { to: '/suppliers', label: 'Suppliers', icon: Users, perm: 'view_dashboard' },
  { to: '/transactions', label: 'History', icon: ReceiptText, perm: 'view_dashboard' },
  { to: '/reports', label: 'Reports', icon: FileBarChart2, perm: 'view_reports' },
  { to: '/audit-logs', label: 'Audit Logs', icon: ClipboardList, perm: 'view_audit_logs' },
  { to: '/backup', label: 'Backup & Restore', icon: DatabaseBackup, perm: 'manage_backup' },
  { to: '/settings', label: 'Settings', icon: Settings, perm: 'manage_settings' },
  { to: '/more', label: 'More Modules', icon: Menu, perm: 'view_dashboard' }
];

const MOBILE_DOCK = [
  { to: '/', label: 'Home', icon: LayoutDashboard, end: true },
  { to: '/owner-stock', label: 'Stock', icon: Boxes },
  { to: '/suppliers', label: 'Suppliers', icon: Users },
  { to: '/transactions', label: 'History', icon: ReceiptText },
  { to: '/more', label: 'More', icon: Menu }
];

export default function Layout() {
  const { user, logout, isAdmin, hasPermission } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const visibleNav = NAV_ITEMS.filter((item) => {
    if (isAdmin) return true;
    if (['view_dashboard', 'view_reports'].includes(item.perm)) return hasPermission(item.perm);
    return hasPermission(item.perm);
  });

  const canGoBack = location.pathname !== '/';

  return (
    <div className="min-h-screen flex bg-slate-50 overflow-x-hidden">
      {/* Mobile Drawer Overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/40 z-30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Desktop Sidebar / Mobile Drawer */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-60 bg-slate-900 text-slate-100 flex flex-col transform transition-transform duration-200 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
          }`}
      >
        <div className="p-4 border-b border-slate-800 flex items-center justify-between">
          <div>
            <h1 className="text-lg font-bold tracking-wide text-white">SRS AGENCIES</h1>
            <p className="text-xs text-slate-400 mt-0.5">Stock Management</p>
          </div>
          <button
            className="lg:hidden text-slate-300 hover:text-white"
            onClick={() => setSidebarOpen(false)}
          >
            <X size={20} />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${isActive
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`
                }
              >
                <Icon size={18} />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800">
          <div className="mb-2 truncate">
            <p className="text-sm font-semibold text-white truncate">{user?.full_name}</p>
            <p className="text-xs text-slate-400">
              Role: <span className={isAdmin ? 'text-emerald-400 font-semibold' : 'text-amber-400 font-semibold'}>{user?.role}</span>
            </p>
          </div>
          <button
            onClick={logout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-slate-800 hover:bg-red-600/90 text-slate-200 hover:text-white text-sm font-medium transition-colors"
          >
            <LogOut size={16} />
            Logout
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Sticky Mobile Glass Header */}
        <header className="bg-white/95 backdrop-blur border-b border-slate-200 px-3 py-2.5 flex items-center justify-between lg:hidden sticky top-0 z-20">
          <div className="flex items-center gap-2">
            {canGoBack ? (
              <button
                onClick={() => navigate(-1)}
                className="p-1.5 rounded-lg text-slate-700 hover:bg-slate-100 active:bg-slate-200"
                aria-label="Back"
              >
                <ArrowLeft size={20} />
              </button>
            ) : (
              <button
                onClick={() => setSidebarOpen(true)}
                className="p-1.5 rounded-lg text-slate-700 hover:bg-slate-100"
                aria-label="Menu"
              >
                <Menu size={20} />
              </button>
            )}
            <span className="font-bold text-slate-900 tracking-tight">SRS AGENCIES</span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold">
              {user?.role}
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6 pb-24 lg:pb-6 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>

        {/* Clean 5-Tab Mobile Bottom Dock (Home, Stock, Suppliers, History, More) */}
        <nav className="lg:hidden fixed bottom-0 inset-x-0 z-20 bg-white/95 backdrop-blur border-t border-slate-200 grid grid-cols-5 py-1.5 px-2 shadow-lg">
          {MOBILE_DOCK.map((tab) => {
            const Icon = tab.icon;
            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                end={tab.end}
                className="flex flex-col items-center justify-center py-0.5"
              >
                {({ isActive }) => (
                  <>
                    <div
                      className={`px-3.5 py-1 rounded-2xl transition-colors ${isActive ? 'bg-slate-200/80 text-slate-900' : 'text-slate-400'
                        }`}
                    >
                      <Icon size={20} strokeWidth={isActive ? 2.2 : 1.75} />
                    </div>
                    <span
                      className={`text-[11px] mt-0.5 ${isActive ? 'text-slate-900 font-bold' : 'text-slate-400 font-medium'
                        }`}
                    >
                      {tab.label}
                    </span>
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
