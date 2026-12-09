import * as XLSX from 'xlsx';

const SHEET_NAME_MAX = 31;

export type XlsxCell = string | number | boolean | null | undefined;

interface ExcelHeaderOptions {
  title: string;
  companyName?: string;
  period?: string;
}

function safeSheetName(name: string): string {
  const raw = String(name || 'Export')
    .replace(/[:\\/?*[\]]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, SHEET_NAME_MAX);
  return raw || 'Export';
}

/**
 * Save tabular data as an Excel workbook (.xlsx).
 * @param filename - with or without .xlsx
 * @param aoa - rows; first row is usually headers. Empty rows may be [].
 */
export function downloadAoAAsXlsx(filename: string, aoa: XlsxCell[][], sheetName = 'Export'): void {
  const data = aoa.length
    ? aoa.map((row) => (Array.isArray(row) && row.length ? row : ['']))
    : [['(no data)']];
  const ws = XLSX.utils.aoa_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, safeSheetName(sheetName));
  const out = /\.xlsx$/i.test(filename) ? filename : `${filename}.xlsx`;
  XLSX.writeFile(wb, out);
}

/**
 * Build standard header rows for an Excel report.
 * Returns an AoA prefix: [title], [company label], [generated date], [period?], [].
 */
export function buildExcelHeader({ title, companyName = '', period = '' }: ExcelHeaderOptions): string[][] {
  const rows = [
    [`e-Cunga Portal — ${title}`],
    companyName ? ['Company', companyName] : null,
    ['Generated', new Date().toLocaleString()],
    period ? ['Period', period] : null,
    [],
  ].filter((row): row is string[] => row !== null);
  return rows;
}
