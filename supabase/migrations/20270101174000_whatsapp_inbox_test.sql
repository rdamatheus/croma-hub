create table public.whatsapp_inbox_test (
  message_id text primary key,
  phone_id text not null,
  sender text not null,
  body text not null check (length(body) between 1 and 8192),
  sent_at timestamptz not null,
  received_at timestamptz not null default now()
);
create index whatsapp_inbox_test_received on public.whatsapp_inbox_test(received_at desc);
alter table public.whatsapp_inbox_test enable row level security;
revoke all on public.whatsapp_inbox_test from public,anon,authenticated;
grant select on public.whatsapp_inbox_test to authenticated;
grant select,insert on public.whatsapp_inbox_test to service_role;
create policy whatsapp_inbox_test_owner on public.whatsapp_inbox_test for select to authenticated
using (exists(select 1 from public.profiles where id=(select auth.uid()) and ativo and role='owner'));
