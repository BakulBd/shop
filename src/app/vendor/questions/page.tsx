import type { Metadata } from 'next';

import { requireVendor } from '@/lib/auth/session';
import { listVendorQuestions } from '@/lib/queries/questions';
import { VendorShell } from '@/components/dashboard/vendor-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { QuestionQueue } from '@/components/dashboard/question-queue';
import { EmptyState } from '@/components/ui/empty-state';

export const metadata: Metadata = { title: 'Questions' };

export default async function VendorQuestionsPage() {
  const session = await requireVendor('/vendor/questions');
  const shop = session.shop!;
  const questions = await listVendorQuestions();
  const unanswered = questions.filter((q) => !q.answer && q.status === 'published').length;

  return (
    <VendorShell shopName={shop.name} shopStatus={shop.status}>
      <PageHeader
        title="Questions"
        description={
          unanswered
            ? `${unanswered} customer${unanswered === 1 ? '' : 's'} waiting on an answer.`
            : 'Every question has been answered.'
        }
      />

      {questions.length === 0 ? (
        <EmptyState
          illustration="reviews"
          title="No questions yet"
          description="When a shopper asks something on one of your product pages it appears here. Answering quickly is the cheapest way to turn a browser into a buyer — and the answer stays on the page for everyone after them."
          action={{ label: 'Your products', href: '/vendor/products' }}
        />
      ) : (
        <QuestionQueue questions={questions} />
      )}
    </VendorShell>
  );
}
