import 'server-only';

import { AiProviderError } from '@/lib/ai/types';

/**
 * A minimal Server-Sent Events reader.
 *
 * Both providers speak SSE over plain HTTP, so the adapters use `fetch` rather
 * than a vendor SDK. That is a deliberate choice: the two wire formats are
 * stable and documented, while SDK surfaces move between major versions, and a
 * marketplace should not need a dependency bump to keep its assistant working.
 */
export async function* readSSE(
  response: Response,
  provider: string,
): AsyncGenerator<unknown> {
  if (!response.body) {
    throw new AiProviderError('The model returned no response body.', provider, null, true);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      // Events are separated by a blank line; a single event may carry several
      // `data:` lines that concatenate.
      let boundary = buffer.indexOf('\n\n');
      while (boundary !== -1) {
        const raw = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        boundary = buffer.indexOf('\n\n');

        const data = raw
          .split('\n')
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).trimStart())
          .join('');

        if (!data || data === '[DONE]') continue;

        try {
          yield JSON.parse(data);
        } catch {
          // A truncated frame is not worth failing the whole answer over.
        }
      }
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

/** Classifies an HTTP failure into "try the next provider" or "stop". */
export async function failureFrom(
  response: Response,
  provider: string,
): Promise<AiProviderError> {
  let detail = '';
  try {
    detail = (await response.text()).slice(0, 400);
  } catch {
    /* body already consumed or unreadable */
  }

  // 408/409/429 and every 5xx are transient. 401/403 mean the key is wrong,
  // which the *next* provider may well not be — so those fail over too.
  const retryable =
    response.status === 401 ||
    response.status === 403 ||
    response.status === 408 ||
    response.status === 409 ||
    response.status === 429 ||
    response.status >= 500;

  return new AiProviderError(
    `${provider} returned ${response.status}${detail ? `: ${detail}` : ''}`,
    provider,
    response.status,
    retryable,
  );
}

/** Wraps a network-level failure, which is always worth failing over. */
export function connectionFailure(error: unknown, provider: string): AiProviderError {
  if (error instanceof AiProviderError) return error;
  const message = error instanceof Error ? error.message : 'connection failed';
  return new AiProviderError(`${provider}: ${message}`, provider, null, true);
}
