'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Camera, Loader2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { initials } from '@/lib/utils';
import { updateProfile } from '@/lib/actions/account';
import { changePassword } from '@/lib/actions/auth';
import { uploadImage, BUCKETS } from '@/lib/storage';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FormError, FormField } from '@/components/ui/form-field';
import type { Profile } from '@/types/database';

export function ProfileForm({ profile }: { profile: Profile }) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const [avatarUrl, setAvatarUrl] = React.useState(profile.avatar_url);
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string[]>>({});
  const fileRef = React.useRef<HTMLInputElement>(null);

  async function onAvatarChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    setUploading(true);
    try {
      // Storage policy only permits writes inside the caller's own uuid folder.
      const { url } = await uploadImage(file, BUCKETS.avatars, profile.id);
      setAvatarUrl(url);
      toast.success('Photo uploaded — save to apply it.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Upload failed.');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    setPending(true);
    setError(null);
    setFieldErrors({});

    const formData = new FormData(event.currentTarget);
    formData.set('avatar_url', avatarUrl ?? '');

    const result = await updateProfile(null, formData);

    if (result.ok) {
      toast.success(result.message ?? 'Profile updated');
      router.refresh();
    } else {
      setError(result.error);
      setFieldErrors(result.fieldErrors ?? {});
    }
    setPending(false);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Your details</CardTitle>
        <CardDescription>
          This is what vendors see on your orders. Your email is managed by your sign-in method.
        </CardDescription>
      </CardHeader>

      <CardContent>
        <form onSubmit={onSubmit} className="space-y-5" noValidate>
          <FormError message={error} />

          <div className="flex items-center gap-4">
            <Avatar className="size-16">
              {avatarUrl && <AvatarImage src={avatarUrl} alt="" />}
              <AvatarFallback className="text-base">{initials(profile.full_name)}</AvatarFallback>
            </Avatar>

            <div className="flex flex-wrap gap-2">
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif"
                onChange={onAvatarChange}
                className="sr-only"
                id="avatar-input"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fileRef.current?.click()}
                disabled={uploading || pending}
              >
                {uploading ? <Loader2 className="size-4 animate-spin" /> : <Camera className="size-4" />}
                {avatarUrl ? 'Change photo' : 'Upload photo'}
              </Button>
              {avatarUrl && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setAvatarUrl(null)}
                  disabled={uploading || pending}
                >
                  <Trash2 className="size-4" /> Remove
                </Button>
              )}
              <p className="w-full text-xs text-muted-foreground">JPG, PNG or WebP. Up to 2 MB.</p>
            </div>
          </div>

          <FormField id="full_name" label="Full name" error={fieldErrors.full_name} required>
            <Input name="full_name" defaultValue={profile.full_name ?? ''} autoComplete="name" required disabled={pending} />
          </FormField>

          <FormField
            id="email-readonly"
            label="Email"
            hint="Contact support to change the email on your account."
          >
            <Input value={profile.email ?? ''} readOnly disabled className="bg-muted" />
          </FormField>

          <FormField id="phone" label="Phone" error={fieldErrors.phone} hint="Used by couriers for delivery.">
            <Input name="phone" type="tel" defaultValue={profile.phone ?? ''} autoComplete="tel" disabled={pending} />
          </FormField>

          <Button type="submit" loading={pending} loadingText="Saving…">
            Save changes
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

export function ChangePasswordForm() {
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string[]>>({});
  const formRef = React.useRef<HTMLFormElement>(null);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    setPending(true);
    setError(null);
    setFieldErrors({});

    const result = await changePassword(null, new FormData(event.currentTarget));

    if (result.ok) {
      toast.success(result.message ?? 'Password updated');
      formRef.current?.reset();
    } else {
      setError(result.error);
      setFieldErrors(result.fieldErrors ?? {});
    }
    setPending(false);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Change password</CardTitle>
        <CardDescription>
          We ask for your current password first, so a stolen session cannot lock you out.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form ref={formRef} onSubmit={onSubmit} className="space-y-4" noValidate>
          <FormError message={error} />

          <FormField id="current_password" label="Current password" error={fieldErrors.current_password} required>
            <Input name="current_password" type="password" autoComplete="current-password" required disabled={pending} />
          </FormField>

          <FormField
            id="new_password"
            label="New password"
            error={fieldErrors.password}
            hint="At least 8 characters, with a letter and a number."
            required
          >
            <Input name="password" type="password" autoComplete="new-password" required disabled={pending} />
          </FormField>

          <FormField id="confirm_password" label="Confirm new password" error={fieldErrors.confirm_password} required>
            <Input name="confirm_password" type="password" autoComplete="new-password" required disabled={pending} />
          </FormField>

          <Button type="submit" loading={pending} loadingText="Updating…">
            Update password
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
