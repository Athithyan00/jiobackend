import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatCurrency, formatQty, todayDate, yesterdayDate, formatDateTime } from '../utils/format';
import Modal from '../components/Modal';
import {
  Package,
  Users,
  IndianRupee,
  CheckCircle2,
  Clock,
  RefreshCw,
  AlertTriangle,
  Search,
  ArrowUpRight
} from 'lucide-react';

export default function DashboardPage() {
  const { hasPermission } = useAuth();
  const navigate = useNavigate();
  const [selectedDate, setSelectedDate] = useState(todayDate());
  const [filterByDate, setFilterByDate] = useState(false);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Local filters for Supplier & Recent Transactions
  const [supplierSearch, setSupplierSearch] = useState('');
  const [txSupplierFilter, setTxSupplierFilter] = useState('');
  const [txCategoryFilter, setTxCategoryFilter] = useState('');
  const [txProductFilter, setTxProductFilter] = useState('');
  const [txDateFilter, setTxDateFilter] = useState('');
  const [selectedTx, setSelectedTx] = useState(null);

  const loadDashboard = async (dateVal = selectedDate, byDate = filterByDate) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get(`/api/dashboard?date=${dateVal}&filter_by_date=${byDate ? '1' : '0'}`);
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard(selectedDate, filterByDate);
  }, [selectedDate, filterByDate]);

  const filteredSuppliers = (data?.suppliers || []).filter((s) =>
    s.name.toLowerCase().includes(supplierSearch.toLowerCase()) ||
    s.supplier_code.toLowerCase().includes(supplierSearch.toLowerCase())
  );

  const filteredTx = (data?.recentTransactions || []).filter((t) => {
    if (txSupplierFilter === 'OWNER' && t.supplier_id !== null) return false;
    if (txSupplierFilter && txSupplierFilter !== 'OWNER' && String(t.supplier_id) !== txSupplierFilter) return false;
    if (txCategoryFilter && t.category_name !== txCategoryFilter) return false;
    if (txProductFilter && !t.product_name.toLowerCase().includes(txProductFilter.toLowerCase())) return false;
    if (txDateFilter && !String(t.transaction_date).startsWith(txDateFilter)) return false;
    return true;
  });

  const ownerAlertsByCat = ['JIO PHONE', 'JIO EC', 'JIO SIM'].map((cat) => ({
    cat,
    items: (data?.lowStockAlerts?.owner || []).filter((i) => i.category_name === cat)
  }));

  const supplierAlertsByCat = ['JIO PHONE', 'JIO EC', 'JIO SIM'].map((cat) => ({
    cat,
    items: (data?.lowStockAlerts?.supplier || []).filter((i) => i.category_name === cat)
  }));

  return (
    <div className="space-y-6">
      {/* Header & Date Filters */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>
          <p className="text-sm text-slate-500">SRS Agencies – Stock & Supplier Overview</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => { setSelectedDate(todayDate()); setFilterByDate(true); }}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium border ${
              selectedDate === todayDate() && filterByDate
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            Today
          </button>
          <button
            onClick={() => { setSelectedDate(yesterdayDate()); setFilterByDate(true); }}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium border ${
              selectedDate === yesterdayDate() && filterByDate
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            Previous Date
          </button>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => { setSelectedDate(e.target.value); setFilterByDate(true); }}
            className="px-2.5 py-1.5 rounded-lg text-sm border border-slate-300 bg-white"
          />
          {filterByDate && (
            <button
              onClick={() => setFilterByDate(false)}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-200 text-slate-700 hover:bg-slate-300"
            >
              Show All Recent
            </button>
          )}
          <button
            onClick={() => loadDashboard(selectedDate, filterByDate)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium bg-slate-900 text-white hover:bg-slate-800"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>
      )}

      {/* 5 Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="col-span-2 sm:col-span-1 bg-white rounded-xl border border-slate-200 p-3.5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
            <span>Total Owner Stock</span>
            <Package size={17} className="text-blue-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-1.5">
            {formatQty(data?.summaryCards?.total_owner_stock)}
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
            <span>Suppliers</span>
            <Users size={17} className="text-teal-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-1.5">
            {formatQty(data?.summaryCards?.total_suppliers)}
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
            <span>Total Amt</span>
            <IndianRupee size={17} className="text-indigo-600" />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-slate-900 mt-1.5 truncate">
            {formatCurrency(data?.summaryCards?.total_amount)}
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
            <span>Paid Amt</span>
            <CheckCircle2 size={17} className="text-emerald-600" />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-emerald-700 mt-1.5 truncate">
            {formatCurrency(data?.summaryCards?.paid_amount)}
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
            <span>Pending Amt</span>
            <Clock size={17} className="text-amber-600" />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-amber-700 mt-1.5 truncate">
            {formatCurrency(data?.summaryCards?.pending_amount)}
          </p>
        </div>
      </div>

      {/* Category-Wise Stock Cards */}
      <div>
        <h2 className="text-lg font-bold text-slate-900 mb-3">Category-Wise Owner Stock</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {(data?.categoryCards || []).map((cat) => {
            const isLow = Number(cat.low_stock_count) > 0;
            return (
              <div key={cat.category_id} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-slate-900 text-base">{cat.category_name}</h3>
                    <span
                      className={`text-xs px-2.5 py-0.5 rounded-full font-semibold ${
                        isLow ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'
                      }`}
                    >
                      {isLow ? `Low Stock (${cat.low_stock_count})` : 'Healthy'}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 mt-4 text-center bg-slate-50 rounded-lg p-2.5">
                    <div>
                      <p className="text-[11px] text-slate-500 uppercase">Available</p>
                      <p className="text-lg font-bold text-slate-900">{formatQty(cat.available_stock)}</p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500 uppercase">Stock IN</p>
                      <p className="text-lg font-bold text-emerald-700">{formatQty(cat.total_stock_in)}</p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500 uppercase">Stock OUT</p>
                      <p className="text-lg font-bold text-rose-700">{formatQty(cat.total_stock_out)}</p>
                    </div>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-xs text-slate-500">
                    Updated: {formatDateTime(cat.last_updated_date).slice(0, 10)}
                  </span>
                  {hasPermission('manage_owner_stock') && (
                    <Link
                      to={`/owner-stock?category=${cat.category_id}`}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                    >
                      Update Stock <ArrowUpRight size={14} />
                    </Link>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Low Stock Alerts (Owner + Supplier) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-bold text-slate-900 flex items-center gap-2">
              <AlertTriangle size={18} className="text-red-600" />
              Owner Stock Low Stock Alerts
            </h2>
          </div>
          <div className="space-y-3">
            {ownerAlertsByCat.map(({ cat, items }) => (
              <div key={cat} className="border border-slate-100 rounded-lg p-2.5 bg-slate-50">
                <p className="text-xs font-bold text-slate-700 mb-1">Owner Stock – {cat}</p>
                {items.length === 0 ? (
                  <p className="text-xs text-emerald-700">All {cat} items above threshold</p>
                ) : (
                  <ul className="space-y-1">
                    {items.map((item) => (
                      <li key={item.id} className="text-xs flex justify-between text-red-700 font-medium">
                        <span>{item.product_name}</span>
                        <span>Avail: {item.available_stock} (Min: {item.low_stock_threshold})</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-bold text-slate-900 flex items-center gap-2">
              <AlertTriangle size={18} className="text-amber-600" />
              Supplier-Wise Low Stock Alerts
            </h2>
          </div>
          <div className="space-y-3">
            {supplierAlertsByCat.map(({ cat, items }) => (
              <div key={cat} className="border border-slate-100 rounded-lg p-2.5 bg-slate-50">
                <p className="text-xs font-bold text-slate-700 mb-1">Supplier-wise {cat}</p>
                {items.length === 0 ? (
                  <p className="text-xs text-emerald-700">No low stock alerts for {cat}</p>
                ) : (
                  <ul className="space-y-1">
                    {items.map((item) => (
                      <li key={item.id} className="text-xs flex justify-between text-amber-800 font-medium">
                        <span>{item.supplier_name} – {item.product_name}</span>
                        <span>Avail: {item.available_stock} (Min: {item.low_stock_threshold})</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Searchable Supplier Details */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-3">
          <h2 className="text-lg font-bold text-slate-900">Supplier Details</h2>
          <div className="relative w-full sm:w-64">
            <Search size={16} className="absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              placeholder="Search supplier..."
              value={supplierSearch}
              onChange={(e) => setSupplierSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        {/* Mobile Supplier Cards */}
        <div className="md:hidden space-y-2.5">
          {filteredSuppliers.length === 0 ? (
            <p className="py-5 text-center text-slate-400 text-sm">No suppliers found.</p>
          ) : (
            filteredSuppliers.map((sup) => (
              <Link
                key={sup.id}
                to={`/suppliers/${sup.id}`}
                className="block rounded-xl border border-slate-200 p-3 bg-slate-50/70 hover:border-blue-300"
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className="font-bold text-blue-700 text-sm">{sup.name}</span>
                  <span className="text-xs font-bold text-slate-900">Stock: {formatQty(sup.total_stock)}</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-[11px] bg-white rounded-lg p-2 border border-slate-100">
                  <div><span className="text-slate-400 block">Total</span><strong>{formatCurrency(sup.total_amount)}</strong></div>
                  <div><span className="text-slate-400 block">Paid</span><strong className="text-emerald-700">{formatCurrency(sup.paid_amount)}</strong></div>
                  <div><span className="text-slate-400 block">Pending</span><strong className="text-amber-700">{formatCurrency(sup.pending_amount)}</strong></div>
                </div>
              </Link>
            ))
          )}
        </div>

        {/* Desktop Supplier Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
              <tr>
                <th className="px-3 py-2.5">Supplier Name</th>
                <th className="px-3 py-2.5 text-right">Total Stock</th>
                <th className="px-3 py-2.5 text-right">Total Amount</th>
                <th className="px-3 py-2.5 text-right">Paid Amount</th>
                <th className="px-3 py-2.5 text-right">Pending Amount</th>
                <th className="px-3 py-2.5">Last Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredSuppliers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-slate-400">
                    No suppliers found.
                  </td>
                </tr>
              ) : (
                filteredSuppliers.map((sup) => (
                  <tr key={sup.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-medium">
                      <Link to={`/suppliers/${sup.id}`} className="text-blue-600 hover:underline">
                        {sup.name}
                      </Link>
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold">{formatQty(sup.total_stock)}</td>
                    <td className="px-3 py-2.5 text-right">{formatCurrency(sup.total_amount)}</td>
                    <td className="px-3 py-2.5 text-right text-emerald-700">{formatCurrency(sup.paid_amount)}</td>
                    <td className="px-3 py-2.5 text-right text-amber-700 font-semibold">{formatCurrency(sup.pending_amount)}</td>
                    <td className="px-3 py-2.5 text-slate-500 text-xs">{formatDateTime(sup.last_updated_date)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent Transactions */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 mb-3">
          <h2 className="text-lg font-bold text-slate-900">Recent Transactions</h2>
          <div className="flex flex-wrap gap-2">
            <select
              value={txSupplierFilter}
              onChange={(e) => setTxSupplierFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">All Suppliers</option>
              <option value="OWNER">Owner Stock</option>
              {(data?.suppliers || []).map((s) => (
                <option key={s.id} value={String(s.id)}>{s.name}</option>
              ))}
            </select>
            <select
              value={txCategoryFilter}
              onChange={(e) => setTxCategoryFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">All Categories</option>
              <option value="JIO PHONE">JIO PHONE</option>
              <option value="JIO EC">JIO EC</option>
              <option value="JIO SIM">JIO SIM</option>
            </select>
            <input
              type="text"
              placeholder="Filter product..."
              value={txProductFilter}
              onChange={(e) => setTxProductFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
            <input
              type="date"
              value={txDateFilter}
              onChange={(e) => setTxDateFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        {/* Mobile Recent Transactions Cards */}
        <div className="md:hidden space-y-2.5">
          {filteredTx.length === 0 ? (
            <p className="py-5 text-center text-slate-400 text-sm">No transactions match the selected filters.</p>
          ) : (
            filteredTx.map((tx) => (
              <div
                key={tx.id}
                onClick={() => setSelectedTx(tx)}
                className="rounded-xl border border-slate-200 p-3 bg-slate-50/70 cursor-pointer space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 text-sm truncate">
                    {tx.supplier_id ? tx.supplier_name : 'Owner Stock'}
                  </span>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${tx.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'}`}>
                    {tx.status}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span>{tx.product_name} ({tx.category_name})</span>
                  <span className="font-bold text-slate-900">Qty: {formatQty(tx.quantity)}</span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>{formatDateTime(tx.transaction_date)}</span>
                  <span className="font-semibold text-slate-800">{formatCurrency(tx.amount)}</span>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Desktop Recent Transactions Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
              <tr>
                <th className="px-3 py-2.5">Date & Time</th>
                <th className="px-3 py-2.5">Supplier Name</th>
                <th className="px-3 py-2.5">Product</th>
                <th className="px-3 py-2.5">Transaction Type</th>
                <th className="px-3 py-2.5 text-right">Quantity</th>
                <th className="px-3 py-2.5 text-right">Amount</th>
                <th className="px-3 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTx.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3 py-6 text-center text-slate-400">
                    No transactions match the selected filters.
                  </td>
                </tr>
              ) : (
                filteredTx.map((tx) => (
                  <tr
                    key={tx.id}
                    onClick={() => setSelectedTx(tx)}
                    className="hover:bg-slate-50 cursor-pointer"
                  >
                    <td className="px-3 py-2.5 text-xs text-slate-600">{formatDateTime(tx.transaction_date)}</td>
                    <td className="px-3 py-2.5 font-medium" onClick={(e) => e.stopPropagation()}>
                      {tx.supplier_id ? (
                        <Link to={`/suppliers/${tx.supplier_id}`} className="text-blue-600 hover:underline">
                          {tx.supplier_name}
                        </Link>
                      ) : (
                        <span className="text-slate-700 font-semibold">Owner Stock</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="font-medium text-slate-900">{tx.product_name}</span>
                      <span className="ml-1.5 text-xs text-slate-500">({tx.category_name})</span>
                    </td>
                    <td className="px-3 py-2.5 text-xs font-mono">{tx.transaction_type}</td>
                    <td className="px-3 py-2.5 text-right font-semibold">{formatQty(tx.quantity)}</td>
                    <td className="px-3 py-2.5 text-right">{formatCurrency(tx.amount)}</td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`text-xs px-2 py-0.5 rounded-full font-semibold ${
                          tx.status === 'ACTIVE'
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {tx.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Transaction Detail Modal */}
      <Modal open={Boolean(selectedTx)} title="Transaction Details" onClose={() => setSelectedTx(null)}>
        {selectedTx && (
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3 rounded-lg">
              <div><span className="text-slate-500 block text-xs">TX Code</span><strong>{selectedTx.transaction_code}</strong></div>
              <div><span className="text-slate-500 block text-xs">Date & Time</span><strong>{formatDateTime(selectedTx.transaction_date)}</strong></div>
              <div><span className="text-slate-500 block text-xs">Supplier</span><strong>{selectedTx.supplier_name || 'Owner Stock'}</strong></div>
              <div><span className="text-slate-500 block text-xs">Product</span><strong>{selectedTx.product_name} ({selectedTx.category_name})</strong></div>
              <div><span className="text-slate-500 block text-xs">Type</span><strong>{selectedTx.transaction_type}</strong></div>
              <div><span className="text-slate-500 block text-xs">Quantity</span><strong>{formatQty(selectedTx.quantity)}</strong></div>
              <div><span className="text-slate-500 block text-xs">Amount</span><strong>{formatCurrency(selectedTx.amount)}</strong></div>
              <div><span className="text-slate-500 block text-xs">Paid / Pending</span><strong>{formatCurrency(selectedTx.paid_amount)} / {formatCurrency(selectedTx.pending_amount)}</strong></div>
              <div><span className="text-slate-500 block text-xs">Status</span><strong>{selectedTx.status}</strong></div>
              <div><span className="text-slate-500 block text-xs">Created By</span><strong>{selectedTx.created_by}</strong></div>
            </div>
            {selectedTx.reason && <p><span className="text-slate-500">Reason:</span> {selectedTx.reason}</p>}
            {selectedTx.remarks && <p><span className="text-slate-500">Remarks:</span> {selectedTx.remarks}</p>}
            <div className="pt-2 flex justify-end gap-2">
              <button
                onClick={() => { setSelectedTx(null); navigate('/transactions'); }}
                className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700"
              >
                Open in Transaction History
              </button>
              <button
                onClick={() => setSelectedTx(null)}
                className="px-4 py-2 rounded-lg bg-slate-100 text-slate-700 text-sm font-medium hover:bg-slate-200"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
