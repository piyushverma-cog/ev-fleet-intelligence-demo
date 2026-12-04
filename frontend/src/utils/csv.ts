import { runtimeConfig } from '@/config/runtimeConfig';

const esc = (v: unknown) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** CSV download. Every export is watermarked as DEMO DATA (brief §12). */
export function downloadCsv(filename: string, header: string[], rows: unknown[][], meta: string[] = []) {
  const lines: string[] = [];
  if (runtimeConfig.dataMode === 'demo') lines.push(esc('DEMO DATA – simulated CAN feed – not live vehicle data'));
  meta.forEach((m) => lines.push(esc(m)));
  lines.push(`Generated ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST by Cognecto EV Fleet Intelligence (prototype)`);
  lines.push('');
  lines.push(header.map(esc).join(','));
  rows.forEach((r) => lines.push(r.map(esc).join(',')));
  const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
