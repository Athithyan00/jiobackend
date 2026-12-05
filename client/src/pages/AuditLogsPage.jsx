import React, { useState, useEffect } from 'react';
import { api } from '../api/client';
import { formatDateTime } from '../utils/format';
import { ClipboardList, Search } from 'lucide-react';

export default function AuditLogsPage() {
  const [logs, setLogs] = useState([]);
  const [search, setSearch] = useState('');
  const [moduleName, setModuleName] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [error, setError] = useState('');

  const load = async () => {
    try {
      const qs = new URLSearchParams(
        Object.fromEntries(Object.entries({ search, module_name: moduleName, from, to }).filter(([, v]) => v))
      ).toString();
      setLogs(await api.get(`/api/audit-logs?${qs}`));
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => { load(); }, [search, moduleName, from, to]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
          <ClipboardList className="text-blue-600" /> Audit Logs
        </h1>
        <p className="text-sm text-slate-500">Tracks every manual edit, correction, reversal & permission change</p>
      </div>

      {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>}

      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="relative">
            <Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
            <input type="text" placeholder="Search logs..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-full pl-8 pr-3 py-1.5 text-sm border rounded-lg" />
          </div>
          <select value={moduleName} onChange={(e) => setModuleName(e.target.value)} className="px-3 py-1.5 text-sm border rounded-lg bg-white">
            <option value="">All Modules</option>
            <option value="Owner Stock">Owner Stock</option>
            <option value="Owner Stock IN">Owner Stock IN</option>
            <option value="Owner Stock OUT">Owner Stock OUT</option>
            <option value="Supplier Management">Supplier Management</option>
            <option value="Supplier Stock">Supplier Stock</option>
            <option value="Supplier Stock Update">Supplier Stock Update</option>
            <option value="Transaction History">Transaction History</option>
            <option value="Category Management">Category Management</option>
            <option value="Product Management">Product Management</option>
            <option value="Admin & Staff Permissions">Admin & Staff Permissions</option>
            <option value="Backup & Restore">Backup & Restore</option>
          </select>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="px-2.5 py-1.5 text-sm border rounded-lg" />
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="px-2.5 py-1.5 text-sm border rounded-lg" />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
              <tr>
                <th className="px-3 py-2">Date & Time</th>
                <th className="px-3 py-2">Record ID</th>
                <th className="px-3 py-2">Module</th>
                <th className="px-3 py-2">Field</th>
                <th className="px-3 py-2">Previous Value</th>
                <th className="px-3 py-2">New Value</th>
                <th className="px-3 py-2">Admin User</th>
                <th className="px-3 py-2">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.length === 0 ? (
                <tr><td colSpan={8} className="px-3 py-6 text-center text-slate-400">No audit logs found.</td></tr>
              ) : (
                logs.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2 text-xs">{formatDateTime(l.changed_at)}</td>
                    <td className="px-3 py-2 font-mono text-xs">{l.record_id}</td>
                    <td className="px-3 py-2 font-medium text-xs">{l.module_name}</td>
                    <td className="px-3 py-2 font-mono text-xs">{l.field_changed}</td>
                    <td className="px-3 py-2 text-xs text-rose-700">{l.previous_value || '-'}</td>
                    <td className="px-3 py-2 text-xs text-emerald-700 font-medium">{l.new_value || '-'}</td>
                    <td className="px-3 py-2 text-xs">{l.admin_user}</td>
                    <td className="px-3 py-2 text-xs text-slate-600">{l.reason}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
