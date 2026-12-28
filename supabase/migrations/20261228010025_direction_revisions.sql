-- Nossa Direção: uma série de revisões por item e um índice da versão em uso.
-- O painel da equipe só recebe a versão vigente. Rascunhos não a substituem.
create table public.direction_revisions (
  item_key text not null check (item_key ~ '^(mission|vision|value_[a-z]|topic_[a-z0-9_-]{1,55})$'),
  rev integer not null check (rev > 0),
  stage text not null check (stage in ('vigente','rascunho','arquivado')),
  headline text not null check (char_length(btrim(headline)) between 1 and 450),
  complement text not null default '' check (char_length(complement)<=1200),
  foundation text not null default '' check (char_length(foundation)<=3000),
  conduct text not null default '' check (char_length(conduct)<=1600),
  boundaries text not null default '' check (char_length(boundaries)<=1600),
  relations text not null default '' check (char_length(relations)<=1600),
  capability text not null default '' check (char_length(capability)<=1600),
  example text not null default '' check (char_length(example)<=1600),
  pending text not null default '' check (char_length(pending)<=1200),
  reason text not null default '' check (char_length(reason)<=600),
  recorded_at timestamptz not null default clock_timestamp(),
  author_id uuid not null default auth.uid(),
  primary key (item_key,rev),
  constraint no_pending_publication check (stage <> 'vigente' or pending='')
);

create table public.direction_current (
  item_key text primary key,
  live_rev integer not null,
  foreign key (item_key,live_rev) references public.direction_revisions (item_key,rev)
);
alter table public.direction_revisions enable row level security;
alter table public.direction_current enable row level security;
revoke all on public.direction_revisions, public.direction_current from public,anon,authenticated;
grant select(item_key,rev,stage,headline,complement,foundation,conduct,boundaries,relations,capability,example,pending,reason,recorded_at),
      insert(item_key,rev,stage,headline,complement,foundation,conduct,boundaries,relations,capability,example,pending,reason)
  on public.direction_revisions to authenticated;
grant select,insert,update,delete on public.direction_current to authenticated;
create policy direction_live_read on public.direction_current for select to authenticated
  using ((select app_private.is_staff()));
create policy direction_live_insert on public.direction_current for insert to authenticated
  with check ((select app_private.is_owner()) and pg_trigger_depth()>0);
create policy direction_live_update on public.direction_current for update to authenticated
  using ((select app_private.is_owner()) and pg_trigger_depth()>0)
  with check ((select app_private.is_owner()) and pg_trigger_depth()>0);
create policy direction_live_delete on public.direction_current for delete to authenticated
  using ((select app_private.is_owner()) and pg_trigger_depth()>0);

create policy direction_revision_read on public.direction_revisions for select to authenticated using (
  (select app_private.is_owner()) or
  (stage='vigente' and (select app_private.is_staff()) and exists (
    select 1 from public.direction_current c
    where c.item_key=direction_revisions.item_key and c.live_rev=direction_revisions.rev
  ))
);
create policy direction_owner_write on public.direction_revisions for insert to authenticated
  with check ((select app_private.is_owner()) and author_id=(select auth.uid()));

create function app_private.direction_record_version() returns trigger
  language plpgsql security invoker set search_path='' as $$
declare expected integer;
begin
  if tg_when='BEFORE' then
    select coalesce(max(rev),0)+1 into expected
      from public.direction_revisions where item_key=new.item_key;
    if new.rev<>expected then
      raise exception 'O registro mudou. Atualize a página.' using errcode='40001';
    end if;
    return new;
  end if;
  if new.stage='vigente' then
    insert into public.direction_current (item_key,live_rev) values (new.item_key,new.rev)
      on conflict (item_key) do update set live_rev=excluded.live_rev;
  elsif new.stage='arquivado' then
    delete from public.direction_current where item_key=new.item_key;
  end if;
  return new;
end $$;
revoke all on function app_private.direction_record_version() from public, anon, authenticated;
create trigger direction_check before insert on public.direction_revisions
  for each row execute function app_private.direction_record_version();
create trigger direction_sync after insert on public.direction_revisions
  for each row execute function app_private.direction_record_version();
notify pgrst, 'reload schema';
