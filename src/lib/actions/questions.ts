'use server';

import { revalidatePath } from 'next/cache';

import { createClient } from '@/lib/supabase/server';
import { actionFail, actionOk, guarded, toUserMessage, type ActionResult } from '@/lib/errors';

export interface ProductQuestion {
  id: string;
  body: string;
  answer: string | null;
  answered_at: string | null;
  answered_by_shop: boolean;
  created_at: string;
  helpful_count: number;
  asked_by: string;
}

export async function askQuestion(
  productId: string,
  body: string,
): Promise<ActionResult<{ moderated: boolean }>> {
  return guarded('questions.ask', async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc('ask_question', {
      p_product_id: productId,
      p_body: body.slice(0, 1000),
    });
    if (error) return actionFail(toUserMessage(error));

    const result = data as { moderated: boolean };
    revalidatePath('/products', 'page');
    return actionOk(
      result,
      result.moderated
        ? 'Question sent. It appears once a moderator approves it.'
        : 'Question sent. The shop will answer shortly.',
    );
  });
}

export async function answerQuestion(
  questionId: string,
  answer: string,
): Promise<ActionResult<null>> {
  return guarded('questions.answer', async () => {
    const supabase = await createClient();
    const { error } = await supabase.rpc('answer_question', {
      p_question_id: questionId,
      p_answer: answer.slice(0, 2000),
    });
    if (error) return actionFail(toUserMessage(error));

    revalidatePath('/vendor/questions');
    return actionOk(null, 'Answer published.');
  });
}

export async function moderateQuestion(
  questionId: string,
  status: 'published' | 'rejected',
): Promise<ActionResult<null>> {
  return guarded('questions.moderate', async () => {
    const supabase = await createClient();
    const { error } = await supabase.rpc('moderate_question', {
      p_question_id: questionId,
      p_status: status,
    });
    if (error) return actionFail(toUserMessage(error));

    revalidatePath('/vendor/questions');
    return actionOk(null, status === 'rejected' ? 'Question hidden.' : 'Question published.');
  });
}
