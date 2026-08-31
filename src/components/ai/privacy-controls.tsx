'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Bell, Bot, CreditCard, Eye, Search, ShoppingCart, Tag, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { clearRecentSearches, clearRecentlyViewed } from '@/lib/guest-cart';
import {
  resetPersonalization, updateAgentPermissions, updatePrivacySettings,
  type AgentPermissions, type PrivacySettings,
} from '@/lib/actions/privacy';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';

function Toggle({
  id,
  icon: Icon,
  label,
  description,
  checked,
  onChange,
  disabled,
  locked,
}: {
  id: string;
  icon: typeof Bot;
  label: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  locked?: string;
}) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border p-4">
      <div className="flex min-w-0 gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
          <Icon className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <Label htmlFor={id}>{label}</Label>
          <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
          {locked && (
            <Badge variant="muted" className="mt-2">
              {locked}
            </Badge>
          )}
        </div>
      </div>
      <Switch
        id={id}
        checked={checked}
        onCheckedChange={onChange}
        disabled={disabled || Boolean(locked)}
      />
    </div>
  );
}

export function PrivacyControls({
  initialSettings,
  initialPermissions,
  aiEnabled,
}: {
  initialSettings: PrivacySettings;
  initialPermissions: AgentPermissions;
  aiEnabled: boolean;
}) {
  const router = useRouter();
  const [settings, setSettings] = React.useState(initialSettings);
  const [permissions, setPermissions] = React.useState(initialPermissions);
  const [savingSettings, setSavingSettings] = React.useState(false);
  const [savingPermissions, setSavingPermissions] = React.useState(false);
  const [confirmReset, setConfirmReset] = React.useState(false);

  async function saveSettings(next: PrivacySettings) {
    setSettings(next);
    setSavingSettings(true);
    const result = await updatePrivacySettings(next);
    if (!result.ok) {
      setSettings(settings);
      toast.error(result.error);
    }
    setSavingSettings(false);
  }

  async function savePermissions(next: AgentPermissions) {
    setPermissions(next);
    setSavingPermissions(true);
    const result = await updateAgentPermissions(next);
    if (!result.ok) {
      setPermissions(permissions);
      toast.error(result.error);
    }
    setSavingPermissions(false);
  }

  async function reset() {
    const result = await resetPersonalization();
    // Recently viewed and recent searches live in this browser, so clear those too.
    clearRecentlyViewed();
    clearRecentSearches();

    if (result.ok) {
      toast.success(result.message ?? 'Personalisation reset');
      router.refresh();
    } else {
      toast.error(result.error);
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Personalisation</CardTitle>
          <CardDescription>
            What we use to tailor what you see. Turning something off takes effect immediately.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Toggle
            id="personalization_on"
            icon={Eye}
            label="Personalised recommendations"
            description="Suggests products from categories in your own cart, wishlist and past orders. Never from anyone else's behaviour."
            checked={settings.personalization_on}
            onChange={(v) => void saveSettings({ ...settings, personalization_on: v })}
            disabled={savingSettings}
          />
          <Toggle
            id="recently_viewed_on"
            icon={Eye}
            label="Recently viewed"
            description="Kept in this browser only — it is never sent to us as a profile."
            checked={settings.recently_viewed_on}
            onChange={(v) => void saveSettings({ ...settings, recently_viewed_on: v })}
            disabled={savingSettings}
          />
          <Toggle
            id="price_alerts_on"
            icon={Bell}
            label="Price and stock alerts"
            description="Notifies you when something you saved drops in price or comes back in stock."
            checked={settings.price_alerts_on}
            onChange={(v) => void saveSettings({ ...settings, price_alerts_on: v })}
            disabled={savingSettings}
          />
          <Toggle
            id="marketing_on"
            icon={Tag}
            label="Promotional notifications"
            description="Occasional offers and new arrivals. Off unless you ask for it."
            checked={settings.marketing_on}
            onChange={(v) => void saveSettings({ ...settings, marketing_on: v })}
            disabled={savingSettings}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bot className="size-4" /> Assistant permissions
          </CardTitle>
          <CardDescription>
            What the shopping assistant may do on your behalf. Anything that could spend money is
            off, and cannot be switched on by the assistant itself.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {!aiEnabled && (
            <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
              No assistant is configured on this marketplace right now. These settings are saved and
              will apply if one is enabled.
            </p>
          )}

          <Toggle
            id="can_search"
            icon={Search}
            label="Search products for me"
            description="Look through the catalogue and suggest options."
            checked={permissions.can_search}
            onChange={(v) => void savePermissions({ ...permissions, can_search: v })}
            disabled={savingPermissions}
          />
          <Toggle
            id="can_compare"
            icon={Search}
            label="Compare products"
            description="Line options up side by side and explain the differences."
            checked={permissions.can_compare}
            onChange={(v) => void savePermissions({ ...permissions, can_compare: v })}
            disabled={savingPermissions}
          />
          <Toggle
            id="can_add_to_cart"
            icon={ShoppingCart}
            label="Add items to my cart"
            description="Only when you ask for a specific product. You still review the cart and check out yourself."
            checked={permissions.can_add_to_cart}
            onChange={(v) => void savePermissions({ ...permissions, can_add_to_cart: v })}
            disabled={savingPermissions}
          />
          <Toggle
            id="can_track_prices"
            icon={Bell}
            label="Set price alerts"
            description="Watch a product and tell you when it reaches your target."
            checked={permissions.can_track_prices}
            onChange={(v) => void savePermissions({ ...permissions, can_track_prices: v })}
            disabled={savingPermissions}
          />

          <Toggle
            id="can_place_orders"
            icon={CreditCard}
            label="Place orders automatically"
            description="Complete a purchase without asking you first."
            checked={false}
            onChange={() => undefined}
            locked="Not available on this platform"
          />
          <Toggle
            id="can_use_saved_payment"
            icon={CreditCard}
            label="Use a saved payment method"
            description="Charge a stored card without confirmation."
            checked={false}
            onChange={() => undefined}
            locked="Not available on this platform"
          />

          <p className="rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground">
            The last two are shown so the boundary is explicit rather than implied. This marketplace
            has no code path where an AI completes a purchase — every order is confirmed by a signed-in
            person, and every price is recalculated server-side at that moment.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Your activity data</CardTitle>
          <CardDescription>
            Clears the browsing events, saved alerts and stored preferences behind your
            recommendations.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Your orders and reviews are not touched — those are records of things that actually
            happened, and you may need them.
          </p>
          <Button
            variant="outline"
            className="mt-4 text-destructive hover:bg-destructive/10"
            onClick={() => setConfirmReset(true)}
          >
            <Trash2 className="size-4" />
            Reset personalisation
          </Button>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirmReset}
        onOpenChange={setConfirmReset}
        title="Reset personalisation?"
        description={
          <>
            This deletes your stored browsing events, price and stock alerts, saved preferences, and
            the recently-viewed and recent-search lists held in this browser.
            <br />
            <br />
            Your account, orders, reviews, wishlist and cart are unaffected.
          </>
        }
        confirmLabel="Reset everything"
        destructive
        onConfirm={reset}
      />
    </div>
  );
}
