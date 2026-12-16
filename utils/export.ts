import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import { Transaction, Category, Reminder } from '../hooks/useDatabase';
import { formatWithCommas } from '../constants/theme';

// ── Helpers ──────────────────────────────────────────────────────────────────

const esc = (v: unknown) => String(v ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const csvCell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;

const shortDate = (d: string | Date) => {
  const dt = typeof d === 'string' ? new Date(d) : d;
  if (isNaN(dt.getTime())) return '—';
  return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

const monthKey = (d: string) => {
  const m = /^(\d{4})-(\d{2})/.exec(d || '');
  if (m) return `${m[1]}-${m[2]}`;
  const dt = new Date(d);
  return isNaN(dt.getTime()) ? '' : `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
};

const cycleText = (rem: Reminder) => {
  if (rem.cycleType === 'every28') return `Every ${rem.intervalDays || 28} days`;
  if (rem.cycleType === 'first_friday') {
    const ord = ['First', 'Second', 'Third', 'Fourth', 'Last'][(rem.weekOrdinal || 1) - 1] || 'First';
    const wd = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][rem.weekday ?? 5] || 'Friday';
    return `${ord} ${wd} every month`;
  }
  return `${rem.dueDay}th of every month`;
};

const shareFile = async (uri: string, options: { mimeType: string; UTI?: string; dialogTitle: string }) => {
  await Sharing.shareAsync(uri, options);
};

const shareHtmlAsPdf = async (html: string, dialogTitle: string) => {
  const { uri } = await Print.printToFileAsync({ html });
  await Sharing.shareAsync(uri, { UTI: '.pdf', mimeType: 'application/pdf', dialogTitle });
};

const writeAndShareCsv = async (filename: string, csv: string, dialogTitle: string) => {
  const uri = `${FileSystem.cacheDirectory}${filename}`;
  await FileSystem.writeAsStringAsync(uri, '\uFEFF' + csv, { encoding: FileSystem.EncodingType.UTF8 });
  await shareFile(uri, { mimeType: 'text/csv', UTI: 'public.comma-separated-values-text', dialogTitle });
};

// Pretty HTML shared shell
const htmlShell = (title: string, subtitle: string, body: string) => `
  <html>
    <head>
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      <style>
        * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        body { font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; margin: 0; padding: 32px; color: #1F2937; background: #FFFFFF; }
        .banner { background: linear-gradient(135deg, #6366F1 0%, #8B5CF6 55%, #EC4899 100%); color: #FFFFFF; border-radius: 22px; padding: 26px 28px; margin-bottom: 24px; }
        .banner .brand { font-size: 11px; letter-spacing: 2.5px; text-transform: uppercase; opacity: 0.85; font-weight: 700; }
        .banner .title { font-size: 28px; font-weight: 900; margin: 6px 0 4px; letter-spacing: -0.5px; }
        .banner .subtitle { font-size: 12px; opacity: 0.9; }
        .stats-grid { display: flex; gap: 12px; margin-bottom: 24px; }
        .stat-box { flex: 1; padding: 14px 16px; border-radius: 16px; background: #F8FAFC; border: 1px solid #EEF2F7; }
        .stat-label { font-size: 9px; text-transform: uppercase; font-weight: 800; color: #6B7280; letter-spacing: 1px; margin-bottom: 4px; }
        .stat-value { font-size: 17px; font-weight: 900; }
        .income { color: #059669; }
        .expense { color: #EF4444; }
        .neutral { color: #171717; }
        .brand-text { color: #6366F1; }
        table { width: 100%; border-collapse: separate; border-spacing: 0 6px; }
        th { text-align: left; padding: 6px 12px; font-size: 10px; text-transform: uppercase; letter-spacing: 0.8px; color: #6B7280; font-weight: 800; }
        td { padding: 10px 12px; background: #FFFFFF; border-top: 1px solid #F1F5F9; border-bottom: 1px solid #F1F5F9; font-size: 12px; }
        td:first-child { border-left: 1px solid #F1F5F9; border-top-left-radius: 12px; border-bottom-left-radius: 12px; }
        td:last-child { border-right: 1px solid #F1F5F9; border-top-right-radius: 12px; border-bottom-right-radius: 12px; }
        .pill { display: inline-block; padding: 3px 9px; border-radius: 999px; font-size: 9px; font-weight: 800; letter-spacing: 0.4px; }
        .pill-green { background: #DCFCE7; color: #059669; }
        .pill-red { background: #FEE2E2; color: #DC2626; }
        .pill-amber { background: #FEF3C7; color: #B45309; }
        .pill-indigo { background: #E0E7FF; color: #4F46E5; }
        .pill-pink { background: #FCE7F3; color: #DB2777; }
        .amount { font-weight: 900; text-align: right; }
        .empty { text-align: center; padding: 36px 0; color: #9CA3AF; font-size: 13px; }
        .footer { margin-top: 28px; text-align: center; font-size: 10px; color: #9CA3AF; letter-spacing: 0.4px; }
      </style>
    </head>
    <body>
      <div class="banner">
        <div class="brand">TRACKSY</div>
        <div class="title">${esc(title)}</div>
        <div class="subtitle">${esc(subtitle)}</div>
      </div>
      ${body}
      <div class="footer">Generated by Tracksy · ${esc(new Date().toLocaleString())}</div>
    </body>
  </html>
`;

const statBox = (label: string, value: string, cls = 'neutral', extraStyle = '') =>
  `<div class="stat-box" style="${extraStyle}"><div class="stat-label">${esc(label)}</div><div class="stat-value ${cls}">${esc(value)}</div></div>`;

// ── Income & Expense: PDF ────────────────────────────────────────────────────

export async function exportToPDF(
  transactions: Transaction[],
  categories: Category[],
  currency: string,
  periodLabel?: string
) {
  const income = transactions.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const expense = transactions.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
  const balance = income - expense;

  const rows = transactions.map(t => {
    const cat = categories.find(c => c.id === t.categoryId)?.name || 'Unknown';
    const isInc = t.type === 'income';
    return `
      <tr>
        <td style="color:#6B7280; white-space:nowrap;">${esc(shortDate(t.date))}</td>
        <td><span class="pill ${isInc ? 'pill-green' : 'pill-red'}">${isInc ? 'INCOME' : 'EXPENSE'}</span></td>
        <td>${esc(cat)}</td>
        <td style="color:#374151;">${esc(t.note || '—')}</td>
        <td class="amount ${isInc ? 'income' : 'expense'}">${isInc ? '+' : '-'}${esc(currency)}${esc(formatWithCommas(t.amount))}</td>
      </tr>`;
  }).join('');

  const table = transactions.length
    ? `<table>
        <thead><tr><th>Date</th><th>Type</th><th>Category</th><th>Note</th><th style="text-align:right;">Amount</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>`
    : `<div class="empty">No transactions for this period</div>`;

  const body = `
    <div class="stats-grid">
      ${statBox('Total Income', `+${currency}${formatWithCommas(income)}`, 'income')}
      ${statBox('Total Expense', `-${currency}${formatWithCommas(expense)}`, 'expense')}
      ${statBox('Net Balance', `${balance >= 0 ? '+' : '-'}${currency}${formatWithCommas(Math.abs(balance))}`, balance >= 0 ? 'brand-text' : 'expense', 'background:#EEF2FF;border-color:#C7D2FE;')}
    </div>
    ${table}`;

  const html = htmlShell(
    'Financial Statement',
    periodLabel ? `${periodLabel} · ${transactions.length} transactions` : `${transactions.length} transactions`,
    body
  );
  await shareHtmlAsPdf(html, 'Share Financial PDF');
}

// ── Income & Expense: CSV ────────────────────────────────────────────────────

export async function exportToCSV(
  transactions: Transaction[],
  categories: Category[],
  currency: string
) {
  const header = ['Date', 'Type', 'Category', 'Note', `Amount (${currency})`].map(csvCell).join(',');
  const rows = transactions.map(t => {
    const cat = categories.find(c => c.id === t.categoryId)?.name || 'Unknown';
    const signed = t.type === 'income' ? t.amount : -t.amount;
    return [t.date, t.type, cat, t.note || '', signed].map(csvCell).join(',');
  });
  const csv = [header, ...rows].join('\n');
  await writeAndShareCsv(`tracksy_transactions_${Date.now()}.csv`, csv, 'Share Transactions CSV');
}

// ── Bill Reminders: PDF ──────────────────────────────────────────────────────

export interface ReminderExportRow {
  rem: Reminder;
  status: 'Paid' | 'Pending' | 'Overdue';
  nextDue?: string;
  countdown?: string;
}

export async function exportRemindersToPDF(
  rows: ReminderExportRow[],
  currency: string,
  periodLabel?: string
) {
  const totalDue = rows.filter(r => r.status !== 'Paid').reduce((s, r) => s + r.rem.amount, 0);
  const totalPaid = rows.filter(r => r.status === 'Paid').reduce((s, r) => s + r.rem.amount, 0);
  const totalAll = totalDue + totalPaid;

  const tableRows = rows.map(({ rem, status, countdown }) => {
    const pill = status === 'Paid' ? 'pill-green' : status === 'Overdue' ? 'pill-red' : 'pill-amber';
    const typePill = rem.type === 'emi' ? 'pill-indigo' : rem.type === 'loan' ? 'pill-amber' : 'pill-pink';
    return `
      <tr>
        <td style="font-weight:800;color:#171717;">${esc(rem.name)}</td>
        <td><span class="pill ${typePill}">${esc(rem.type.toUpperCase())}</span></td>
        <td>${esc(cycleText(rem))}</td>
        <td style="color:#6B7280;">${countdown ? esc(countdown) : '—'}</td>
        <td>${rem.totalMonths ? esc(`${rem.paidMonths || 0}/${rem.totalMonths} mo`) : '—'}</td>
        <td><span class="pill ${pill}">${esc(status.toUpperCase())}</span></td>
        <td class="amount ${status === 'Paid' ? 'income' : 'expense'}">${esc(currency)}${esc(formatWithCommas(rem.amount))}</td>
      </tr>`;
  }).join('');

  const table = rows.length
    ? `<table>
        <thead><tr><th>Bill</th><th>Type</th><th>Cycle</th><th>Countdown</th><th>Tenor</th><th>Status</th><th style="text-align:right;">Amount</th></tr></thead>
        <tbody>${tableRows}</tbody>
      </table>`
    : `<div class="empty">No bills for this period</div>`;

  const body = `
    <div class="stats-grid">
      ${statBox('Total Bills', `${rows.length}`, 'neutral')}
      ${statBox('Amount Due', `${currency}${formatWithCommas(totalDue)}`, 'expense')}
      ${statBox('Amount Paid', `${currency}${formatWithCommas(totalPaid)}`, 'income')}
      ${statBox('Total Value', `${currency}${formatWithCommas(totalAll)}`, 'brand-text', 'background:#EEF2FF;border-color:#C7D2FE;')}
    </div>
    ${table}`;

  const html = htmlShell(
    'Bill Reminders Report',
    periodLabel ? `${periodLabel} · ${rows.length} bills` : `${rows.length} bills`,
    body
  );
  await shareHtmlAsPdf(html, 'Share Bill Reminders PDF');
}

// ── Bill Reminders: CSV ──────────────────────────────────────────────────────

export async function exportRemindersToCSV(rows: ReminderExportRow[], currency: string) {
  const header = ['Bill Name', 'Type', 'Amount', 'Cycle', 'Status', 'Countdown', 'Paid Months', 'Total Months'].map(csvCell).join(',');
  const csvRows = rows.map(({ rem, status, countdown }) =>
    [
      rem.name,
      rem.type,
      rem.amount,
      cycleText(rem),
      status,
      countdown || '',
      rem.paidMonths || 0,
      rem.totalMonths || '',
    ].map(csvCell).join(',')
  );
  const csv = [header, ...csvRows].join('\n');
  await writeAndShareCsv(`tracksy_bills_${Date.now()}.csv`, csv, 'Share Bill Reminders CSV');
}

export { monthKey };
