begin;
-- Additive only: existing candidates, PDFs, interviews, grants and policies remain intact.
create table public.recruitment_job_roles (
 id uuid primary key default gen_random_uuid(), title text not null unique check (length(trim(title)) between 1 and 120)
);
create table public.recruitment_web_openings (
 opening text primary key references public.recruitment_openings(titulo),
 role_id uuid not null references public.recruitment_job_roles(id),
 conditions text not null default '' check (length(conditions)<=4000),
 published boolean not null default false,
 questions jsonb not null default '[]',
 revision integer not null default 1,
 check (jsonb_typeof(questions)='array' and jsonb_array_length(questions)<=20),
 check (not published or (length(trim(conditions))>0 and jsonb_array_length(questions)>0))
);
create table public.recruitment_web_cvs (
 user_id uuid primary key default auth.uid() references auth.users(id),
 cv jsonb not null default '{}',
 revision integer not null default 1,
 updated_at timestamptz not null default now(),
 check(jsonb_typeof(cv)='object' and octet_length(cv::text)<=400000)
);
create table public.recruitment_web_applications (
 candidate_id uuid primary key references public.recruitment_candidates(id),
 user_id uuid not null references auth.users(id),
 opening text not null references public.recruitment_openings(titulo),
 cv_revision integer not null, opening_revision integer not null,
 cv jsonb not null, questions jsonb not null, answers jsonb not null,
 submitted_at timestamptz not null default now(),
 unique(user_id,opening)
);
-- The presence of an owned CV is the candidate relationship; never edit internal roles.
-- No name-based matching. No applicant access to the legacy candidate/notes/PDF tables.
do $$
declare t text;
begin
 foreach t in array array['recruitment_job_roles','recruitment_web_openings','recruitment_web_cvs','recruitment_web_applications'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
 end loop;
end $$;
grant select,insert(title),update(title) on public.recruitment_job_roles to authenticated;
create policy job_roles_owner on public.recruitment_job_roles for all to authenticated
 using ((select app_private.is_owner())) with check ((select app_private.is_owner()));
grant select on public.recruitment_web_openings to anon,authenticated;
grant insert(opening,role_id,conditions,published,questions),update(role_id,conditions,published,questions) on public.recruitment_web_openings to authenticated;
create policy web_openings_public on public.recruitment_web_openings for select to anon,authenticated using (published);
create policy web_openings_owner on public.recruitment_web_openings for all to authenticated
 using ((select app_private.is_owner())) with check ((select app_private.is_owner()));
grant select,insert(user_id,cv),update(cv) on public.recruitment_web_cvs to authenticated;
create policy cv_select on public.recruitment_web_cvs for select to authenticated using (user_id=(select auth.uid()));
create policy cv_insert on public.recruitment_web_cvs for insert to authenticated with check (user_id=(select auth.uid()));
create policy cv_update on public.recruitment_web_cvs for update to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
grant select on public.recruitment_web_applications to authenticated;
create policy application_select on public.recruitment_web_applications for select to authenticated
 using (user_id=(select auth.uid()) or (select app_private.is_owner()));
create function app_private.recruitment_web_validate_opening() returns trigger
language plpgsql set search_path='' as $$
declare q jsonb; seen text[]:=array[]::text[];
begin
 for q in select value from jsonb_array_elements(new.questions) loop
  if jsonb_typeof(q)<>'object' or coalesce(q->>'id','') !~ '^[0-9a-f-]{36}$'
    or length(trim(coalesce(q->>'text',''))) not between 1 and 500
    or jsonb_typeof(q->'required') is distinct from 'boolean'
    or q->>'id'=any(seen) or (q - array['id','text','required'])<>'{}'::jsonb then
    raise exception 'Pergunta inválida';
  end if;
  seen:=array_append(seen,q->>'id');
 end loop;
 if tg_op='UPDATE' then new.revision:=old.revision+1; end if;
 return new;
end $$;
create trigger recruitment_opening_version before insert or update on public.recruitment_web_openings
 for each row execute function app_private.recruitment_web_validate_opening();
create function app_private.recruitment_web_validate_cv() returns trigger
language plpgsql set search_path='' as $$
declare k text; v jsonb;
begin
 for k,v in select key,value from jsonb_each(new.cv) loop
  if k not in ('nome','email','telefone','cidade','formacao','cursos','experiencia','habilidades','disponibilidade','primeiro_emprego','foto') then raise exception 'Campo inválido'; end if;
  if k='primeiro_emprego' then
   if jsonb_typeof(v)<>'boolean' then raise exception 'Campo inválido'; end if;
  elsif jsonb_typeof(v)<>'string' then raise exception 'Campo inválido';
  elsif k='foto' then
   if length(v#>>'{}')>350000 or ((v#>>'{}')<>'' and (v#>>'{}') !~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$') then raise exception 'Foto inválida'; end if;
  elsif length(v#>>'{}')>4000 then raise exception 'Campo muito longo';
  end if;
 end loop;
 if tg_op='UPDATE' then new.revision:=old.revision+1; end if;
 new.updated_at:=now(); return new;
end $$;
create trigger recruitment_cv_version before insert or update on public.recruitment_web_cvs
 for each row execute function app_private.recruitment_web_validate_cv();
-- Narrow privileged transaction: only authenticated caller's CV and published opening.
-- Existing row returned on retries, including after closing; all other writes are atomic.
create function app_private.recruitment_submit(p_opening text,p_opening_revision integer,p_cv_revision integer,p_answers jsonb)
 returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); cid uuid; o public.recruitment_web_openings%rowtype;
 c public.recruitment_web_cvs%rowtype; q jsonb; a text; k text;
begin
 if u is null then raise exception 'Entre na sua conta'; end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text||':'||coalesce(p_opening,''),0));
 select candidate_id into cid from public.recruitment_web_applications where user_id=u and opening=p_opening;
 if found then return cid; end if;
 select * into o from public.recruitment_web_openings where opening=p_opening and published for share;
 if not found then raise exception 'Vaga encerrada ou indisponível'; end if;
 if o.revision is distinct from p_opening_revision then raise exception 'Perguntas alteradas. Reabra a vaga.'; end if;
 select * into c from public.recruitment_web_cvs where user_id=u for share;
 if not found or c.revision is distinct from p_cv_revision then raise exception 'Salve e revise o currículo novamente'; end if;
 if length(trim(coalesce(c.cv->>'nome',''))) not between 1 and 180
 or length(regexp_replace(coalesce(c.cv->>'telefone',''),'[^0-9]','','g')) not between 10 and 13
 or coalesce(c.cv->>'email','') !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
 or length(trim(coalesce(c.cv->>'formacao','')))=0
 or length(trim(coalesce(c.cv->>'disponibilidade','')))=0
 or (not coalesce((c.cv->>'primeiro_emprego')::boolean,false) and length(trim(coalesce(c.cv->>'experiencia','')))=0)
 then raise exception 'Preencha os campos obrigatórios do currículo'; end if;
 if p_answers is null or jsonb_typeof(p_answers)<>'object' or octet_length(p_answers::text)>100000 then raise exception 'Respostas inválidas'; end if;
 for k in select jsonb_object_keys(p_answers) loop
  if not exists(select 1 from jsonb_array_elements(o.questions) x where x->>'id'=k) then raise exception 'Pergunta desconhecida'; end if;
 end loop;
 for q in select value from jsonb_array_elements(o.questions) loop
  a:=p_answers->>(q->>'id');
  if (p_answers ? (q->>'id') and jsonb_typeof(p_answers->(q->>'id'))<>'string')
     or length(coalesce(a,''))>3000 or ((q->>'required')::boolean and length(trim(coalesce(a,'')))=0)
  then raise exception 'Revise as respostas obrigatórias'; end if;
 end loop;
 cid:=gen_random_uuid();
 insert into public.recruitment_candidates(id,nome,vaga) values(cid,trim(c.cv->>'nome'),o.opening);
 insert into public.recruitment_web_applications(candidate_id,user_id,opening,cv_revision,opening_revision,cv,questions,answers)
 values(cid,u,o.opening,c.revision,o.revision,c.cv,o.questions,p_answers);
 return cid;
end $$;
revoke all on function app_private.recruitment_submit(text,integer,integer,jsonb) from public,anon,authenticated;
grant usage on schema app_private to authenticated;
grant execute on function app_private.recruitment_submit(text,integer,integer,jsonb) to authenticated;
create function public.recruitment_submit(p_opening text,p_opening_revision integer,p_cv_revision integer,p_answers jsonb)
 returns uuid language sql security invoker set search_path='' as $$
 select app_private.recruitment_submit(p_opening,p_opening_revision,p_cv_revision,p_answers)
$$;
revoke all on function public.recruitment_submit(text,integer,integer,jsonb) from public,anon,authenticated;
grant execute on function public.recruitment_submit(text,integer,integer,jsonb) to authenticated;
insert into public.recruitment_job_roles(title) values ('Atendimento');
-- No vacancies published by migration. Owner must configure and explicitly publish.
commit;
