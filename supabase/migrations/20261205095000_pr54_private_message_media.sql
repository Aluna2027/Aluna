begin;

-- Browser reads go through the participant- and block-checked message route.
create policy "Aluna message media handler required" on storage.objects as restrictive for select to authenticated
using (bucket_id <> 'message-media');

commit;
