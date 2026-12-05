import React, { useState, useEffect } from 'react';
import { api } from '../api/client';
import { ShieldCheck, Plus } from 'lucide-react';
import Modal from '../components/Modal';

const PERM_LABELS = [
  ['view_dashboard', 'View Dashboard & Stock'],
  ['manage_owner_stock', 'Manage Owner Stock (IN / OUT / Edit)'],
  ['manage_categories', 'Manage Categories'],
  ['manage_products', 'Manage Products'],
  ['manage_suppliers', 'Manage Suppliers & Supplier Stock'],
  ['manage_transactions', 'Edit & Reverse Transactions'],
  ['view_reports', 'View Reports'],
  ['export_reports', 'Export PDF & CSV Reports'],
  ['view_audit_logs', 'View Audit Logs'],
  ['manage_backup', 'Manage Backup & Restore'],
  ['manage_settings', 'Manage Settings']
];

export default function PermissionsPage() {
  const [users, setUsers] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [newUser, setNewUser] = useState({ username: '', password: '', full_name: '', role: 'STAFF' });
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = async () => {
    try {
      setUsers(await api.get('/api/auth/users'));
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => { load(); }, []);

  const togglePerm = async (u, key) => {
    if (u.role === 'ADMIN') return;
    setError('');
    setMessage('');
    const updatedPerms = { ...u.permissions, [key]: !u.permissions?.[key] };
    try {
      await api.put(`/api/auth/users/${u.id}/permissions`, {
        permissions: updatedPerms,
        reason: `Toggled ${key} for ${u.username}`
      });
      setMessage(`Permissions updated for ${u.username}.`);
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      await api.post('/api/auth/users', {
        ...newUser,
        permissions: { view_dashboard: true, view_reports: true }
      });
      setMessage('User created.');
      setModalOpen(false);
      setNewUser({ username: '', password: '', full_name: '', role: 'STAFF' });
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="text-blue-600" /> Admin & Staff Permissions
          </h1>
          <p className="text-sm text-slate-500">Staff is read-only by default; Admin can grant selected permissions</p>
        </div>
        <button onClick={() => setModalOpen(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium">
          <Plus size={16} /> Add User
        </button>
      </div>

      {message && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">{message}</div>}
      {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>}

      <div className="space-y-4">
        {users.map((u) => (
          <div key={u.id} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="font-bold text-slate-900">{u.full_name} <span className="text-xs font-mono text-slate-500">(@{u.username})</span></h2>
                <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${u.role === 'ADMIN' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                  {u.role}
                </span>
              </div>
              {u.role === 'ADMIN' && <span className="text-xs text-slate-500">Full Access (All Modules)</span>}
            </div>

            {u.role === 'STAFF' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-2 border-t border-slate-100">
                {PERM_LABELS.map(([key, label]) => (
                  <label key={key} className="flex items-center gap-2 text-sm text-slate-700 p-2 rounded-lg bg-slate-50 cursor-pointer hover:bg-slate-100">
                    <input
                      type="checkbox"
                      checked={Boolean(u.permissions?.[key])}
                      onChange={() => togglePerm(u, key)}
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      <Modal open={modalOpen} title="Add User" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-3 text-sm">
          <div><label className="block text-xs font-semibold mb-1">Full Name</label><input type="text" value={newUser.full_name} onChange={(e) => setNewUser({ ...newUser, full_name: e.target.value })} className="w-full px-3 py-1.5 border rounded-lg" required /></div>
          <div><label className="block text-xs font-semibold mb-1">Username</label><input type="text" value={newUser.username} onChange={(e) => setNewUser({ ...newUser, username: e.target.value })} className="w-full px-3 py-1.5 border rounded-lg" required /></div>
          <div><label className="block text-xs font-semibold mb-1">Password</label><input type="password" value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} className="w-full px-3 py-1.5 border rounded-lg" required /></div>
          <div>
            <label className="block text-xs font-semibold mb-1">Role</label>
            <select value={newUser.role} onChange={(e) => setNewUser({ ...newUser, role: e.target.value })} className="w-full px-3 py-1.5 border rounded-lg bg-white">
              <option value="STAFF">STAFF</option>
              <option value="ADMIN">ADMIN</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg bg-slate-100 text-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white">Save</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
