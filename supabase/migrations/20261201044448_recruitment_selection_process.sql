alter table public.recruitment_candidates add column selection_process jsonb not null default '{}'::jsonb check(jsonb_typeof(selection_process)='object');
grant update(selection_process) on public.recruitment_candidates to authenticated;
revoke execute on function public.recruitment_guided_guard() from public, anon, authenticated;