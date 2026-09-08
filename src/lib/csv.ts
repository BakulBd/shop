/**
 * CSV, done properly.
 *
 * Written by hand rather than pulled from a package, because the only hard part
 * is the part every naive implementation gets wrong: a quoted field may contain
 * commas, newlines and doubled quotes, and a product description contains all
 * three. `split(',')` corrupts real catalogues silently, which is worse than
 * failing.
 *
 * Follows RFC 4180, plus two concessions to reality: CRLF and LF are both
 * accepted, and a UTF-8 byte-order mark is stripped, because that is what
 * Excel writes.
 */

export function parseCsv(input: string): string[][] {
  const text = input.replace(/^﻿/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let i = 0;

  const endField = () => {
    row.push(field);
    field = '';
  };
  const endRow = () => {
    endField();
    // A trailing newline should not produce a phantom empty row.
    if (row.length > 1 || row[0] !== '') rows.push(row);
    row = [];
  };

  while (i < text.length) {
    const char = text[i];

    if (quoted) {
      if (char === '"') {
        // A doubled quote inside a quoted field is a literal quote.
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        quoted = false;
        i += 1;
        continue;
      }
      field += char;
      i += 1;
      continue;
    }

    if (char === '"' && field === '') {
      quoted = true;
      i += 1;
      continue;
    }
    if (char === ',') {
      endField();
      i += 1;
      continue;
    }
    if (char === '\r') {
      i += 1;
      continue;
    }
    if (char === '\n') {
      endRow();
      i += 1;
      continue;
    }

    field += char;
    i += 1;
  }

  if (field !== '' || row.length > 0) endRow();
  return rows;
}

/** Parses into objects keyed by the header row, trimmed and lower-cased. */
export function parseCsvRows(input: string): Record<string, string>[] {
  const rows = parseCsv(input);
  if (rows.length < 2) return [];

  const headers = rows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, '_'));
  return rows.slice(1).map((row) =>
    Object.fromEntries(headers.map((header, index) => [header, (row[index] ?? '').trim()])),
  );
}

/**
 * Escapes one field.
 *
 * The leading-apostrophe guard is not cosmetic: a cell beginning `=`, `+`, `-`
 * or `@` is executed as a formula when the file is opened in Excel or Sheets.
 * A product name of `=HYPERLINK(...)` uploaded by one vendor and exported by an
 * administrator is a real attack, and prefixing breaks it without changing what
 * the value reads as.
 */
function escapeField(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const guarded = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;

  return /[",\n\r]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded;
}

export function toCsv(rows: Record<string, unknown>[], columns?: string[]): string {
  if (!rows.length) return columns?.length ? `${columns.join(',')}\n` : '';

  const headers = columns ?? Object.keys(rows[0]);
  const lines = [headers.join(',')];

  for (const row of rows) {
    lines.push(headers.map((header) => escapeField(row[header])).join(','));
  }

  // A BOM so Excel opens UTF-8 correctly rather than mangling every accent.
  return `﻿${lines.join('\n')}\n`;
}
