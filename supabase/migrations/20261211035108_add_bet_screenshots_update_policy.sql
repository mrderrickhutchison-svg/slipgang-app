-- bet-screenshots had INSERT/SELECT/DELETE but no UPDATE policy, so an
-- upsert (file replacement at an existing path) would silently fail even
-- though the owning user has every other permission on that object.
-- Matches the same ownership predicate as the existing three policies.
-- UPDATE policies need both USING (can they see/target the existing row)
-- and WITH CHECK (is the resulting row still theirs).
create policy "Users update own screenshots" on storage.objects
  for update
  using (bucket_id = 'bet-screenshots' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'bet-screenshots' and (storage.foldername(name))[1] = auth.uid()::text);
