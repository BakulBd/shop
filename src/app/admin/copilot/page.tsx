import type { Metadata } from 'next';
import { Sparkles } from 'lucide-react';

import { requireAdmin } from '@/lib/auth/session';
import { isAiConfigured } from '@/lib/ai/client';
import { AdminShell } from '@/components/dashboard/admin-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { AssistantChat } from '@/components/ai/assistant-chat';
import { EmptyState } from '@/components/ui/empty-state';

export const metadata: Metadata = { title: 'Copilot' };

export default async function AdminCopilotPage() {
  const session = await requireAdmin('analytics.read');

  return (
    <AdminShell role={session.profile!.role} permissions={session.permissions}>
      <PageHeader
        title="Operations copilot"
        description="Ask what is happening across the platform. It reads the same analytics the dashboards do — and it is read-only."
      />

      {!isAiConfigured() ? (
        <EmptyState
          icon={Sparkles}
          title="The copilot is not switched on"
          description="Set GEMINI_API_KEY on this deployment to enable it — OPENROUTER_API_KEY adds an automatic backup. Every dashboard, report and health check works without either."
          action={{ label: 'Open analytics', href: '/admin/analytics' }}
          secondaryAction={{ label: 'System health', href: '/admin/health' }}
        />
      ) : (
        <div className="flex min-h-[65dvh] flex-col rounded-xl border bg-card p-5 sm:p-6">
          <AssistantChat
            endpoint="/api/assistant/admin"
            placeholder="Ask about revenue, conversion, vendors or system health…"
            suggestions={[
              "What are today's biggest problems?",
              'Why did orders change this week?',
              'Which shops are growing fastest?',
              'Which products get traffic but do not convert?',
              'How many carts were abandoned recently?',
            ]}
            emptyTitle="What would you like to know?"
            emptyBody="It reads platform analytics, the conversion funnel, vendor performance and system health. It will tell you what the numbers show — and will not claim a cause the data does not support."
            disclosure="Read-only. Figures come from live analytics; the copilot cannot change anything."
            className="flex-1"
          />
        </div>
      )}
    </AdminShell>
  );
}
