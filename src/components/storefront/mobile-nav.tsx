'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ChevronRight, Heart, LayoutDashboard, LayoutGrid, LogIn, Menu, Package,
  ShoppingBag, Sparkles, Store, Tag, UserPlus,
} from 'lucide-react';

import { cn } from '@/lib/utils';
import { primaryNav } from '@/lib/config/site';
import { Button } from '@/components/ui/button';
import {
  Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger,
} from '@/components/ui/sheet';
import {
  Accordion, AccordionContent, AccordionItem, AccordionTrigger,
} from '@/components/ui/accordion';
import { ThemeToggle } from '@/components/shared/theme-toggle';
import type { CategoryNode } from '@/lib/queries/catalog';
import type { AppRole } from '@/types/database';

export function MobileNav({
  categories,
  isAuthenticated,
  role,
  aiEnabled,
}: {
  categories: CategoryNode[];
  isAuthenticated: boolean;
  role?: AppRole;
  aiEnabled?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const pathname = usePathname();

  // Closing on navigation is what makes a drawer feel native rather than stuck.
  React.useEffect(() => setOpen(false), [pathname]);

  const close = () => setOpen(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon-sm" className="lg:hidden" aria-label="Open menu">
          <Menu className="size-5" />
        </Button>
      </SheetTrigger>

      <SheetContent side="left" className="w-[86vw] max-w-sm p-0">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <ShoppingBag className="size-4" /> Browse
          </SheetTitle>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto px-4 pb-6 scrollbar-thin">
          <nav aria-label="Main" className="py-2">
            {aiEnabled && (
              <Link
                href="/assistant"
                onClick={close}
                className="flex items-center gap-2 rounded-lg px-3 py-2.5 font-medium text-primary hover:bg-primary-soft"
              >
                <Sparkles className="size-4" /> Shopping assistant
              </Link>
            )}
            {primaryNav.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={close}
                className="flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium hover:bg-muted"
              >
                {item.label}
                <ChevronRight className="size-4 text-muted-foreground" />
              </Link>
            ))}
          </nav>

          {categories.length > 0 && (
            <>
              <p className="mt-4 px-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Categories
              </p>
              <Accordion type="single" collapsible className="mt-1">
                {categories.map((parent) => (
                  <AccordionItem key={parent.id} value={parent.id} className="border-b-0">
                    {parent.children.length ? (
                      <>
                        <AccordionTrigger className="px-3 py-2.5 hover:no-underline">
                          <span className="flex items-center gap-2">
                            <LayoutGrid className="size-4 text-muted-foreground" />
                            {parent.name}
                          </span>
                        </AccordionTrigger>
                        <AccordionContent className="pb-1 pl-9 pr-3">
                          <Link
                            href={`/categories/${parent.slug}`}
                            onClick={close}
                            className="block rounded-md py-1.5 text-sm font-medium text-primary"
                          >
                            All {parent.name}
                          </Link>
                          {parent.children.map((child) => (
                            <Link
                              key={child.id}
                              href={`/categories/${child.slug}`}
                              onClick={close}
                              className="block rounded-md py-1.5 text-sm text-muted-foreground hover:text-foreground"
                            >
                              {child.name}
                            </Link>
                          ))}
                        </AccordionContent>
                      </>
                    ) : (
                      <Link
                        href={`/categories/${parent.slug}`}
                        onClick={close}
                        className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium hover:bg-muted"
                      >
                        <Tag className="size-4 text-muted-foreground" />
                        {parent.name}
                      </Link>
                    )}
                  </AccordionItem>
                ))}
              </Accordion>
            </>
          )}

          <div className="mt-6 space-y-2 border-t pt-4">
            {isAuthenticated ? (
              <>
                <Link href="/account/orders" onClick={close} className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm hover:bg-muted">
                  <Package className="size-4" /> My orders
                </Link>
                <Link href="/wishlist" onClick={close} className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm hover:bg-muted">
                  <Heart className="size-4" /> Wishlist
                </Link>
                {(role === 'vendor' || role === 'admin' || role === 'super_admin') && (
                  <Link href="/vendor" onClick={close} className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm hover:bg-muted">
                    <Store className="size-4" /> Vendor dashboard
                  </Link>
                )}
                {(role === 'admin' || role === 'super_admin') && (
                  <Link href="/admin" onClick={close} className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm hover:bg-muted">
                    <LayoutDashboard className="size-4" /> Admin dashboard
                  </Link>
                )}
              </>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <Button asChild variant="outline" size="sm">
                  <Link href="/login" onClick={close}>
                    <LogIn className="size-4" /> Sign in
                  </Link>
                </Button>
                <Button asChild size="sm">
                  <Link href="/register" onClick={close}>
                    <UserPlus className="size-4" /> Join
                  </Link>
                </Button>
              </div>
            )}
          </div>

          <div className="mt-6 flex items-center justify-between border-t pt-4">
            <span className="text-sm text-muted-foreground">Appearance</span>
            <ThemeToggle />
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** Thumb-reachable bottom bar. Mobile is a first-class layout, not a squeeze. */
export function BottomNav({ cartCount, isAuthenticated }: { cartCount: number; isAuthenticated: boolean }) {
  const pathname = usePathname();

  const items = [
    { href: '/', label: 'Home', icon: ShoppingBag },
    { href: '/categories', label: 'Browse', icon: LayoutGrid },
    { href: '/cart', label: 'Cart', icon: ShoppingBag, badge: cartCount },
    { href: isAuthenticated ? '/account' : '/login', label: 'Account', icon: Package },
  ];

  return (
    <nav
      aria-label="Quick navigation"
      className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 backdrop-blur md:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <ul className="grid grid-cols-4">
        {items.map((item) => {
          const active = pathname === item.href;
          const Icon = item.icon;
          return (
            <li key={item.label}>
              <Link
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'relative flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-medium transition-colors',
                  active ? 'text-primary' : 'text-muted-foreground',
                )}
              >
                <Icon className="size-5" />
                {item.label}
                {item.badge ? (
                  <span className="absolute right-1/4 top-1.5 flex size-4 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
                    {item.badge > 9 ? '9+' : item.badge}
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
