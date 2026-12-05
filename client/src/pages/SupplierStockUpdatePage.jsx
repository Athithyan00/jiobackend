import React, { useState, useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { api } from '../api/client';
import { todayDate, formatCurrency } from '../utils/format';
import { RefreshCw } from 'lucide-react';

export default function SupplierStockUpdatePage() {
  const [searchParams] = useSearchParams();
  const [suppliers, setSuppliers] = useState([]);
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [manualPending, setManualPending] = useState(false);

  const [form, setForm] = useState({
    supplier_id: searchParams.get('supplier_id') || '',
    category_id: searchParams.get('category_id') || '',
    product_id: '',
    transaction_type: 'SUPPLIER_STOCK_IN',
    quantity: '',
    amount: '',
    paid_amount: '',
    pending_amount: '0',
    transaction_date: todayDate(),
    remarks: ''
  });
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    Promise.all([api.get('/api/suppliers'), api.get('/api/categories'), api.get('/api/products')])
      .then(([sups, cats, prods]) => {
        setSuppliers(sups);
        setCategories(cats);
        setProducts(prods);
        setForm((f) => {
          const supId = f.supplier_id || (sups[0] ? String(sups[0].id) : '');
          const catId = f.category_id || (cats[0] ? String(cats[0].id) : '');
          const firstProd = prods.find((p) => String(p.category_id) === catId);
          return {
            ...f,
            supplier_id: supId,
            category_id: catId,
            product_id: firstProd ? String(firstProd.id) : ''
          };
        });
      })
      .catch((err) => setError(err.message));
  }, []);

  const filteredProducts = products.filter((p) => !form.category_id || String(p.category_id) === String(form.category_id));
  const selectedProd = products.find((p) => String(p.id) === String(form.product_id));

  const updateAmounts = (field, val) => {
    setForm((prev) => {
      const next = { ...prev, [field]: val };
      if (!manualPending && (field === 'amount' || field === 'paid_amount')) {
        const tot = Number(next.amount || 0);
        const paid = Number(next.paid_amount || 0);
        next.pending_amount = String(Math.max(0, tot - paid));
      }
      return next;
    });
  };

  const handleCategoryChange = (catId) => {
    const firstProd = products.find((p) => String(p.category_id) === String(catId));
    setForm({
      ...form,
      category_id: catId,
      product_id: firstProd ? String(firstProd.id) : ''
    });
  };

  const saveStock = async (addAnother = false) => {
    if (!form.supplier_id) {
      setError('Please select a supplier.');
      return;
    }
    setError('');
    setMessage('');
    setSubmitting(true);
    try {
      const res = await api.post(`/api/suppliers/${form.supplier_id}/stock-update`, form);
      setMessage(
        `Saved (${res.transaction_code}). Supplier Stock: ${res.available_stock} | Owner Stock Remaining: ${res.owner_available_stock} | Pending: ${formatCurrency(res.pending_amount)}`
      );
      if (addAnother && categories.length > 1) {
        const curIdx = categories.findIndex((c) => String(c.id) === String(form.category_id));
        const nextCat = categories[(curIdx + 1) % categories.length];
        const nextProd = products.find((p) => String(p.category_id) === String(nextCat.id));
        setForm((f) => ({
          ...f,
          category_id: String(nextCat.id),
          product_id: nextProd ? String(nextProd.id) : '',
          quantity: '',
          amount: '',
          paid_amount: '',
          pending_amount: '0',
          remarks: ''
        }));
      } else {
        setForm((f) => ({ ...f, quantity: '', amount: '', paid_amount: '', pending_amount: '0', remarks: '' }));
      }
      setProducts(await api.get('/api/products'));
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    await saveStock(false);
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
          <RefreshCw className="text-blue-600" /> Supplier Stock Update
        </h1>
        <p className="text-sm text-slate-500">
          Supplier Stock IN automatically adds to Supplier Stock and reduces from Owner Stock.
        </p>
      </div>

      {message && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-medium">{message}</div>}
      {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>}

      {suppliers.length === 0 ? (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 text-sm text-amber-800">
          No suppliers found. Please <Link to="/suppliers" className="underline font-bold">add a supplier</Link> first.
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4 text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Supplier Name *</label>
              <select
                value={form.supplier_id}
                onChange={(e) => setForm({ ...form, supplier_id: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                required
              >
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.supplier_code})</option>)}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Transaction Type *</label>
              <select
                value={form.transaction_type}
                onChange={(e) => setForm({ ...form, transaction_type: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="SUPPLIER_STOCK_IN">SUPPLIER_STOCK_IN</option>
                <option value="SUPPLIER_STOCK_OUT">SUPPLIER_STOCK_OUT</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Product Category *</label>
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
              <label className="block text-xs font-semibold text-slate-700 mb-1">Product Name *</label>
              <select
                value={form.product_id}
                onChange={(e) => setForm({ ...form, product_id: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                required
              >
                {filteredProducts.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} (Owner Avail: {p.owner_available_stock})</option>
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
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Transaction Date (Editable) *</label>
              <input
                type="date"
                value={form.transaction_date}
                onChange={(e) => setForm({ ...form, transaction_date: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Amount (₹)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={form.amount}
                onChange={(e) => updateAmounts('amount', e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                placeholder="0.00"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Paid Amount (₹)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={form.paid_amount}
                onChange={(e) => updateAmounts('paid_amount', e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                placeholder="0.00"
              />
            </div>
          </div>

          <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-700">Pending Amount (₹)</label>
              <label className="flex items-center gap-1.5 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={manualPending}
                  onChange={(e) => setManualPending(e.target.checked)}
                />
                Manual Override
              </label>
            </div>
            <input
              type="number"
              step="0.01"
              min="0"
              disabled={!manualPending}
              value={form.pending_amount}
              onChange={(e) => setForm({ ...form, pending_amount: e.target.value })}
              className="w-full px-3 py-1.5 border border-slate-300 rounded-lg disabled:bg-slate-100 font-semibold"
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

          <div className="pt-2 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => saveStock(true)}
              className="px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Save & Add Next Category'}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Save Supplier Stock Update'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
