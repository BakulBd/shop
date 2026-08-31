import 'server-only';

import {
  AiNotConfiguredError, AiProviderError, type AiProvider,
} from '@/lib/ai/types';
import {
  GEMINI_DEFAULT_MODEL, GEMINI_REASONING_MODEL, createGeminiProvider,
} from '@/lib/ai/providers/gemini';
import { OPENROUTER_DEFAULT_MODEL, createOpenRouterProvider } from '@/lib/ai/providers/openrouter';

/**
 * Provider selection.
 *
 * Google Gemini is the primary provider; OpenRouter is the backup. Both keys
 * are server-only and never reach a browser bundle — `server-only` makes
 * importing this from a Client Component a build error, the same protection the
 * service-role Supabase client has.
 *
 * Either key alone is enough. With both, a retryable failure on Gemini — a rate
 * limit, an overload, a timeout, an expired key — is replayed on OpenRouter
 * with the same conversation, and the shopper sees one answer rather than an
 * error. A *non*-retryable failure (a malformed request, which would be our
 * bug) is not retried: sending the same broken thing twice just fails twice.
 *
 * With neither key, every assistant surface reports itself switched off.
 * Nothing about the storefront, checkout, dashboards or the machine-readable
 * catalogue depends on a model being reachable.
 */

/** Shopping answers are short, and this is a public endpoint. */
export const AI_MAX_TOKENS = 4096;

export function hasGemini(): boolean {
  return Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY);
}

export function hasOpenRouter(): boolean {
  return Boolean(process.env.OPENROUTER_API_KEY);
}

export function isAiConfigured(): boolean {
  return hasGemini() || hasOpenRouter();
}

/**
 * The providers to try, in order. `reasoning` picks the stronger Gemini model
 * for the vendor and admin assistants, where the question is usually "why did
 * this change" rather than "find me headphones".
 */
export function getProviderChain(options: { reasoning?: boolean } = {}): AiProvider[] {
  const chain: AiProvider[] = [];

  const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY;
  if (geminiKey) {
    chain.push(
      createGeminiProvider(
        geminiKey,
        options.reasoning ? GEMINI_REASONING_MODEL : GEMINI_DEFAULT_MODEL,
      ),
    );
  }

  if (process.env.OPENROUTER_API_KEY) {
    chain.push(createOpenRouterProvider(process.env.OPENROUTER_API_KEY, OPENROUTER_DEFAULT_MODEL));
  }

  if (!chain.length) throw new AiNotConfiguredError();
  return chain;
}

/** For the health page and the assistant footer: what is actually wired up. */
export function describeProviders(): { primary: string | null; backup: string | null } {
  return {
    primary: hasGemini() ? `Google Gemini (${GEMINI_DEFAULT_MODEL})` : null,
    backup: hasOpenRouter() ? `OpenRouter (${OPENROUTER_DEFAULT_MODEL})` : null,
  };
}

/**
 * Maps a failure onto something worth showing a shopper. Never leaks a provider
 * response body, a model name or a key state to the browser.
 */
export function aiErrorMessage(error: unknown): string {
  if (error instanceof AiNotConfiguredError) return error.message;

  if (error instanceof AiProviderError) {
    if (error.status === 429) {
      return 'The assistant is busy right now. Give it a few seconds and try again.';
    }
    if (error.status === 401 || error.status === 403) {
      return 'The assistant is not set up correctly. An administrator needs to check the API key.';
    }
    if (error.status === null) {
      return 'Could not reach the assistant. Check your connection and try again.';
    }
    if (error.status >= 500) {
      return 'The assistant is temporarily unavailable. Please try again shortly.';
    }
    return 'The assistant could not handle that request.';
  }

  return 'Something went wrong talking to the assistant.';
}

export { AiNotConfiguredError, AiProviderError };
