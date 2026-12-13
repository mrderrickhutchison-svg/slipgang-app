-- Create the storage bucket for bet slip screenshots (private)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'bet-screenshots',
  'bet-screenshots',
  false,
  10485760, -- 10 MB
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic']
)
ON CONFLICT (id) DO NOTHING;

-- RLS policies: users can only touch files in their own folder (userid/...)
CREATE POLICY "Users upload own screenshots"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'bet-screenshots'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "Users view own screenshots"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'bet-screenshots'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "Users delete own screenshots"
  ON storage.objects FOR DELETE
  USING (
    bucket_id = 'bet-screenshots'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
