begin;
create table public.recruitment_openings (
  titulo text primary key check (titulo = trim(titulo) and length(titulo) between 1 and 120)
);
create table public.recruitment_candidates (
  id uuid primary key,
  nome text not null check (length(trim(nome)) between 1 and 180),
  vaga text not null references public.recruitment_openings(titulo),
  created_at timestamptz not null default now()
);
create table public.recruitment_resumes (
  candidate_id uuid primary key references public.recruitment_candidates,
  pdf text not null check (
    length(pdf) between 8 and 6990508 and
    substring(decode(pdf,'base64') from 1 for 5) = convert_to('%PDF-','UTF8') and
    octet_length(decode(pdf,'base64')) <= 5242880
  )
);
create table public.recruitment_interviews (
  id uuid primary key,
  candidate_id uuid not null references public.recruitment_candidates,
  observacao text not null check (length(trim(observacao)) between 1 and 4000),
  created_at timestamptz not null default now(),
  recorded_by uuid not null default auth.uid() references auth.users
);
create index recruitment_interviews_candidate on public.recruitment_interviews(candidate_id,created_at);
do $$
declare rel text;
begin
  foreach rel in array array['recruitment_openings','recruitment_candidates','recruitment_resumes','recruitment_interviews'] loop
    execute format('alter table public.%I enable row level security', rel);
    execute format('revoke all on public.%I from public, anon, authenticated', rel);
    execute format('grant select on public.%I to authenticated', rel);
    execute format('create policy recruitment_owner on public.%I for all to authenticated using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.ativo and p.role = ''owner''))', rel);
  end loop;
end $$;
grant insert(titulo) on public.recruitment_openings to authenticated;
create index recruitment_candidates_opening on public.recruitment_candidates(vaga,created_at,id);
grant insert(id,nome,vaga) on public.recruitment_candidates to authenticated;
grant insert(candidate_id,pdf) on public.recruitment_resumes to authenticated;
grant insert(id,candidate_id,observacao) on public.recruitment_interviews to authenticated;
commit;
