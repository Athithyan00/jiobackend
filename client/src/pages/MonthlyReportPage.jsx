import React, { useState, useEffect } from 'react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatCurrency, formatQty, formatDateTime, exportToCsv } from '../utils/format';
import { generatePeriodReportPdf } from '../utils/pdfGenerator';
import { FileDown, Eye, Download, TrendingUp, TrendingDown } from 'lucide-react';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export default function MonthlyReportPage() {
  const { user } = useAuth();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [report, setReport] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = async () => {
    setError('');
    try {
      let url = `/api/reports/monthly?year=${year}&month=${month}`;
      if (customFrom && customTo) {
        url += `&from=${customFrom}&to=${customTo}`;
      }
      setReport(await api.get(url));
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => { load(); }, [year, month, customFrom, customTo]);

  const selectCurrentMonth = () => {
    const d = new Date();
    setCustomFrom('');
    setCustomTo('');
    setYear(d.getFullYear());
    setMonth(d.getMonth() + 1);
  };

  const selectPreviousMonth = () => {
    setCustomFrom('');
    setCustomTo('');
    if (month === 1) {
      setYear(year - 1);
      setMonth(12);
    } else {
      setMonth(month - 1);
    }
  };

  const periodLabel = customFrom && customTo
    ? `${customFrom} to ${customTo}`
    : `${MONTHS[month - 1]} ${year}`;

  const handlePdf = async (action = 'download') => {
    if (!report) return;
    await generatePeriodReportPdf(report, {
      reportType: 'Monthly Report',
      periodLabel,
      generatedBy: user?.full_name || 'Admin',
      filename: `SRS_Monthly_Report_${periodLabel.replace(/\s+/g, '_')}.pdf`,
      action
    });
    setMessage(`Monthly Report PDF (${periodLabel}) generated.`);
  };

  const handleCsv = async () => {
    if (!report) return;
    await exportToCsv(
      `SRS_Monthly_Report_${periodLabel.replace(/\s+/g, '_')}.csv`,
      ['Date', 'Supplier', 'Product', 'Category', 'Type', 'Qty', 'Amount', 'Paid', 'Pending', 'Status'],
      (report.transactions || []).map((t) => [
        t.transaction_date, t.supplier_name || 'Owner Stock', t.product_name,
        t.category_name, t.transaction_type, t.quantity, t.amount, t.paid_amount, t.pending_amount, t.status
      ])
    );
  };

  const renderDiff = (val, isMoney = false) => {
    const num = Number(val || 0);
    const positive = num >= 0;
    const text = isMoney ? formatCurrency(Math.abs(num)) : formatQty(Math.abs(num));
    return (
      <span className={`inline-flex items-center gap-1 font-bold ${positive ? 'text-emerald-700' : 'text-rose-700'}`}>
        {positive ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
        {positive ? '+' : '-'}{text}
      </span>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Monthly Report</h1>
          <p className="text-sm text-slate-500">Selected Period: {periodLabel}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button onClick={selectCurrentMonth} className="px-3 py-1.5 text-sm rounded-lg border border-slate-300 bg-white hover:bg-slate-50 font-medium">Current Month</button>
          <button onClick={selectPreviousMonth} className="px-3 py-1.5 text-sm rounded-lg border border-slate-300 bg-white hover:bg-slate-50 font-medium">Previous Month</button>
          <select value={month} onChange={(e) => { setCustomFrom(''); setCustomTo(''); setMonth(Number(e.target.value)); }} className="px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg bg-white">
            {MONTHS.map((m, idx) => <option key={m} value={idx + 1}>{m}</option>)}
          </select>
          <input type="number" value={year} onChange={(e) => { setCustomFrom(''); setCustomTo(''); setYear(Number(e.target.value)); }} className="w-20 px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg bg-white" />
          <input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white" title="Custom From" />
          <input type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)} className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white" title="Custom To" />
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

      {report && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
              <h2 className="font-bold text-slate-900 mb-3">Monthly Owner Stock Summary</h2>
              <div className="grid grid-cols-4 gap-2 text-center bg-slate-50 p-3 rounded-lg">
                <div><p className="text-xs text-slate-500">Opening</p><p className="text-lg font-bold">{formatQty(report.ownerStockSummary.opening_stock)}</p></div>
                <div><p className="text-xs text-slate-500">Stock IN</p><p className="text-lg font-bold text-emerald-700">{formatQty(report.ownerStockSummary.stock_in)}</p></div>
                <div><p className="text-xs text-slate-500">Stock OUT</p><p className="text-lg font-bold text-rose-700">{formatQty(report.ownerStockSummary.stock_out)}</p></div>
                <div><p className="text-xs text-slate-500">Closing</p><p className="text-lg font-bold text-blue-700">{formatQty(report.ownerStockSummary.closing_stock)}</p></div>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
              <h2 className="font-bold text-slate-900 mb-3">Monthly Financial Summary</h2>
              <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 p-3 rounded-lg">
                <div><p className="text-xs text-slate-500">Total Amount</p><p className="text-base font-bold">{formatCurrency(report.financialSummary.total_amount)}</p></div>
                <div><p className="text-xs text-slate-500">Paid Amount</p><p className="text-base font-bold text-emerald-700">{formatCurrency(report.financialSummary.paid_amount)}</p></div>
                <div><p className="text-xs text-slate-500">Pending Amount</p><p className="text-base font-bold text-amber-700">{formatCurrency(report.financialSummary.pending_amount)}</p></div>
              </div>
            </div>
          </div>

          {/* Monthly Comparison vs Previous Month */}
          {report.comparison && (
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
              <h2 className="font-bold text-slate-900 mb-3">Monthly Comparison vs Previous Month ({report.comparison.previousPeriod})</h2>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-sm">
                <div className="p-3 bg-slate-50 rounded-lg"><p className="text-xs text-slate-500">Stock IN Diff</p>{renderDiff(report.comparison.stock_in_diff)}</div>
                <div className="p-3 bg-slate-50 rounded-lg"><p className="text-xs text-slate-500">Stock OUT Diff</p>{renderDiff(report.comparison.stock_out_diff)}</div>
                <div className="p-3 bg-slate-50 rounded-lg"><p className="text-xs text-slate-500">Total Amt Diff</p>{renderDiff(report.comparison.total_amount_diff, true)}</div>
                <div className="p-3 bg-slate-50 rounded-lg"><p className="text-xs text-slate-500">Paid Amt Diff</p>{renderDiff(report.comparison.paid_amount_diff, true)}</div>
                <div className="p-3 bg-slate-50 rounded-lg"><p className="text-xs text-slate-500">Pending Amt Diff</p>{renderDiff(report.comparison.pending_amount_diff, true)}</div>
              </div>
            </div>
          )}

          {/* Monthly Category-Wise Summary */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <h2 className="font-bold text-slate-900 mb-3">Monthly Category-Wise Summary</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {report.categorySummaries.map((c) => (
                <div key={c.category_id} className="p-3 rounded-lg bg-slate-50 border border-slate-100 text-sm">
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-slate-900">{c.category_name}</span>
                    <span className={`text-xs px-2 py-0.5 rounded-full ${c.low_stock_count > 0 ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}`}>
                      Low Items: {c.low_stock_count}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1 mt-2 text-xs">
                    <span>Opening: <strong>{c.opening_stock}</strong></span>
                    <span>Closing: <strong>{c.closing_stock}</strong></span>
                    <span>IN: <strong className="text-emerald-700">{c.stock_in}</strong></span>
                    <span>OUT: <strong className="text-rose-700">{c.stock_out}</strong></span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Monthly Supplier Summary */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm overflow-x-auto">
            <h2 className="font-bold text-slate-900 mb-3">Monthly Supplier Summary</h2>
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                <tr>
                  <th className="px-3 py-2">Supplier Name</th>
                  <th className="px-3 py-2 text-right">JIO PHONE</th>
                  <th className="px-3 py-2 text-right">JIO EC</th>
                  <th className="px-3 py-2 text-right">JIO SIM</th>
                  <th className="px-3 py-2 text-right">IN</th>
                  <th className="px-3 py-2 text-right">OUT</th>
                  <th className="px-3 py-2 text-right">Total Amt</th>
                  <th className="px-3 py-2 text-right">Paid Amt</th>
                  <th className="px-3 py-2 text-right">Pending Amt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.supplierSummaries.map((s) => (
                  <tr key={s.supplier_id}>
                    <td className="px-3 py-2 font-medium">{s.supplier_name}</td>
                    <td className="px-3 py-2 text-right">{formatQty(s.jio_phone_stock)}</td>
                    <td className="px-3 py-2 text-right">{formatQty(s.jio_ec_stock)}</td>
                    <td className="px-3 py-2 text-right">{formatQty(s.jio_sim_stock)}</td>
                    <td className="px-3 py-2 text-right text-emerald-700">{formatQty(s.stock_in)}</td>
                    <td className="px-3 py-2 text-right text-rose-700">{formatQty(s.stock_out)}</td>
                    <td className="px-3 py-2 text-right">{formatCurrency(s.total_amount)}</td>
                    <td className="px-3 py-2 text-right text-emerald-700">{formatCurrency(s.paid_amount)}</td>
                    <td className="px-3 py-2 text-right text-amber-700 font-semibold">{formatCurrency(s.pending_amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Monthly Transaction Details */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm overflow-x-auto">
            <h2 className="font-bold text-slate-900 mb-3">Monthly Transaction Details ({report.transactions.length})</h2>
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                <tr>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Supplier</th>
                  <th className="px-3 py-2">Product</th>
                  <th className="px-3 py-2">Type</th>
                  <th className="px-3 py-2 text-right">Qty</th>
                  <th className="px-3 py-2 text-right">Amount</th>
                  <th className="px-3 py-2 text-right">Paid</th>
                  <th className="px-3 py-2 text-right">Pending</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.transactions.map((t) => (
                  <tr key={t.id}>
                    <td className="px-3 py-2 text-xs">{formatDateTime(t.transaction_date)}</td>
                    <td className="px-3 py-2">{t.supplier_name || 'Owner Stock'}</td>
                    <td className="px-3 py-2">{t.product_name} ({t.category_name})</td>
                    <td className="px-3 py-2 text-xs font-mono">{t.transaction_type}</td>
                    <td className="px-3 py-2 text-right font-semibold">{formatQty(t.quantity)}</td>
                    <td className="px-3 py-2 text-right">{formatCurrency(t.amount)}</td>
                    <td className="px-3 py-2 text-right text-emerald-700">{formatCurrency(t.paid_amount)}</td>
                    <td className="px-3 py-2 text-right text-amber-700">{formatCurrency(t.pending_amount)}</td>
                    <td className="px-3 py-2 text-xs">{t.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
