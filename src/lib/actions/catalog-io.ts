'use server';

import { revalidatePath } from 'next/cache';

import { createClient } from '@/lib/supabase/server';
import { actionFail, actionOk, guarded, toUserMessage, type ActionResult } from '@/lib/errors';
import { parseCsvRows, toCsv } from '@/lib/csv';
import { PRODUCT_ADMIN_COLUMNS } from '@/lib/queries/columns';
import { slugify } from '@/lib/utils';

/**
 * Bulk catalogue import and export.
 *
 * A vendor with three hundred products cannot enter them one form at a time,
 * and a vendor who cannot get their catalogue *out* is locked in — so both
 * directions exist.
 *
 * The import is deliberately conservative:
 *
 *   - It never deletes. A row that is not in the file is left alone, because a
 *     truncated upload must not empty a shop.
 *   - It matches on SKU. That is the only identifier a vendor's own system is
 *     likely to share with ours, and it is unique within a shop.
 *   - It validates every row before writing any, and reports each failure with
 *     its line number. A file of two hundred products where row 87 has a bad
 *     price should tell you that, not half-import and stop.
 *   - It is capped, because an unbounded upload is a denial-of-service with a
 *     spreadsheet.
 */

const MAX_ROWS = 2000;

export const IMPORT_COLUMNS = [
  'sku', 'name', 'description', 'short_description', 'price', 'compare_at_price',
  'cost_price', 'stock_quantity', 'low_stock_threshold', 'status', 'category_slug',
  'tags', 'weight_grams', 'barcode', 'track_inventory', 'featured',
] as const;

export interface ImportIssue {
  line: number;
  sku: string;
  message: string;
}

export interface ImportSummary {
  created: number;
  updated: number;
  skipped: number;
  issues: ImportIssue[];
}

function bool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'y'].includes(value.toLowerCase());
}

function num(value: string | undefined): number | null {
  if (value === undefined || value.trim() === '') return null;
  const parsed = Number(value.replace(/[^\d.-]/g, ''));
  return Number.isFinite(parsed) ? parsed : null;
}

export async function importProductsCsv(csv: string): Promise<ActionResult<ImportSummary>> {
  return guarded('catalog.import', async () => {
    const supabase = await createClient();
    const { data: shopId } = await supabase.rpc('my_shop_id');
    if (!shopId) return actionFail('You do not have a shop yet.');

    let rows: Record<string, string>[];
    try {
      rows = parseCsvRows(csv);
    } catch {
      return actionFail('That file could not be read as CSV.');
    }

    if (!rows.length) return actionFail('The file has no rows below the header.');
    if (rows.length > MAX_ROWS) {
      return actionFail(`That file has ${rows.length} rows. Please split it into files of ${MAX_ROWS} or fewer.`);
    }
    if (!('name' in rows[0]) && !('sku' in rows[0])) {
      return actionFail('The file needs at least a "name" or "sku" column. Download the template to see the format.');
    }

    // Category slugs are resolved once rather than per row.
    const { data: categories } = await supabase.from('categories').select('id, slug');
    const categoryBySlug = new Map(
      ((categories ?? []) as { id: string; slug: string }[]).map((c) => [c.slug, c.id]),
    );

    const issues: ImportIssue[] = [];
    const valid: { sku: string | null; record: Record<string, unknown> }[] = [];

    rows.forEach((row, index) => {
      // +2: one for the header, one because humans count from 1.
      const line = index + 2;
      const sku = (row.sku ?? '').trim();
      const name = (row.name ?? '').trim();

      if (!name && !sku) {
        issues.push({ line, sku, message: 'Needs a name or a SKU.' });
        return;
      }
      if (name && name.length > 200) {
        issues.push({ line, sku, message: 'The name is longer than 200 characters.' });
        return;
      }

      const price = num(row.price);
      if (price === null || price < 0) {
        issues.push({ line, sku, message: 'Price is missing or not a number.' });
        return;
      }

      const compareAt = num(row.compare_at_price);
      if (compareAt !== null && compareAt > 0 && compareAt <= price) {
        issues.push({
          line, sku,
          message: 'The compare-at price must be above the selling price, or left blank.',
        });
        return;
      }

      const categorySlug = (row.category_slug ?? '').trim();
      if (categorySlug && !categoryBySlug.has(categorySlug)) {
        issues.push({ line, sku, message: `No category with the slug "${categorySlug}".` });
        return;
      }

      const stock = num(row.stock_quantity);
      if (stock !== null && stock < 0) {
        issues.push({ line, sku, message: 'Stock cannot be negative.' });
        return;
      }

      const status = (row.status ?? 'draft').trim().toLowerCase();
      if (!['draft', 'active', 'archived'].includes(status)) {
        issues.push({ line, sku, message: `Status must be draft, active or archived — got "${status}".` });
        return;
      }

      valid.push({
        sku: sku || null,
        record: {
          shop_id: shopId,
          name: name || sku,
          slug: slugify(name || sku),
          sku: sku || null,
          barcode: (row.barcode ?? '').trim() || null,
          description: (row.description ?? '').slice(0, 8000) || null,
          short_description: (row.short_description ?? '').slice(0, 200) || null,
          price,
          compare_at_price: compareAt && compareAt > 0 ? compareAt : null,
          cost_price: num(row.cost_price),
          stock_quantity: Math.trunc(stock ?? 0),
          low_stock_threshold: Math.trunc(num(row.low_stock_threshold) ?? 5),
          weight_grams: num(row.weight_grams) === null ? null : Math.trunc(num(row.weight_grams)!),
          category_id: categorySlug ? categoryBySlug.get(categorySlug) : null,
          status,
          featured: bool(row.featured, false),
          track_inventory: bool(row.track_inventory, true),
          tags: (row.tags ?? '')
            .split(/[;|]/)
            .map((tag) => tag.trim())
            .filter(Boolean)
            .slice(0, 12),
        },
      });
    });

    // Nothing is written if the whole file is unusable — a partial import the
    // vendor has to reconcile by hand is worse than a clear report. This still
    // returns a *successful* result: the import ran and produced findings, and
    // the vendor needs to see them line by line rather than get one red toast.
    if (!valid.length) {
      return actionOk(
        { created: 0, updated: 0, skipped: issues.length, issues: issues.slice(0, 50) },
        `No rows could be imported. ${issues.length} problem${issues.length === 1 ? '' : 's'} to fix.`,
      );
    }

    const skus = valid.map((v) => v.sku).filter((s): s is string => Boolean(s));
    const { data: existing } = skus.length
      ? await supabase
          .from('products')
          .select('id, sku')
          .eq('shop_id', shopId as string)
          .in('sku', skus)
      : { data: [] };

    const idBySku = new Map(
      ((existing ?? []) as { id: string; sku: string | null }[])
        .filter((p) => p.sku)
        .map((p) => [p.sku as string, p.id]),
    );

    let created = 0;
    let updated = 0;

    for (const [index, entry] of valid.entries()) {
      const line = index + 2;
      const existingId = entry.sku ? idBySku.get(entry.sku) : undefined;

      const { error } = existingId
        ? await supabase.from('products').update(entry.record).eq('id', existingId)
        : await supabase.from('products').insert(entry.record);

      if (error) {
        issues.push({ line, sku: entry.sku ?? '', message: toUserMessage(error) });
        continue;
      }
      if (existingId) updated += 1;
      else created += 1;
    }

    revalidatePath('/vendor/products');
    revalidatePath('/', 'layout');

    return actionOk(
      { created, updated, skipped: issues.length, issues: issues.slice(0, 50) },
      `${created} created, ${updated} updated${issues.length ? `, ${issues.length} skipped` : ''}.`,
    );
  });
}

/** The vendor's whole catalogue, in the same shape the import accepts. */
export async function exportProductsCsv(): Promise<ActionResult<{ csv: string; count: number }>> {
  return guarded('catalog.export', async () => {
    const supabase = await createClient();
    const { data: shopId } = await supabase.rpc('my_shop_id');
    if (!shopId) return actionFail('You do not have a shop yet.');

    // `vendor_products` rather than `products`: it carries cost_price, which
    // the base table revokes, and its ownership predicate means an export can
    // only ever contain the caller's own rows.
    const { data, error } = await supabase
      .from('vendor_products')
      .select(`${PRODUCT_ADMIN_COLUMNS}, cost_price, category:categories(slug)`)
      .eq('shop_id', shopId as string)
      .order('created_at', { ascending: false })
      .limit(MAX_ROWS);

    if (error) return actionFail(toUserMessage(error));

    const rows = (data ?? []) as unknown as (Record<string, unknown> & {
      category: { slug: string } | null;
      tags: string[] | null;
    })[];

    const csv = toCsv(
      rows.map((product) => ({
        sku: product.sku ?? '',
        name: product.name,
        description: product.description ?? '',
        short_description: product.short_description ?? '',
        price: product.price,
        compare_at_price: product.compare_at_price ?? '',
        cost_price: product.cost_price ?? '',
        stock_quantity: product.stock_quantity,
        low_stock_threshold: product.low_stock_threshold,
        status: product.status,
        category_slug: product.category?.slug ?? '',
        tags: (product.tags ?? []).join('; '),
        weight_grams: product.weight_grams ?? '',
        barcode: product.barcode ?? '',
        track_inventory: product.track_inventory ? 'yes' : 'no',
        featured: product.featured ? 'yes' : 'no',
      })),
      [...IMPORT_COLUMNS],
    );

    return actionOk({ csv, count: rows.length });
  });
}
