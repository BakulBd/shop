'use client';

import * as React from 'react';
import * as TabsPrimitive from '@radix-ui/react-tabs';

import { cn } from '@/lib/utils';

const Tabs = TabsPrimitive.Root;

const TabsList = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.List
    ref={ref}
    className={cn(
      'inline-flex h-10 items-center justify-start gap-1 overflow-x-auto rounded-lg bg-muted p-1 text-muted-foreground no-scrollbar',
      className,
    )}
    {...props}
  />
));
TabsList.displayName = TabsPrimitive.List.displayName;

const TabsTrigger = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Trigger
    ref={ref}
    className={cn(
      'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-all',
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
      'disabled:pointer-events-none disabled:opacity-50',
      'data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-xs',
      className,
    )}
    {...props}
  />
));
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName;

/**
 * `keepMounted` renders every panel into the DOM and hides the inactive ones
 * with CSS, instead of mounting only the visible one.
 *
 * It costs bytes, and it is worth them where the hidden panels hold content
 * rather than controls. On a product page the reviews and the questions are the
 * two things a search engine most wants to index and a reader most wants to
 * find with ctrl-F — and Radix's default would leave both out of the HTML
 * entirely. Radix still manages `hidden`, so assistive technology and tab order
 * behave exactly as before.
 */
const TabsContent = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content> & { keepMounted?: boolean }
>(({ className, keepMounted, ...props }, ref) => (
  <TabsPrimitive.Content
    ref={ref}
    forceMount={keepMounted ? true : undefined}
    className={cn(
      'mt-4 focus-visible:outline-none',
      // forceMount leaves the panel in the tree, so it needs hiding itself.
      keepMounted && 'data-[state=inactive]:hidden',
      className,
    )}
    {...props}
  />
));
TabsContent.displayName = TabsPrimitive.Content.displayName;

export { Tabs, TabsList, TabsTrigger, TabsContent };
