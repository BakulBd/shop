'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Bell, BellRing, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { deletePriceAlert } from '@/lib/actions/privacy';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';

export interface PriceAlertRow {
  id: string;
  targetPrice: number;
  startingPrice: number;
  currentPrice: number | null;
  notified: boolean;
  created: string;
  productName: string;
  productSlug: string | null;
  formattedTarget: string;
  formattedCurrent: string;
}

export function PriceAlertList({ alerts }: { alerts: PriceAlertRow[] }) {
  const router = useRouter();

  async function remove(id: string) {
    const result = await deletePriceAlert(id);
    if (result.ok) {
      toast.success('Price alert removed');
      router.refresh();
    } else {
      toast.error(result.error);
    }
  }

  if (!alerts.length) {
    return (
      <EmptyState
        compact
        icon={Bell}
        title="No price alerts"
        description="Set a target on any product page and we will tell you the moment it drops to your number — no need to keep checking."
        action={{ label: 'Browse products', href: '/products' }}
      />
    );
  }

  return (
    <ul className="divide-y">
      {alerts.map((alert) => {
        const met =
          alert.currentPrice !== null && alert.currentPrice <= alert.targetPrice;

        return (
          <li key={alert.id} className="flex items-center gap-3 py-3">
            <span
              className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${
                met ? 'bg-success/12 text-success' : 'bg-muted text-muted-foreground'
              }`}
            >
              {met ? <BellRing className="size-4" /> : <Bell className="size-4" />}
            </span>

            <div className="min-w-0 flex-1">
              {alert.productSlug ? (
                <Link
                  href={`/products/${alert.productSlug}`}
                  className="line-clamp-1 font-medium hover:text-primary"
                >
                  {alert.productName}
                </Link>
              ) : (
                <p className="line-clamp-1 font-medium text-muted-foreground">{alert.productName}</p>
              )}
              <p className="text-xs text-muted-foreground">
                Now {alert.formattedCurrent} · target {alert.formattedTarget} · set {alert.created}
              </p>
            </div>

            {met && <Badge variant="success">Target reached</Badge>}
            {alert.notified && !met && <Badge variant="muted">Notified</Badge>}

            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => void remove(alert.id)}
              aria-label={`Remove alert for ${alert.productName}`}
              className="text-muted-foreground hover:text-destructive"
            >
              <Trash2 className="size-4" />
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
