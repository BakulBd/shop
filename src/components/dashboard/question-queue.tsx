'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { EyeOff, HelpCircle, Loader2, Send } from 'lucide-react';
import { toast } from 'sonner';

import { answerQuestion, moderateQuestion } from '@/lib/actions/questions';
import type { VendorQuestion } from '@/lib/queries/questions';
import { formatDate } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

/**
 * Answering customers.
 *
 * Each answer is published immediately and the asker is notified, so this is a
 * conversation rather than a ticket queue. Hiding is available for the
 * occasional question that is abuse rather than a question.
 */
export function QuestionQueue({ questions }: { questions: VendorQuestion[] }) {
  const router = useRouter();
  const [drafts, setDrafts] = React.useState<Record<string, string>>({});
  const [pending, setPending] = React.useState<string | null>(null);

  async function send(id: string) {
    const answer = (drafts[id] ?? '').trim();
    if (!answer) return;

    setPending(id);
    const result = await answerQuestion(id, answer);
    setPending(null);

    if (result.ok) {
      toast.success('Answer published');
      setDrafts((current) => ({ ...current, [id]: '' }));
      router.refresh();
    } else {
      toast.error(result.error);
    }
  }

  async function hide(id: string) {
    setPending(id);
    const result = await moderateQuestion(id, 'rejected');
    setPending(null);
    if (result.ok) {
      toast.success('Question hidden');
      router.refresh();
    } else {
      toast.error(result.error);
    }
  }

  return (
    <ul className="space-y-4">
      {questions.map((question) => (
        <li key={question.id} className="rounded-xl border bg-card p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 gap-3">
              <HelpCircle className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-sm font-medium">{question.body}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {question.product ? (
                    <Link
                      href={`/products/${question.product.slug}`}
                      className="hover:text-primary"
                    >
                      {question.product.name}
                    </Link>
                  ) : (
                    'Product removed'
                  )}{' '}
                  · {formatDate(question.created_at)}
                </p>
              </div>
            </div>

            {question.status === 'rejected' ? (
              <Badge variant="destructive">Hidden</Badge>
            ) : question.answer ? (
              <Badge variant="success">Answered</Badge>
            ) : (
              <Badge variant="muted">Needs an answer</Badge>
            )}
          </div>

          {question.answer ? (
            <p className="mt-3 rounded-lg border-l-2 border-primary bg-primary-soft/40 p-3 text-sm">
              {question.answer}
            </p>
          ) : question.status !== 'rejected' ? (
            <div className="mt-3">
              <label htmlFor={`answer-${question.id}`} className="sr-only">
                Your answer
              </label>
              <textarea
                id={`answer-${question.id}`}
                value={drafts[question.id] ?? ''}
                onChange={(event) =>
                  setDrafts((current) => ({ ...current, [question.id]: event.target.value }))
                }
                rows={2}
                maxLength={2000}
                placeholder="Answer clearly — this stays on the product page for everyone."
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <div className="mt-2 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  onClick={() => void send(question.id)}
                  disabled={pending === question.id || !(drafts[question.id] ?? '').trim()}
                >
                  {pending === question.id ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Send className="size-4" />
                  )}
                  Publish answer
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void hide(question.id)}
                  disabled={pending === question.id}
                  className="text-muted-foreground"
                >
                  <EyeOff className="size-4" />
                  Hide
                </Button>
              </div>
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
