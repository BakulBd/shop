'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Save } from 'lucide-react';
import { toast } from 'sonner';

import { updatePayoutDetails } from '@/lib/actions/payouts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';

/**
 * Where a vendor's money goes.
 *
 * Snapshotted onto each payout when it is requested, so correcting these
 * details later does not rewrite where past money was actually sent.
 */
const METHODS = [
  { id: 'bkash', label: 'bKash', fields: [{ key: 'number', label: 'bKash number' }] },
  { id: 'nagad', label: 'Nagad', fields: [{ key: 'number', label: 'Nagad number' }] },
  { id: 'rocket', label: 'Rocket', fields: [{ key: 'number', label: 'Rocket number' }] },
  {
    id: 'bank',
    label: 'Bank transfer',
    fields: [
      { key: 'account_name', label: 'Account name' },
      { key: 'account_number', label: 'Account number' },
      { key: 'bank_name', label: 'Bank' },
      { key: 'branch', label: 'Branch' },
    ],
  },
] as const;

export function PayoutDetailsForm({
  method: initialMethod,
  details: initialDetails,
}: {
  method: string | null;
  details: Record<string, string>;
}) {
  const router = useRouter();
  const [method, setMethod] = React.useState(initialMethod ?? '');
  const [details, setDetails] = React.useState<Record<string, string>>(initialDetails ?? {});
  const [pending, setPending] = React.useState(false);

  const chosen = METHODS.find((m) => m.id === method);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!chosen) return;

    setPending(true);
    const result = await updatePayoutDetails({ method, details });
    setPending(false);

    if (result.ok) {
      toast.success('Payout details saved');
      router.refresh();
    } else {
      toast.error(result.error);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Payout details</CardTitle>
        <CardDescription>
          Where we send your money. These are copied onto each payout when you request it, so
          changing them here never alters a payment already made.
        </CardDescription>
      </CardHeader>

      <CardContent>
        <form onSubmit={submit} className="space-y-4">
          <div>
            <Label htmlFor="payout-method">Method</Label>
            <Select value={method} onValueChange={setMethod}>
              <SelectTrigger id="payout-method" className="mt-1.5">
                <SelectValue placeholder="How would you like to be paid?" />
              </SelectTrigger>
              <SelectContent>
                {METHODS.map((option) => (
                  <SelectItem key={option.id} value={option.id}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {chosen?.fields.map((field) => (
            <div key={field.key}>
              <Label htmlFor={`payout-${field.key}`}>{field.label}</Label>
              <Input
                id={`payout-${field.key}`}
                value={details[field.key] ?? ''}
                onChange={(event) =>
                  setDetails((current) => ({ ...current, [field.key]: event.target.value }))
                }
                maxLength={120}
                required
                className="mt-1.5"
              />
            </div>
          ))}

          <Button type="submit" disabled={pending || !chosen}>
            {pending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
            Save details
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
