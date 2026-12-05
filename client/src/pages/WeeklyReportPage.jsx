import React, { useState, useEffect } from 'react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatCurrency, formatQty, formatDateTime, exportToCsv } from '../utils/format';
import { generatePeriodReportPdf } from '../utils/pdfGenerator';
import { FileDown, Eye, Download } from 'lucide-react';

function getWeekBounds(offsetWeeks = 0) {
  const now = new Date();
  const day = now.getDay();
  const diffToMon = (day === 0 ? -6 : 1 - day) + offsetWeeks * 7;
  const mon = new Date(now);
  mon.setDate(now.getDate() + diffToMon);
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);
  return {
    start: mon.toISOString().slice(0, 10),
    end: sun.toISOString().slice(0, 10)
  };
}

export default function WeeklyReportPage() {
  const { user } = useAuth();
  const cur = getWeekBounds(0);
  const [startDate, setStartDate] = useState(cur.start);
  const [endDate, setEndDate] = useState(cur.end);
  const [report, setReport] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = async (s = startDate, e = endDate) => {
    setError('');
    try {
      setReport(await api.get(`/api/reports/weekly?start=${s}&end=${e}`));
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => { load(startDate, endDate); }, [startDate, endDate]);

  const selectCurrentWeek = () => {
    const w = getWeekBounds(0);
    setStartDate(w.start);
    setEndDate(w.end);
  };

  const selectPrevWeek = () => {
    const w = getWeekBounds(-1);
    setStartDate(w.start);
    setEndDate(w.end);
  };

  const handlePdf = async (action = 'download') => {
    if (!report) return;
    await generatePeriodReportPdf(report, {
      reportType: 'Weekly Report',
      periodLabel: `${startDate} to ${endDate}`,
      generatedBy: user?.full_name || 'Admin',
      filename: `SRS_Weekly_Report_${startDate}_to_${endDate}.pdf`,
      action
    });
    setMessage(`Weekly Report PDF (${startDate} to ${endDate}) generated.`);
  };

  const handleCsv = async () => {
    if (!report) return;
    await exportToCsv(
      `SRS_Weekly_Report_${startDate}_to_${endDate}.csv`,
      ['Date', 'Supplier', 'Product', 'Category', 'Type', 'Qty', 'Amount', 'Status'],
      (report.transactions || []).map((t) => [
        t.transaction_date, t.supplier_name || 'Owner Stock', t.product_name,
        t.category_name, t.transaction_type, t.quantity, t.amount, t.status
      ])
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Weekly Report</h1>
          <p className="text-sm text-slate-500">Period: {startDate} to {endDate}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button onClick={selectCurrentWeek} className="px-3 py-1.5 text-sm rounded-lg border border-slate-300 bg-white hover:bg-slate-50 font-medium">Current Week</button>
          <button onClick={selectPrevWeek} className="px-3 py-1.5 text-sm rounded-lg border border-slate-300 bg-white hover:bg-slate-50 font-medium">Previous Week</button>
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg bg-white" />
          <span className="text-xs text-slate-500">to</span>
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg bg-white" />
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
          {/* Weekly Owner Stock & Financial Summary */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
              <h2 className="font-bold text-slate-900 mb-3">Weekly Owner Stock Summary</h2>
              <div className="grid grid-cols-4 gap-2 text-center bg-slate-50 p-3 rounded-lg">
                <div><p className="text-xs text-slate-500">Opening</p><p className="text-lg font-bold">{formatQty(report.ownerStockSummary.opening_stock)}</p></div>
                <div><p className="text-xs text-slate-500">Stock IN</p><p className="text-lg font-bold text-emerald-700">{formatQty(report.ownerStockSummary.stock_in)}</p></div>
                <div><p className="text-xs text-slate-500">Stock OUT</p><p className="text-lg font-bold text-rose-700">{formatQty(report.ownerStockSummary.stock_out)}</p></div>
                <div><p className="text-xs text-slate-500">Closing</p><p className="text-lg font-bold text-blue-700">{formatQty(report.ownerStockSummary.closing_stock)}</p></div>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
              <h2 className="font-bold text-slate-900 mb-3">Weekly Financial Summary</h2>
              <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 p-3 rounded-lg">
                <div><p className="text-xs text-slate-500">Total Amount</p><p className="text-base font-bold">{formatCurrency(report.financialSummary.total_amount)}</p></div>
                <div><p className="text-xs text-slate-500">Paid Amount</p><p className="text-base font-bold text-emerald-700">{formatCurrency(report.financialSummary.paid_amount)}</p></div>
                <div><p className="text-xs text-slate-500">Pending Amount</p><p className="text-base font-bold text-amber-700">{formatCurrency(report.financialSummary.pending_amount)}</p></div>
              </div>
            </div>
          </div>

          {/* Weekly Category-Wise Summary */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <h2 className="font-bold text-slate-900 mb-3">Weekly Category-Wise Summary</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {report.categorySummaries.map((c) => (
                <div key={c.category_id} className="p-3 rounded-lg bg-slate-50 border border-slate-100 text-sm">
                  <p className="font-bold text-slate-900">{c.category_name}</p>
                  <div className="grid grid-cols-2 gap-1 mt-2 text-xs">
                    <span>Opening: <strong>{c.opening_stock}</strong></span>
                    <span>Closing: <strong>{c.closing_stock}</strong></span>
                    <span>Stock IN: <strong className="text-emerald-700">{c.stock_in}</strong></span>
                    <span>Stock OUT: <strong className="text-rose-700">{c.stock_out}</strong></span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Weekly Supplier Summary */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm overflow-x-auto">
            <h2 className="font-bold text-slate-900 mb-3">Weekly Supplier Summary</h2>
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                <tr>
                  <th className="px-3 py-2">Supplier Name</th>
                  <th className="px-3 py-2 text-right">Stock IN</th>
                  <th className="px-3 py-2 text-right">Stock OUT</th>
                  <th className="px-3 py-2 text-right">Total Amount</th>
                  <th className="px-3 py-2 text-right">Paid Amount</th>
                  <th className="px-3 py-2 text-right">Pending Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.supplierSummaries.map((s) => (
                  <tr key={s.supplier_id}>
                    <td className="px-3 py-2 font-medium">{s.supplier_name}</td>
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

          {/* Weekly Transaction Details */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm overflow-x-auto">
            <h2 className="font-bold text-slate-900 mb-3">Weekly Transaction Details ({report.transactions.length})</h2>
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                <tr>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Supplier Name</th>
                  <th className="px-3 py-2">Product</th>
                  <th className="px-3 py-2">Type</th>
                  <th className="px-3 py-2 text-right">Qty</th>
                  <th className="px-3 py-2 text-right">Amount</th>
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
