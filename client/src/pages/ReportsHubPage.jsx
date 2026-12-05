import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { todayDate, formatCurrency, formatQty, formatDateTime, exportToCsv } from '../utils/format';
import {
  generatePeriodReportPdf,
  generateSupplierReportPdf,
  generateFinancialReportPdf,
  generateLowStockReportPdf
} from '../utils/pdfGenerator';
import { FileDown, Eye, Download, CalendarDays, CalendarRange, Calendar } from 'lucide-react';

export default function ReportsHubPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState('custom');
  const [from, setFrom] = useState(todayDate());
  const [to, setTo] = useState(todayDate());
  const [suppliers, setSuppliers] = useState([]);
  const [categories, setCategories] = useState([]);
  const [supplierId, setSupplierId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [data, setData] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([api.get('/api/suppliers'), api.get('/api/categories')])
      .then(([sups, cats]) => {
        setSuppliers(sups);
        setCategories(cats);
        if (sups[0]) setSupplierId(String(sups[0].id));
        if (cats[0]) setCategoryId(String(cats[0].id));
      })
      .catch((err) => setError(err.message));
  }, []);

  const loadReport = async () => {
    setError('');
    setMessage('');
    try {
      if (tab === 'custom') {
        setData(await api.get(`/api/reports/custom?from=${from}&to=${to}`));
      } else if (tab === 'supplier') {
        if (!supplierId) { setData(null); return; }
        setData(await api.get(`/api/reports/supplier?supplier_id=${supplierId}&from=${from}&to=${to}`));
      } else if (tab === 'category') {
        if (!categoryId) { setData(null); return; }
        setData(await api.get(`/api/reports/category?category_id=${categoryId}&from=${from}&to=${to}`));
      } else if (tab === 'financial') {
        setData(await api.get(`/api/reports/financial?from=${from}&to=${to}`));
      } else if (tab === 'lowstock') {
        setData(await api.get('/api/reports/low-stock'));
      }
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => { loadReport(); }, [tab, from, to, supplierId, categoryId]);

  const handlePdf = async (action = 'download') => {
    if (!data) return;
    const opts = { generatedBy: user?.full_name || 'Admin', action };
    if (tab === 'custom') {
      await generatePeriodReportPdf(data, { ...opts, reportType: 'Custom Date Range Report', periodLabel: `${from} to ${to}`, filename: `SRS_Custom_Report_${from}_to_${to}.pdf` });
    } else if (tab === 'supplier') {
      await generateSupplierReportPdf(data, opts);
    } else if (tab === 'category') {
      await generatePeriodReportPdf(data, { ...opts, reportType: `Category Report – ${data.category?.name}`, periodLabel: `${from} to ${to}`, filename: `SRS_Category_${data.category?.name}.pdf` });
    } else if (tab === 'financial') {
      await generateFinancialReportPdf(data, opts);
    } else if (tab === 'lowstock') {
      await generateLowStockReportPdf(data, opts);
    }
    setMessage('PDF report generated successfully.');
  };

  const handleCsv = async () => {
    if (!data) return;
    if (tab === 'financial') {
      await exportToCsv(
        `SRS_Financial_Report_${from}_to_${to}.csv`,
        ['Supplier', 'Code', 'Total Amount', 'Paid Amount', 'Pending Amount'],
        (data.supplierWise || []).map((s) => [s.supplier_name, s.supplier_code, s.total_amount, s.paid_amount, s.pending_amount])
      );
    } else if (tab === 'lowstock') {
      await exportToCsv(
        'SRS_Low_Stock_Report.csv',
        ['Scope', 'Supplier', 'Category', 'Product', 'Available', 'Threshold'],
        [
          ...(data.ownerLow || []).map((o) => ['Owner Stock', 'Owner Stock', o.category_name, o.product_name, o.available_stock, o.low_stock_threshold]),
          ...(data.supplierLow || []).map((s) => ['Supplier', s.supplier_name, s.category_name, s.product_name, s.available_stock, s.low_stock_threshold])
        ]
      );
    } else {
      await exportToCsv(
        `SRS_${tab}_Report_${from}_to_${to}.csv`,
        ['Date', 'Supplier', 'Product', 'Category', 'Type', 'Qty', 'Amount', 'Paid', 'Pending', 'Status'],
        (data.transactions || []).map((t) => [
          t.transaction_date, t.supplier_name || 'Owner Stock', t.product_name,
          t.category_name, t.transaction_type, t.quantity, t.amount, t.paid_amount, t.pending_amount, t.status
        ])
      );
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Reports Center</h1>
          <p className="text-sm text-slate-500">All reports are generated from saved records</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/reports/daily" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50">
            <CalendarDays size={14} /> Daily
          </Link>
          <Link to="/reports/weekly" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50">
            <CalendarRange size={14} /> Weekly
          </Link>
          <Link to="/reports/monthly" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50">
            <Calendar size={14} /> Monthly
          </Link>
        </div>
      </div>

      {/* Report Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {[
          { id: 'custom', label: 'Custom Date Range' },
          { id: 'supplier', label: 'Supplier-Wise Report' },
          { id: 'category', label: 'Category-Wise Report' },
          { id: 'financial', label: 'Financial Report' },
          { id: 'lowstock', label: 'Low Stock Report' }
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-1.5 rounded-lg text-sm font-medium ${tab === t.id ? 'bg-blue-600 text-white' : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Filters & Export Controls */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {tab !== 'lowstock' && (
            <>
              <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg" />
              <span className="text-xs text-slate-500">to</span>
              <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg" />
            </>
          )}
          {tab === 'supplier' && (
            <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white">
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}
          {tab === 'category' && (
            <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white">
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <button onClick={() => handlePdf('download')} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium">
            <FileDown size={16} /> Download PDF
          </button>
          <button onClick={() => handlePdf('preview')} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-medium">
            <Eye size={16} /> Preview
          </button>
          <button onClick={handleCsv} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-sm font-medium">
            <Download size={16} /> CSV
          </button>
        </div>
      </div>

      {message && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">{message}</div>}
      {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>}

      {/* Report Body */}
      {data && (tab === 'custom' || tab === 'category') && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white p-4 rounded-xl border"><p className="text-xs text-slate-500">Opening Stock</p><p className="text-xl font-bold">{formatQty(data.ownerStockSummary?.opening_stock)}</p></div>
            <div className="bg-white p-4 rounded-xl border"><p className="text-xs text-slate-500">Stock IN</p><p className="text-xl font-bold text-emerald-700">{formatQty(data.ownerStockSummary?.stock_in)}</p></div>
            <div className="bg-white p-4 rounded-xl border"><p className="text-xs text-slate-500">Stock OUT</p><p className="text-xl font-bold text-rose-700">{formatQty(data.ownerStockSummary?.stock_out)}</p></div>
            <div className="bg-white p-4 rounded-xl border"><p className="text-xs text-slate-500">Closing Stock</p><p className="text-xl font-bold text-blue-700">{formatQty(data.ownerStockSummary?.closing_stock)}</p></div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4 overflow-x-auto">
            <h3 className="font-bold text-slate-900 mb-2">Transactions ({(data.transactions || []).length})</h3>
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase text-slate-600">
                <tr><th className="px-3 py-2">Date</th><th className="px-3 py-2">Supplier</th><th className="px-3 py-2">Product</th><th className="px-3 py-2">Type</th><th className="px-3 py-2 text-right">Qty</th><th className="px-3 py-2 text-right">Amount</th><th className="px-3 py-2">Status</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data.transactions || []).map((t) => (
                  <tr key={t.id}>
                    <td className="px-3 py-2 text-xs">{formatDateTime(t.transaction_date)}</td>
                    <td className="px-3 py-2">{t.supplier_name || 'Owner Stock'}</td>
                    <td className="px-3 py-2">{t.product_name} ({t.category_name})</td>
                    <td className="px-3 py-2 text-xs font-mono">{t.transaction_type}</td>
                    <td className="px-3 py-2 text-right font-semibold">{formatQty(t.quantity)}</td>
                    <td className="px-3 py-2 text-right">{formatCurrency(t.amount)}</td>
                    <td className="px-3 py-2 text-xs">{t.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {data && tab === 'supplier' && data.supplier && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="bg-white p-3 rounded-xl border"><p className="text-xs text-slate-500">Total Stock</p><p className="text-lg font-bold">{formatQty(data.totals?.total_stock)}</p></div>
            <div className="bg-white p-3 rounded-xl border"><p className="text-xs text-slate-500">Stock IN</p><p className="text-lg font-bold text-emerald-700">{formatQty(data.totals?.stock_in)}</p></div>
            <div className="bg-white p-3 rounded-xl border"><p className="text-xs text-slate-500">Stock OUT</p><p className="text-lg font-bold text-rose-700">{formatQty(data.totals?.stock_out)}</p></div>
            <div className="bg-white p-3 rounded-xl border"><p className="text-xs text-slate-500">Total Amt</p><p className="text-lg font-bold">{formatCurrency(data.totals?.total_amount)}</p></div>
            <div className="bg-white p-3 rounded-xl border"><p className="text-xs text-slate-500">Paid Amt</p><p className="text-lg font-bold text-emerald-700">{formatCurrency(data.totals?.paid_amount)}</p></div>
            <div className="bg-white p-3 rounded-xl border"><p className="text-xs text-slate-500">Pending Amt</p><p className="text-lg font-bold text-amber-700">{formatCurrency(data.totals?.pending_amount)}</p></div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4 overflow-x-auto">
            <h3 className="font-bold text-slate-900 mb-2">Product-Wise Stock</h3>
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase text-slate-600">
                <tr><th className="px-3 py-2">Category</th><th className="px-3 py-2">Product</th><th className="px-3 py-2 text-right">Available</th><th className="px-3 py-2 text-right">IN</th><th className="px-3 py-2 text-right">OUT</th><th className="px-3 py-2 text-right">Total Amt</th><th className="px-3 py-2 text-right">Paid</th><th className="px-3 py-2 text-right">Pending</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data.stockRecords || []).map((r) => (
                  <tr key={r.id}>
                    <td className="px-3 py-2 text-xs font-semibold">{r.category_name}</td>
                    <td className="px-3 py-2 font-medium">{r.product_name}</td>
                    <td className="px-3 py-2 text-right font-bold">{formatQty(r.available_stock)}</td>
                    <td className="px-3 py-2 text-right text-emerald-700">{formatQty(r.stock_in)}</td>
                    <td className="px-3 py-2 text-right text-rose-700">{formatQty(r.stock_out)}</td>
                    <td className="px-3 py-2 text-right">{formatCurrency(r.total_amount)}</td>
                    <td className="px-3 py-2 text-right text-emerald-700">{formatCurrency(r.paid_amount)}</td>
                    <td className="px-3 py-2 text-right text-amber-700">{formatCurrency(r.pending_amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {data && tab === 'financial' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white p-4 rounded-xl border"><p className="text-xs text-slate-500">Total Amount</p><p className="text-xl font-bold">{formatCurrency(data.summary?.total_amount)}</p></div>
            <div className="bg-white p-4 rounded-xl border"><p className="text-xs text-slate-500">Paid Amount</p><p className="text-xl font-bold text-emerald-700">{formatCurrency(data.summary?.paid_amount)}</p></div>
            <div className="bg-white p-4 rounded-xl border"><p className="text-xs text-slate-500">Pending Amount</p><p className="text-xl font-bold text-amber-700">{formatCurrency(data.summary?.pending_amount)}</p></div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4 overflow-x-auto">
            <h3 className="font-bold text-slate-900 mb-2">Supplier-Wise Financial Summary</h3>
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase text-slate-600">
                <tr><th className="px-3 py-2">Supplier</th><th className="px-3 py-2 text-right">Total Amount</th><th className="px-3 py-2 text-right">Paid Amount</th><th className="px-3 py-2 text-right">Pending Amount</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data.supplierWise || []).map((s) => (
                  <tr key={s.supplier_id}>
                    <td className="px-3 py-2 font-medium">{s.supplier_name}</td>
                    <td className="px-3 py-2 text-right">{formatCurrency(s.total_amount)}</td>
                    <td className="px-3 py-2 text-right text-emerald-700">{formatCurrency(s.paid_amount)}</td>
                    <td className="px-3 py-2 text-right text-amber-700 font-semibold">{formatCurrency(s.pending_amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {data && tab === 'lowstock' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <h3 className="font-bold text-red-700 mb-2">Owner Stock Low Alerts ({(data.ownerLow || []).length})</h3>
            <ul className="space-y-1.5 text-sm">
              {(data.ownerLow || []).map((o) => (
                <li key={o.id} className="flex justify-between p-2 rounded bg-red-50">
                  <span>{o.category_name} – {o.product_name}</span>
                  <strong>{o.available_stock} / Min {o.low_stock_threshold}</strong>
                </li>
              ))}
            </ul>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <h3 className="font-bold text-amber-700 mb-2">Supplier-Wise Low Alerts ({(data.supplierLow || []).length})</h3>
            <ul className="space-y-1.5 text-sm">
              {(data.supplierLow || []).map((s) => (
                <li key={s.id} className="flex justify-between p-2 rounded bg-amber-50">
                  <span>{s.supplier_name} ({s.category_name} – {s.product_name})</span>
                  <strong>{s.available_stock} / Min {s.low_stock_threshold}</strong>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
