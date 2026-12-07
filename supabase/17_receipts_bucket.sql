-- 17: Storage for receipt photos (fixes "Receipt upload failed: Bucket not found"). Safe to re-run.
--
-- Private bucket "receipts". Each photo is saved at {user_id}/{random}.jpg, and people can only
-- see, add, replace or delete photos in their own folder. The app shows them through signed
-- links that expire after an hour. Images only, max 2 MB (the app shrinks photos before upload).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Users see their own receipts" on storage.objects;
create policy "Users see their own receipts"
  on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Users upload receipts into their own folder" on storage.objects;
create policy "Users upload receipts into their own folder"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Users replace their own receipts" on storage.objects;
create policy "Users replace their own receipts"
  on storage.objects for update to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Users delete their own receipts" on storage.objects;
create policy "Users delete their own receipts"
  on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
