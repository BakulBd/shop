'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Minus, Plus, PackagePlus } from 'lucide-react';
import { toast } from 'sonner';

import { adjustInventory } from '@/lib/actions/vendor';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from '@/components/ui/dialog';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';

const REASONS = [
  { value: 'restock', label: 'Restock — new delivery arrived' },
  { value: 'manual_adjustment', label: 'Manual adjustment' },
  { value: 'damage', label: 'Damage or loss' },
  { value: 'correction', label: 'Correction — count was wrong' },
] as const;

export function InventoryAdjuster({
  productId,
  productName,
  variantId,
  variantName,
  currentStock,
  trigger,
}: {
  productId: string;
  productName: string;
  variantId?: string | null;
  variantName?: string | null;
  currentStock: number;
  trigger?: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [change, setChange] = React.useState('');
  const [reason, setReason] = React.useState<(typeof REASONS)[number]['value']>('restock');
  const [note, setNote] = React.useState('');
  const [pending, setPending] = React.useState(false);

  const delta = Number(change) || 0;
  const projected = Math.max(currentStock + delta, 0);

  async function submit() {
    if (pending || delta === 0) return;
    setPending(true);

    const result = await adjustInventory({
      product_id: productId,
      variant_id: variantId ?? null,
      change: delta,
      reason,
      note: note.trim() || null,
    });

    if (result.ok) {
      toast.success(`Stock is now ${result.data.stock}`);
      setOpen(false);
      setChange('');
      setNote('');
      router.refresh();
    } else {
      toast.error(result.error);
    }
    setPending(false);
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !pending && setOpen(v)}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button variant="outline" size="sm">
            <PackagePlus className="size-4" /> Adjust
          </Button>
        )}
      </DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle>Adjust stock</DialogTitle>
          <DialogDescription>
            {productName}
            {variantName ? ` · ${variantName}` : ''} — currently {currentStock} in stock. Every
            adjustment is written to an append-only ledger you can audit later.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div>
            <Label htmlFor="stock-change">Change</Label>
            <div className="mt-1.5 flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => setChange(String((Number(change) || 0) - 1))}
                disabled={pending}
                aria-label="Decrease by one"
              >
                <Minus className="size-4" />
              </Button>
              <Input
                id="stock-change"
                type="number"
                value={change}
                onChange={(e) => setChange(e.target.value)}
                placeholder="+10 or -3"
                className="no-spinner text-center text-lg font-semibold"
                disabled={pending}
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => setChange(String((Number(change) || 0) + 1))}
                disabled={pending}
                aria-label="Increase by one"
              >
                <Plus className="size-4" />
              </Button>
            </div>
            {delta !== 0 && (
              <p className="mt-2 text-sm text-muted-foreground">
                New level: <span className="font-medium text-foreground">{projected}</span>
                {currentStock + delta < 0 && ' (stock never goes below zero)'}
              </p>
            )}
          </div>

          <div>
            <Label htmlFor="stock-reason">Reason</Label>
            <Select value={reason} onValueChange={(v) => setReason(v as typeof reason)} disabled={pending}>
              <SelectTrigger id="stock-reason" className="mt-1.5">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {REASONS.map((r) => (
                  <SelectItem key={r.value} value={r.value}>
                    {r.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label htmlFor="stock-note">Note (optional)</Label>
            <Textarea
              id="stock-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              maxLength={200}
              className="mt-1.5"
              disabled={pending}
              placeholder="Invoice number, supplier, who counted…"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            Cancel
          </Button>
          <Button onClick={submit} loading={pending} loadingText="Saving…" disabled={delta === 0}>
            Apply adjustment
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
