import React, { useState, useEffect } from 'react';
import { api } from '../api/client';
import { Settings } from 'lucide-react';

export default function SettingsPage() {
  const [form, setForm] = useState({
    company_name: 'SRS Agencies',
    company_subtitle: ' Stock Management System',
    currency_symbol: '₹',
    default_owner_threshold: '10',
    default_supplier_threshold: '5'
  });
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/api/settings')
      .then((res) => setForm((prev) => ({ ...prev, ...res })))
      .catch((err) => setError(err.message));
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      await api.put('/api/settings', form);
      setMessage('Settings saved successfully.');
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="max-w-xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
          <Settings className="text-blue-600" /> Settings
        </h1>
        <p className="text-sm text-slate-500">Application configuration & default low-stock thresholds</p>
      </div>

      {message && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">{message}</div>}
      {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>}

      <form onSubmit={handleSave} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4 text-sm">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Company Name</label>
          <input type="text" value={form.company_name} onChange={(e) => setForm({ ...form, company_name: e.target.value })} className="w-full px-3 py-2 border rounded-lg" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Subtitle</label>
          <input type="text" value={form.company_subtitle} onChange={(e) => setForm({ ...form, company_subtitle: e.target.value })} className="w-full px-3 py-2 border rounded-lg" />
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Currency Symbol</label>
            <input type="text" value={form.currency_symbol} onChange={(e) => setForm({ ...form, currency_symbol: e.target.value })} className="w-full px-3 py-2 border rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Default Owner Min</label>
            <input type="number" min="0" value={form.default_owner_threshold} onChange={(e) => setForm({ ...form, default_owner_threshold: e.target.value })} className="w-full px-3 py-2 border rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Default Supplier Min</label>
            <input type="number" min="0" value={form.default_supplier_threshold} onChange={(e) => setForm({ ...form, default_supplier_threshold: e.target.value })} className="w-full px-3 py-2 border rounded-lg" />
          </div>
        </div>
        <div className="flex justify-end pt-2">
          <button type="submit" className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold">Save Settings</button>
        </div>
      </form>
    </div>
  );
}
