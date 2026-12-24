// Triggered by two Database Webhooks (configured in the Supabase dashboard,
// not via migration - see README in this folder): INSERT on public.picks and
// INSERT on public.batches. Notifies every other member of the dropper's
// gang, by push notification (if they have a registered device) and by a
// row in public.alerts (always, so in-app alert history stays complete even
// without a push token).
//
// A standalone pick (picks.batch_id IS NULL) notifies immediately. A pick
// that's part of a batch is skipped here - the batches-table webhook covers
// the whole batch in one notification instead of one per leg.
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'jsr:@supabase/supabase-js@2';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const EXPO_PUSH_BATCH_SIZE = 100;

Deno.serve(async (req) => {
  const payload = await req.json();
  const table: string = payload.table;
  const record = payload.record;

  let gangId: string;
  let dropperId: string;
  let title: string;

  if (table === 'picks') {
    if (record.batch_id) {
      return new Response('skipped (part of a batch, handled by the batches webhook)', { status: 200 });
    }
    gangId = record.gang_id;
    dropperId = record.dropper_id;
    title = record.title;
  } else if (table === 'batches') {
    gangId = record.gang_id;
    dropperId = record.dropper_id;
    title = record.title;
  } else {
    return new Response(`unexpected table: ${table}`, { status: 400 });
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  );

  const { data: members, error: membersError } = await supabase
    .from('gang_members')
    .select('user_id, display_name')
    .eq('gang_id', gangId);
  if (membersError) {
    return new Response(`failed to load gang members: ${membersError.message}`, { status: 500 });
  }

  const dropperName = members?.find((m) => m.user_id === dropperId)?.display_name || 'A gang member';
  const recipientIds = (members || []).map((m) => m.user_id).filter((id) => id !== dropperId);
  if (recipientIds.length === 0) {
    return new Response('no recipients', { status: 200 });
  }

  let body: string;
  if (table === 'batches') {
    const { count } = await supabase
      .from('picks')
      .select('id', { count: 'exact', head: true })
      .eq('batch_id', record.id);
    const pickCount = count || 1;
    body = `${dropperName} dropped a ${pickCount}-pick batch: ${title}`;
  } else {
    body = `${dropperName} dropped a pick: ${title}`;
  }

  // Record the in-app alert for every recipient regardless of push-token
  // registration, so alert history is complete even for users who never
  // granted notification permission.
  const { error: alertsError } = await supabase.from('alerts').insert(
    recipientIds.map((userId) => ({
      user_id: userId,
      pick_id: table === 'picks' ? record.id : null,
      alert_type: 'pick_dropped',
      message: body,
      channel: 'push',
    }))
  );
  if (alertsError) {
    console.error('failed to insert alerts', alertsError.message);
  }

  const { data: tokenRows, error: tokensError } = await supabase
    .from('push_tokens')
    .select('token')
    .in('user_id', recipientIds);
  if (tokensError) {
    return new Response(`failed to load push tokens: ${tokensError.message}`, { status: 500 });
  }

  const tokens = [...new Set((tokenRows || []).map((t) => t.token))];
  if (tokens.length === 0) {
    return new Response('ok (no push tokens, alerts recorded)', { status: 200 });
  }

  const messages = tokens.map((token) => ({
    to: token,
    sound: 'default',
    title: 'SlipGang',
    body,
    data: {
      gangId,
      pickId: table === 'picks' ? record.id : undefined,
      batchId: table === 'batches' ? record.id : undefined,
    },
  }));

  for (let i = 0; i < messages.length; i += EXPO_PUSH_BATCH_SIZE) {
    await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(messages.slice(i, i + EXPO_PUSH_BATCH_SIZE)),
    });
  }

  return new Response('ok', { status: 200 });
});
