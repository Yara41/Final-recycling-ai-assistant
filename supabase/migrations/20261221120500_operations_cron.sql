-- Operations agent: every hour at minute 7, pg_cron calls the `operations` Edge Function, which runs the
-- pickup rules (operations_tick) for every active university. Apply after deploying the function.

create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
begin
  if not exists (select 1 from vault.decrypted_secrets where name = 'operations_url') then
    perform vault.create_secret('https://uwxksbwlzjrjlccbdjtk.supabase.co/functions/v1/operations', 'operations_url');
  end if;
end $$;

select cron.schedule(
  'ecowaste-operations',
  '7 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'operations_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
  $$
);
