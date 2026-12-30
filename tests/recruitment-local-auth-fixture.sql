-- Minimal fixture for local Supabase Auth/PostgREST integration, never run on production.
create schema if not exists app_private;
create table public.profiles(id uuid primary key references auth.users(id),nome text not null,cargo text,role text not null,ativo boolean not null default true);
alter table public.profiles enable row level security;
grant select on public.profiles to authenticated;
create policy profiles_test_own on public.profiles for select to authenticated using (id=auth.uid());
create function app_private.is_owner() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles where id=auth.uid() and ativo and role='owner')
$$;
revoke all on function app_private.is_owner() from public,anon,authenticated;
grant usage on schema app_private to authenticated;
grant execute on function app_private.is_owner() to authenticated;
create table public.customer_profiles(id uuid primary key,auth_user_id uuid unique references auth.users(id),nome text,email text,cpf text,telefone text,data_nascimento date);
alter table public.customer_profiles enable row level security;
grant select on public.customer_profiles to authenticated;
create policy customer_test_own on public.customer_profiles for select to authenticated using (auth_user_id=auth.uid());
\ir ../supabase/migrations/20261129010000_recrutamento_interno.sql
\ir ../supabase/migrations/20261129020000_recrutamento_etapa.sql
\ir ../supabase/migrations/20261201044147_recruitment_guided_interview.sql
\ir ../supabase/migrations/20261201044448_recruitment_selection_process.sql
\ir ../supabase/migrations/20261202134600_trabalhe_na_croma.sql
notify pgrst, 'reload schema';
