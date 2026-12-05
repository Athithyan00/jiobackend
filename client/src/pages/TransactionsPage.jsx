import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatCurrency, formatQty, formatDateTime, exportToCsv } from '../utils/format';
import { generateTransactionsPdf } from '../utils/pdfGenerator';
import Modal from '../components/Modal';
import { Search, Edit3, RotateCcw, Eye, FileDown, Download } from 'lucide-react';

export default function TransactionsPage() {
  const { user, hasPermission } = useAuth();
  const [transactions, setTransactions] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [filters, setFilters] = useState({
    search: '', from: '', to: '', supplier_id: '', category_id: '', product_id: '', transaction_type: ''
  });

  const [viewTx, setViewTx] = useState(null);
  const [editTx, setEditTx] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [reverseTx, setReverseTx] = useState(null);
  const [reverseReason, setReverseReason] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = async () => {
    try {
      const qs = new URLSearchParams(
        Object.fromEntries(Object.entries(filters).filter(([, v]) => v))
      ).toString();
      const [txs, sups, cats, prods] = await Promise.all([
        api.get(`/api/transactions?${qs}`),
        api.get('/api/suppliers'),
        api.get('/api/categories'),
        api.get('/api/products')
      ]);
      setTransactions(txs);
      setSuppliers(sups);
      setCategories(cats);
      setProducts(prods);
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => { load(); }, [
    filters.search, filters.from, filters.to, filters.supplier_id,
    filters.category_id, filters.product_id, filters.transaction_type
  ]);

  const openEdit = (tx) => {
    setEditTx(tx);
    setEditForm({
      transaction_date: String(tx.transaction_date).slice(0, 10),
      quantity: tx.quantity,
      amount: tx.amount,
      paid_amount: tx.paid_amount,
      pending_amount: tx.pending_amount,
      invoice_ref: tx.invoice_ref || '',
      reason: tx.reason || '',
      remarks: tx.remarks || '',
      audit_reason: 'Manual transaction correction'
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      await api.put(`/api/transactions/${editTx.id}`, editForm);
      setMessage(`Transaction ${editTx.transaction_code} updated.`);
      setEditTx(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleReverse = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const res = await api.post(`/api/transactions/${reverseTx.id}/reverse`, { reason: reverseReason || 'Manual reversal' });
      setMessage(`Transaction reversed safely (${res.reversal_code}). Audit record preserved.`);
      setReverseTx(null);
      setReverseReason('');
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const handlePdf = async (action = 'download') => {
    await generateTransactionsPdf(
      transactions,
      filters.from || filters.to ? `${filters.from || '...'} to ${filters.to || '...'}` : 'Filtered Transactions',
      { generatedBy: user?.full_name || 'Admin', action }
    );
    setMessage('Transaction History PDF generated.');
  };

  const handleCsv = async () => {
    await exportToCsv(
      'SRS_Transactions.csv',
      ['TX Code', 'Date & Time', 'Supplier', 'Product', 'Category', 'Type', 'Quantity', 'Amount', 'Paid', 'Pending', 'Remarks', 'Status'],
      transactions.map((t) => [
        t.transaction_code, t.transaction_date, t.supplier_name || 'Owner Stock',
        t.product_name, t.category_name, t.transaction_type, t.quantity,
        t.amount, t.paid_amount, t.pending_amount, t.remarks, t.status
      ])
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Transaction History</h1>
          <p className="text-sm text-slate-500">View, edit, reverse & export all stock transactions</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => handlePdf('download')} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium">
            <FileDown size={16} /> Download PDF
          </button>
          <button onClick={handleCsv} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-sm font-medium">
            <Download size={16} /> Export CSV
          </button>
        </div>
      </div>

      {message && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">{message}</div>}
      {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>}

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="relative">
            <Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              placeholder="Search code, product, remarks..."
              value={filters.search}
              onChange={(e) => setFilters({ ...filters, search: e.target.value })}
              className="w-full pl-8 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <select value={filters.supplier_id} onChange={(e) => setFilters({ ...filters, supplier_id: e.target.value })} className="px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg bg-white">
            <option value="">All Suppliers & Owner</option>
            <option value="OWNER">Owner Stock Only</option>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select value={filters.category_id} onChange={(e) => setFilters({ ...filters, category_id: e.target.value })} className="px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg bg-white">
            <option value="">All Categories</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select value={filters.product_id} onChange={(e) => setFilters({ ...filters, product_id: e.target.value })} className="px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg bg-white">
            <option value="">All Products</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <select value={filters.transaction_type} onChange={(e) => setFilters({ ...filters, transaction_type: e.target.value })} className="px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg bg-white">
            <option value="">All Types</option>
            <option value="OWNER_STOCK_IN">OWNER_STOCK_IN</option>
            <option value="OWNER_STOCK_OUT">OWNER_STOCK_OUT</option>
            <option value="SUPPLIER_STOCK_IN">SUPPLIER_STOCK_IN</option>
            <option value="SUPPLIER_STOCK_OUT">SUPPLIER_STOCK_OUT</option>
            <option value="STOCK_ADJUSTMENT">STOCK_ADJUSTMENT</option>
            <option value="REVERSAL">REVERSAL</option>
          </select>
          <input type="date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} className="px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg" title="From Date" />
          <input type="date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} className="px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg" title="To Date" />
          <button
            onClick={() => setFilters({ search: '', from: '', to: '', supplier_id: '', category_id: '', product_id: '', transaction_type: '' })}
            className="px-3 py-1.5 text-sm bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-medium"
          >
            Clear Filters
          </button>
        </div>

        {/* Mobile Transactions Cards */}
        <div className="md:hidden space-y-2.5">
          {transactions.length === 0 ? (
            <p className="py-6 text-center text-slate-400 text-sm">No transactions found.</p>
          ) : (
            transactions.map((t) => (
              <div key={t.id} className="rounded-xl border border-slate-200 p-3.5 bg-slate-50/70 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900 text-sm truncate">
                      {t.supplier_id ? t.supplier_name : 'Owner Stock'}
                    </p>
                    <p className="text-[11px] text-slate-500">{formatDateTime(t.transaction_date)} • {t.transaction_code}</p>
                  </div>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold shrink-0 ${t.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'}`}>
                    {t.status}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs bg-white rounded-lg p-2 border border-slate-100">
                  <span className="font-medium text-slate-800">{t.product_name} <span className="text-slate-400">({t.category_name})</span></span>
                  <span className="font-bold text-slate-900">Qty: {formatQty(t.quantity)}</span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-600">
                  <span>Amt: <strong>{formatCurrency(t.amount)}</strong> | Pend: <strong className="text-amber-700">{formatCurrency(t.pending_amount)}</strong></span>
                  <div className="inline-flex gap-1">
                    <button onClick={() => setViewTx(t)} className="px-2 py-1 rounded bg-slate-200 text-slate-700 font-medium">View</button>
                    {hasPermission('manage_transactions') && t.status === 'ACTIVE' && t.transaction_type !== 'REVERSAL' && (
                      <>
                        <button onClick={() => openEdit(t)} className="px-2 py-1 rounded bg-blue-50 text-blue-700 font-medium">Edit</button>
                        <button onClick={() => setReverseTx(t)} className="px-2 py-1 rounded bg-amber-50 text-amber-700 font-medium">Rev</button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Desktop Transactions Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
              <tr>
                <th className="px-3 py-2.5">TX ID</th>
                <th className="px-3 py-2.5">Date & Time</th>
                <th className="px-3 py-2.5">Supplier</th>
                <th className="px-3 py-2.5">Product</th>
                <th className="px-3 py-2.5">Type</th>
                <th className="px-3 py-2.5 text-right">Qty</th>
                <th className="px-3 py-2.5 text-right">Amount</th>
                <th className="px-3 py-2.5 text-right">Paid</th>
                <th className="px-3 py-2.5 text-right">Pending</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {transactions.length === 0 ? (
                <tr><td colSpan={11} className="px-3 py-6 text-center text-slate-400">No transactions found.</td></tr>
              ) : (
                transactions.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-mono text-xs">{t.transaction_code}</td>
                    <td className="px-3 py-2.5 text-xs">{formatDateTime(t.transaction_date)}</td>
                    <td className="px-3 py-2.5 font-medium">
                      {t.supplier_id ? (
                        <Link to={`/suppliers/${t.supplier_id}`} className="text-blue-600 hover:underline">{t.supplier_name}</Link>
                      ) : (
                        <span className="text-slate-700 font-semibold">Owner Stock</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">{t.product_name} <span className="text-xs text-slate-400">({t.category_name})</span></td>
                    <td className="px-3 py-2.5 text-xs font-mono">{t.transaction_type}</td>
                    <td className="px-3 py-2.5 text-right font-semibold">{formatQty(t.quantity)}</td>
                    <td className="px-3 py-2.5 text-right">{formatCurrency(t.amount)}</td>
                    <td className="px-3 py-2.5 text-right text-emerald-700">{formatCurrency(t.paid_amount)}</td>
                    <td className="px-3 py-2.5 text-right text-amber-700">{formatCurrency(t.pending_amount)}</td>
                    <td className="px-3 py-2.5">
                      <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${t.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'}`}>
                        {t.status}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <div className="inline-flex gap-1">
                        <button onClick={() => setViewTx(t)} className="p-1.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700" title="View">
                          <Eye size={13} />
                        </button>
                        {hasPermission('manage_transactions') && t.status === 'ACTIVE' && t.transaction_type !== 'REVERSAL' && (
                          <>
                            <button onClick={() => openEdit(t)} className="p-1.5 rounded bg-blue-50 hover:bg-blue-100 text-blue-700" title="Edit">
                              <Edit3 size={13} />
                            </button>
                            <button onClick={() => setReverseTx(t)} className="p-1.5 rounded bg-amber-50 hover:bg-amber-100 text-amber-700" title="Reverse">
                              <RotateCcw size={13} />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* View Modal */}
      <Modal open={Boolean(viewTx)} title={`Transaction ${viewTx?.transaction_code}`} onClose={() => setViewTx(null)}>
        {viewTx && (
          <div className="space-y-2 text-sm">
            <p><strong>Date & Time:</strong> {formatDateTime(viewTx.transaction_date)}</p>
            <p><strong>Supplier:</strong> {viewTx.supplier_name || 'Owner Stock'}</p>
            <p><strong>Product:</strong> {viewTx.product_name} ({viewTx.category_name})</p>
            <p><strong>Type:</strong> {viewTx.transaction_type}</p>
            <p><strong>Quantity:</strong> {formatQty(viewTx.quantity)}</p>
            <p><strong>Amount:</strong> {formatCurrency(viewTx.amount)} | <strong>Paid:</strong> {formatCurrency(viewTx.paid_amount)} | <strong>Pending:</strong> {formatCurrency(viewTx.pending_amount)}</p>
            <p><strong>Invoice Ref:</strong> {viewTx.invoice_ref || '-'}</p>
            <p><strong>Reason:</strong> {viewTx.reason || '-'}</p>
            <p><strong>Remarks:</strong> {viewTx.remarks || '-'}</p>
            <p><strong>Status:</strong> {viewTx.status}</p>
          </div>
        )}
      </Modal>

      {/* Edit Modal */}
      <Modal open={Boolean(editTx)} title={`Edit Transaction ${editTx?.transaction_code}`} onClose={() => setEditTx(null)}>
        <form onSubmit={handleSaveEdit} className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block text-xs font-semibold mb-1">Date</label><input type="date" value={editForm.transaction_date ?? ''} onChange={(e) => setEditForm({ ...editForm, transaction_date: e.target.value })} className="w-full px-3 py-1.5 border rounded-lg" required /></div>
            <div><label className="block text-xs font-semibold mb-1">Quantity</label><input type="number" min="1" value={editForm.quantity ?? 1} onChange={(e) => setEditForm({ ...editForm, quantity: e.target.value })} className="w-full px-3 py-1.5 border rounded-lg" required /></div>
            <div><label className="block text-xs font-semibold mb-1">Amount (₹)</label><input type="number" step="0.01" min="0" value={editForm.amount ?? 0} onChange={(e) => setEditForm({ ...editForm, amount: e.target.value })} className="w-full px-3 py-1.5 border rounded-lg" /></div>
            <div><label className="block text-xs font-semibold mb-1">Paid Amount (₹)</label><input type="number" step="0.01" min="0" value={editForm.paid_amount ?? 0} onChange={(e) => setEditForm({ ...editForm, paid_amount: e.target.value })} className="w-full px-3 py-1.5 border rounded-lg" /></div>
            <div><label className="block text-xs font-semibold mb-1">Pending Amount (₹)</label><input type="number" step="0.01" min="0" value={editForm.pending_amount ?? 0} onChange={(e) => setEditForm({ ...editForm, pending_amount: e.target.value })} className="w-full px-3 py-1.5 border rounded-lg" /></div>
            <div><label className="block text-xs font-semibold mb-1">Invoice Ref</label><input type="text" value={editForm.invoice_ref ?? ''} onChange={(e) => setEditForm({ ...editForm, invoice_ref: e.target.value })} className="w-full px-3 py-1.5 border rounded-lg" /></div>
          </div>
          <div><label className="block text-xs font-semibold mb-1">Remarks</label><input type="text" value={editForm.remarks ?? ''} onChange={(e) => setEditForm({ ...editForm, remarks: e.target.value })} className="w-full px-3 py-1.5 border rounded-lg" /></div>
          <div><label className="block text-xs font-semibold mb-1">Reason for Change (Audit Log)</label><input type="text" value={editForm.audit_reason ?? ''} onChange={(e) => setEditForm({ ...editForm, audit_reason: e.target.value })} className="w-full px-3 py-1.5 border rounded-lg" required /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditTx(null)} className="px-4 py-2 rounded-lg bg-slate-100 text-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white">Save</button>
          </div>
        </form>
      </Modal>

      {/* Reverse Modal */}
      <Modal open={Boolean(reverseTx)} title={`Reverse Transaction ${reverseTx?.transaction_code}`} onClose={() => setReverseTx(null)}>
        <form onSubmit={handleReverse} className="space-y-3 text-sm">
          <p className="text-slate-600">
            Reversing will mark <strong>{reverseTx?.transaction_code}</strong> as <strong>REVERSED</strong> and create a separate <strong>REVERSAL</strong> audit entry while keeping full history intact.
          </p>
          <div>
            <label className="block text-xs font-semibold mb-1">Reason for Reversal *</label>
            <input type="text" value={reverseReason} onChange={(e) => setReverseReason(e.target.value)} className="w-full px-3 py-1.5 border rounded-lg" placeholder="e.g. Wrong quantity entered" required />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setReverseTx(null)} className="px-4 py-2 rounded-lg bg-slate-100 text-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-amber-600 text-white">Confirm Reverse</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
