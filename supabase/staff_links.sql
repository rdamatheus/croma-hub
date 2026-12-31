create table app_private.staff_links(
 id uuid primary key default gen_random_uuid(), digest bytea unique not null,
 issuer uuid not null, issued timestamptz default now(), expires timestamptz not null,
 label text, email text, cargo text, perfil text not null check(perfil in ('manager','equipe')),
 dept uuid references public.departments, denied text[] not null,
 started timestamptz, cancelled timestamptz, cancelled_by uuid, accepted timestamptz, member uuid unique,
 actual_email text, phone text, revoked timestamptz, revoked_by uuid);
alter table app_private.staff_links enable row level security;
revoke all on app_private.staff_links from public,anon,authenticated;

create function app_private.staff_feature(k text) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and not exists(select from app_private.staff_links where member=auth.uid() and k=any(denied))
$$;
revoke all on function app_private.staff_feature(text) from public,anon;
grant execute on function app_private.staff_feature(text) to authenticated;
create policy invite_limit on public.restock_checks as restrictive for all to authenticated using ((select app_private.staff_feature('restock_checks'))) with check ((select app_private.staff_feature('restock_checks')));
create policy invite_limit on public.team_meetings as restrictive for all to authenticated using ((select app_private.staff_feature('team_meetings'))) with check ((select app_private.staff_feature('team_meetings')));
create policy invite_limit on public.team_proposals as restrictive for all to authenticated using ((select app_private.staff_feature('team_proposals'))) with check ((select app_private.staff_feature('team_proposals')));
create policy invite_limit on public.knowledge_entries as restrictive for all to authenticated using ((select app_private.staff_feature('knowledge_entries'))) with check ((select app_private.staff_feature('knowledge_entries')));

create function app_private.staff_link(op text,p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); r app_private.staff_links; mail text; secret text; d int; dep uuid;
 restrictions text[]; result jsonb;
begin
 if op in ('check','start','accept','validate') then
  select * into r from app_private.staff_links where digest=sha256(convert_to(p->>'token','UTF8')) for update;
  if not found or r.accepted is not null or r.cancelled is not null or r.expires<=clock_timestamp()
    or not exists(select from public.profiles where id=r.issuer and ativo and role='owner')
    then raise exception 'Convite indisponível. Solicite outro link.'; end if;
  if op='check' then return 'true'; end if;
  if op='start' then
   update app_private.staff_links set started=coalesce(started,now()) where id=r.id;
   return 'true';
  end if;
  select lower(email) into mail from auth.users where id=u and email_confirmed_at is not null and coalesce(phone,'')='' and deleted_at is null and (banned_until is null or banned_until<now()) for share;
  if mail is null or (r.email is not null and r.email<>mail) or lower(p->>'email') is distinct from mail
    then raise exception 'Use o e-mail do convite.'; end if;
  if not exists(select from auth.sessions s join auth.mfa_amr_claims a on a.session_id=s.id
     where s.user_id=u and s.id=(auth.jwt()->>'session_id')::uuid and a.authentication_method in ('otp','magiclink')
     and a.created_at>=greatest(r.issued,now()-interval '30 minutes') and lower(auth.jwt()->>'email')=mail)
    then raise exception 'Confirme seu e-mail novamente pelo convite.'; end if;
  if coalesce(length(trim(p->>'nome')),0) not between 3 and 120 or coalesce(p->>'phone','') !~ '^[0-9]{10,15}$'
    or (p->>'consent') is distinct from 'true' then raise exception 'Confira nome, telefone e aceite.'; end if;
  if exists(select from public.profiles where id=u) then raise exception 'Perfil interno já existente. Consulte o proprietário.'; end if;
  if not exists(select from public.access_roles where code=r.perfil and active) or (r.dept is not null and not exists(select from public.departments where id=r.dept and active)) then raise exception 'Perfil ou setor inativo.'; end if;
  if op='validate' then return (select to_jsonb(coalesce(encrypted_password,'')<>'') from auth.users where id=u); end if;
  if not exists(select from auth.users where id=u and coalesce(encrypted_password,'')<>'') then raise exception 'Defina uma senha para continuar.'; end if;
  insert into public.profiles(id,nome,cargo,role,ativo) values(u,trim(p->>'nome'),r.cargo,r.perfil,true);
  if r.dept is not null then insert into public.profile_departments(profile_id,department_id,is_primary) values(u,r.dept,true); end if;
  update app_private.staff_links set accepted=now(),member=u,actual_email=mail,phone=p->>'phone' where id=r.id;
  return 'true';
 end if;
 if u is null or not exists(select from public.profiles where id=u and ativo and role='owner') then raise exception 'Apenas o proprietário.'; end if;
 if op='list' then
  select jsonb_build_object('departments',(select jsonb_agg(jsonb_build_object('id',id,'label',label) order by sort_order) from public.departments where active),
  'links',(select jsonb_agg((to_jsonb(l)-'digest')||jsonb_build_object('nome',f.nome,'ativo',f.ativo,'expired',l.expires<=now()) order by l.issued desc) from app_private.staff_links l left join public.profiles f on f.id=l.member)) into result;
  return result;
 elsif op='create' then
  mail:=nullif(lower(trim(p->>'email')),''); d:=(p->>'days')::int; dep:=nullif(p->>'dept','')::uuid;
  restrictions:=array(select jsonb_array_elements_text(p->'denied'));
  if d is null or d not in (1,3,7,30) or mail !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
    or not restrictions <@ array['restock_checks','team_meetings','team_proposals','knowledge_entries']
    or array_position(restrictions,null) is not null or not exists(select from public.access_roles where code=p->>'perfil' and active and code in ('manager','equipe'))
    then raise exception 'Confira os dados do convite.'; end if;
  secret:=encode(extensions.gen_random_bytes(32),'hex');
  insert into app_private.staff_links(digest,issuer,expires,label,email,cargo,perfil,dept,denied)
    values(sha256(convert_to(secret,'UTF8')),u,now()+make_interval(days=>d),left(p->>'label',120),mail,left(p->>'cargo',100),p->>'perfil',dep,restrictions);
  return to_jsonb(secret);
 elsif op='rotate' then
  secret:=encode(extensions.gen_random_bytes(32),'hex');
  update app_private.staff_links set digest=sha256(convert_to(secret,'UTF8')),started=null where id=(p->>'id')::uuid and accepted is null and cancelled is null and expires>now();
  if not found then raise exception 'Atualize a lista.'; end if;
  return to_jsonb(secret);
 elsif op='cancel' then
  update app_private.staff_links set cancelled=now(),cancelled_by=u where id=(p->>'id')::uuid and accepted is null and cancelled is null and expires>now();
 elsif op='revoke' then
  select * into r from app_private.staff_links where id=(p->>'id')::uuid and accepted is not null and revoked is null for update;
  update public.profiles set ativo=false where id=r.member and ativo and role<>'owner' and id<>u;
  if not found then raise exception 'Perfil indisponível.'; end if;
  update app_private.staff_links set revoked=now(),revoked_by=u where id=r.id;
 else raise exception 'Ação inválida.'; end if;
 if not found then raise exception 'Atualize a lista.'; end if;
 return 'true';
end $$;
create function public.staff_link(op text,p jsonb) returns jsonb language sql security invoker set search_path='' as $$ select app_private.staff_link(op,p) $$;
revoke all on function public.staff_link(text,jsonb),app_private.staff_link(text,jsonb) from public;
grant usage on schema app_private to authenticated;
grant execute on function public.staff_link(text,jsonb),app_private.staff_link(text,jsonb) to authenticated;
create function public.staff_link_check(token text,started boolean default false) returns jsonb language sql security definer set search_path='' as $$ select app_private.staff_link(case when started then 'start' else 'check' end,jsonb_build_object('token',token)) $$;
revoke all on function public.staff_link_check(text,boolean) from public;
grant execute on function public.staff_link_check(text,boolean) to anon,authenticated;