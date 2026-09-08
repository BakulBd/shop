'use client';

import { Printer } from 'lucide-react';

import { Button } from '@/components/ui/button';

/** The browser's own print dialog, which is also how it saves a PDF. */
export function PrintButton({ label = 'Print or save as PDF' }: { label?: string }) {
  return (
    <Button variant="outline" size="sm" onClick={() => window.print()}>
      <Printer className="size-4" />
      {label}
    </Button>
  );
}
