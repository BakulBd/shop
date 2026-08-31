import type { Metadata } from 'next';
import { Sparkles } from 'lucide-react';

import { requireVendor } from '@/lib/auth/session';
import { isAiConfigured } from '@/lib/ai/client';
import { VendorShell } from '@/components/dashboard/vendor-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { AssistantChat } from '@/components/ai/assistant-chat';
import { EmptyState } from '@/components/ui/empty-state';

export const metadata: Metadata = { title: 'Shop assistant' };

export default async function VendorAssistantPage() {
  const session = await requireVendor('/vendor/assistant');

  return (
    <VendorShell shopName={session.shop!.name} shopStatus={session.shop!.status}>
      <PageHeader
        title="Shop assistant"
        description="Ask about your own shop in plain words. Every answer is read from your live data."
      />

      {!isAiConfigured() ? (
        <EmptyState
          icon={Sparkles}
          title="The assistant is not switched on"
          description="This marketplace has no AI provider configured. Your dashboard, analytics and inventory tools all work without it."
          action={{ label: 'Open analytics', href: '/vendor/analytics' }}
        />
      ) : (
        <div className="flex min-h-[65dvh] flex-col rounded-xl border bg-card p-5 sm:p-6">
          <AssistantChat
            endpoint="/api/assistant/vendor"
            placeholder="Ask about your products, orders or stock…"
            suggestions={[
              'Which products sold best in the last 30 days?',
              'Which products get views but rarely sell?',
              'What am I about to run out of?',
              'Why did my sales change this week?',
            ]}
            emptyTitle="Ask about your shop"
            emptyBody="It reads your products, orders, stock, reviews and conversion funnel — and only yours. It can suggest what to change, but you make every change yourself."
            disclosure="Answers come from your shop's live data. Stock projections are estimates from recent sales."
            className="flex-1"
          />
        </div>
      )}
    </VendorShell>
  );
}
