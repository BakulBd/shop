'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Bell, Heart, LayoutDashboard, LogOut, MapPin, Package, Settings, Star, Store, User,
} from 'lucide-react';

import { initials } from '@/lib/utils';
import { roleLabels } from '@/lib/auth/permissions';
import { signOut } from '@/lib/actions/auth';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { AppRole } from '@/types/database';

export function AccountMenu({
  name,
  email,
  avatarUrl,
  role,
  shopSlug,
}: {
  name: string | null;
  email: string | null;
  avatarUrl: string | null;
  role: AppRole;
  shopSlug: string | null;
}) {
  const [pending, setPending] = React.useState(false);
  const isStaff = role === 'admin' || role === 'super_admin';

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" className="rounded-full" aria-label="Account menu">
          <Avatar className="size-7">
            {avatarUrl && <AvatarImage src={avatarUrl} alt="" />}
            <AvatarFallback>{initials(name)}</AvatarFallback>
          </Avatar>
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="normal-case">
          <p className="truncate text-sm font-semibold text-foreground">{name ?? 'Your account'}</p>
          {email && <p className="truncate text-xs font-normal text-muted-foreground">{email}</p>}
          <p className="mt-1 text-[11px] font-medium uppercase tracking-wide text-primary">
            {roleLabels[role]}
          </p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />

        <DropdownMenuItem asChild>
          <Link href="/account">
            <User /> Overview
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/account/orders">
            <Package /> My orders
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/wishlist">
            <Heart /> Wishlist
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/account/reviews">
            <Star /> Reviews
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/account/addresses">
            <MapPin /> Addresses
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/account/notifications">
            <Bell /> Notifications
          </Link>
        </DropdownMenuItem>

        {(role === 'vendor' || isStaff) && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/vendor">
                <Store /> Vendor dashboard
              </Link>
            </DropdownMenuItem>
            {shopSlug && (
              <DropdownMenuItem asChild>
                <Link href={`/shops/${shopSlug}`}>
                  <Store /> View my shop
                </Link>
              </DropdownMenuItem>
            )}
          </>
        )}

        {isStaff && (
          <DropdownMenuItem asChild>
            <Link href="/admin">
              <LayoutDashboard /> Admin dashboard
            </Link>
          </DropdownMenuItem>
        )}

        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/account/settings">
            <Settings /> Account settings
          </Link>
        </DropdownMenuItem>

        <DropdownMenuItem
          destructive
          disabled={pending}
          onSelect={(e) => {
            e.preventDefault();
            setPending(true);
            void signOut();
          }}
        >
          <LogOut /> {pending ? 'Signing out…' : 'Sign out'}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
