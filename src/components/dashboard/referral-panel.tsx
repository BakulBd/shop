'use client';

import * as React from 'react';
import { Check, Copy, Loader2, Share2 } from 'lucide-react';
import { toast } from 'sonner';

import { claimReferral, getMyReferralCode } from '@/lib/actions/engagement';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

/**
 * Inviting people, and claiming an invitation.
 *
 * The code is fetched on demand rather than rendered by the server, because
 * generating one is a write and a page render should not have side effects.
 */
export function ReferralPanel() {
  const [code, setCode] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const [claim, setClaim] = React.useState('');
  const [claiming, setClaiming] = React.useState(false);

  async function reveal() {
    setLoading(true);
    const result = await getMyReferralCode();
    setLoading(false);
    if (result.ok) setCode(result.data.code);
    else toast.error(result.error);
  }

  async function copy() {
    if (!code) return;
    const link = `${window.location.origin}/register?ref=${code}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
      toast.success('Invite link copied');
    } catch {
      // Clipboard is blocked in some contexts; showing the link is the fallback.
      toast.info(link);
    }
  }

  async function submitClaim(event: React.FormEvent) {
    event.preventDefault();
    setClaiming(true);
    const result = await claimReferral(claim);
    setClaiming(false);
    if (result.ok) {
      toast.success(result.message ?? 'Referral applied');
      setClaim('');
    } else {
      toast.error(result.error);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Share2 className="size-4" /> Invite someone
        </CardTitle>
        <CardDescription>
          They get points for joining; you get points when they place their first order — not when
          they sign up, which is what keeps this a referral programme rather than a signup farm.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        {code ? (
          <div className="flex flex-wrap items-center gap-2">
            <code className="rounded-lg border bg-muted px-3 py-2 font-mono text-sm font-semibold tracking-wider">
              {code}
            </code>
            <Button variant="outline" size="sm" onClick={() => void copy()}>
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
              Copy invite link
            </Button>
          </div>
        ) : (
          <Button variant="outline" size="sm" onClick={() => void reveal()} disabled={loading}>
            {loading && <Loader2 className="size-4 animate-spin" />}
            Show my invite code
          </Button>
        )}

        <form onSubmit={submitClaim} className="border-t pt-4">
          <Label htmlFor="referral-claim">Have a code from someone?</Label>
          <div className="mt-1.5 flex gap-2">
            <Input
              id="referral-claim"
              value={claim}
              onChange={(event) => setClaim(event.target.value.toUpperCase())}
              placeholder="ABCD123"
              maxLength={16}
              className="max-w-[12rem] font-mono tracking-wider"
            />
            <Button type="submit" variant="outline" disabled={claiming || claim.length < 4}>
              {claiming && <Loader2 className="size-4 animate-spin" />}
              Apply
            </Button>
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">
            One code per account, and only on an account newer than the person who invited you.
          </p>
        </form>
      </CardContent>
    </Card>
  );
}
