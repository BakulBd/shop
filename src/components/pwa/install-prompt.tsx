'use client';

import * as React from 'react';
import { Download, Share, SquarePlus, X } from 'lucide-react';

import { Button } from '@/components/ui/button';

/**
 * "Install this app".
 *
 * Two browsers, two entirely different mechanics:
 *
 *   Android / desktop Chrome & Edge — fire `beforeinstallprompt`, which can be
 *     captured and replayed later from a button of our own. That event only
 *     fires once the browser's own install criteria are met, so the button
 *     appearing at all is proof the app is installable.
 *
 *   iOS Safari — has no such event and never will. The only route is Share →
 *     Add to Home Screen, so all we can do is say so, and only to the people it
 *     applies to. Showing those instructions on Android would be nonsense.
 *
 * Either way this is dismissible and stays dismissed. A banner that returns
 * every visit is an advert, not an offer.
 */

const DISMISSED_KEY = 'bazario.install-dismissed.v1';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    // Safari's own flag, which predates the standard media query.
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isIosSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) ||
    // iPadOS reports as a Mac, and is only distinguishable by touch support.
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const webkit = /WebKit/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  return ios && webkit;
}

export function InstallPrompt() {
  const [deferred, setDeferred] = React.useState<InstallPromptEvent | null>(null);
  const [showIosHint, setShowIosHint] = React.useState(false);
  const [dismissed, setDismissed] = React.useState(true);

  React.useEffect(() => {
    // Already installed, or previously dismissed — say nothing.
    if (isStandalone()) return;
    try {
      if (window.localStorage.getItem(DISMISSED_KEY)) return;
    } catch {
      /* storage blocked; treat as not dismissed */
    }
    setDismissed(false);

    const onPrompt = (event: Event) => {
      // Suppressing the browser's own banner is what lets us offer it at a
      // sensible moment instead of on top of the first page they see.
      event.preventDefault();
      setDeferred(event as InstallPromptEvent);
    };

    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', () => setDeferred(null));

    // Safari gets the manual instructions, after a delay, so it is never the
    // first thing a new visitor reads.
    if (isIosSafari()) {
      const timer = window.setTimeout(() => setShowIosHint(true), 20000);
      return () => {
        window.clearTimeout(timer);
        window.removeEventListener('beforeinstallprompt', onPrompt);
      };
    }

    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  function dismiss() {
    setDismissed(true);
    setDeferred(null);
    setShowIosHint(false);
    try {
      window.localStorage.setItem(DISMISSED_KEY, String(Date.now()));
    } catch {
      /* nothing to do; it will simply offer again next visit */
    }
  }

  async function install() {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice;
    // The event is single-use, whatever the shopper chose.
    setDeferred(null);
    dismiss();
  }

  if (dismissed || (!deferred && !showIosHint)) return null;

  return (
    <div
      role="dialog"
      aria-label="Install this app"
      className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-md rounded-xl border bg-card p-4 shadow-lg sm:inset-x-auto sm:right-4"
    >
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
          <Download className="size-5" aria-hidden="true" />
        </span>

        <div className="min-w-0 flex-1">
          <p className="font-semibold">Install the app</p>

          {deferred ? (
            <>
              <p className="mt-0.5 text-sm text-muted-foreground">
                Add it to your home screen for a full-screen app that opens instantly and keeps
                your basket between visits.
              </p>
              <div className="mt-3 flex gap-2">
                <Button size="sm" onClick={() => void install()}>
                  Install
                </Button>
                <Button size="sm" variant="ghost" onClick={dismiss}>
                  Not now
                </Button>
              </div>
            </>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground">
              Tap{' '}
              <Share className="inline size-3.5 align-[-2px]" aria-label="the Share button" /> in
              Safari&rsquo;s toolbar, then{' '}
              <SquarePlus className="inline size-3.5 align-[-2px]" aria-hidden="true" />{' '}
              <strong className="font-medium text-foreground">Add to Home Screen</strong>.
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss"
          className="-mr-1 -mt-1 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}
