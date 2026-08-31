'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  AlertTriangle, ArrowUp, Check, Loader2, Mic, MicOff, RotateCcw, Search, Sparkles, Square,
} from 'lucide-react';

import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  /** What the assistant actually did to answer — shown, not hidden. */
  trace?: { tool: string; summary: string; count?: number }[];
}

interface AssistantChatProps {
  endpoint: string;
  placeholder: string;
  suggestions: string[];
  emptyTitle: string;
  emptyBody: string;
  disclosure: string;
  className?: string;
}

/**
 * The assistant conversation.
 *
 * Two things are deliberate here. The progress line ("Searching the
 * catalogue…") appears the moment a tool runs, so the wait is legible instead
 * of blank. And every answer carries an expandable record of the lookups behind
 * it — if the assistant says a price, you can see it went and read it.
 */
export function AssistantChat({
  endpoint,
  placeholder,
  suggestions,
  emptyTitle,
  emptyBody,
  disclosure,
  className,
}: AssistantChatProps) {
  const [messages, setMessages] = React.useState<ChatMessage[]>([]);
  const [input, setInput] = React.useState('');
  const [streaming, setStreaming] = React.useState(false);
  const [steps, setSteps] = React.useState<string[]>([]);
  const [error, setError] = React.useState<string | null>(null);

  const abortRef = React.useRef<AbortController | null>(null);
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const inputRef = React.useRef<HTMLTextAreaElement>(null);

  React.useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, steps, streaming]);

  async function send(text: string) {
    const question = text.trim();
    if (!question || streaming) return;

    const next: ChatMessage[] = [...messages, { role: 'user', content: question }];
    setMessages(next);
    setInput('');
    setError(null);
    setSteps([]);
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          messages: next.map(({ role, content }) => ({ role, content })),
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const detail = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(detail?.error ?? 'The assistant is unavailable right now.');
      }
      if (!res.body) throw new Error('No response from the assistant.');

      // Start an empty assistant bubble and fill it as tokens arrive.
      setMessages((prev) => [...prev, { role: 'assistant', content: '' }]);

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split('\n\n');
        buffer = chunks.pop() ?? '';

        for (const chunk of chunks) {
          if (!chunk.startsWith('data: ')) continue;
          let event: { type: string; value?: string; trace?: ChatMessage['trace'] };
          try {
            event = JSON.parse(chunk.slice(6));
          } catch {
            continue;
          }

          if (event.type === 'step' && event.value) {
            setSteps((prev) => (prev.includes(event.value!) ? prev : [...prev, event.value!]));
          } else if (event.type === 'text' && event.value) {
            setMessages((prev) => {
              const copy = [...prev];
              const last = copy[copy.length - 1];
              if (last?.role === 'assistant') {
                copy[copy.length - 1] = { ...last, content: last.content + event.value };
              }
              return copy;
            });
          } else if (event.type === 'trace' && event.trace) {
            setMessages((prev) => {
              const copy = [...prev];
              const last = copy[copy.length - 1];
              if (last?.role === 'assistant') {
                copy[copy.length - 1] = { ...last, trace: event.trace };
              }
              return copy;
            });
          } else if (event.type === 'error' && event.value) {
            setError(event.value);
          }
        }
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') {
        setError(e instanceof Error ? e.message : 'Something went wrong.');
        // Drop the empty bubble so the transcript is not left mid-sentence.
        setMessages((prev) =>
          prev[prev.length - 1]?.role === 'assistant' && !prev[prev.length - 1].content
            ? prev.slice(0, -1)
            : prev,
        );
      }
    } finally {
      setStreaming(false);
      setSteps([]);
      abortRef.current = null;
    }
  }

  function stop() {
    abortRef.current?.abort();
    setStreaming(false);
    setSteps([]);
  }

  function reset() {
    stop();
    setMessages([]);
    setError(null);
    inputRef.current?.focus();
  }

  return (
    <div className={cn('flex h-full min-h-0 flex-col', className)}>
      <div ref={scrollRef} className="flex-1 overflow-y-auto scrollbar-thin">
        {messages.length === 0 ? (
          <div className="px-1 py-6">
            <div className="flex size-11 items-center justify-center rounded-xl bg-primary-soft">
              <Sparkles className="size-5 text-primary" aria-hidden="true" />
            </div>
            <h2 className="mt-4 font-display text-xl font-bold">{emptyTitle}</h2>
            <p className="mt-1.5 max-w-md text-sm text-muted-foreground">{emptyBody}</p>

            <ul className="mt-5 space-y-2">
              {suggestions.map((suggestion) => (
                <li key={suggestion}>
                  <button
                    type="button"
                    onClick={() => void send(suggestion)}
                    className="flex w-full items-center gap-2.5 rounded-lg border bg-card px-3.5 py-2.5 text-left text-sm transition-colors hover:border-primary/30 hover:bg-muted/50"
                  >
                    <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    {suggestion}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <ul className="space-y-5 py-4" aria-live="polite">
            {messages.map((message, index) => (
              <li key={index}>
                {message.role === 'user' ? (
                  <div className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl rounded-br-md bg-primary px-4 py-2.5 text-sm text-primary-foreground">
                      {message.content}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <MessageBody content={message.content} />
                    {message.trace && message.trace.length > 0 && (
                      <TracePanel trace={message.trace} />
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

        {streaming && steps.length > 0 && (
          <div className="mb-4 space-y-1.5 rounded-xl border bg-muted/40 p-3.5">
            {steps.map((step, i) => (
              <p key={step} className="flex items-center gap-2 text-sm text-muted-foreground">
                {i === steps.length - 1 ? (
                  <Loader2 className="size-3.5 shrink-0 animate-spin text-primary" aria-hidden="true" />
                ) : (
                  <Check className="size-3.5 shrink-0 text-success" aria-hidden="true" />
                )}
                {step}
                {i < steps.length - 1 ? '' : '…'}
              </p>
            ))}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/8 p-3.5 text-sm text-destructive"
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </div>

      <div className="border-t pt-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send(input);
          }}
          className="relative"
        >
          <Textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void send(input);
              }
            }}
            placeholder={placeholder}
            rows={2}
            maxLength={2000}
            disabled={streaming}
            aria-label="Message the assistant"
            className="resize-none pr-24"
          />

          <div className="absolute bottom-2 right-2 flex items-center gap-1">
            <VoiceInput
              disabled={streaming}
              onResult={(text) => setInput((prev) => (prev ? `${prev} ${text}` : text))}
            />
            {streaming ? (
              <Button type="button" size="icon-sm" variant="outline" onClick={stop} aria-label="Stop">
                <Square className="size-3.5" />
              </Button>
            ) : (
              <Button type="submit" size="icon-sm" disabled={!input.trim()} aria-label="Send">
                <ArrowUp className="size-4" />
              </Button>
            )}
          </div>
        </form>

        <div className="mt-2 flex items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">{disclosure}</p>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={reset}
              className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            >
              <RotateCcw className="size-3" /> New chat
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Minimal markdown: paragraphs, bullets, bold, and internal links rendered as
 * real navigation. Deliberately not a full markdown engine — the model is told
 * to write plainly, and anything richer would be an injection surface.
 */
function MessageBody({ content }: { content: string }) {
  if (!content) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
        Thinking
      </p>
    );
  }

  const blocks = content.split(/\n{2,}/);

  return (
    <div className="space-y-3 text-sm leading-relaxed">
      {blocks.map((block, i) => {
        const lines = block.split('\n');
        const isList = lines.every((line) => /^\s*[-*]\s+/.test(line));

        if (isList) {
          return (
            <ul key={i} className="space-y-1.5">
              {lines.map((line, j) => (
                <li key={j} className="flex gap-2">
                  <span className="mt-2 size-1 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                  <span>{renderInline(line.replace(/^\s*[-*]\s+/, ''))}</span>
                </li>
              ))}
            </ul>
          );
        }

        return <p key={i}>{renderInline(block)}</p>;
      })}
    </div>
  );
}

function renderInline(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // [label](/internal/path) or **bold**
  const pattern = /\[([^\]]+)\]\((\/[^)\s]*)\)|\*\*([^*]+)\*\*/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) nodes.push(text.slice(last, match.index));

    if (match[1] && match[2]) {
      nodes.push(
        <Link
          key={key++}
          href={match[2]}
          className="font-medium text-primary underline underline-offset-2 hover:no-underline"
        >
          {match[1]}
        </Link>,
      );
    } else if (match[3]) {
      nodes.push(
        <strong key={key++} className="font-semibold">
          {match[3]}
        </strong>,
      );
    }
    last = pattern.lastIndex;
  }

  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

/** What the assistant did, in the shopper's words rather than tool names. */
function TracePanel({ trace }: { trace: NonNullable<ChatMessage['trace']> }) {
  const [open, setOpen] = React.useState(false);

  return (
    <div className="rounded-lg border bg-muted/30">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-muted-foreground hover:text-foreground"
      >
        <Sparkles className="size-3.5" aria-hidden="true" />
        {trace.length} lookup{trace.length === 1 ? '' : 's'} behind this answer
        <span className="ml-auto">{open ? 'Hide' : 'Show'}</span>
      </button>

      {open && (
        <ul className="space-y-1.5 border-t px-3 py-2.5">
          {trace.map((entry, i) => (
            <li key={i} className="flex items-center gap-2 text-xs text-muted-foreground">
              <Check className="size-3 shrink-0 text-success" aria-hidden="true" />
              {entry.summary}
              {typeof entry.count === 'number' && (
                <Badge variant="muted" className="ml-auto tabular-nums">
                  {entry.count}
                </Badge>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Voice input                                                                 */
/*                                                                             */
/* Uses the browser's own speech recognition where it exists, so nothing is     */
/* uploaded anywhere and there is no extra dependency. The button simply does   */
/* not render where the API is unavailable.                                    */
/* -------------------------------------------------------------------------- */

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

export function VoiceInput({
  onResult,
  disabled,
}: {
  onResult: (text: string) => void;
  disabled?: boolean;
}) {
  const [supported, setSupported] = React.useState(false);
  const [listening, setListening] = React.useState(false);
  const recognitionRef = React.useRef<SpeechRecognitionLike | null>(null);

  React.useEffect(() => {
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    setSupported(Boolean(w.SpeechRecognition ?? w.webkitSpeechRecognition));
  }, []);

  if (!supported) return null;

  function toggle() {
    if (listening) {
      recognitionRef.current?.stop();
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Recognition = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Recognition) return;

    const recognition = new Recognition();
    recognition.lang = navigator.language || 'en-US';
    recognition.interimResults = false;
    recognition.continuous = false;

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript;
      if (transcript) onResult(transcript.trim());
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);

    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  }

  return (
    <Button
      type="button"
      size="icon-sm"
      variant={listening ? 'default' : 'ghost'}
      onClick={toggle}
      disabled={disabled}
      aria-label={listening ? 'Stop listening' : 'Speak your question'}
      aria-pressed={listening}
    >
      {listening ? <MicOff className="size-4" /> : <Mic className="size-4" />}
    </Button>
  );
}
