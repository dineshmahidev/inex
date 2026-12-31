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

// Pretty HTML shared shell — Tracksy FRIEND LOCK design:
// dark stage header, white cards, pink primary #E84AAE, rounded shapes.
const htmlShell = (title: string, subtitle: string, body: string, badge = 'REPORT') => `
  <html>
    <head>
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      <style>
        @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap');
        * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        body { font-family: 'Plus Jakarta Sans', 'Helvetica Neue', Helvetica, Arial, sans-serif; margin: 0; padding: 0 0 32px; color: #24232B; background: #F4F3F7; }
        .stage { background: #34343B; border-radius: 0 0 32px 32px; padding: 34px 30px 30px; margin-bottom: 24px; position: relative; overflow: hidden; }
        .glow { position: absolute; width: 200px; height: 200px; border-radius: 50%; background: rgba(232,74,174,0.35); top: -90px; right: -60px; filter: blur(10px); }
        .glow2 { position: absolute; width: 140px; height: 140px; border-radius: 50%; background: rgba(139,92,246,0.30); bottom: -80px; left: -30px; filter: blur(10px); }
        .banner { position: relative; color: #FFFFFF; }
        .brand { font-size: 10px; letter-spacing: 3px; text-transform: uppercase; opacity: 0.75; font-weight: 700; }
        .brand b { color: #E84AAE; }
        .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: 9px; font-weight: 800; letter-spacing: 1.2px; background: rgba(255,255,255,0.10); border: 1px solid rgba(255,255,255,0.18); color: #FFFFFF; margin-bottom: 10px; }
        .banner .title { font-size: 30px; font-weight: 800; margin: 8px 0 4px; letter-spacing: -0.8px; }
        .banner .subtitle { font-size: 12px; opacity: 0.78; font-weight: 500; }
        .content { padding: 0 24px; }
        .stats-grid { display: flex; gap: 12px; margin-bottom: 22px; }
        .stat-box { flex: 1; padding: 16px; border-radius: 20px; background: #FFFFFF; border: 1px solid #E6E5EC; box-shadow: 0 2px 8px rgba(36,35,43,0.04); }
        .stat-label { font-size: 9px; text-transform: uppercase; font-weight: 800; color: #777581; letter-spacing: 1px; margin-bottom: 6px; }
        .stat-value { font-size: 18px; font-weight: 800; }
        .income { color: #22C58B; }
        .expense { color: #EF5350; }
        .neutral { color: #24232B; }
        .brand-text { color: #E84AAE; }
        .section-title { font-size: 13px; font-weight: 800; color: #24232B; margin: 0 0 10px; letter-spacing: -0.2px; }
        table { width: 100%; border-collapse: separate; border-spacing: 0 6px; }
        th { text-align: left; padding: 8px 12px; font-size: 9px; text-transform: uppercase; letter-spacing: 0.8px; color: #777581; font-weight: 800; }
        td { padding: 11px 12px; background: #FFFFFF; border-top: 1px solid #F1F0F5; border-bottom: 1px solid #F1F0F5; font-size: 12px; color: #24232B; }
        td:first-child { border-left: 1px solid #F1F0F5; border-top-left-radius: 14px; border-bottom-left-radius: 14px; }
        td:last-child { border-right: 1px solid #F1F0F5; border-top-right-radius: 14px; border-bottom-right-radius: 14px; }
        .pill { display: inline-block; padding: 3px 9px; border-radius: 999px; font-size: 9px; font-weight: 800; letter-spacing: 0.4px; }
        .pill-green { background: #E4F8F0; color: #16A36E; }
        .pill-red { background: #FDECEC; color: #DC4A47; }
        .pill-amber { background: #FEF4DF; color: #B27A16; }
        .pill-indigo { background: #EFEAFE; color: #7C4DFF; }
        .pill-pink { background: #FCE9F4; color: #C92F91; }
        .amount { font-weight: 800; text-align: right; white-space: nowrap; }
        .empty { text-align: center; padding: 36px 0; color: #9A98A4; font-size: 13px; background: #FFFFFF; border-radius: 20px; border: 1px dashed #D8D7E0; }
        .footer { margin-top: 26px; text-align: center; font-size: 10px; color: #9A98A4; letter-spacing: 0.4px; }
        .footer b { color: #E84AAE; }
      </style>
    </head>
    <body>
      <div class="stage">
        <div class="glow"></div>
        <div class="glow2"></div>
        <div class="banner">
          <div class="brand"><b>✦</b> TRACKSY</div>
          <div class="badge">${esc(badge)}</div>
          <div class="title">${esc(title)}</div>
          <div class="subtitle">${esc(subtitle)}</div>
        </div>
      </div>
      <div class="content">
        ${body}
      </div>
      <div class="footer">Generated by <b>Tracksy</b> · ${esc(new Date().toLocaleString())}</div>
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
        <td style="color:#777581; white-space:nowrap;">${esc(shortDate(t.date))}</td>
        <td><span class="pill ${isInc ? 'pill-green' : 'pill-red'}">${isInc ? 'INCOME' : 'EXPENSE'}</span></td>
        <td style="font-weight:700;">${esc(cat)}</td>
        <td style="color:#5C5B66;">${esc(t.note || '—')}</td>
        <td class="amount ${isInc ? 'income' : 'expense'}">${isInc ? '+' : '-'}${esc(currency)}${esc(formatWithCommas(t.amount))}</td>
      </tr>`;
  }).join('');

  const table = transactions.length
    ? `<div class="section-title">Transactions</div>
       <table>
        <thead><tr><th>Date</th><th>Type</th><th>Category</th><th>Note</th><th style="text-align:right;">Amount</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>`
    : `<div class="empty">No transactions for this period</div>`;

  const body = `
    <div class="stats-grid">
      ${statBox('Total Income', `+${currency}${formatWithCommas(income)}`, 'income')}
      ${statBox('Total Expense', `-${currency}${formatWithCommas(expense)}`, 'expense')}
      ${statBox('Net Balance', `${balance >= 0 ? '+' : '-'}${currency}${formatWithCommas(Math.abs(balance))}`, 'brand-text', 'background:#FFF5FB;border-color:#F7C9E5;')}
    </div>
    ${table}`;

  const html = htmlShell(
    'Financial Statement',
    periodLabel ? `${periodLabel} · ${transactions.length} transactions` : `${transactions.length} transactions`,
    body,
    'MONEY REPORT'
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
        <td style="font-weight:800;">${esc(rem.name)}</td>
        <td><span class="pill ${typePill}">${esc(rem.type.toUpperCase())}</span></td>
        <td style="color:#5C5B66;">${esc(cycleText(rem))}</td>
        <td style="color:#777581;">${countdown ? esc(countdown) : '—'}</td>
        <td style="color:#5C5B66;">${rem.totalMonths ? esc(`${rem.paidMonths || 0}/${rem.totalMonths} mo`) : '—'}</td>
        <td><span class="pill ${pill}">${esc(status.toUpperCase())}</span></td>
        <td class="amount ${status === 'Paid' ? 'income' : 'expense'}">${esc(currency)}${esc(formatWithCommas(rem.amount))}</td>
      </tr>`;
  }).join('');

  const table = rows.length
    ? `<div class="section-title">Bills</div>
       <table>
        <thead><tr><th>Bill</th><th>Type</th><th>Cycle</th><th>Countdown</th><th>Tenor</th><th>Status</th><th style="text-align:right;">Amount</th></tr></thead>
        <tbody>${tableRows}</tbody>
      </table>`
    : `<div class="empty">No bills for this period</div>`;

  const body = `
    <div class="stats-grid">
      ${statBox('Total Bills', `${rows.length}`, 'neutral')}
      ${statBox('Amount Due', `${currency}${formatWithCommas(totalDue)}`, 'expense')}
      ${statBox('Amount Paid', `${currency}${formatWithCommas(totalPaid)}`, 'income')}
      ${statBox('Total Value', `${currency}${formatWithCommas(totalAll)}`, 'brand-text', 'background:#FFF5FB;border-color:#F7C9E5;')}
    </div>
    ${table}`;

  const html = htmlShell(
    'Bill Reminders Report',
    periodLabel ? `${periodLabel} · ${rows.length} bills` : `${rows.length} bills`,
    body,
    'BILL REPORT'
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
