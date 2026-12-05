import React, { useState, useEffect } from 'react';
import { api } from '../api/client';
import { todayDate } from '../utils/format';
import { ArrowDownToLine } from 'lucide-react';

export default function OwnerStockInPage() {
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [form, setForm] = useState({
    category_id: '',
    product_id: '',
    quantity: '',
    transaction_date: todayDate(),
    supplier_id: '',
    invoice_ref: '',
    amount: '',
    remarks: ''
  });
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    Promise.all([api.get('/api/categories'), api.get('/api/products'), api.get('/api/suppliers')])
      .then(([cats, prods, sups]) => {
        setCategories(cats);
        setProducts(prods);
        setSuppliers(sups);
        if (cats.length > 0) {
          const firstCatId = String(cats[0].id);
          const firstProd = prods.find((p) => String(p.category_id) === firstCatId);
          setForm((f) => ({
            ...f,
            category_id: firstCatId,
            product_id: firstProd ? String(firstProd.id) : ''
          }));
        }
      })
      .catch((err) => setError(err.message));
  }, []);

  const filteredProducts = products.filter((p) => !form.category_id || String(p.category_id) === String(form.category_id));
  const selectedProd = products.find((p) => String(p.id) === String(form.product_id));
  const addChip = (amt) => setForm((f) => ({ ...f, quantity: String((Number(f.quantity || 0)) + amt) }));

  const handleCategoryChange = (catId) => {
    const firstProd = products.find((p) => String(p.category_id) === String(catId));
    setForm({
      ...form,
      category_id: catId,
      product_id: firstProd ? String(firstProd.id) : ''
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setSubmitting(true);
    try {
      const res = await api.post('/api/owner-stock/in', {
        ...form,
        supplier_id: form.supplier_id || null,
        amount: form.amount || 0
      });
      setMessage(`Owner Stock IN saved (${res.transaction_code}). New Available Owner Stock: ${res.available_stock}`);
      setForm((f) => ({ ...f, quantity: '', invoice_ref: '', amount: '', remarks: '' }));
      setProducts(await api.get('/api/products'));
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
          <ArrowDownToLine className="text-emerald-600" /> Owner Stock IN
        </h1>
        <p className="text-sm text-slate-500">Add stock directly into Owner Stock inventory</p>
      </div>

      {message && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-medium">{message}</div>}
      {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>}

      <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4 text-sm">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Category *</label>
            <select
              value={form.category_id}
              onChange={(e) => handleCategoryChange(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              required
            >
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Product *</label>
            <select
              value={form.product_id}
              onChange={(e) => setForm({ ...form, product_id: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              required
            >
              {filteredProducts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} (Avail: {p.owner_available_stock})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Quantity *</label>
            <input
              type="number"
              min="1"
              value={form.quantity}
              onChange={(e) => setForm({ ...form, quantity: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              placeholder="Enter quantity"
              required
            />
            <div className="flex flex-wrap gap-1.5 mt-1.5">
              {[5, 10, 25, 50, 100].map((n) => (
                <button key={n} type="button" onClick={() => addChip(n)} className="px-2 py-0.5 text-xs rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 font-medium">
                  +{n}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Date (Editable) *</label>
            <input
              type="date"
              value={form.transaction_date}
              onChange={(e) => setForm({ ...form, transaction_date: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Supplier Name (Optional)</label>
            <select
              value={form.supplier_id}
              onChange={(e) => setForm({ ...form, supplier_id: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              <option value="">-- None (Owner Stock Only) --</option>
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Invoice Reference</label>
            <input
              type="text"
              value={form.invoice_ref}
              onChange={(e) => setForm({ ...form, invoice_ref: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              placeholder="e.g. INV-2026-001"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Amount (Optional, ₹)</label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              placeholder="0.00"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Remarks</label>
            <input
              type="text"
              value={form.remarks}
              onChange={(e) => setForm({ ...form, remarks: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              placeholder="Optional notes"
            />
          </div>
        </div>

        {selectedProd && (
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
            <span className="text-slate-600">Current Owner Stock: <strong>{selectedProd.owner_available_stock}</strong></span>
            <span className="text-emerald-700 font-bold">
              After Stock IN: {Number(selectedProd.owner_available_stock) + Number(form.quantity || 0)}
            </span>
          </div>
        )}

        <div className="pt-2 flex justify-end gap-2">
          <button
            type="submit"
            disabled={submitting}
            className="px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50"
          >
            {submitting ? 'Saving...' : 'Save Owner Stock IN'}
          </button>
        </div>
      </form>
    </div>
  );
}
