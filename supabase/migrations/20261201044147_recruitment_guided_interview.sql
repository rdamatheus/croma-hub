alter table public.recruitment_openings add column if not exists details jsonb not null default '{}'::jsonb check(jsonb_typeof(details)='object');
alter table public.recruitment_interviews add column if not exists guided_status text not null default 'legacy' check(guided_status in ('legacy','draft','finished')),
add column if not exists template_version text,
add column if not exists guided_data jsonb not null default '{}'::jsonb check(jsonb_typeof(guided_data)='object'),
add column if not exists started_at timestamptz,
add column if not exists finished_at timestamptz,
add column if not exists revision integer not null default 0 check(revision>=0);
alter table public.recruitment_interviews add constraint recruitment_guided_integrity check (
(guided_status='legacy' and started_at is null and finished_at is null and template_version is null)
or (guided_status in ('draft','finished') and started_at is not null and template_version is not null and jsonb_typeof(guided_data->'stages')='array' and ((guided_status='draft' and finished_at is null) or (guided_status='finished' and finished_at>=started_at))));
create unique index recruitment_one_guided_draft on public.recruitment_interviews(candidate_id) where guided_status='draft';
grant update(details) on public.recruitment_openings to authenticated;
grant insert(guided_status,template_version,guided_data,started_at) on public.recruitment_interviews to authenticated;
grant update(guided_status,guided_data,finished_at,revision) on public.recruitment_interviews to authenticated;
create or replace function public.recruitment_guided_guard() returns trigger language plpgsql security invoker set search_path='' as $$
begin
if old.guided_status='legacy' then raise exception 'Registro legado imutável'; end if;
if new.revision <> old.revision+1 then raise exception 'Conflito de revisão'; end if;
if old.guided_status='finished' and (new.guided_status<>'finished' or new.finished_at is distinct from old.finished_at or (new.guided_data - 'decision' - 'reason' - 'next' - 'deadline') is distinct from (old.guided_data - 'decision' - 'reason' - 'next' - 'deadline')) then raise exception 'Entrevista finalizada: somente decisão editável'; end if;
return new;
end $$;
create trigger recruitment_guided_guard before update on public.recruitment_interviews for each row execute function public.recruitment_guided_guard();
update public.recruitment_openings set details=jsonb_build_object('source','JF Empregos 165041 · 11/11/2026','company','Croma Papelaria e Presentes','vacancies',2,'contract','CLT efetivo','salary','R$ 1.700,00','variable','Média anunciada R$ 750,00; variável, não garantida','estimated','R$ 2.450,00 estimados, não garantidos','hours','Seg–sex 9h–18h; sáb 9h–13h','education','Ensino médio completo','address','Rua São Mateus, 571, São Mateus, Juiz de Fora/MG','benefits','Vale-transporte, plano de saúde, assistência odontológica, comissão e bônus/prêmio','duties','Atendimento presencial e online; vendas e negociação; cadastro de clientes; processamento e acompanhamento de pedidos; carteira de clientes; prospecção e fidelização; apoio a serviços gráficos e papelaria; conteúdo para redes sociais; campanhas de marketing; organização e limpeza','requirements','Boa comunicação oral e escrita; negociação e atendimento; Pacote Office e informática administrativa; experiência em vendas é diferencial; ferramentas gráficas desejáveis','lunch','','commission','','benefitTerms','','trial','','start','','training','','other','') where titulo='Vendedora / Atendente de Loja' and details='{}'::jsonb;