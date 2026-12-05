import React, { useState, useEffect } from 'react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { todayDate, formatCurrency, formatQty, formatDateTime, exportToCsv } from '../utils/format';
import { generatePeriodReportPdf } from '../utils/pdfGenerator';
import { FileDown, Eye, Download } from 'lucide-react';

export default function DailyReportPage() {
  const { user } = useAuth();
  const [date, setDate] = useState(todayDate());
  const [report, setReport] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = async (d = date) => {
    setError('');
    try {
      setReport(await api.get(`/api/reports/daily?date=${d}`));
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => { load(date); }, [date]);

  const handlePdf = async (action = 'download') => {
    if (!report) return;
    await generatePeriodReportPdf(report, {
      reportType: 'Daily Report',
      periodLabel: date,
      generatedBy: user?.full_name || 'Admin',
      filename: `SRS_Daily_Report_${date}.pdf`,
      action
    });
    setMessage(`Daily Report PDF (${date}) generated successfully.`);
  };

  const handleCsv = async () => {
    if (!report) return;
    await exportToCsv(
      `SRS_Daily_Report_${date}.csv`,
      ['Date & Time', 'Supplier', 'Product', 'Category', 'Type', 'Qty', 'Amount', 'Paid', 'Pending', 'Status'],
      (report.transactions || []).map((t) => [
        t.transaction_date, t.supplier_name || 'Owner Stock', t.product_name, t.category_name,
        t.transaction_type, t.quantity, t.amount, t.paid_amount, t.pending_amount, t.status
      ])
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Daily Report</h1>
          <p className="text-sm text-slate-500">Stock & financial summary for selected date</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white" />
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
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-4 rounded-xl border border-slate-200"><p className="text-xs text-slate-500">Opening Owner Stock</p><p className="text-xl font-bold">{formatQty(report.ownerStockSummary.opening_stock)}</p></div>
            <div className="bg-white p-4 rounded-xl border border-slate-200"><p className="text-xs text-slate-500">Total Stock IN</p><p className="text-xl font-bold text-emerald-700">{formatQty(report.ownerStockSummary.stock_in)}</p></div>
            <div className="bg-white p-4 rounded-xl border border-slate-200"><p className="text-xs text-slate-500">Total Stock OUT</p><p className="text-xl font-bold text-rose-700">{formatQty(report.ownerStockSummary.stock_out)}</p></div>
            <div className="bg-white p-4 rounded-xl border border-slate-200"><p className="text-xs text-slate-500">Closing Owner Stock</p><p className="text-xl font-bold text-blue-700">{formatQty(report.ownerStockSummary.closing_stock)}</p></div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-4 rounded-xl border border-slate-200"><p className="text-xs text-slate-500">Total Amount</p><p className="text-lg font-bold">{formatCurrency(report.financialSummary.total_amount)}</p></div>
            <div className="bg-white p-4 rounded-xl border border-slate-200"><p className="text-xs text-slate-500">Paid Amount</p><p className="text-lg font-bold text-emerald-700">{formatCurrency(report.financialSummary.paid_amount)}</p></div>
            <div className="bg-white p-4 rounded-xl border border-slate-200"><p className="text-xs text-slate-500">Pending Amount</p><p className="text-lg font-bold text-amber-700">{formatCurrency(report.financialSummary.pending_amount)}</p></div>
            <div className="bg-white p-4 rounded-xl border border-slate-200"><p className="text-xs text-slate-500">Transaction Count</p><p className="text-lg font-bold">{report.transactionCount}</p></div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <h2 className="font-bold text-slate-900 mb-3">Category Summary (JIO PHONE / JIO EC / JIO SIM)</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {report.categorySummaries.map((c) => (
                <div key={c.category_id} className="p-3 rounded-lg bg-slate-50 border border-slate-100 text-sm">
                  <p className="font-bold text-slate-900">{c.category_name}</p>
                  <div className="grid grid-cols-2 gap-1 mt-2 text-xs text-slate-600">
                    <span>Opening: <strong>{c.opening_stock}</strong></span>
                    <span>Closing: <strong>{c.closing_stock}</strong></span>
                    <span>IN: <strong className="text-emerald-700">{c.stock_in}</strong></span>
                    <span>OUT: <strong className="text-rose-700">{c.stock_out}</strong></span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm overflow-x-auto">
            <h2 className="font-bold text-slate-900 mb-3">Transactions on {date}</h2>
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                <tr>
                  <th className="px-3 py-2">Date & Time</th>
                  <th className="px-3 py-2">Supplier</th>
                  <th className="px-3 py-2">Product</th>
                  <th className="px-3 py-2">Type</th>
                  <th className="px-3 py-2 text-right">Qty</th>
                  <th className="px-3 py-2 text-right">Amount</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.transactions.length === 0 ? (
                  <tr><td colSpan={7} className="px-3 py-5 text-center text-slate-400">No transactions on {date}.</td></tr>
                ) : (
                  report.transactions.map((t) => (
                    <tr key={t.id}>
                      <td className="px-3 py-2 text-xs">{formatDateTime(t.transaction_date)}</td>
                      <td className="px-3 py-2">{t.supplier_name || 'Owner Stock'}</td>
                      <td className="px-3 py-2">{t.product_name} ({t.category_name})</td>
                      <td className="px-3 py-2 text-xs font-mono">{t.transaction_type}</td>
                      <td className="px-3 py-2 text-right font-semibold">{formatQty(t.quantity)}</td>
                      <td className="px-3 py-2 text-right">{formatCurrency(t.amount)}</td>
                      <td className="px-3 py-2 text-xs">{t.status}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
