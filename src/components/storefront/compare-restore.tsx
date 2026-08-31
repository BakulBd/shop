'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';

import { compareHref, readCompare } from '@/lib/compare';

/**
 * Someone arriving at /compare with no ids — a bookmark, a shared link with the
 * query stripped — probably still has a shortlist in this browser. Send them to
 * it rather than showing an empty page they have to rebuild.
 */
export function CompareRestore() {
  const router = useRouter();

  React.useEffect(() => {
    const entries = readCompare();
    if (entries.length) router.replace(compareHref(entries));
  }, [router]);

  return null;
}
