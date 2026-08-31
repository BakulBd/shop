'use client';

import * as React from 'react';
import Image from 'next/image';
import { GripVertical, ImagePlus, Loader2, Star, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';

import { cn } from '@/lib/utils';
import { uploadImage, validateImage, type BucketName } from '@/lib/storage';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';

export interface UploadedImage {
  image_url: string;
  storage_path?: string | null;
  alt_text?: string | null;
}

interface ImageUploaderProps {
  value: UploadedImage[];
  onChange: (images: UploadedImage[]) => void;
  bucket: BucketName;
  /** First path segment — must be the caller's user id or one of their shop ids. */
  folder: string;
  subfolder?: string;
  max?: number;
  disabled?: boolean;
  /** Single-image mode for logos, banners and avatars. */
  single?: boolean;
  label?: string;
  hint?: string;
  aspect?: 'square' | 'wide';
}

/**
 * Multi-image uploader with preview, reordering and deletion.
 *
 * Files go straight from the browser to Supabase Storage; the storage policy
 * rejects any path outside the caller's own folder, so a forged `folder` prop
 * fails at the server rather than silently succeeding.
 */
export function ImageUploader({
  value,
  onChange,
  bucket,
  folder,
  subfolder,
  max = 10,
  disabled,
  single = false,
  label,
  hint,
  aspect = 'square',
}: ImageUploaderProps) {
  const [uploading, setUploading] = React.useState(false);
  const [progress, setProgress] = React.useState(0);
  const [dragOver, setDragOver] = React.useState(false);
  const [dragIndex, setDragIndex] = React.useState<number | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);

  const limit = single ? 1 : max;
  const full = value.length >= limit;

  async function handleFiles(files: FileList | File[]) {
    const list = Array.from(files);
    if (!list.length) return;

    const room = limit - value.length;
    if (room <= 0) {
      toast.error(single ? 'Remove the current image first.' : `You can upload up to ${limit} images.`);
      return;
    }

    const batch = list.slice(0, room);
    if (batch.length < list.length) {
      toast.warning(`Only the first ${batch.length} image(s) were used — the limit is ${limit}.`);
    }

    for (const file of batch) {
      const problem = validateImage(file, bucket);
      if (problem) {
        toast.error(`${file.name}: ${problem}`);
        return;
      }
    }

    setUploading(true);
    setProgress(0);
    const uploaded: UploadedImage[] = [];

    try {
      for (const [i, file] of batch.entries()) {
        const { url, path } = await uploadImage(file, bucket, folder, subfolder);
        uploaded.push({ image_url: url, storage_path: path, alt_text: null });
        setProgress(Math.round(((i + 1) / batch.length) * 100));
      }
      onChange(single ? uploaded : [...value, ...uploaded]);
      toast.success(`${uploaded.length} image${uploaded.length === 1 ? '' : 's'} uploaded`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Upload failed.');
      // Anything that made it up before the failure is still usable.
      if (uploaded.length) onChange(single ? uploaded : [...value, ...uploaded]);
    } finally {
      setUploading(false);
      setProgress(0);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  function remove(index: number) {
    onChange(value.filter((_, i) => i !== index));
  }

  function makePrimary(index: number) {
    if (index === 0) return;
    const next = [...value];
    const [item] = next.splice(index, 1);
    onChange([item, ...next]);
  }

  function onDrop(index: number) {
    if (dragIndex === null || dragIndex === index) return;
    const next = [...value];
    const [item] = next.splice(dragIndex, 1);
    next.splice(index, 0, item);
    onChange(next);
    setDragIndex(null);
  }

  return (
    <div>
      {label && <p className="mb-1.5 text-sm font-medium">{label}</p>}

      {value.length > 0 && (
        <ul
          className={cn(
            'mb-3 grid gap-3',
            single ? 'grid-cols-1' : 'grid-cols-3 sm:grid-cols-4 lg:grid-cols-5',
          )}
        >
          {value.map((image, index) => (
            <li
              key={`${image.image_url}-${index}`}
              draggable={!single && !disabled}
              onDragStart={() => setDragIndex(index)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => onDrop(index)}
              className={cn(
                'group relative overflow-hidden rounded-lg border bg-muted',
                aspect === 'wide' ? 'aspect-[16/6]' : 'aspect-square',
                dragIndex === index && 'opacity-50',
              )}
            >
              <Image
                src={image.image_url}
                alt={image.alt_text ?? ''}
                fill
                sizes="200px"
                className="object-cover"
              />

              {!single && index === 0 && (
                <span className="absolute left-1.5 top-1.5 rounded bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground">
                  Main
                </span>
              )}

              {!disabled && (
                <div className="absolute inset-0 flex items-center justify-center gap-1 bg-foreground/50 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                  {!single && (
                    <>
                      <button
                        type="button"
                        onClick={() => makePrimary(index)}
                        className="rounded-md bg-background/90 p-1.5 hover:bg-background"
                        aria-label="Make this the main image"
                        title="Make main"
                      >
                        <Star className="size-3.5" />
                      </button>
                      <span
                        className="cursor-grab rounded-md bg-background/90 p-1.5"
                        aria-hidden="true"
                        title="Drag to reorder"
                      >
                        <GripVertical className="size-3.5" />
                      </span>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => remove(index)}
                    className="rounded-md bg-background/90 p-1.5 text-destructive hover:bg-background"
                    aria-label="Remove image"
                    title="Remove"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {!full && !disabled && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            if (e.dataTransfer.files.length) void handleFiles(e.dataTransfer.files);
          }}
          className={cn(
            'flex flex-col items-center justify-center rounded-lg border-2 border-dashed p-6 text-center transition-colors',
            dragOver ? 'border-primary bg-primary-soft/40' : 'border-input',
          )}
        >
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif"
            multiple={!single}
            onChange={(e) => e.target.files && void handleFiles(e.target.files)}
            className="sr-only"
            id={`upload-${bucket}-${folder}`}
            disabled={uploading}
          />

          {uploading ? (
            <div className="w-full max-w-xs">
              <Loader2 className="mx-auto size-5 animate-spin text-primary" aria-hidden="true" />
              <Progress value={progress} className="mt-3" />
              <p className="mt-2 text-xs text-muted-foreground">Uploading… {progress}%</p>
            </div>
          ) : (
            <>
              <ImagePlus className="size-6 text-muted-foreground" aria-hidden="true" />
              <p className="mt-2 text-sm font-medium">Drag images here, or</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-2"
                onClick={() => inputRef.current?.click()}
              >
                <Upload className="size-4" />
                Choose file{single ? '' : 's'}
              </Button>
              <p className="mt-2 text-xs text-muted-foreground">
                {hint ?? `JPG, PNG, WebP or AVIF · up to ${limit} image${limit === 1 ? '' : 's'}`}
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
