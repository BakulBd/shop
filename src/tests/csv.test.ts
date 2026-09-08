import { describe, expect, it } from 'vitest';

import { parseCsv, parseCsvRows, toCsv } from '@/lib/csv';

/**
 * The only hard part of CSV is the part naive implementations get wrong, so
 * that is what is tested: quoted fields containing the delimiter, embedded
 * newlines, doubled quotes, and the spreadsheet formula-injection hole.
 */
describe('parsing', () => {
  it('reads a plain file', () => {
    expect(parseCsv('a,b\n1,2\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('keeps commas inside quoted fields', () => {
    expect(parseCsv('name,price\n"Chair, oak",900\n')).toEqual([
      ['name', 'price'],
      ['Chair, oak', '900'],
    ]);
  });

  it('keeps newlines inside quoted fields', () => {
    const rows = parseCsv('name,description\n"Lamp","Warm light.\nDimmable."\n');
    expect(rows[1][1]).toBe('Warm light.\nDimmable.');
    expect(rows).toHaveLength(2);
  });

  it('unescapes doubled quotes', () => {
    expect(parseCsv('name\n"A ""good"" chair"\n')[1][0]).toBe('A "good" chair');
  });

  it('accepts CRLF and a UTF-8 byte-order mark', () => {
    expect(parseCsv('﻿a,b\r\n1,2\r\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('does not invent a row from a trailing newline', () => {
    expect(parseCsv('a\n1\n')).toHaveLength(2);
    expect(parseCsv('a\n1')).toHaveLength(2);
  });

  it('keeps empty fields rather than collapsing them', () => {
    expect(parseCsv('a,b,c\n1,,3\n')[1]).toEqual(['1', '', '3']);
  });

  it('normalises headers into keys', () => {
    const rows = parseCsvRows('Product Name,Compare At Price\nLamp,1200\n');
    expect(rows[0]).toEqual({ product_name: 'Lamp', compare_at_price: '1200' });
  });

  it('returns nothing for a header-only file', () => {
    expect(parseCsvRows('a,b\n')).toEqual([]);
  });
});

describe('writing', () => {
  it('quotes only what needs quoting', () => {
    const csv = toCsv([{ a: 'plain', b: 'has,comma', c: 'has"quote' }]);
    expect(csv).toContain('plain,"has,comma","has""quote"');
  });

  it('round-trips a value containing every awkward character', () => {
    const nasty = 'Line one\nLine "two", with a comma';
    const parsed = parseCsvRows(toCsv([{ note: nasty }]));
    expect(parsed[0].note).toBe(nasty);
  });

  it('defuses spreadsheet formula injection', () => {
    // A vendor could name a product `=HYPERLINK(...)`; an administrator opening
    // the export in Excel would then execute it.
    for (const dangerous of ['=1+1', '+1', '-1', '@SUM(A1)']) {
      const csv = toCsv([{ name: dangerous }]);
      expect(csv, dangerous).toContain(`'${dangerous}`);
    }
  });

  it('writes a byte-order mark so Excel reads UTF-8 correctly', () => {
    expect(toCsv([{ a: 'café' }]).startsWith('﻿')).toBe(true);
  });

  it('writes just the header when there are no rows', () => {
    expect(toCsv([], ['a', 'b'])).toBe('a,b\n');
  });
});
