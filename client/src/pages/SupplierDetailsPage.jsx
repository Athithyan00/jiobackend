import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatCurrency, formatQty, formatDateTime, todayDate } from '../utils/format';
import Modal from '../components/Modal';
import { ArrowLeft, Edit3, Plus, ArrowDownToLine } from 'lucide-react';

export default function SupplierDetailsPage() {
  const { id } = useParams();
  const { hasPermission } = useAuth();
  const [data, setData] = useState(null);
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [filters, setFilters] = useState({ from: '', to: '', category_id: '', product_id: '' });
  const [editStock, setEditStock] = useState(null);
  const [stockForm, setStockForm] = useState({});
  const [editTx, setEditTx] = useState(null);
  const [txForm, setTxForm] = useState({});
  const [addStockOpen, setAddStockOpen] = useState(false);
  const [addStockForm, setAddStockForm] = useState({
    category_id: '', product_id: '', quantity: '', amount: '', paid_amount: '', pending_amount: '0', transaction_date: todayDate(), remarks: ''
  });
  const [manualPending, setManualPending] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = async () => {
    try {
      const qs = new URLSearchParams(
        Object.fromEntries(Object.entries(filters).filter(([, v]) => v))
      ).toString();
      const [supRes, cats, prods] = await Promise.all([
        api.get(`/api/suppliers/${id}?${qs}`),
        api.get('/api/categories'),
        api.get('/api/products')
      ]);
      setData(supRes);
      setCategories(cats);
      setProducts(prods);
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => { load(); }, [id, filters.from, filters.to, filters.category_id, filters.product_id]);

  const openEditStock = (rec) => {
    setEditStock(rec);
    setStockForm({
      opening_stock: rec.opening_stock,
      stock_in: rec.stock_in,
      stock_out: rec.stock_out,
      available_stock: rec.available_stock,
      low_stock_threshold: rec.low_stock_threshold,
      total_amount: rec.total_amount,
      paid_amount: rec.paid_amount,
      pending_amount: rec.pending_amount,
      remarks: rec.remarks || '',
      reason: 'Manual supplier stock/financial edit'
    });
  };

  const saveStockEdit = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      await api.put(`/api/supplier-stock/${editStock.id}`, stockForm);
      setMessage('Supplier stock & financial record updated.');
      setEditStock(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const openEditTx = (tx) => {
    setEditTx(tx);
    setTxForm({
      transaction_date: String(tx.transaction_date).slice(0, 10),
      quantity: tx.quantity,
      amount: tx.amount,
      paid_amount: tx.paid_amount,
      pending_amount: tx.pending_amount,
      remarks: tx.remarks || '',
      audit_reason: 'Manual supplier transaction edit'
    });
  };

  const saveTxEdit = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      await api.put(`/api/transactions/${editTx.id}`, txForm);
      setMessage('Transaction updated successfully.');
      setEditTx(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const openAddStock = (catId = '', prodId = '') => {
    const resolvedCatId = catId || (categories[0] ? String(categories[0].id) : '');
    const resolvedProdId = prodId || (products.find((p) => String(p.category_id) === String(resolvedCatId))?.id ? String(products.find((p) => String(p.category_id) === String(resolvedCatId)).id) : '');
    setManualPending(false);
    setAddStockForm({
      category_id: String(resolvedCatId),
      product_id: String(resolvedProdId),
      quantity: '',
      amount: '',
      paid_amount: '',
      pending_amount: '0',
      transaction_date: todayDate(),
      remarks: ''
    });
    setAddStockOpen(true);
  };

  const handleAddStockAmount = (field, val) => {
    setAddStockForm((prev) => {
      const next = { ...prev, [field]: val };
      if (!manualPending && (field === 'amount' || field === 'paid_amount')) {
        next.pending_amount = String(Math.max(0, Number(next.amount || 0) - Number(next.paid_amount || 0)));
      }
      return next;
    });
  };

  const saveAddStock = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const res = await api.post(`/api/suppliers/${id}/stock-update`, {
        ...addStockForm,
        transaction_type: 'SUPPLIER_STOCK_IN'
      });
      setMessage(`Stock IN saved (${res.transaction_code}). Supplier Stock: ${res.available_stock} | Owner Stock Remaining: ${res.owner_available_stock}`);
      setAddStockOpen(false);
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  if (!data) {
    return <div className="p-6 text-slate-500">Loading supplier details...</div>;
  }

  const { supplier, summary, stockRecords, transactions } = data;

  // Compute category-wise breakdown for this supplier across all categories
  const categoryBreakdown = categories.map((cat) => {
    const recs = stockRecords.filter((r) => String(r.category_id) === String(cat.id));
    return {
      category_id: cat.id,
      category_name: cat.name,
      available: recs.reduce((s, r) => s + Number(r.available_stock), 0),
      stock_in: recs.reduce((s, r) => s + Number(r.stock_in), 0),
      stock_out: recs.reduce((s, r) => s + Number(r.stock_out), 0),
      total_amount: recs.reduce((s, r) => s + Number(r.total_amount), 0),
      paid_amount: recs.reduce((s, r) => s + Number(r.paid_amount), 0),
      pending_amount: recs.reduce((s, r) => s + Number(r.pending_amount), 0)
    };
  });

  // Build complete category -> all products tree for this supplier (shows 0 for products not yet stocked)
  const recordByProductId = Object.fromEntries(stockRecords.map((r) => [String(r.product_id), r]));
  const visibleCategories = filters.category_id
    ? categories.filter((c) => String(c.id) === String(filters.category_id))
    : categories;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link to="/suppliers" className="p-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-50">
            <ArrowLeft size={18} />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">{supplier.name}</h1>
            <p className="text-sm text-slate-500">ID: {supplier.id} • Code: {supplier.supplier_code} • Status: {supplier.status}</p>
          </div>
        </div>
        {hasPermission('manage_suppliers') && (
          <button
            onClick={() => openAddStock()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
          >
            <Plus size={16} /> Add Stock IN
          </button>
        )}
      </div>

      {message && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">{message}</div>}
      {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>}

      {/* Supplier Info + Stock Summary + Financial Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-1.5 text-sm">
          <h2 className="font-bold text-slate-900 mb-2">Supplier Information</h2>
          <p><span className="text-slate-500">Supplier ID:</span> <strong>{supplier.id} ({supplier.supplier_code})</strong></p>
          <p><span className="text-slate-500">Name:</span> <strong>{supplier.name}</strong></p>
          <p><span className="text-slate-500">Mobile:</span> {supplier.mobile || '-'}</p>
          <p><span className="text-slate-500">Address:</span> {supplier.address || '-'}</p>
          <p><span className="text-slate-500">Remarks:</span> {supplier.remarks || '-'}</p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm text-sm">
          <h2 className="font-bold text-slate-900 mb-3">Supplier Stock Summary</h2>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="bg-slate-50 p-2.5 rounded-lg"><span className="text-xs text-slate-500 block">JIO PHONE</span><strong className="text-lg">{formatQty(summary.jio_phone_stock)}</strong></div>
            <div className="bg-slate-50 p-2.5 rounded-lg"><span className="text-xs text-slate-500 block">JIO EC</span><strong className="text-lg">{formatQty(summary.jio_ec_stock)}</strong></div>
            <div className="bg-slate-50 p-2.5 rounded-lg"><span className="text-xs text-slate-500 block">JIO SIM</span><strong className="text-lg">{formatQty(summary.jio_sim_stock)}</strong></div>
            <div className="bg-blue-50 p-2.5 rounded-lg"><span className="text-xs text-blue-700 block">Total Stock</span><strong className="text-lg text-blue-900">{formatQty(summary.total_stock)}</strong></div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm text-sm">
          <h2 className="font-bold text-slate-900 mb-3">Supplier Financial Summary</h2>
          <div className="space-y-2.5">
            <div className="flex justify-between p-2 rounded-lg bg-slate-50">
              <span className="text-slate-600">Total Amount</span>
              <strong className="text-slate-900">{formatCurrency(summary.total_amount)}</strong>
            </div>
            <div className="flex justify-between p-2 rounded-lg bg-emerald-50">
              <span className="text-emerald-700">Paid Amount</span>
              <strong className="text-emerald-800">{formatCurrency(summary.paid_amount)}</strong>
            </div>
            <div className="flex justify-between p-2 rounded-lg bg-amber-50">
              <span className="text-amber-700">Pending Amount</span>
              <strong className="text-amber-800">{formatCurrency(summary.pending_amount)}</strong>
            </div>
          </div>
        </div>
      </div>

      {/* Category-Wise Breakdown Cards for this Supplier */}
      <div>
        <div className="flex items-center justify-between mb-2.5">
          <h2 className="text-lg font-bold text-slate-900">Category-Wise Stock & Amounts</h2>
          {filters.category_id && (
            <button
              onClick={() => setFilters({ ...filters, category_id: '' })}
              className="text-xs px-2.5 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 font-semibold"
            >
              Show All Categories
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {categoryBreakdown.map((c) => {
            const active = String(filters.category_id) === String(c.category_id);
            return (
              <div
                key={c.category_id}
                onClick={() => setFilters({ ...filters, category_id: active ? '' : String(c.category_id) })}
                className={`rounded-xl border p-3.5 shadow-sm cursor-pointer transition ${
                  active ? 'bg-blue-50 border-blue-500 ring-1 ring-blue-500' : 'bg-white border-slate-200 hover:border-blue-300'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="font-bold text-slate-900">{c.category_name}</span>
                  <span className="text-lg font-bold text-blue-700">{formatQty(c.available)}</span>
                </div>
                <div className="grid grid-cols-3 gap-1 text-[11px] text-slate-600 bg-slate-50 rounded-lg p-2 mb-2">
                  <span>IN: <strong className="text-emerald-700">{formatQty(c.stock_in)}</strong></span>
                  <span>OUT: <strong className="text-rose-700">{formatQty(c.stock_out)}</strong></span>
                  <span>Pending: <strong className="text-amber-700">{formatCurrency(c.pending_amount)}</strong></span>
                </div>
                {hasPermission('manage_suppliers') && (
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); openAddStock(c.category_id); }}
                    className="inline-flex items-center justify-center gap-1 w-full py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                  >
                    <Plus size={13} /> Add {c.category_name} Stock
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* All Categories & All Products for this Supplier */}
      <div className="space-y-4">
        <h2 className="text-lg font-bold text-slate-900">All Categories & Products for {supplier.name}</h2>
        {visibleCategories.map((cat) => {
          const catProducts = products.filter((p) => String(p.category_id) === String(cat.id));
          return (
            <div key={cat.id} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-bold text-slate-900 text-base">{cat.name}</h3>
                {hasPermission('manage_suppliers') && (
                  <button
                    onClick={() => openAddStock(cat.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-semibold"
                  >
                    <ArrowDownToLine size={13} /> Add {cat.name}
                  </button>
                )}
              </div>
              {/* Mobile Product Cards */}
              <div className="md:hidden space-y-2">
                {catProducts.map((p) => {
                  const r = recordByProductId[String(p.id)];
                  return (
                    <div
                      key={p.id}
                      onClick={() => hasPermission('manage_suppliers') && openAddStock(cat.id, p.id)}
                      className="rounded-lg border border-slate-200 p-3 bg-slate-50/70 space-y-1.5 cursor-pointer active:scale-[0.99]"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900 text-sm">{p.name}</span>
                        <span className="text-xs font-bold text-blue-700">Sup Avail: {formatQty(r?.available_stock || 0)}</span>
                      </div>
                      <div className="grid grid-cols-3 gap-1 text-[11px] text-slate-600">
                        <span>Owner: <strong>{formatQty(p.owner_available_stock)}</strong></span>
                        <span>IN: <strong className="text-emerald-700">{formatQty(r?.stock_in || 0)}</strong></span>
                        <span>Pend: <strong className="text-amber-700">{formatCurrency(r?.pending_amount || 0)}</strong></span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Product Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                    <tr>
                      <th className="px-3 py-2">Product</th>
                      <th className="px-3 py-2 text-right">Owner Avail</th>
                      <th className="px-3 py-2 text-right">Supplier Avail</th>
                      <th className="px-3 py-2 text-right">IN</th>
                      <th className="px-3 py-2 text-right">OUT</th>
                      <th className="px-3 py-2 text-right">Total Amt</th>
                      <th className="px-3 py-2 text-right">Paid</th>
                      <th className="px-3 py-2 text-right">Pending</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {catProducts.map((p) => {
                      const r = recordByProductId[String(p.id)];
                      return (
                        <tr
                          key={p.id}
                          onClick={() => hasPermission('manage_suppliers') && openAddStock(cat.id, p.id)}
                          className={`hover:bg-slate-50 ${hasPermission('manage_suppliers') ? 'cursor-pointer' : ''}`}
                        >
                          <td className="px-3 py-2 font-medium text-slate-900">{p.name}</td>
                          <td className="px-3 py-2 text-right text-slate-500">{formatQty(p.owner_available_stock)}</td>
                          <td className="px-3 py-2 text-right font-bold text-blue-700">{formatQty(r?.available_stock || 0)}</td>
                          <td className="px-3 py-2 text-right text-emerald-700">{formatQty(r?.stock_in || 0)}</td>
                          <td className="px-3 py-2 text-right text-rose-700">{formatQty(r?.stock_out || 0)}</td>
                          <td className="px-3 py-2 text-right">{formatCurrency(r?.total_amount || 0)}</td>
                          <td className="px-3 py-2 text-right text-emerald-700">{formatCurrency(r?.paid_amount || 0)}</td>
                          <td className="px-3 py-2 text-right text-amber-700 font-semibold">{formatCurrency(r?.pending_amount || 0)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}
      </div>

      {/* Supplier Transaction History */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <h2 className="text-lg font-bold text-slate-900">Supplier Transaction History</h2>
          <div className="flex flex-wrap gap-2">
            <input type="date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <input type="date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <select value={filters.category_id} onChange={(e) => setFilters({ ...filters, category_id: e.target.value })} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white">
              <option value="">All Categories</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select value={filters.product_id} onChange={(e) => setFilters({ ...filters, product_id: e.target.value })} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white">
              <option value="">All Products</option>
              {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
              <tr>
                <th className="px-3 py-2">Date</th>
                <th className="px-3 py-2">Product</th>
                <th className="px-3 py-2">Category</th>
                <th className="px-3 py-2">Type</th>
                <th className="px-3 py-2 text-right">Qty</th>
                <th className="px-3 py-2 text-right">Amount</th>
                <th className="px-3 py-2 text-right">Paid</th>
                <th className="px-3 py-2 text-right">Pending</th>
                <th className="px-3 py-2">Remarks</th>
                <th className="px-3 py-2 text-center">Edit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {transactions.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2 text-xs">{formatDateTime(t.transaction_date)}</td>
                  <td className="px-3 py-2 font-medium">{t.product_name}</td>
                  <td className="px-3 py-2 text-xs">{t.category_name}</td>
                  <td className="px-3 py-2 text-xs font-mono">{t.transaction_type}</td>
                  <td className="px-3 py-2 text-right font-semibold">{formatQty(t.quantity)}</td>
                  <td className="px-3 py-2 text-right">{formatCurrency(t.amount)}</td>
                  <td className="px-3 py-2 text-right text-emerald-700">{formatCurrency(t.paid_amount)}</td>
                  <td className="px-3 py-2 text-right text-amber-700">{formatCurrency(t.pending_amount)}</td>
                  <td className="px-3 py-2 text-xs text-slate-500">{t.remarks}</td>
                  <td className="px-3 py-2 text-center">
                    {hasPermission('manage_transactions') && t.status === 'ACTIVE' && (
                      <button onClick={() => openEditTx(t)} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs">
                        <Edit3 size={12} /> Edit
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Stock IN Modal right on Supplier Details */}
      <Modal open={addStockOpen} title={`Add Stock IN – ${supplier.name}`} onClose={() => setAddStockOpen(false)}>
        <form onSubmit={saveAddStock} className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Category *</label>
              <select
                value={addStockForm.category_id}
                onChange={(e) => {
                  const cid = e.target.value;
                  const firstP = products.find((p) => String(p.category_id) === String(cid));
                  setAddStockForm({ ...addStockForm, category_id: cid, product_id: firstP ? String(firstP.id) : '' });
                }}
                className="w-full px-3 py-1.5 border rounded-lg bg-white"
                required
              >
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Product *</label>
              <select
                value={addStockForm.product_id}
                onChange={(e) => setAddStockForm({ ...addStockForm, product_id: e.target.value })}
                className="w-full px-3 py-1.5 border rounded-lg bg-white"
                required
              >
                {products
                  .filter((p) => !addStockForm.category_id || String(p.category_id) === String(addStockForm.category_id))
                  .map((p) => <option key={p.id} value={p.id}>{p.name} (Owner: {p.owner_available_stock})</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Quantity *</label>
              <input
                type="number"
                min="1"
                value={addStockForm.quantity}
                onChange={(e) => setAddStockForm({ ...addStockForm, quantity: e.target.value })}
                className="w-full px-3 py-1.5 border rounded-lg"
                placeholder="Enter qty"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Date *</label>
              <input
                type="date"
                value={addStockForm.transaction_date}
                onChange={(e) => setAddStockForm({ ...addStockForm, transaction_date: e.target.value })}
                className="w-full px-3 py-1.5 border rounded-lg"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Amount (₹)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={addStockForm.amount}
                onChange={(e) => handleAddStockAmount('amount', e.target.value)}
                className="w-full px-3 py-1.5 border rounded-lg"
                placeholder="0.00"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Paid Amount (₹)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={addStockForm.paid_amount}
                onChange={(e) => handleAddStockAmount('paid_amount', e.target.value)}
                className="w-full px-3 py-1.5 border rounded-lg"
                placeholder="0.00"
              />
            </div>
          </div>
          <div className="bg-slate-50 p-2.5 rounded-lg border">
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold">Pending Amount (₹)</label>
              <label className="flex items-center gap-1 text-xs">
                <input type="checkbox" checked={manualPending} onChange={(e) => setManualPending(e.target.checked)} />
                Manual Override
              </label>
            </div>
            <input
              type="number"
              step="0.01"
              min="0"
              disabled={!manualPending}
              value={addStockForm.pending_amount}
              onChange={(e) => setAddStockForm({ ...addStockForm, pending_amount: e.target.value })}
              className="w-full px-3 py-1.5 border rounded-lg disabled:bg-slate-100 font-semibold"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Remarks</label>
            <input
              type="text"
              value={addStockForm.remarks}
              onChange={(e) => setAddStockForm({ ...addStockForm, remarks: e.target.value })}
              className="w-full px-3 py-1.5 border rounded-lg"
              placeholder="Optional notes"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAddStockOpen(false)} className="px-4 py-2 rounded-lg bg-slate-100 text-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-emerald-600 text-white font-semibold">Save Stock IN</button>
          </div>
        </form>
      </Modal>

      {/* Edit Supplier Stock Modal */}
      <Modal open={Boolean(editStock)} title={`Edit Supplier Stock – ${editStock?.product_name}`} onClose={() => setEditStock(null)}>
        <form onSubmit={saveStockEdit} className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block text-xs font-semibold mb-1">Opening Stock</label><input type="number" min="0" value={stockForm.opening_stock ?? 0} onChange={(e) => setStockForm({ ...stockForm, opening_stock: e.target.value })} className="w-full px-3 py-1.5 border rounded-lg" /></div>
            <div><label className="block text-xs font-semibold mb-1">Stock IN</label><input type="number" min="0" value={stockForm.stock_in ?? 0} onChange={(e) => setStockForm({ ...stockForm, stock_in: e.target.value })} className="w-full px-3 py-1.5 border rounded-lg" /></div>
            <div><label className="block text-xs font-semibold mb-1">Stock OUT</label><input type="number" min="0" value={stockForm.stock_out ?? 0} onChange={(e) => setStockForm({ ...stockForm, stock_out: e.target.value })} className="w-full px-3 py-1.5 border rounded-lg" /></div>
            <div><label className="block text-xs font-semibold mb-1">Available Stock (Override)</label><input type="number" min="0" value={stockForm.available_stock ?? 0} onChange={(e) => setStockForm({ ...stockForm, available_stock: e.target.value })} className="w-full px-3 py-1.5 border rounded-lg" /></div>
            <div><label className="block text-xs font-semibold mb-1">Low Stock Threshold</label><input type="number" min="0" value={stockForm.low_stock_threshold ?? 0} onChange={(e) => setStockForm({ ...stockForm, low_stock_threshold: e.target.value })} className="w-full px-3 py-1.5 border rounded-lg" /></div>
            <div><label className="block text-xs font-semibold mb-1">Total Amount (₹)</label><input type="number" step="0.01" min="0" value={stockForm.total_amount ?? 0} onChange={(e) => setStockForm({ ...stockForm, total_amount: e.target.value })} className="w-full px-3 py-1.5 border rounded-lg" /></div>
            <div><label className="block text-xs font-semibold mb-1">Paid Amount (₹)</label><input type="number" step="0.01" min="0" value={stockForm.paid_amount ?? 0} onChange={(e) => setStockForm({ ...stockForm, paid_amount: e.target.value })} className="w-full px-3 py-1.5 border rounded-lg" /></div>
            <div><label className="block text-xs font-semibold mb-1">Pending Amount (₹)</label><input type="number" step="0.01" min="0" value={stockForm.pending_amount ?? 0} onChange={(e) => setStockForm({ ...stockForm, pending_amount: e.target.value })} className="w-full px-3 py-1.5 border rounded-lg" /></div>
          </div>
          <div><label className="block text-xs font-semibold mb-1">Remarks</label><input type="text" value={stockForm.remarks ?? ''} onChange={(e) => setStockForm({ ...stockForm, remarks: e.target.value })} className="w-full px-3 py-1.5 border rounded-lg" /></div>
          <div><label className="block text-xs font-semibold mb-1">Reason for Change (Audit Log)</label><input type="text" value={stockForm.reason ?? ''} onChange={(e) => setStockForm({ ...stockForm, reason: e.target.value })} className="w-full px-3 py-1.5 border rounded-lg" required /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditStock(null)} className="px-4 py-2 rounded-lg bg-slate-100 text-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white">Save</button>
          </div>
        </form>
      </Modal>

      {/* Edit Transaction Modal */}
      <Modal open={Boolean(editTx)} title="Edit Supplier Transaction" onClose={() => setEditTx(null)}>
        <form onSubmit={saveTxEdit} className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block text-xs font-semibold mb-1">Date</label><input type="date" value={txForm.transaction_date ?? ''} onChange={(e) => setTxForm({ ...txForm, transaction_date: e.target.value })} className="w-full px-3 py-1.5 border rounded-lg" required /></div>
            <div><label className="block text-xs font-semibold mb-1">Quantity</label><input type="number" min="1" value={txForm.quantity ?? 1} onChange={(e) => setTxForm({ ...txForm, quantity: e.target.value })} className="w-full px-3 py-1.5 border rounded-lg" required /></div>
            <div><label className="block text-xs font-semibold mb-1">Total Amount (₹)</label><input type="number" step="0.01" min="0" value={txForm.amount ?? 0} onChange={(e) => setTxForm({ ...txForm, amount: e.target.value })} className="w-full px-3 py-1.5 border rounded-lg" /></div>
            <div><label className="block text-xs font-semibold mb-1">Paid Amount (₹)</label><input type="number" step="0.01" min="0" value={txForm.paid_amount ?? 0} onChange={(e) => setTxForm({ ...txForm, paid_amount: e.target.value })} className="w-full px-3 py-1.5 border rounded-lg" /></div>
            <div><label className="block text-xs font-semibold mb-1">Pending Amount (₹)</label><input type="number" step="0.01" min="0" value={txForm.pending_amount ?? 0} onChange={(e) => setTxForm({ ...txForm, pending_amount: e.target.value })} className="w-full px-3 py-1.5 border rounded-lg" /></div>
          </div>
          <div><label className="block text-xs font-semibold mb-1">Remarks</label><input type="text" value={txForm.remarks ?? ''} onChange={(e) => setTxForm({ ...txForm, remarks: e.target.value })} className="w-full px-3 py-1.5 border rounded-lg" /></div>
          <div><label className="block text-xs font-semibold mb-1">Reason for Change</label><input type="text" value={txForm.audit_reason ?? ''} onChange={(e) => setTxForm({ ...txForm, audit_reason: e.target.value })} className="w-full px-3 py-1.5 border rounded-lg" required /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditTx(null)} className="px-4 py-2 rounded-lg bg-slate-100 text-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white">Save</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
