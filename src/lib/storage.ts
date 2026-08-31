'use client';

import { createClient } from '@/lib/supabase/client';

/**
 * Client-side uploads to Supabase Storage.
 *
 * Validation here is for fast feedback only — the real limits are the bucket's
 * `file_size_limit` / `allowed_mime_types` and the storage RLS policies, which
 * scope every path to the uploader's own user or shop folder.
 */

export const BUCKETS = {
  avatars: 'avatars',
  shop: 'shop-images',
  product: 'product-images',
  category: 'category-images',
  banner: 'banners',
} as const;

export type BucketName = (typeof BUCKETS)[keyof typeof BUCKETS];

const MAX_SIZE: Record<BucketName, number> = {
  avatars: 2 * 1024 * 1024,
  'shop-images': 5 * 1024 * 1024,
  'product-images': 5 * 1024 * 1024,
  'category-images': 2 * 1024 * 1024,
  banners: 5 * 1024 * 1024,
};

const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];

export interface UploadResult {
  url: string;
  path: string;
}

export function validateImage(file: File, bucket: BucketName): string | null {
  if (!ALLOWED.includes(file.type)) {
    return 'Use a JPG, PNG, WebP or AVIF image.';
  }
  const max = MAX_SIZE[bucket];
  if (file.size > max) {
    return `That image is ${(file.size / 1024 / 1024).toFixed(1)} MB. The limit is ${max / 1024 / 1024} MB.`;
  }
  return null;
}

function extensionFor(file: File): string {
  const fromName = file.name.split('.').pop()?.toLowerCase();
  if (fromName && /^(jpe?g|png|webp|avif)$/.test(fromName)) return fromName;
  return file.type.split('/')[1] ?? 'jpg';
}

/**
 * @param folder The first path segment. Storage policies require this to be
 *   the uploader's own user id (avatars) or one of their shop ids.
 */
export async function uploadImage(
  file: File,
  bucket: BucketName,
  folder: string,
  subfolder?: string,
): Promise<UploadResult> {
  const problem = validateImage(file, bucket);
  if (problem) throw new Error(problem);

  const supabase = createClient();
  const name = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.${extensionFor(file)}`;
  const path = [folder, subfolder, name].filter(Boolean).join('/');

  const { error } = await supabase.storage.from(bucket).upload(path, file, {
    cacheControl: '31536000',
    upsert: false,
    contentType: file.type,
  });

  if (error) {
    if (/row-level security|Unauthorized|403/i.test(error.message)) {
      throw new Error('You do not have permission to upload here.');
    }
    if (/exceeded the maximum allowed size|Payload too large/i.test(error.message)) {
      throw new Error('That image is too large.');
    }
    throw new Error('The upload failed. Check your connection and try again.');
  }

  const {
    data: { publicUrl },
  } = supabase.storage.from(bucket).getPublicUrl(path);

  return { url: publicUrl, path };
}

export async function deleteImage(bucket: BucketName, path: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.storage.from(bucket).remove([path]);
  // A missing object is not worth surfacing — the caller wanted it gone.
  if (error && !/not found/i.test(error.message)) {
    throw new Error('Could not remove that image.');
  }
}

/** Derives the storage path back out of a public URL, for cleanup. */
export function pathFromPublicUrl(url: string, bucket: BucketName): string | null {
  const marker = `/storage/v1/object/public/${bucket}/`;
  const index = url.indexOf(marker);
  return index === -1 ? null : decodeURIComponent(url.slice(index + marker.length));
}
