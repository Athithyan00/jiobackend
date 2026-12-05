import React, { useState, useEffect } from 'react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { generateLowStockReportPdf } from '../utils/pdfGenerator';
import { AlertTriangle, FileDown, Edit3 } from 'lucide-react';

export default function LowStockAlertsPage() {
  const { user, hasPermission } = useAuth();
  const [data, setData] = useState({ ownerLow: [], supplierLow: [] });
  const [editId, setEditId] = useState(null);
  const [editScope, setEditScope] = useState('');
  const [newThreshold, setNewThreshold] = useState(0);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = async () => {
    try {
      setData(await api.get('/api/reports/low-stock'));
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => { load(); }, []);

  const saveThreshold = async (scope, id) => {
    setError('');
    setMessage('');
    try {
      if (scope === 'OWNER') {
        await api.put(`/api/owner-stock/${id}`, {
          low_stock_threshold: Number(newThreshold),
          reason: 'Updated Owner low-stock threshold'
        });
      } else {
        await api.put(`/api/supplier-stock/${id}`, {
          low_stock_threshold: Number(newThreshold),
          reason: 'Updated Supplier low-stock threshold'
        });
      }
      setEditId(null);
      setMessage('Threshold updated.');
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const handlePdf = async () => {
    await generateLowStockReportPdf(data, { generatedBy: user?.full_name || 'Admin', action: 'download' });
    setMessage('Low Stock Report PDF downloaded.');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <AlertTriangle className="text-red-600" /> Low Stock Alerts
          </h1>
          <p className="text-sm text-slate-500">Separate alerts for Owner Stock & Supplier-Wise Stock (thresholds are manually editable)</p>
        </div>
        <button onClick={handlePdf} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium">
          <FileDown size={16} /> Download Low Stock PDF
        </button>
      </div>

      {message && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">{message}</div>}
      {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Owner Stock Alerts */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3">
          <h2 className="font-bold text-slate-900">Owner Stock Alerts ({data.ownerLow.length})</h2>
          {['JIO PHONE', 'JIO EC', 'JIO SIM'].map((cat) => {
            const items = data.ownerLow.filter((i) => i.category_name === cat);
            return (
              <div key={cat} className="border border-slate-100 rounded-lg p-3 bg-slate-50">
                <h3 className="text-xs font-bold text-slate-700 uppercase mb-2">Owner Stock – {cat}</h3>
                {items.length === 0 ? (
                  <p className="text-xs text-emerald-700">No low stock alerts</p>
                ) : (
                  <div className="space-y-2">
                    {items.map((item) => (
                      <div key={item.id} className="flex items-center justify-between bg-white p-2 rounded border border-red-100 text-sm">
                        <div>
                          <p className="font-semibold text-slate-900">{item.product_name}</p>
                          <p className="text-xs text-red-600">Available: <strong>{item.available_stock}</strong> (Min: {item.low_stock_threshold})</p>
                        </div>
                        {hasPermission('manage_owner_stock') && (
                          editId === item.id && editScope === 'OWNER' ? (
                            <div className="flex items-center gap-1">
                              <input type="number" min="0" value={newThreshold} onChange={(e) => setNewThreshold(e.target.value)} className="w-16 px-2 py-1 text-xs border rounded" />
                              <button onClick={() => saveThreshold('OWNER', item.id)} className="px-2 py-1 text-xs bg-blue-600 text-white rounded">Save</button>
                              <button onClick={() => setEditId(null)} className="px-2 py-1 text-xs bg-slate-200 rounded">Cancel</button>
                            </div>
                          ) : (
                            <button
                              onClick={() => { setEditId(item.id); setEditScope('OWNER'); setNewThreshold(item.low_stock_threshold); }}
                              className="inline-flex items-center gap-1 px-2 py-1 text-xs bg-blue-50 text-blue-700 rounded hover:bg-blue-100"
                            >
                              <Edit3 size={12} /> Threshold
                            </button>
                          )
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Supplier-Wise Alerts */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3">
          <h2 className="font-bold text-slate-900">Supplier-Wise Alerts ({data.supplierLow.length})</h2>
          {['JIO PHONE', 'JIO EC', 'JIO SIM'].map((cat) => {
            const items = data.supplierLow.filter((i) => i.category_name === cat);
            return (
              <div key={cat} className="border border-slate-100 rounded-lg p-3 bg-slate-50">
                <h3 className="text-xs font-bold text-slate-700 uppercase mb-2">Supplier-wise {cat}</h3>
                {items.length === 0 ? (
                  <p className="text-xs text-emerald-700">No low stock alerts</p>
                ) : (
                  <div className="space-y-2">
                    {items.map((item) => (
                      <div key={item.id} className="flex items-center justify-between bg-white p-2 rounded border border-amber-200 text-sm">
                        <div>
                          <p className="font-semibold text-slate-900">{item.supplier_name} – {item.product_name}</p>
                          <p className="text-xs text-amber-700">Available: <strong>{item.available_stock}</strong> (Min: {item.low_stock_threshold})</p>
                        </div>
                        {hasPermission('manage_suppliers') && (
                          editId === item.id && editScope === 'SUPPLIER' ? (
                            <div className="flex items-center gap-1">
                              <input type="number" min="0" value={newThreshold} onChange={(e) => setNewThreshold(e.target.value)} className="w-16 px-2 py-1 text-xs border rounded" />
                              <button onClick={() => saveThreshold('SUPPLIER', item.id)} className="px-2 py-1 text-xs bg-blue-600 text-white rounded">Save</button>
                              <button onClick={() => setEditId(null)} className="px-2 py-1 text-xs bg-slate-200 rounded">Cancel</button>
                            </div>
                          ) : (
                            <button
                              onClick={() => { setEditId(item.id); setEditScope('SUPPLIER'); setNewThreshold(item.low_stock_threshold); }}
                              className="inline-flex items-center gap-1 px-2 py-1 text-xs bg-blue-50 text-blue-700 rounded hover:bg-blue-100"
                            >
                              <Edit3 size={12} /> Threshold
                            </button>
                          )
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
