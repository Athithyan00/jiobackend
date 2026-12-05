import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export function todayDate() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function yesterdayDate() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function formatCurrency(val) {
  const num = Number(val || 0);
  return `₹${num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatQty(val) {
  return Number(val || 0).toLocaleString('en-IN');
}

export function formatDateTime(dt) {
  if (!dt) return '-';
  return String(dt).replace('T', ' ').slice(0, 19);
}

export async function saveTextFile(filename, content, mimeType = 'text/csv;charset=utf-8;') {
  if (Capacitor.isNativePlatform()) {
    let saved;
    try {
      saved = await Filesystem.writeFile({
        path: `SRS_Agencies/${filename}`,
        data: content,
        directory: Directory.Documents,
        encoding: Encoding.UTF8,
        recursive: true
      });
    } catch {
      saved = await Filesystem.writeFile({
        path: filename,
        data: content,
        directory: Directory.Cache,
        encoding: Encoding.UTF8,
        recursive: true
      });
    }
    try {
      await Share.share({
        title: filename,
        url: saved.uri,
        dialogTitle: `Save or Share ${filename}`
      });
    } catch {
      // Share cancelled or unavailable, file is already saved locally
    }
    return { savedPath: saved.uri };
  }

  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return { downloaded: true };
}

export async function exportToCsv(filename, headers, rows) {
  const escapeCell = (cell) => {
    const str = cell === null || cell === undefined ? '' : String(cell);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvLines = [
    headers.map(escapeCell).join(','),
    ...rows.map((r) => r.map(escapeCell).join(','))
  ];
  return saveTextFile(filename, csvLines.join('\n'), 'text/csv;charset=utf-8;');
}
