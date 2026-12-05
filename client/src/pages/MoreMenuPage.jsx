import React from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  Tags,
  Boxes,
  ArrowDownToLine,
  ArrowUpFromLine,
  RefreshCw,
  History,
  CalendarDays,
  CalendarRange,
  Calendar,
  AlertTriangle,
  ClipboardList,
  DatabaseBackup,
  ShieldCheck,
  Settings,
  LogOut
} from 'lucide-react';

const MENU_GROUPS = [
  {
    title: 'Stock Operations',
    items: [
      { to: '/owner-stock-in', label: 'Owner Stock IN', icon: ArrowDownToLine, color: 'text-emerald-600 bg-emerald-50', perm: 'manage_owner_stock' },
      { to: '/supplier-stock-update', label: 'Supplier Stock Update', icon: RefreshCw, color: 'text-blue-600 bg-blue-50', perm: 'manage_suppliers' },
      { to: '/transactions', label: 'Transaction History', icon: History, color: 'text-indigo-600 bg-indigo-50', perm: 'view_dashboard' }
    ]
  },
  {
    title: 'Masters & Alerts',
    items: [
      { to: '/categories', label: 'Category Management', icon: Tags, color: 'text-teal-600 bg-teal-50', perm: 'view_dashboard' },
      { to: '/products', label: 'Product Management', icon: Boxes, color: 'text-violet-600 bg-violet-50', perm: 'view_dashboard' }
    ]
  },
  {
    title: 'Reports',
    items: [
      { to: '/reports/daily', label: 'Daily Reports', icon: CalendarDays, color: 'text-blue-600 bg-blue-50', perm: 'view_reports' },
      { to: '/reports/weekly', label: 'Weekly Reports', icon: CalendarRange, color: 'text-cyan-600 bg-cyan-50', perm: 'view_reports' },
      { to: '/reports/monthly', label: 'Monthly Reports', icon: Calendar, color: 'text-indigo-600 bg-indigo-50', perm: 'view_reports' }
    ]
  },
  {
    title: 'Administration',
    items: [
      { to: '/audit-logs', label: 'Audit Logs', icon: ClipboardList, color: 'text-slate-700 bg-slate-100', perm: 'view_audit_logs' },
      { to: '/backup', label: 'Backup & Restore', icon: DatabaseBackup, color: 'text-emerald-700 bg-emerald-50', perm: 'manage_backup' },
      { to: '/permissions', label: 'Admin & Staff Permissions', icon: ShieldCheck, color: 'text-blue-700 bg-blue-50', perm: 'manage_permissions' },
      { to: '/settings', label: 'Settings', icon: Settings, color: 'text-slate-700 bg-slate-100', perm: 'manage_settings' }
    ]
  }
];

export default function MoreMenuPage() {
  const { user, logout, isAdmin, hasPermission } = useAuth();

  return (
    <div className="space-y-5 pb-4">
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center justify-between shadow-sm">
        <div>
          <p className="font-bold text-slate-900">{user?.full_name}</p>
          <p className="text-xs text-slate-500">Role: <span className="font-semibold text-blue-700">{user?.role}</span> </p>
        </div>
        <button
          onClick={logout}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 text-red-700 hover:bg-red-100 text-xs font-semibold"
        >
          <LogOut size={14} /> Logout
        </button>
      </div>

      {MENU_GROUPS.map((group) => {
        const visible = group.items.filter((i) => isAdmin || hasPermission(i.perm));
        if (visible.length === 0) return null;
        return (
          <div key={group.title} className="space-y-2.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 px-1">{group.title}</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {visible.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-sm hover:border-blue-300 active:scale-[0.99] transition flex flex-col gap-2"
                  >
                    <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${item.color}`}>
                      <Icon size={18} />
                    </div>
                    <span className="text-sm font-semibold text-slate-800 leading-tight">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
