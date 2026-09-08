'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { BadgeCheck, HelpCircle, Loader2, MessageCircleQuestion } from 'lucide-react';
import { toast } from 'sonner';

import { askQuestion, type ProductQuestion } from '@/lib/actions/questions';
import { useAuth } from '@/components/auth-context';
import { formatDate } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';

/**
 * Questions and answers on a product page.
 *
 * Reviews only exist after a purchase, so this is the one place a shopper can
 * resolve a doubt *before* buying — which is when it matters. An answer from
 * the seller is badged as such, because a buyer weighs that differently from
 * another shopper's guess.
 */
export function ProductQuestions({
  productId,
  productName,
  questions,
}: {
  productId: string;
  productName: string;
  questions: ProductQuestion[];
}) {
  const { isAuthenticated } = useAuth();
  const router = useRouter();
  const [asking, setAsking] = React.useState(false);
  const [body, setBody] = React.useState('');
  const [pending, setPending] = React.useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (body.trim().length < 5) return;

    setPending(true);
    const result = await askQuestion(productId, body.trim());
    setPending(false);

    if (result.ok) {
      toast.success(result.message ?? 'Question sent');
      setBody('');
      setAsking(false);
      router.refresh();
    } else {
      toast.error(result.error);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {questions.length > 0
            ? `${questions.length} question${questions.length === 1 ? '' : 's'} about this product.`
            : 'No questions yet.'}
        </p>

        {isAuthenticated ? (
          <Button variant="outline" size="sm" onClick={() => setAsking((v) => !v)}>
            <MessageCircleQuestion className="size-4" />
            Ask a question
          </Button>
        ) : (
          <Button asChild variant="outline" size="sm">
            <a href={`/login?next=/products`}>Sign in to ask</a>
          </Button>
        )}
      </div>

      {asking && (
        <form onSubmit={submit} className="rounded-xl border bg-muted/30 p-4">
          <label htmlFor="question-body" className="text-sm font-medium">
            What would you like to know about {productName}?
          </label>
          <textarea
            id="question-body"
            value={body}
            onChange={(event) => setBody(event.target.value)}
            rows={3}
            maxLength={1000}
            placeholder="Does this fit a 15-inch laptop?"
            className="mt-2 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <div className="mt-2 flex items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">
              Your first name is shown beside it. The shop is notified.
            </p>
            <div className="flex gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setAsking(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={pending || body.trim().length < 5}>
                {pending && <Loader2 className="size-4 animate-spin" />}
                Send
              </Button>
            </div>
          </div>
        </form>
      )}

      {questions.length === 0 ? (
        <EmptyState
          compact
          illustration="reviews"
          title="Nothing asked yet"
          description="If something about this product is unclear, ask — the shop is notified, and the answer stays here for the next person wondering the same thing."
        />
      ) : (
        <ul className="space-y-4">
          {questions.map((question) => (
            <li key={question.id} className="rounded-xl border p-4">
              <div className="flex gap-3">
                <HelpCircle className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{question.body}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {question.asked_by} · {formatDate(question.created_at)}
                  </p>
                </div>
              </div>

              {question.answer ? (
                <div className="mt-3 rounded-lg border-l-2 border-primary bg-primary-soft/40 p-3">
                  <p className="flex items-center gap-1.5 text-xs font-medium">
                    {question.answered_by_shop ? (
                      <>
                        <BadgeCheck className="size-3.5 text-primary" aria-hidden="true" />
                        Answered by the shop
                      </>
                    ) : (
                      'Answered'
                    )}
                    {question.answered_at && (
                      <span className="font-normal text-muted-foreground">
                        · {formatDate(question.answered_at)}
                      </span>
                    )}
                  </p>
                  <p className="mt-1.5 text-sm">{question.answer}</p>
                </div>
              ) : (
                <Badge variant="muted" className="mt-3">
                  Waiting for the shop
                </Badge>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
