create policy management_only on public.internal_module_state as restrictive for all to authenticated using (left(module_key,11)<>'management_' or exists(select 1 from public.profiles where id=auth.uid() and ativo and role in ('owner','manager')));
create table public.team_proposals(
 id uuid primary key default gen_random_uuid(), author_id uuid not null default auth.uid() references public.profiles(id),
 created_at timestamptz not null default now(), category text not null check(category in ('Problema','Sugestão','Diagnóstico')),
 message text not null check(length(trim(message)) between 5 and 1500),
 status text not null default 'Em análise' check(status in ('Em análise','Aprovada','Não agora')),
 priority text not null default 'A definir' check(priority in ('A definir','Alta','Média','Baixa')),
 reply text not null default '' check(length(reply)<=800),
 check(status='Em análise' or length(trim(reply))>0));
alter table public.team_proposals enable row level security;
revoke all on public.team_proposals from public,anon,authenticated;
grant select,insert(category,message),update(status,priority,reply) on public.team_proposals to authenticated;
create policy submit on public.team_proposals for insert to authenticated with check (author_id=auth.uid() and app_private.is_staff());
create policy view_own on public.team_proposals for select to authenticated using ((author_id=auth.uid() and app_private.is_staff()) or app_private.is_owner());
create policy decide on public.team_proposals for update to authenticated using (app_private.is_owner());
create index team_proposals_author on public.team_proposals(author_id,created_at desc);