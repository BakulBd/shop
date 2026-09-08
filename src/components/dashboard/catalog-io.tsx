'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, CheckCircle2, Download, FileUp, Loader2, Upload } from 'lucide-react';
import { toast } from 'sonner';

import {
  IMPORT_COLUMNS, exportProductsCsv, importProductsCsv, type ImportSummary,
} from '@/lib/actions/catalog-io';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

/**
 * Bulk catalogue tools.
 *
 * The file is read in the browser and its text sent to a server action, rather
 * than posted as multipart. A catalogue CSV is small, and this keeps the whole
 * path inside the same validation and RLS as every other write.
 */
const MAX_BYTES = 5 * 1024 * 1024;

/** Download without a round trip — the data is already here. */
function download(filename: string, contents: string) {
  const blob = new Blob([contents], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function CatalogImportExport({ shopSlug }: { shopSlug: string }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<'import' | 'export' | null>(null);
  const [summary, setSummary] = React.useState<ImportSummary | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);

  async function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Resetting lets the same file be chosen again after a fix.
    event.target.value = '';
    if (!file) return;

    if (file.size > MAX_BYTES) {
      toast.error('That file is larger than 5 MB', {
        description: 'Split it into smaller files and upload them one at a time.',
      });
      return;
    }

    setBusy('import');
    setSummary(null);

    try {
      const result = await importProductsCsv(await file.text());
      if (result.ok) {
        setSummary(result.data);
        if (result.data.created + result.data.updated > 0) {
          toast.success(result.message ?? 'Import finished');
          router.refresh();
        } else {
          toast.error('Nothing was imported', { description: 'Every row had a problem.' });
        }
      } else {
        toast.error(result.error);
      }
    } finally {
      setBusy(null);
    }
  }

  async function onExport() {
    setBusy('export');
    const result = await exportProductsCsv();
    setBusy(null);

    if (result.ok) {
      download(`${shopSlug}-products-${new Date().toISOString().slice(0, 10)}.csv`, result.data.csv);
      toast.success(`Exported ${result.data.count} product${result.data.count === 1 ? '' : 's'}`);
    } else {
      toast.error(result.error);
    }
  }

  function onTemplate() {
    // A header row plus one filled example: an empty template leaves people
    // guessing what a tags field or a status is supposed to look like.
    const example = [
      IMPORT_COLUMNS.join(','),
      'LUM-001,Aurora Headphones,"Closed-back studio headphones.",Studio sound,12500,15900,7200,42,5,active,electronics,headphones; studio,286,,yes,no',
    ].join('\n');
    download('bazario-product-template.csv', `﻿${example}\n`);
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileUp className="size-4" /> Bulk import and export
          </CardTitle>
          <CardDescription>
            Upload a spreadsheet to add or update many products at once. Rows are matched on SKU,
            so re-uploading a corrected file updates rather than duplicates — and nothing is ever
            deleted by an import.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <input
              ref={inputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={onFile}
              className="sr-only"
              id="catalog-csv"
            />
            <Button onClick={() => inputRef.current?.click()} disabled={busy !== null}>
              {busy === 'import' ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Upload className="size-4" />
              )}
              Upload CSV
            </Button>

            <Button variant="outline" onClick={() => void onExport()} disabled={busy !== null}>
              {busy === 'export' ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Download className="size-4" />
              )}
              Export my catalogue
            </Button>

            <Button variant="ghost" onClick={onTemplate} disabled={busy !== null}>
              Download template
            </Button>
          </div>

          <details className="rounded-lg border bg-muted/30 p-3 text-sm">
            <summary className="cursor-pointer font-medium">What the columns mean</summary>
            <dl className="mt-3 grid gap-2 sm:grid-cols-2">
              {[
                ['sku', 'Your own code. How a re-upload finds an existing product.'],
                ['name', 'Required unless the SKU already exists.'],
                ['price', 'Required. Numbers only — currency symbols are stripped.'],
                ['compare_at_price', 'The struck-through price. Must be above price, or blank.'],
                ['cost_price', 'Yours alone. Never shown to customers.'],
                ['stock_quantity', 'Whole number. Negative values are rejected.'],
                ['status', 'draft, active or archived. Defaults to draft.'],
                ['category_slug', 'Must match an existing category exactly.'],
                ['tags', 'Separated by a semicolon or a pipe.'],
                ['track_inventory / featured', 'yes or no.'],
              ].map(([column, meaning]) => (
                <div key={column}>
                  <dt className="font-mono text-xs font-medium">{column}</dt>
                  <dd className="text-xs text-muted-foreground">{meaning}</dd>
                </div>
              ))}
            </dl>
          </details>
        </CardContent>
      </Card>

      {summary && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              {summary.issues.length === 0 ? (
                <CheckCircle2 className="size-4 text-success" />
              ) : (
                <AlertTriangle className="size-4 text-warning" />
              )}
              Import report
            </CardTitle>
            <CardDescription>
              {summary.created} created · {summary.updated} updated · {summary.skipped} skipped
            </CardDescription>
          </CardHeader>

          {summary.issues.length > 0 && (
            <CardContent>
              {/* Line numbers, so a two-hundred-row file can be fixed rather
                  than re-made from scratch. */}
              <ul className="divide-y rounded-lg border text-sm">
                {summary.issues.map((issue) => (
                  <li key={`${issue.line}-${issue.sku}`} className="flex gap-3 px-3 py-2">
                    <span className="shrink-0 font-mono text-xs text-muted-foreground">
                      line {issue.line}
                    </span>
                    {issue.sku && (
                      <span className="shrink-0 font-mono text-xs">{issue.sku}</span>
                    )}
                    <span className="text-muted-foreground">{issue.message}</span>
                  </li>
                ))}
              </ul>
              {summary.skipped > summary.issues.length && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Showing the first {summary.issues.length} of {summary.skipped} problems.
                </p>
              )}
            </CardContent>
          )}
        </Card>
      )}
    </div>
  );
}
