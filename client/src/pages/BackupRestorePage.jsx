import React, { useState, useEffect } from 'react';
import { api } from '../api/client';
import { saveTextFile } from '../utils/format';
import { DatabaseBackup, Download, Upload, CheckCircle2 } from 'lucide-react';

export default function BackupRestorePage() {
  const [status, setStatus] = useState(null);
  const [pendingBackup, setPendingBackup] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadStatus = async () => {
    try {
      setStatus(await api.get('/api/backup/status'));
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => { loadStatus(); }, []);

  const handleExport = async () => {
    setError('');
    setMessage('');
    try {
      const data = await api.get('/api/backup/export');
      const filename = `SRS_Agencies_Backup_${new Date().toISOString().slice(0, 10)}.json`;
      await saveTextFile(filename, JSON.stringify(data, null, 2), 'application/json');
      setMessage(`Local JSON backup exported (${filename}).`);
      loadStatus();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleFileSelect = (e) => {
    setError('');
    setMessage('');
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (parsed.app !== 'SRS Agencies Stock Management' || !parsed.tables) {
          throw new Error('Invalid SRS Agencies backup file.');
        }
        setPendingBackup(parsed);
      } catch (err) {
        setError(err.message || 'Could not parse JSON backup file.');
        setPendingBackup(null);
      }
    };
    reader.readAsText(file);
  };

  const confirmRestore = async () => {
    if (!pendingBackup) return;
    setError('');
    setMessage('');
    try {
      const res = await api.post('/api/backup/restore', pendingBackup);
      setMessage(res.message);
      setPendingBackup(null);
      loadStatus();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
          <DatabaseBackup className="text-blue-600" /> Backup & Restore
        </h1>
        <p className="text-sm text-slate-500">100% local JSON database backup & restore (no cloud dependency)</p>
      </div>

      {message && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2"><CheckCircle2 size={16} />{message}</div>}
      {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>}

      {status && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm text-slate-600">Last Backup Date:</span>
            <strong className="text-sm text-slate-900">{status.lastBackupAt}</strong>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            {Object.entries(status.counts || {}).map(([tbl, cnt]) => (
              <div key={tbl} className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                <p className="text-slate-500 truncate">{tbl}</p>
                <p className="text-base font-bold text-slate-900">{cnt}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
          <h2 className="font-bold text-slate-900">Export Complete Backup</h2>
          <p className="text-xs text-slate-500">
            Creates a versioned JSON backup containing all stock records, suppliers, financials, transactions, and audit logs.
          </p>
          <button
            onClick={handleExport}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
          >
            <Download size={16} /> Export JSON Backup
          </button>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
          <h2 className="font-bold text-slate-900">Restore from Backup</h2>
          <p className="text-xs text-slate-500">
            Select a valid SRS Agencies JSON backup file. Data is validated before restoring.
          </p>
          <label className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-sm font-semibold cursor-pointer">
            <Upload size={16} /> Choose Backup JSON
            <input type="file" accept=".json,application/json" onChange={handleFileSelect} className="hidden" />
          </label>
        </div>
      </div>

      {pendingBackup && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 space-y-3 text-sm">
          <p className="font-bold text-amber-900">Confirm Database Restore</p>
          <p className="text-amber-800 text-xs">
            Backup Version: <strong>{pendingBackup.version}</strong> • Exported At: <strong>{pendingBackup.exportedAt}</strong>.
            Restoring will replace current database records with the backup contents.
          </p>
          <div className="flex gap-2">
            <button onClick={confirmRestore} className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold">
              Confirm Restore
            </button>
            <button onClick={() => setPendingBackup(null)} className="px-4 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 font-medium">
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
