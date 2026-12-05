import React, { useState, useEffect } from 'react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatCurrency, formatQty } from '../utils/format';
import Modal from '../components/Modal';
import { Plus, Edit3, Search } from 'lucide-react';

export default function ProductsPage() {
  const { hasPermission } = useAuth();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    product_code: '', name: '', category_id: '', unit: 'PCS',
    default_price: 0, low_stock_threshold: 10, opening_stock: 0, remarks: '', reason: ''
  });
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = async () => {
    try {
      const [prods, cats] = await Promise.all([
        api.get(`/api/products?category_id=${catFilter}&search=${encodeURIComponent(search)}`),
        api.get('/api/categories')
      ]);
      setProducts(prods);
      setCategories(cats);
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => { load(); }, [catFilter, search]);

  const openNew = () => {
    setEditing(null);
    setForm({
      product_code: '', name: '', category_id: categories[0]?.id || '', unit: 'PCS',
      default_price: 0, low_stock_threshold: 10, opening_stock: 0, remarks: '', reason: ''
    });
    setModalOpen(true);
  };

  const openEdit = (p) => {
    setEditing(p);
    setForm({
      product_code: p.product_code,
      name: p.name,
      category_id: p.category_id,
      unit: p.unit,
      default_price: p.default_price,
      low_stock_threshold: p.low_stock_threshold,
      remarks: p.remarks || '',
      is_active: Boolean(p.is_active),
      reason: 'Manual product update'
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      if (editing) {
        await api.put(`/api/products/${editing.id}`, form);
        setMessage('Product updated successfully.');
      } else {
        await api.post('/api/products', form);
        setMessage('Product added successfully.');
      }
      setModalOpen(false);
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Product Management</h1>
          <p className="text-sm text-slate-500">Manage products across JIO PHONE, JIO EC & JIO SIM</p>
        </div>
        {hasPermission('manage_products') && (
          <button onClick={openNew} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium">
            <Plus size={16} /> Add Product
          </button>
        )}
      </div>

      {message && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">{message}</div>}
      {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>}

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
          <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white">
            <option value="">All Categories</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
              <tr>
                <th className="px-3 py-2.5">Code</th>
                <th className="px-3 py-2.5">Product Name</th>
                <th className="px-3 py-2.5">Category</th>
                <th className="px-3 py-2.5 text-right">Price</th>
                <th className="px-3 py-2.5 text-right">Owner Avail</th>
                <th className="px-3 py-2.5 text-right">Min Threshold</th>
                <th className="px-3 py-2.5">Remarks</th>
                <th className="px-3 py-2.5 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {products.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2.5 font-mono text-xs">{p.product_code}</td>
                  <td className="px-3 py-2.5 font-semibold text-slate-900">{p.name}</td>
                  <td className="px-3 py-2.5 text-xs font-semibold text-slate-600">{p.category_name}</td>
                  <td className="px-3 py-2.5 text-right">{formatCurrency(p.default_price)}</td>
                  <td className="px-3 py-2.5 text-right font-bold">{formatQty(p.owner_available_stock)}</td>
                  <td className="px-3 py-2.5 text-right">{p.low_stock_threshold}</td>
                  <td className="px-3 py-2.5 text-xs text-slate-500">{p.remarks}</td>
                  <td className="px-3 py-2.5 text-center">
                    {hasPermission('manage_products') ? (
                      <button onClick={() => openEdit(p)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-medium">
                        <Edit3 size={13} /> Edit
                      </button>
                    ) : <span className="text-xs text-slate-400">Read-Only</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={modalOpen} title={editing ? `Edit Product – ${editing.name}` : 'Add Product'} onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSave} className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Product Code</label>
              <input type="text" value={form.product_code} onChange={(e) => setForm({ ...form, product_code: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg" required />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
              <select value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white" required>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Product Name</label>
            <input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg" required />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Price (₹)</label>
              <input type="number" step="0.01" min="0" value={form.default_price} onChange={(e) => setForm({ ...form, default_price: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Threshold</label>
              <input type="number" min="0" value={form.low_stock_threshold} onChange={(e) => setForm({ ...form, low_stock_threshold: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg" />
            </div>
            {!editing && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Opening Stock</label>
                <input type="number" min="0" value={form.opening_stock} onChange={(e) => setForm({ ...form, opening_stock: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg" />
              </div>
            )}
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Remarks</label>
            <input type="text" value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg" />
          </div>
          {editing && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Reason for Change</label>
              <input type="text" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg" required />
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 font-medium">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 font-medium">Save</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
