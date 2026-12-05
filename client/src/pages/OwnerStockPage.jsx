import React, { useState, useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatQty, formatDateTime, exportToCsv } from '../utils/format';
import Modal from '../components/Modal';
import { Edit3, Download, Search, ArrowDownToLine, ArrowUpFromLine } from 'lucide-react';

export default function OwnerStockPage() {
  const { hasPermission } = useAuth();
  const [searchParams] = useSearchParams();
  const [records, setRecords] = useState([]);
  const [categorySummary, setCategorySummary] = useState([]);
  const [categories, setCategories] = useState([]);
  const [catFilter, setCatFilter] = useState(searchParams.get('category') || '');
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});

  const loadData = async () => {
    try {
      const [stockRes, catsRes] = await Promise.all([
        api.get(`/api/owner-stock?category_id=${catFilter}&search=${encodeURIComponent(search)}`),
        api.get('/api/categories')
      ]);
      setRecords(stockRes.records || []);
      setCategorySummary(stockRes.categorySummary || []);
      setCategories(catsRes || []);
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => {
    loadData();
  }, [catFilter, search]);

  const openEdit = (rec) => {
    setEditing(rec);
    setForm({
      opening_stock: rec.opening_stock,
      stock_in: rec.stock_in,
      stock_out: rec.stock_out,
      available_stock: rec.available_stock,
      low_stock_threshold: rec.low_stock_threshold,
      remarks: rec.remarks || '',
      manual_override: false,
      reason: 'Manual Owner Stock adjustment'
    });
  };

  const handleFieldChange = (field, val) => {
    setForm((prev) => {
      const next = { ...prev, [field]: val };
      if (!next.manual_override && ['opening_stock', 'stock_in', 'stock_out'].includes(field)) {
        next.available_stock =
          Number(next.opening_stock || 0) +
          Number(next.stock_in || 0) -
          Number(next.stock_out || 0) +
          Number(editing?.reversals || 0);
      }
      return next;
    });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      await api.put(`/api/owner-stock/${editing.id}`, form);
      setMessage(`Updated Owner Stock for ${editing.product_name}.`);
      setEditing(null);
      loadData();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleExportCsv = async () => {
    await exportToCsv(
      'SRS_Owner_Stock.csv',
      ['Product ID', 'Code', 'Product Name', 'Category', 'Opening', 'Stock IN', 'Stock OUT', 'Reversals', 'Available', 'Threshold', 'Remarks', 'Updated Date'],
      records.map((r) => [
        r.product_id, r.product_code, r.product_name, r.category_name,
        r.opening_stock, r.stock_in, r.stock_out, r.reversals,
        r.available_stock, r.low_stock_threshold, r.remarks, r.updated_at
      ])
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Owner Stock Management</h1>
          <p className="text-sm text-slate-500">Central inventory for JIO PHONE, JIO EC & JIO SIM</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {hasPermission('manage_owner_stock') && (
            <Link to="/owner-stock-in" className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium">
              <ArrowDownToLine size={16} /> Stock IN
            </Link>
          )}
          <button
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-sm font-medium"
          >
            <Download size={16} /> Export CSV
          </button>
        </div>
      </div>

      {message && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">{message}</div>}
      {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>}

      {/* Category Summary Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {categorySummary.map((c) => (
          <div key={c.category_id} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <div className="flex justify-between items-center">
              <span className="font-bold text-slate-900">{c.category_name}</span>
              <span className="text-xl font-bold text-blue-700">{formatQty(c.available_stock)}</span>
            </div>
            <div className="text-xs text-slate-500 mt-1 flex justify-between">
              <span>IN: {formatQty(c.total_stock_in)}</span>
              <span>OUT: {formatQty(c.total_stock_out)}</span>
              <span>Low items: {c.low_stock_count}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-4">
        <div className="flex flex-wrap gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search size={16} className="absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              placeholder="Search product name or code..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>

        {/* Mobile Owner Stock Cards */}
        <div className="md:hidden space-y-2.5">
          {records.map((r) => {
            const isLow = Number(r.available_stock) <= Number(r.low_stock_threshold);
            return (
              <div key={r.id} className="rounded-xl border border-slate-200 p-3.5 bg-slate-50/70 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-slate-900 text-sm">{r.product_name}</p>
                    <p className="text-[11px] text-slate-500">{r.product_code} • {r.category_name}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {isLow && <span className="text-[10px] px-1.5 py-0.5 bg-red-100 text-red-700 rounded font-bold">LOW</span>}
                    {hasPermission('manage_owner_stock') && (
                      <button onClick={() => openEdit(r)} className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 text-xs font-semibold">
                        Edit
                      </button>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-1.5 text-center bg-white rounded-lg p-2 border border-slate-100 text-xs">
                  <div><span className="text-[10px] text-slate-400 block">Open</span><strong>{formatQty(r.opening_stock)}</strong></div>
                  <div><span className="text-[10px] text-slate-400 block">IN</span><strong className="text-emerald-700">{formatQty(r.stock_in)}</strong></div>
                  <div><span className="text-[10px] text-slate-400 block">OUT</span><strong className="text-rose-700">{formatQty(r.stock_out)}</strong></div>
                  <div className="bg-blue-50 rounded"><span className="text-[10px] text-blue-700 block">Avail</span><strong className={isLow ? 'text-red-600' : 'text-blue-900'}>{formatQty(r.available_stock)}</strong></div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Desktop Owner Stock Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
              <tr>
                <th className="px-3 py-2.5">Code</th>
                <th className="px-3 py-2.5">Product Name</th>
                <th className="px-3 py-2.5">Category</th>
                <th className="px-3 py-2.5 text-right">Opening</th>
                <th className="px-3 py-2.5 text-right">Stock IN</th>
                <th className="px-3 py-2.5 text-right">Stock OUT</th>
                <th className="px-3 py-2.5 text-right">Available</th>
                <th className="px-3 py-2.5 text-right">Threshold</th>
                <th className="px-3 py-2.5">Updated</th>
                <th className="px-3 py-2.5 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {records.map((r) => {
                const isLow = Number(r.available_stock) <= Number(r.low_stock_threshold);
                return (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-mono text-xs">{r.product_code}</td>
                    <td className="px-3 py-2.5 font-medium text-slate-900">{r.product_name}</td>
                    <td className="px-3 py-2.5 text-xs font-semibold text-slate-600">{r.category_name}</td>
                    <td className="px-3 py-2.5 text-right">{formatQty(r.opening_stock)}</td>
                    <td className="px-3 py-2.5 text-right text-emerald-700">{formatQty(r.stock_in)}</td>
                    <td className="px-3 py-2.5 text-right text-rose-700">{formatQty(r.stock_out)}</td>
                    <td className={`px-3 py-2.5 text-right font-bold ${isLow ? 'text-red-600' : 'text-slate-900'}`}>
                      {formatQty(r.available_stock)}
                      {isLow && <span className="ml-1 text-[10px] px-1.5 py-0.5 bg-red-100 text-red-700 rounded">LOW</span>}
                    </td>
                    <td className="px-3 py-2.5 text-right">{formatQty(r.low_stock_threshold)}</td>
                    <td className="px-3 py-2.5 text-xs text-slate-500">{formatDateTime(r.updated_at)}</td>
                    <td className="px-3 py-2.5 text-center">
                      {hasPermission('manage_owner_stock') ? (
                        <button
                          onClick={() => openEdit(r)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-medium"
                        >
                          <Edit3 size={13} /> Edit
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">Read-Only</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Modal */}
      <Modal open={Boolean(editing)} title={`Edit Owner Stock – ${editing?.product_name}`} onClose={() => setEditing(null)}>
        <form onSubmit={handleSave} className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Opening Stock</label>
              <input
                type="number"
                min="0"
                value={form.opening_stock ?? 0}
                onChange={(e) => handleFieldChange('opening_stock', e.target.value)}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Stock IN</label>
              <input
                type="number"
                min="0"
                value={form.stock_in ?? 0}
                onChange={(e) => handleFieldChange('stock_in', e.target.value)}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Stock OUT</label>
              <input
                type="number"
                min="0"
                value={form.stock_out ?? 0}
                onChange={(e) => handleFieldChange('stock_out', e.target.value)}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Low Stock Threshold</label>
              <input
                type="number"
                min="0"
                value={form.low_stock_threshold ?? 0}
                onChange={(e) => handleFieldChange('low_stock_threshold', e.target.value)}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                required
              />
            </div>
          </div>

          <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 mb-2">
              <input
                type="checkbox"
                checked={Boolean(form.manual_override)}
                onChange={(e) => setForm({ ...form, manual_override: e.target.checked })}
              />
              Controlled Manual Override for Available Stock
            </label>
            <input
              type="number"
              min="0"
              disabled={!form.manual_override}
              value={form.available_stock ?? 0}
              onChange={(e) => setForm({ ...form, available_stock: e.target.value })}
              className="w-full px-3 py-1.5 border border-slate-300 rounded-lg disabled:bg-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Remarks</label>
            <input
              type="text"
              value={form.remarks ?? ''}
              onChange={(e) => setForm({ ...form, remarks: e.target.value })}
              className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Reason for Change (Audit Log)</label>
            <input
              type="text"
              value={form.reason ?? ''}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
              className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
              required
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 font-medium">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 font-medium">
              Save
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
