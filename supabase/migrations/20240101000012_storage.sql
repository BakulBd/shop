-- ============================================================================
-- Bazario — 0012 · Storage buckets & policies
-- ============================================================================
-- Path conventions (the first folder segment is the authorization key):
--   avatars/<user_id>/<file>
--   shop-images/<shop_id>/<file>
--   product-images/<shop_id>/<product_id>/<file>
--   category-images/<file>          (admin)
--   banners/<file>                  (admin)
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars',        'avatars',        true, 2097152,
    array['image/jpeg','image/png','image/webp','image/avif']),
  ('shop-images',    'shop-images',    true, 5242880,
    array['image/jpeg','image/png','image/webp','image/avif']),
  ('product-images', 'product-images', true, 5242880,
    array['image/jpeg','image/png','image/webp','image/avif']),
  ('category-images','category-images',true, 2097152,
    array['image/jpeg','image/png','image/webp','image/avif','image/svg+xml']),
  ('banners',        'banners',        true, 5242880,
    array['image/jpeg','image/png','image/webp','image/avif'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Does the first path segment name a shop owned by the caller?
create or replace function public.storage_folder_is_my_shop(p_name text)
returns boolean language plpgsql stable security definer set search_path = ''
as $$
declare v_id uuid;
begin
  begin
    v_id := (storage.foldername(p_name))[1]::uuid;
  exception when others then
    return false;   -- non-uuid first segment
  end;
  return public.owns_shop(v_id);
end; $$;
grant execute on function public.storage_folder_is_my_shop(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Read: every bucket above is public-read (product photos on a storefront).
-- ---------------------------------------------------------------------------
drop policy if exists "bazario public read" on storage.objects;
create policy "bazario public read" on storage.objects for select to anon, authenticated
  using (bucket_id in ('avatars','shop-images','product-images','category-images','banners'));

-- ---------------------------------------------------------------------------
-- Avatars — a user may only write inside their own uuid folder.
-- ---------------------------------------------------------------------------
drop policy if exists "bazario avatars write" on storage.objects;
create policy "bazario avatars write" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "bazario avatars update" on storage.objects;
create policy "bazario avatars update" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "bazario avatars delete" on storage.objects;
create policy "bazario avatars delete" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------------------
-- Shop & product images — scoped to the vendor's own shop folder.
-- This is what stops vendor A from overwriting vendor B's photos.
-- ---------------------------------------------------------------------------
drop policy if exists "bazario shop assets write" on storage.objects;
create policy "bazario shop assets write" on storage.objects for insert to authenticated
  with check (
    bucket_id in ('shop-images','product-images')
    and (public.storage_folder_is_my_shop(name) or public.has_permission('products.write')));

drop policy if exists "bazario shop assets update" on storage.objects;
create policy "bazario shop assets update" on storage.objects for update to authenticated
  using (
    bucket_id in ('shop-images','product-images')
    and (public.storage_folder_is_my_shop(name) or public.has_permission('products.write')))
  with check (
    bucket_id in ('shop-images','product-images')
    and (public.storage_folder_is_my_shop(name) or public.has_permission('products.write')));

drop policy if exists "bazario shop assets delete" on storage.objects;
create policy "bazario shop assets delete" on storage.objects for delete to authenticated
  using (
    bucket_id in ('shop-images','product-images')
    and (public.storage_folder_is_my_shop(name) or public.has_permission('products.write')));

-- ---------------------------------------------------------------------------
-- Platform artwork — admins only.
-- ---------------------------------------------------------------------------
drop policy if exists "bazario platform assets write" on storage.objects;
create policy "bazario platform assets write" on storage.objects for all to authenticated
  using (
    (bucket_id = 'category-images' and public.has_permission('categories.write'))
    or (bucket_id = 'banners' and public.has_permission('banners.write')))
  with check (
    (bucket_id = 'category-images' and public.has_permission('categories.write'))
    or (bucket_id = 'banners' and public.has_permission('banners.write')));
