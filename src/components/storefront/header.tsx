import Link from 'next/link';
import Image from 'next/image';
import { Bell, Heart, LayoutDashboard, LogIn, Package, ShoppingBag, Sparkles, Store } from 'lucide-react';

import { getSession } from '@/lib/auth/session';
import { getCartCount } from '@/lib/queries/cart';
import { getUnreadNotificationCount } from '@/lib/queries/orders';
import { getCategoryTree } from '@/lib/queries/catalog';
import { getSettings } from '@/lib/config/settings';
import { primaryNav } from '@/lib/config/site';
import { isAiConfigured } from '@/lib/ai/client';
import { Button } from '@/components/ui/button';
import { ThemeToggle } from '@/components/shared/theme-toggle';
import { SearchBar } from '@/components/storefront/search-bar';
import { MobileNav } from '@/components/storefront/mobile-nav';
import { CategoryMenu } from '@/components/storefront/category-menu';
import { CartBadge } from '@/components/storefront/cart-badge';
import { AccountMenu } from '@/components/storefront/account-menu';

export async function SiteHeader() {
  const [session, cartCount, unread, categories, settings] = await Promise.all([
    getSession(),
    getCartCount(),
    getUnreadNotificationCount(),
    getCategoryTree(),
    getSettings(),
  ]);

  const role = session.profile?.role;
  const isStaff = role === 'admin' || role === 'super_admin';
  const aiEnabled = isAiConfigured();

  return (
    <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
      {/* Announcement strip — quiet, dismissible in spirit, never animated. */}
      <div className="hidden border-b bg-primary text-primary-foreground sm:block">
        <div className="container flex h-9 items-center justify-between text-xs">
          <p>
            Free delivery on orders over{' '}
            <span className="font-semibold">
              {settings.currency.symbol}
              {settings.delivery.free_over.toLocaleString()}
            </span>
          </p>
          <div className="flex items-center gap-4">
            <Link href="/help/shipping" className="hover:underline">
              Delivery &amp; returns
            </Link>
            <Link href="/vendor/apply" className="font-medium hover:underline">
              Sell on {settings.site.name}
            </Link>
          </div>
        </div>
      </div>

      <div className="container">
        <div className="flex h-16 items-center gap-3 lg:gap-6">
          <MobileNav
            categories={categories}
            isAuthenticated={Boolean(session.user)}
            role={role}
            aiEnabled={aiEnabled}
          />

          <Link href="/" className="flex shrink-0 items-center gap-2" aria-label={`${settings.site.name} home`}>
            {settings.site.logo_url ? (
              <Image
                src={settings.site.logo_url}
                alt=""
                width={32}
                height={32}
                className="size-8 rounded-lg object-cover"
              />
            ) : (
              <span
                className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground"
                aria-hidden="true"
              >
                <ShoppingBag className="size-4" />
              </span>
            )}
            <span className="font-display text-lg font-bold tracking-tight">{settings.site.name}</span>
          </Link>

          <div className="hidden min-w-0 flex-1 lg:block">
            <SearchBar />
          </div>

          <nav className="ml-auto flex items-center gap-1" aria-label="Account and cart">
            <ThemeToggle className="hidden sm:inline-flex" />

            {session.user ? (
              <>
                <Button asChild variant="ghost" size="icon-sm" className="relative hidden sm:inline-flex">
                  <Link href="/account/notifications" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}>
                    <Bell className="size-4" />
                    {unread > 0 && (
                      <span className="absolute -right-0.5 -top-0.5 flex size-4 items-center justify-center rounded-full bg-accent text-[10px] font-bold text-accent-foreground">
                        {unread > 9 ? '9+' : unread}
                      </span>
                    )}
                  </Link>
                </Button>

                <Button asChild variant="ghost" size="icon-sm" className="hidden sm:inline-flex">
                  <Link href="/wishlist" aria-label="Wishlist">
                    <Heart className="size-4" />
                  </Link>
                </Button>
              </>
            ) : null}

            <CartBadge serverCount={cartCount} />

            {session.user && session.profile ? (
              <AccountMenu
                name={session.profile.full_name}
                email={session.profile.email}
                avatarUrl={session.profile.avatar_url}
                role={session.profile.role}
                shopSlug={session.shop?.slug ?? null}
              />
            ) : (
              <div className="flex items-center gap-2">
                <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
                  <Link href="/login">Sign in</Link>
                </Button>
                <Button asChild size="sm">
                  <Link href="/register">
                    <LogIn className="sm:hidden" />
                    <span className="hidden sm:inline">Create account</span>
                    <span className="sm:hidden">Join</span>
                  </Link>
                </Button>
              </div>
            )}
          </nav>
        </div>

        {/* Mobile search sits on its own row so the header stays reachable. */}
        <div className="pb-3 lg:hidden">
          <SearchBar />
        </div>
      </div>

      {/* Category rail */}
      <div className="hidden border-t lg:block">
        <div className="container flex h-11 items-center gap-1 text-sm">
          <CategoryMenu categories={categories} />
          {primaryNav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded-md px-3 py-1.5 font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              {item.label}
            </Link>
          ))}
          <div className="ml-auto flex items-center gap-1">
            {aiEnabled && (
              <Link
                href="/assistant"
                className="flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium text-primary transition-colors hover:bg-primary-soft"
              >
                <Sparkles className="size-3.5" /> Assistant
              </Link>
            )}
            {isStaff && (
              <Link
                href="/admin"
                className="flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <LayoutDashboard className="size-3.5" /> Admin
              </Link>
            )}
            {role === 'vendor' && (
              <Link
                href="/vendor"
                className="flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <Store className="size-3.5" /> My shop
              </Link>
            )}
            {session.user && (
              <Link
                href="/account/orders"
                className="flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <Package className="size-3.5" /> Track order
              </Link>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
