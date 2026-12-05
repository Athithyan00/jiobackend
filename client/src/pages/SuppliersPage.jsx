import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatCurrency, formatQty, exportToCsv, todayDate } from '../utils/format';
import Modal from '../components/Modal';
import { Plus, Search, Download } from 'lucide-react';

export default function SuppliersPage() {
  const { hasPermission } = useAuth();
  const navigate = useNavigate();
  const [suppliers, setSuppliers] = useState([]);
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ supplier_code: '', name: '', mobile: '', address: '', remarks: '', status: 'ACTIVE', reason: '' });
  const [stockForm, setStockForm] = useState({
    category_id: '', product_id: '', quantity: '', amount: '', paid_amount: '', transaction_date: todayDate(), remarks: ''
  });
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = async () => {
    try {
      const [sups, cats, prods] = await Promise.all([
        api.get(`/api/suppliers?search=${encodeURIComponent(search)}&status=${statusFilter}`),
        api.get('/api/categories'),
        api.get('/api/products')
      ]);
      setSuppliers(sups);
      setCategories(cats);
      setProducts(prods);
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => { load(); }, [search, statusFilter]);

  const openNew = () => {
    setEditing(null);
    setForm({ supplier_code: '', name: '', mobile: '', address: '', remarks: '', status: 'ACTIVE', reason: '' });
    const firstCat = categories[0] ? String(categories[0].id) : '';
    const firstProd = products.find((p) => String(p.category_id) === firstCat);
    setStockForm({
      category_id: firstCat,
      product_id: firstProd ? String(firstProd.id) : '',
      quantity: '',
      amount: '',
      paid_amount: '',
      transaction_date: todayDate(),
      remarks: ''
    });
    setModalOpen(true);
  };

  const openEdit = (sup) => {
    setEditing(sup);
    setForm({
      supplier_code: sup.supplier_code,
      name: sup.name,
      mobile: sup.mobile || '',
      address: sup.address || '',
      remarks: sup.remarks || '',
      status: sup.status,
      reason: 'Manual supplier update'
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      if (editing) {
        await api.put(`/api/suppliers/${editing.id}`, form);
        setMessage('Supplier updated successfully.');
      } else {
        const created = await api.post('/api/suppliers', form);
        const qty = Number(stockForm.quantity || 0);
        if (qty > 0 && stockForm.product_id) {
          const txRes = await api.post(`/api/suppliers/${created.id}/stock-update`, {
            ...stockForm,
            transaction_type: 'SUPPLIER_STOCK_IN',
            amount: Number(stockForm.amount || 0),
            paid_amount: Number(stockForm.paid_amount || 0)
          });
          setMessage(`Supplier added & Stock IN (+${qty}) saved. Remaining Owner Stock: ${txRes.owner_available_stock}`);
        } else {
          setMessage('Supplier added successfully.');
        }
      }
      setModalOpen(false);
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const toggleStatus = async (sup) => {
    const nextStatus = sup.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    try {
      await api.put(`/api/suppliers/${sup.id}`, { status: nextStatus, reason: `Changed status to ${nextStatus}` });
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleExportCsv = async () => {
    await exportToCsv(
      'SRS_Supplier_Stock.csv',
      ['Supplier ID', 'Code', 'Name', 'Mobile', 'Status', 'JIO PHONE', 'JIO EC', 'JIO SIM', 'Total Stock', 'Total Amount', 'Paid Amount', 'Pending Amount', 'Updated'],
      suppliers.map((s) => [
        s.id, s.supplier_code, s.name, s.mobile, s.status,
        s.jio_phone_stock, s.jio_ec_stock, s.jio_sim_stock, s.total_stock,
        s.total_amount, s.paid_amount, s.pending_amount, s.last_updated_date
      ])
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Supplier Management</h1>
          <p className="text-sm text-slate-500">Manage suppliers, individual stock & payment balances</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {hasPermission('manage_suppliers') && (
            <button onClick={openNew} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium">
              <Plus size={16} /> Add Supplier
            </button>
          )}
          <button onClick={handleExportCsv} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-sm font-medium">
            <Download size={16} /> Export CSV
          </button>
        </div>
      </div>

      {message && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">{message}</div>}
      {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>}

      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-4">
        <div className="flex flex-wrap gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search size={16} className="absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              placeholder="Search supplier by name, code, mobile..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white">
            <option value="">All Status</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="INACTIVE">INACTIVE</option>
          </select>
        </div>

        {/* Mobile Card View (Android-friendly, shows all categories clearly) */}
        <div className="md:hidden space-y-3">
          {suppliers.length === 0 ? (
            <p className="py-6 text-center text-slate-400 text-sm">No suppliers found. Add a supplier to get started.</p>
          ) : (
            suppliers.map((s) => (
              <div
                key={s.id}
                onClick={() => navigate(`/suppliers/${s.id}`)}
                className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/70 space-y-2.5 cursor-pointer hover:border-blue-300 active:scale-[0.99] transition"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-blue-700 text-base">{s.name}</p>
                    <p className="text-xs text-slate-500">{s.supplier_code} {s.mobile ? `• ${s.mobile}` : ''}</p>
                  </div>
                  <button
                    onClick={(e) => { e.stopPropagation(); if (hasPermission('manage_suppliers')) toggleStatus(s); }}
                    className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${
                      s.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {s.status}
                  </button>
                </div>

                {/* Category-wise stock pills */}
                <div className="grid grid-cols-4 gap-1.5 text-center bg-white rounded-lg p-2 border border-slate-200">
                  <div>
                    <p className="text-[10px] text-slate-500 font-semibold">JIO PHONE</p>
                    <p className="text-sm font-bold text-slate-900">{formatQty(s.jio_phone_stock)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-500 font-semibold">JIO EC</p>
                    <p className="text-sm font-bold text-slate-900">{formatQty(s.jio_ec_stock)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-500 font-semibold">JIO SIM</p>
                    <p className="text-sm font-bold text-slate-900">{formatQty(s.jio_sim_stock)}</p>
                  </div>
                  <div className="bg-blue-50 rounded">
                    <p className="text-[10px] text-blue-700 font-semibold">TOTAL</p>
                    <p className="text-sm font-bold text-blue-900">{formatQty(s.total_stock)}</p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1.5 text-xs bg-white rounded-lg p-2 border border-slate-200">
                  <div><span className="text-slate-500 block text-[10px]">Total Amt</span><strong>{formatCurrency(s.total_amount)}</strong></div>
                  <div><span className="text-slate-500 block text-[10px]">Paid</span><strong className="text-emerald-700">{formatCurrency(s.paid_amount)}</strong></div>
                  <div><span className="text-slate-500 block text-[10px]">Pending</span><strong className="text-amber-700">{formatCurrency(s.pending_amount)}</strong></div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Desktop Table View */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
              <tr>
                <th className="px-3 py-2.5">Code</th>
                <th className="px-3 py-2.5">Supplier Name</th>
                <th className="px-3 py-2.5 text-right">JIO PHONE</th>
                <th className="px-3 py-2.5 text-right">JIO EC</th>
                <th className="px-3 py-2.5 text-right">JIO SIM</th>
                <th className="px-3 py-2.5 text-right">Total Stock</th>
                <th className="px-3 py-2.5 text-right">Total Amt</th>
                <th className="px-3 py-2.5 text-right">Paid Amt</th>
                <th className="px-3 py-2.5 text-right">Pending Amt</th>
                <th className="px-3 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {suppliers.length === 0 ? (
                <tr><td colSpan={10} className="px-3 py-6 text-center text-slate-400">No suppliers found. Add a supplier to get started.</td></tr>
              ) : (
                suppliers.map((s) => (
                  <tr
                    key={s.id}
                    onClick={() => navigate(`/suppliers/${s.id}`)}
                    className="hover:bg-blue-50/60 cursor-pointer transition-colors"
                  >
                    <td className="px-3 py-2.5 font-mono text-xs">{s.supplier_code}</td>
                    <td className="px-3 py-2.5 font-bold text-blue-600">
                      {s.name}
                      {s.mobile && <span className="block text-[11px] font-normal text-slate-400">{s.mobile}</span>}
                    </td>
                    <td className="px-3 py-2.5 text-right">{formatQty(s.jio_phone_stock)}</td>
                    <td className="px-3 py-2.5 text-right">{formatQty(s.jio_ec_stock)}</td>
                    <td className="px-3 py-2.5 text-right">{formatQty(s.jio_sim_stock)}</td>
                    <td className="px-3 py-2.5 text-right font-bold text-blue-700">{formatQty(s.total_stock)}</td>
                    <td className="px-3 py-2.5 text-right">{formatCurrency(s.total_amount)}</td>
                    <td className="px-3 py-2.5 text-right text-emerald-700">{formatCurrency(s.paid_amount)}</td>
                    <td className="px-3 py-2.5 text-right text-amber-700 font-semibold">{formatCurrency(s.pending_amount)}</td>
                    <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => hasPermission('manage_suppliers') && toggleStatus(s)}
                        className={`text-xs px-2 py-0.5 rounded-full font-semibold ${
                          s.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {s.status}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={modalOpen} title={editing ? `Edit Supplier – ${editing.name}` : 'Add Supplier'} onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSave} className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Supplier Code (Auto if blank)</label>
              <input type="text" value={form.supplier_code} onChange={(e) => setForm({ ...form, supplier_code: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg" placeholder="SUP-001" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white">
                <option value="ACTIVE">ACTIVE</option>
                <option value="INACTIVE">INACTIVE</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Supplier Name *</label>
            <input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg" required />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Mobile Number</label>
            <input type="text" value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Address</label>
            <input type="text" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Remarks</label>
            <input type="text" value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg" />
          </div>
          {!editing && (
            <div className="border-t border-slate-200 pt-3 mt-2 space-y-2.5">
              <p className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                Initial Stock IN (Optional – Deducts from Owner Stock)
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                  <select
                    value={stockForm.category_id}
                    onChange={(e) => {
                      const catId = e.target.value;
                      const firstP = products.find((p) => String(p.category_id) === String(catId));
                      setStockForm({ ...stockForm, category_id: catId, product_id: firstP ? String(firstP.id) : '' });
                    }}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-xs"
                  >
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Product</label>
                  <select
                    value={stockForm.product_id}
                    onChange={(e) => setStockForm({ ...stockForm, product_id: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-xs"
                  >
                    {products
                      .filter((p) => !stockForm.category_id || String(p.category_id) === String(stockForm.category_id))
                      .map((p) => (
                        <option key={p.id} value={p.id}>{p.name} (Owner: {p.owner_available_stock})</option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Stock IN Qty</label>
                  <input
                    type="number"
                    min="0"
                    value={stockForm.quantity}
                    onChange={(e) => setStockForm({ ...stockForm, quantity: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
                    placeholder="Leave blank to skip"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    value={stockForm.transaction_date}
                    onChange={(e) => setStockForm({ ...stockForm, transaction_date: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Amount (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={stockForm.amount}
                    onChange={(e) => setStockForm({ ...stockForm, amount: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
                    placeholder="0.00"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Paid Amount (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={stockForm.paid_amount}
                    onChange={(e) => setStockForm({ ...stockForm, paid_amount: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
                    placeholder="0.00"
                  />
                </div>
              </div>
            </div>
          )}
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
