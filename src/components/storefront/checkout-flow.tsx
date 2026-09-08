'use client';

import * as React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle, ArrowLeft, ArrowRight, BadgePercent, Check, CreditCard, Loader2,
  Lock, MapPin, Plus, Store, Truck, Wallet,
} from 'lucide-react';
import { toast } from 'sonner';

import { cn, formatDate } from '@/lib/utils';
import { formatMoney, type CurrencyConfig } from '@/lib/config/currency';
import { placeOrder } from '@/lib/actions/checkout';
import { beginPayment } from '@/lib/actions/payments';
import { previewCoupon } from '@/lib/actions/cart';
import { saveAddress } from '@/lib/actions/account';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { FormError, FormField } from '@/components/ui/form-field';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger,
} from '@/components/ui/dialog';
import type { CartSummary } from '@/lib/queries/cart';
import type { Address } from '@/types/database';
import type { PaymentMethodOption } from '@/lib/payments/registry';

type Step = 'address' | 'review' | 'payment';

const STEPS: { id: Step; label: string }[] = [
  { id: 'address', label: 'Delivery' },
  { id: 'review', label: 'Review' },
  { id: 'payment', label: 'Payment' },
];

interface CheckoutFlowProps {
  cart: CartSummary;
  addresses: Address[];
  currency: CurrencyConfig;
  paymentMethods: PaymentMethodOption[];
  estimatedDays: number;
}

export function CheckoutFlow({
  cart,
  addresses,
  currency,
  paymentMethods,
  estimatedDays,
}: CheckoutFlowProps) {
  const router = useRouter();
  const [step, setStep] = React.useState<Step>(addresses.length ? 'address' : 'address');
  const [addressId, setAddressId] = React.useState<string | null>(
    addresses.find((a) => a.is_default)?.id ?? addresses[0]?.id ?? null,
  );
  const [paymentMethod, setPaymentMethod] = React.useState(
    paymentMethods.find((m) => m.available)?.id ?? 'cod',
  );
  const [notes, setNotes] = React.useState('');
  const [couponCode, setCouponCode] = React.useState('');
  const [appliedCoupon, setAppliedCoupon] = React.useState<{ code: string; discount: number } | null>(null);
  const [couponPending, setCouponPending] = React.useState(false);
  const [couponError, setCouponError] = React.useState<string | null>(null);
  const [placing, setPlacing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const discount = appliedCoupon?.discount ?? 0;
  const total = Math.max(cart.subtotal - discount + cart.deliveryFee, 0);
  const selectedAddress = addresses.find((a) => a.id === addressId) ?? null;

  async function applyCoupon(event: React.FormEvent) {
    event.preventDefault();
    if (couponPending || !couponCode.trim()) return;

    setCouponPending(true);
    setCouponError(null);

    const result = await previewCoupon(
      couponCode.trim(),
      cart.subtotal,
      cart.groups.map((g) => g.shop.id),
    );

    if (!result.ok) {
      setCouponError(result.error);
    } else if (!result.data.valid) {
      setCouponError(result.data.reason);
      setAppliedCoupon(null);
    } else {
      setAppliedCoupon({ code: result.data.code, discount: Number(result.data.discount) });
      toast.success(`Coupon ${result.data.code} applied`);
    }
    setCouponPending(false);
  }

  async function submit() {
    if (placing) return;
    if (!addressId) {
      setError('Choose a delivery address first.');
      setStep('address');
      return;
    }

    setPlacing(true);
    setError(null);

    const result = await placeOrder({
      address_id: addressId,
      payment_method: paymentMethod,
      coupon_code: appliedCoupon?.code ?? null,
      notes: notes || null,
    });

    if (result.ok) {
      // Cash on delivery is finished the moment the order exists. Anything
      // else has to visit the gateway before it means anything, so the order
      // is created first — holding its stock — and paid for second.
      const chosen = paymentMethods.find((m) => m.id === paymentMethod);
      if (chosen?.redirects) {
        const payment = await beginPayment(result.data.order_id, paymentMethod);
        if (payment.ok) {
          window.location.href = payment.data.checkoutUrl;
          return;
        }
        // The order exists and is holding stock; the return page explains what
        // happened and offers a retry. The expiry job cleans up if they leave.
        toast.error(payment.error, { description: 'Your order is saved — you can try again.' });
        router.push(`/checkout/payment/${result.data.order_id}`);
        return;
      }

      router.push(`/checkout/success?order=${result.data.order_id}`);
      return;
    }

    setError(result.error);
    setPlacing(false);
    // Stock and availability problems live back on the cart page.
    if (/stock|available|cart is empty|shop selling/i.test(result.error)) {
      toast.error(result.error, {
        action: { label: 'Review cart', onClick: () => router.push('/cart') },
      });
    }
  }

  const stepIndex = STEPS.findIndex((s) => s.id === step);

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
      <div className="min-w-0">
        {/* Progress */}
        <ol className="mb-6 flex items-center gap-2" aria-label="Checkout progress">
          {STEPS.map((s, i) => (
            <li key={s.id} className="flex flex-1 items-center gap-2">
              <button
                type="button"
                onClick={() => i < stepIndex && setStep(s.id)}
                disabled={i > stepIndex}
                className={cn(
                  'flex items-center gap-2 text-sm font-medium transition-colors',
                  i === stepIndex ? 'text-primary' : i < stepIndex ? 'text-foreground' : 'text-muted-foreground',
                  i < stepIndex && 'hover:underline',
                )}
              >
                <span
                  className={cn(
                    'flex size-6 items-center justify-center rounded-full border text-xs',
                    i < stepIndex && 'border-primary bg-primary text-primary-foreground',
                    i === stepIndex && 'border-primary text-primary',
                  )}
                >
                  {i < stepIndex ? <Check className="size-3" /> : i + 1}
                </span>
                <span className="hidden sm:inline">{s.label}</span>
              </button>
              {i < STEPS.length - 1 && <span className="h-px flex-1 bg-border" aria-hidden="true" />}
            </li>
          ))}
        </ol>

        <FormError message={error} />

        {step === 'address' && (
          <section className="space-y-4" aria-labelledby="step-address">
            <h2 id="step-address" className="font-display text-lg font-semibold">
              Where should we deliver?
            </h2>

            {addresses.length === 0 ? (
              <div className="rounded-xl border border-dashed p-6 text-center">
                <MapPin className="mx-auto size-6 text-muted-foreground" aria-hidden="true" />
                <p className="mt-2 text-sm font-medium">No delivery address yet</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Add one to continue — it will be saved for next time.
                </p>
                <div className="mt-4 flex justify-center">
                  <AddressDialog onSaved={(id) => setAddressId(id)} />
                </div>
              </div>
            ) : (
              <>
                <RadioGroup value={addressId ?? ''} onValueChange={setAddressId} className="gap-3">
                  {addresses.map((address) => (
                    <label
                      key={address.id}
                      htmlFor={`address-${address.id}`}
                      className={cn(
                        'flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors',
                        addressId === address.id ? 'border-primary bg-primary-soft/40' : 'hover:bg-muted/50',
                      )}
                    >
                      <RadioGroupItem value={address.id} id={`address-${address.id}`} className="mt-1" />
                      <div className="min-w-0 flex-1 text-sm">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">{address.full_name}</span>
                          {address.label && <Badge variant="muted">{address.label}</Badge>}
                          {address.is_default && <Badge variant="primarySoft">Default</Badge>}
                        </div>
                        <p className="mt-1 text-muted-foreground">
                          {[address.address_line, address.address_line_2, address.area, address.city, address.postal_code, address.country]
                            .filter(Boolean)
                            .join(', ')}
                        </p>
                        <p className="mt-0.5 text-muted-foreground">{address.phone}</p>
                      </div>
                    </label>
                  ))}
                </RadioGroup>

                <AddressDialog onSaved={(id) => setAddressId(id)} />
              </>
            )}

            <div>
              <Label htmlFor="notes">Delivery notes (optional)</Label>
              <Textarea
                id="notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                maxLength={500}
                placeholder="Gate code, landmark, preferred time…"
                className="mt-1.5"
              />
            </div>

            <Button size="lg" onClick={() => setStep('review')} disabled={!addressId} className="w-full sm:w-auto">
              Continue to review
              <ArrowRight className="size-4" />
            </Button>
          </section>
        )}

        {step === 'review' && (
          <section className="space-y-5" aria-labelledby="step-review">
            <h2 id="step-review" className="font-display text-lg font-semibold">
              Check your order
            </h2>

            {selectedAddress && (
              <div className="rounded-xl border p-4 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium">{selectedAddress.full_name}</p>
                    <p className="mt-0.5 text-muted-foreground">
                      {[selectedAddress.address_line, selectedAddress.area, selectedAddress.city].filter(Boolean).join(', ')}
                    </p>
                    <p className="text-muted-foreground">{selectedAddress.phone}</p>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => setStep('address')}>
                    Change
                  </Button>
                </div>
              </div>
            )}

            {cart.groups.map((group) => (
              <div key={group.shop.id} className="rounded-xl border">
                <header className="flex items-center justify-between gap-3 border-b px-4 py-2.5">
                  <span className="flex items-center gap-2 text-sm font-medium">
                    <Store className="size-4 text-muted-foreground" aria-hidden="true" />
                    {group.shop.name}
                  </span>
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Truck className="size-3.5" />
                    ~{estimatedDays} days
                  </span>
                </header>
                <ul className="divide-y">
                  {group.lines.map((line) => (
                    <li key={line.id} className="flex items-center gap-3 px-4 py-3">
                      <div className="relative size-12 shrink-0 overflow-hidden rounded-md border bg-muted">
                        {line.product.image_url && (
                          <Image src={line.product.image_url} alt="" fill sizes="48px" className="object-cover" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1 text-sm">
                        <p className="truncate font-medium">{line.product.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {line.variant ? `${line.variant.name} · ` : ''}Qty {line.quantity}
                        </p>
                      </div>
                      <p className="shrink-0 text-sm tabular-nums">{formatMoney(line.line_total, currency)}</p>
                    </li>
                  ))}
                </ul>
              </div>
            ))}

            <div className="flex flex-col gap-2 sm:flex-row">
              <Button variant="outline" size="lg" onClick={() => setStep('address')}>
                <ArrowLeft className="size-4" /> Back
              </Button>
              <Button size="lg" onClick={() => setStep('payment')} className="flex-1">
                Continue to payment
                <ArrowRight className="size-4" />
              </Button>
            </div>
          </section>
        )}

        {step === 'payment' && (
          <section className="space-y-5" aria-labelledby="step-payment">
            <h2 id="step-payment" className="font-display text-lg font-semibold">
              How would you like to pay?
            </h2>

            <RadioGroup value={paymentMethod} onValueChange={setPaymentMethod} className="gap-3">
              {paymentMethods.map((method) => (
                <label
                  key={method.id}
                  htmlFor={`pay-${method.id}`}
                  className={cn(
                    'flex items-start gap-3 rounded-xl border p-4 transition-colors',
                    method.available ? 'cursor-pointer' : 'cursor-not-allowed opacity-60',
                    paymentMethod === method.id && method.available && 'border-primary bg-primary-soft/40',
                  )}
                >
                  <RadioGroupItem
                    value={method.id}
                    id={`pay-${method.id}`}
                    disabled={!method.available}
                    className="mt-1"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {method.id === 'cod' ? (
                        <Wallet className="size-4 text-muted-foreground" aria-hidden="true" />
                      ) : (
                        <CreditCard className="size-4 text-muted-foreground" aria-hidden="true" />
                      )}
                      <span className="text-sm font-medium">{method.label}</span>
                      {!method.available && <Badge variant="muted">Coming soon</Badge>}
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">{method.description}</p>
                  </div>
                </label>
              ))}
            </RadioGroup>

            <div className="flex flex-col gap-2 sm:flex-row">
              <Button variant="outline" size="lg" onClick={() => setStep('review')} disabled={placing}>
                <ArrowLeft className="size-4" /> Back
              </Button>
              <Button size="lg" onClick={submit} loading={placing} loadingText="Placing your order…" className="flex-1">
                <Lock className="size-4" />
                Place order · {formatMoney(total, currency)}
              </Button>
            </div>

            <p className="text-center text-xs text-muted-foreground">
              By placing this order you agree to our{' '}
              <Link href="/legal/terms" className="underline">terms</Link>. Every price is
              re-checked against the catalogue before the order is created.
            </p>
          </section>
        )}
      </div>

      {/* Summary */}
      <aside className="lg:sticky lg:top-32 lg:self-start">
        <div className="rounded-xl border bg-card p-5">
          <h2 className="font-display text-base font-semibold">Summary</h2>

          <form onSubmit={applyCoupon} className="mt-4">
            <Label htmlFor="coupon" className="text-xs">
              Coupon code
            </Label>
            <div className="mt-1.5 flex gap-2">
              <Input
                id="coupon"
                value={couponCode}
                onChange={(e) => {
                  setCouponCode(e.target.value.toUpperCase());
                  setCouponError(null);
                }}
                placeholder="WELCOME10"
                className="h-9 font-mono uppercase"
                maxLength={32}
                aria-invalid={couponError ? true : undefined}
              />
              <Button type="submit" variant="outline" size="sm" disabled={couponPending || !couponCode.trim()}>
                {couponPending ? <Loader2 className="size-4 animate-spin" /> : 'Apply'}
              </Button>
            </div>
            {couponError && (
              <p role="alert" className="mt-1.5 flex items-start gap-1.5 text-xs text-destructive">
                <AlertTriangle className="mt-px size-3 shrink-0" aria-hidden="true" />
                {couponError}
              </p>
            )}
            {appliedCoupon && (
              <p className="mt-1.5 flex items-center gap-1.5 text-xs text-success">
                <BadgePercent className="size-3.5" />
                {appliedCoupon.code} applied — saving {formatMoney(appliedCoupon.discount, currency)}
              </p>
            )}
          </form>

          <Separator className="my-4" />

          <dl className="space-y-2.5 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">
                Subtotal ({cart.itemCount} item{cart.itemCount === 1 ? '' : 's'})
              </dt>
              <dd className="tabular-nums">{formatMoney(cart.subtotal, currency)}</dd>
            </div>
            {discount > 0 && (
              <div className="flex justify-between text-success">
                <dt>Discount</dt>
                <dd className="tabular-nums">−{formatMoney(discount, currency)}</dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Delivery</dt>
              <dd className="tabular-nums">
                {cart.deliveryFee === 0 ? <span className="text-success">Free</span> : formatMoney(cart.deliveryFee, currency)}
              </dd>
            </div>
          </dl>

          <Separator className="my-4" />

          <div className="flex items-baseline justify-between">
            <span className="font-medium">Total</span>
            <span className="font-display text-xl font-bold tabular-nums">
              {formatMoney(total, currency)}
            </span>
          </div>

          <p className="mt-4 text-xs text-muted-foreground">
            Estimated delivery by{' '}
            <span className="font-medium text-foreground">
              {formatDate(new Date(Date.now() + estimatedDays * 86400000))}
            </span>
            .
          </p>
        </div>
      </aside>
    </div>
  );
}

/** Inline address creation so checkout never has to leave the page. */
function AddressDialog({ onSaved }: { onSaved: (id: string) => void }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string[]>>({});

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    setPending(true);
    setError(null);

    const result = await saveAddress(new FormData(event.currentTarget));

    if (result.ok) {
      onSaved(result.data.id);
      setOpen(false);
      toast.success('Address saved');
      router.refresh();
    } else {
      setError(result.error);
      setFieldErrors(result.fieldErrors ?? {});
    }
    setPending(false);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Plus className="size-4" /> Add a new address
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>New delivery address</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-3.5" noValidate>
          <FormError message={error} />
          <div className="grid gap-3.5 sm:grid-cols-2">
            <FormField id="full_name" label="Recipient" error={fieldErrors.full_name} required>
              <Input name="full_name" autoComplete="name" required disabled={pending} />
            </FormField>
            <FormField id="phone" label="Phone" error={fieldErrors.phone} required>
              <Input name="phone" type="tel" autoComplete="tel" required disabled={pending} />
            </FormField>
          </div>
          <FormField id="address_line" label="Street address" error={fieldErrors.address_line} required>
            <Input name="address_line" autoComplete="address-line1" required disabled={pending} />
          </FormField>
          <div className="grid gap-3.5 sm:grid-cols-2">
            <FormField id="area" label="Area" error={fieldErrors.area}>
              <Input name="area" autoComplete="address-level3" disabled={pending} />
            </FormField>
            <FormField id="city" label="City" error={fieldErrors.city} required>
              <Input name="city" autoComplete="address-level2" required disabled={pending} />
            </FormField>
          </div>
          <div className="grid gap-3.5 sm:grid-cols-2">
            <FormField id="postal_code" label="Postal code" error={fieldErrors.postal_code}>
              <Input name="postal_code" autoComplete="postal-code" disabled={pending} />
            </FormField>
            <FormField id="label" label="Label" error={fieldErrors.label} hint="Home, Office…">
              <Input name="label" disabled={pending} />
            </FormField>
          </div>
          <input type="hidden" name="country" value="Bangladesh" />
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" loading={pending} loadingText="Saving…">
              Save address
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
