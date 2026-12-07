import type { ScrapeColumn } from '../shared/types';

export interface XlsxSheetInput {
  sheetName: string;
  columns: ScrapeColumn[];
  rows: Array<Record<string, string | number | null | undefined>>;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function escapeXml(value: string): string {
  // Eliminar caracteres de control ilegales en XML 1.0 (manteniendo tab, LF y CR)
  const sanitized = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
  return sanitized
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function sanitizeSheetName(name: string): string {
  const cleaned = name
    .replace(/[:\\/?*\[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 31);
  return cleaned || 'Datos';
}

export function columnIndexToLetter(index: number): string {
  let n = index + 1;
  let result = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

function buildWorksheetXml(input: XlsxSheetInput): string {
  const { columns, rows } = input;
  const colWidths = columns.map((col) => Math.max(12, col.label.length + 4));

  const rowXmlParts: string[] = [];

  // Fila 1: encabezados con estilo negrita + fondo oscuro (s="1")
  const headerCells = columns
    .map((col, cIdx) => {
      const ref = `${columnIndexToLetter(cIdx)}1`;
      return `<c r="${ref}" t="inlineStr" s="1"><is><t xml:space="preserve">${escapeXml(col.label)}</t></is></c>`;
    })
    .join('');
  rowXmlParts.push(`<row r="1" ht="22" customHeight="1">${headerCells}</row>`);

  // Filas de datos
  rows.forEach((row, rIdx) => {
    const excelRow = rIdx + 2;
    const cellsXml = columns
      .map((col, cIdx) => {
        const ref = `${columnIndexToLetter(cIdx)}${excelRow}`;
        const rawVal = row[col.key];
        if (rawVal === null || rawVal === undefined || rawVal === '') {
          return '';
        }

        if (col.type === 'number' && typeof rawVal === 'number' && Number.isFinite(rawVal)) {
          const strLen = String(rawVal).length + 3;
          colWidths[cIdx] = Math.min(55, Math.max(colWidths[cIdx], strLen));
          return `<c r="${ref}" t="n" s="2"><v>${rawVal}</v></c>`;
        }

        const text = String(rawVal);
        const displayLen = Math.min(55, text.length + 3);
        colWidths[cIdx] = Math.min(55, Math.max(colWidths[cIdx], displayLen));
        return `<c r="${ref}" t="inlineStr" s="0"><is><t xml:space="preserve">${escapeXml(text)}</t></is></c>`;
      })
      .filter(Boolean)
      .join('');

    rowXmlParts.push(`<row r="${excelRow}">${cellsXml}</row>`);
  });

  const colsXml = colWidths
    .map(
      (width, idx) =>
        `<col min="${idx + 1}" max="${idx + 1}" width="${width}" customWidth="1"/>`,
    )
    .join('');

  const lastCol = columnIndexToLetter(Math.max(0, columns.length - 1));
  const lastRow = Math.max(1, rows.length + 1);
  const autoFilterXml =
    columns.length > 0 ? `<autoFilter ref="A1:${lastCol}${lastRow}"/>` : '';

  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
    '<sheetViews><sheetView workbookViewId="0">',
    '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>',
    '</sheetView></sheetViews>',
    `<cols>${colsXml}</cols>`,
    `<sheetData>${rowXmlParts.join('')}</sheetData>`,
    autoFilterXml,
    '</worksheet>',
  ].join('');
}

function buildStylesXml(): string {
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
    '<fonts count="2">',
    '<font><sz val="11"/><color rgb="FF1E293B"/><name val="Calibri"/></font>',
    '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>',
    '</fonts>',
    '<fills count="3">',
    '<fill><patternFill patternType="none"/></fill>',
    '<fill><patternFill patternType="gray125"/></fill>',
    '<fill><patternFill patternType="solid"><fgColor rgb="FF0F172A"/><bgColor indexed="64"/></patternFill></fill>',
    '</fills>',
    '<borders count="2">',
    '<border><left/><right/><top/><bottom/><diagonal/></border>',
    '<border><left/><right/><top/><bottom style="thin"><color rgb="FFCBD5E1"/></bottom><diagonal/></border>',
    '</borders>',
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>',
    '<cellXfs count="3">',
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>',
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>',
    '<xf numFmtId="4" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="right" vertical="top"/></xf>',
    '</cellXfs>',
    '</styleSheet>',
  ].join('');
}

interface ZipFileEntry {
  path: string;
  content: Uint8Array;
}

function encodeDosDateTime(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, date.getFullYear());
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);
  const dosTime = (hours << 11) | (minutes << 5) | seconds;
  const dosDate = ((year - 1980) << 9) | (month << 5) | day;
  return { dosTime, dosDate };
}

/** Empaqueta entradas en un archivo ZIP estándar (método Store = 0, compatible con Excel/Calc/Sheets). */
function buildZip(entries: ZipFileEntry[]): Uint8Array {
  const encoder = new TextEncoder();
  const { dosTime, dosDate } = encodeDosDateTime(new Date());

  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.path);
    const data = entry.content;
    const checksum = crc32(data);

    // Local file header (30 bytes + name)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // signature
    lv.setUint16(4, 20, true); // version needed (2.0)
    lv.setUint16(6, 0x0800, true); // general purpose bit flag: UTF-8
    lv.setUint16(8, 0, true); // compression method: Store
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, data.length, true); // compressed size
    lv.setUint32(22, data.length, true); // uncompressed size
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true); // extra field len
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, data);

    // Central directory header (46 bytes + name)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // signature
    cv.setUint16(4, 20, true); // version made by
    cv.setUint16(6, 20, true); // version needed
    cv.setUint16(8, 0x0800, true); // UTF-8
    cv.setUint16(10, 0, true); // Store
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true); // extra len
    cv.setUint16(32, 0, true); // comment len
    cv.setUint16(34, 0, true); // disk number
    cv.setUint16(36, 0, true); // internal attrs
    cv.setUint32(38, 0, true); // external attrs
    cv.setUint32(42, offset, true); // relative offset of local header
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + data.length;
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);

  // End of Central Directory record (22 bytes)
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLength = offset + centralSize + eocd.length;
  const output = new Uint8Array(totalLength);
  let cursor = 0;

  for (const part of localParts) {
    output.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    output.set(part, cursor);
    cursor += part.length;
  }
  output.set(eocd, cursor);

  return output;
}

/**
 * Genera los bytes de un archivo Excel `.xlsx` real (OpenXML) sin dependencias externas.
 * Incluye encabezados con estilo, fila superior congelada, autofiltro, anchos automáticos
 * y celdas numéricas reales para columnas de montos.
 */
export function buildXlsxBytes(input: XlsxSheetInput): Uint8Array {
  const encoder = new TextEncoder();
  const safeSheetName = sanitizeSheetName(input.sheetName);

  const contentTypesXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
    '<Default Extension="xml" ContentType="application/xml"/>',
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
    '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>',
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
    '</Types>',
  ].join('');

  const rootRelsXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>',
    '</Relationships>',
  ].join('');

  const workbookXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">',
    `<sheets><sheet name="${escapeXml(safeSheetName)}" sheetId="1" r:id="rId1"/></sheets>`,
    '</workbook>',
  ].join('');

  const workbookRelsXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>',
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>',
    '</Relationships>',
  ].join('');

  const stylesXml = buildStylesXml();
  const sheetXml = buildWorksheetXml(input);

  return buildZip([
    { path: '[Content_Types].xml', content: encoder.encode(contentTypesXml) },
    { path: '_rels/.rels', content: encoder.encode(rootRelsXml) },
    { path: 'xl/workbook.xml', content: encoder.encode(workbookXml) },
    { path: 'xl/_rels/workbook.xml.rels', content: encoder.encode(workbookRelsXml) },
    { path: 'xl/styles.xml', content: encoder.encode(stylesXml) },
    { path: 'xl/worksheets/sheet1.xml', content: encoder.encode(sheetXml) },
  ]);
}

/** Genera TSV (separado por tabuladores) listo para pegar directamente en Excel o Google Sheets. */
export function buildTsv(
  columns: ScrapeColumn[],
  rows: Array<Record<string, string | number | null | undefined>>,
): string {
  const cleanCell = (val: string | number | null | undefined): string => {
    if (val === null || val === undefined) {
      return '';
    }
    return String(val).replace(/[\t\r\n]+/g, ' ').trim();
  };

  const lines: string[] = [columns.map((c) => cleanCell(c.label)).join('\t')];
  for (const row of rows) {
    lines.push(columns.map((c) => cleanCell(row[c.key])).join('\t'));
  }
  return lines.join('\n');
}
