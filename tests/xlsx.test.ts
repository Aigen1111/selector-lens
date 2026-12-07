import { describe, expect, it } from 'vitest';
import {
  buildTsv,
  buildXlsxBytes,
  columnIndexToLetter,
  sanitizeSheetName,
} from '../src/engine/xlsxExporter';
import type { ScrapeColumn } from '../src/shared/types';

function readZipEntries(bytes: Uint8Array): Map<string, string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();
  const files = new Map<string, string>();

  let offset = 0;
  while (offset + 30 <= bytes.length) {
    const sig = view.getUint32(offset, true);
    if (sig !== 0x04034b50) {
      break;
    }
    const nameLen = view.getUint16(offset + 26, true);
    const extraLen = view.getUint16(offset + 28, true);
    const compSize = view.getUint32(offset + 18, true);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLen + extraLen;
    const name = decoder.decode(bytes.subarray(nameStart, nameStart + nameLen));
    const content = decoder.decode(bytes.subarray(dataStart, dataStart + compSize));
    files.set(name, content);
    offset = dataStart + compSize;
  }

  return files;
}

describe('Native XLSX & TSV Exporter', () => {
  it('converts column indices to Excel letters and sanitizes sheet names', () => {
    // Arrange & Act & Assert
    expect(columnIndexToLetter(0)).toBe('A');
    expect(columnIndexToLetter(25)).toBe('Z');
    expect(columnIndexToLetter(26)).toBe('AA');
    expect(sanitizeSheetName('Trabajos: [2026] / *Prueba*')).toBe('Trabajos 2026 Prueba');
    expect(sanitizeSheetName('')).toBe('Datos');
  });

  it('builds a valid OpenXML .xlsx ZIP with headers, numeric cells, UTF-8 text, and XML escaping', () => {
    // Arrange
    const columns: ScrapeColumn[] = [
      { key: 'titulo', label: 'Título', type: 'text', defaultEnabled: true },
      { key: 'empresa', label: 'Empresa', type: 'text', defaultEnabled: true },
      { key: 'monto_min', label: 'Monto', type: 'number', defaultEnabled: true },
      { key: 'enlace', label: 'Enlace', type: 'url', defaultEnabled: true },
    ];
    const rows = [
      {
        titulo: 'Desarrollador Señor — Bogotá & Remoto <TS>',
        empresa: 'Acme "Pro"',
        monto_min: 3500,
        enlace: 'https://example.com/jobs/1?a=1&b=2',
      },
      {
        titulo: 'Analista de Datos',
        empresa: 'Beta',
        monto_min: null,
        enlace: '',
      },
    ];

    // Act
    const bytes = buildXlsxBytes({ sheetName: 'Trabajos', columns, rows });
    const entries = readZipEntries(bytes);

    // Assert ZIP signatures (Local Header + EOCD)
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    expect(view.getUint32(bytes.length - 22, true)).toBe(0x06054b50);

    // Assert mandatory OpenXML entries
    expect(Array.from(entries.keys())).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/workbook.xml',
      'xl/_rels/workbook.xml.rels',
      'xl/styles.xml',
      'xl/worksheets/sheet1.xml',
    ]);

    const sheetXml = entries.get('xl/worksheets/sheet1.xml')!;
    expect(sheetXml).toContain('state="frozen"');
    expect(sheetXml).toContain('<autoFilter ref="A1:D3"/>');
    expect(sheetXml).toContain('Desarrollador Señor — Bogotá &amp; Remoto &lt;TS&gt;');
    expect(sheetXml).toContain('Acme &quot;Pro&quot;');
    expect(sheetXml).toContain('<c r="C2" t="n" s="2"><v>3500</v></c>');
    expect(sheetXml).toContain('https://example.com/jobs/1?a=1&amp;b=2');
  });

  it('builds clean TSV output without breaking rows on embedded newlines or tabs', () => {
    // Arrange
    const columns: ScrapeColumn[] = [
      { key: 'titulo', label: 'Título', type: 'text', defaultEnabled: true },
      { key: 'monto', label: 'Monto', type: 'number', defaultEnabled: true },
    ];
    const rows = [{ titulo: 'Dev\tSenior\nRemoto', monto: 4000 }];

    // Act
    const tsv = buildTsv(columns, rows);

    // Assert
    expect(tsv).toBe('Título\tMonto\nDev Senior Remoto\t4000');
  });
});
