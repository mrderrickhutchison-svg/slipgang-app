# notify-pick-dropped

Sends a push notification (and records an `alerts` row) to every other member
of a gang when someone drops a pick or a batch.

This function is triggered by two **Database Webhooks**, which aren't
something a SQL migration can create on their own (they provision a
`supabase_functions` schema/trigger the platform manages) - set these up once
in the dashboard:

1. Go to **Database → Webhooks** in the Supabase dashboard.
2. **Create a new webhook**, name it `notify-standalone-pick-dropped`:
   - Table: `public.picks`
   - Events: `Insert`
   - Type: `Supabase Edge Function`
   - Edge Function: `notify-pick-dropped`
   - HTTP method: `POST`
3. **Create a second webhook**, name it `notify-batch-dropped`:
   - Table: `public.batches`
   - Events: `Insert`
   - Type: `Supabase Edge Function`
   - Edge Function: `notify-pick-dropped`
   - HTTP method: `POST`

Both webhooks point at the same function; it branches on the `table` field
in the payload. A pick that's part of a batch (`batch_id` is set) is
skipped by the picks webhook, since the batches webhook sends one
notification for the whole batch instead of one per leg.
