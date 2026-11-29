begin;
alter table public.recruitment_candidates
  add column etapa text not null default 'pendente'
  check (etapa in ('pendente', 'nao_selecionada', 'pre_selecionada', 'selecionada'));
-- A política recruitment_owner continua exigindo proprietário ativo.
grant update(etapa) on public.recruitment_candidates to authenticated;
commit;
