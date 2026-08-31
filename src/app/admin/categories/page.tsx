import type { Metadata } from 'next';
import { Info } from 'lucide-react';

import { requireAdmin } from '@/lib/auth/session';
import { listAllCategories } from '@/lib/queries/admin';
import { AdminShell } from '@/components/dashboard/admin-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { CategoryManager } from '@/components/dashboard/category-manager';

export const metadata: Metadata = { title: 'Categories' };

export default async function AdminCategoriesPage() {
  const session = await requireAdmin('categories.write');
  const categories = await listAllCategories();

  const active = categories.filter((c) => c.status === 'active').length;
  const empty = categories.filter((c) => c.product_count === 0).length;

  return (
    <AdminShell role={session.profile!.role} permissions={session.permissions}>
      <PageHeader
        title="Categories"
        description={`${categories.length} total, ${active} visible${empty ? `, ${empty} with no products` : ''}.`}
      />

      <div className="mb-5 flex items-start gap-2.5 rounded-lg border bg-muted/40 p-4 text-sm text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <p>
          Nesting is limited to four levels, and the database refuses circular parents. Deleting a
          category that products still use hides it instead, so nothing is orphaned.
        </p>
      </div>

      <CategoryManager categories={categories} />
    </AdminShell>
  );
}
