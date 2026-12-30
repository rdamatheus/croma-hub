\set ON_ERROR_STOP on
-- Run only in a disposable empty PostgreSQL database. No production credentials/data.
create role anon nologin;
create role authenticated nologin;
create schema auth;
create schema app_private;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
grant usage on schema auth,app_private to authenticated,anon;
grant execute on function auth.uid() to authenticated,anon;
create table public.profiles(id uuid primary key,ativo boolean not null,role text not null);
grant select on public.profiles to authenticated;
alter table public.profiles enable row level security;
create policy own_profile on public.profiles for select to authenticated using(id=auth.uid());
create function app_private.is_owner() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles where id=auth.uid() and ativo and role='owner')
$$;
grant execute on function app_private.is_owner() to authenticated;
insert into auth.users values ('10000000-0000-0000-0000-000000000001'),('10000000-0000-0000-0000-000000000002'),('10000000-0000-0000-0000-000000000003');
insert into public.profiles values ('10000000-0000-0000-0000-000000000003',true,'owner');
\ir ../supabase/migrations/20261129010000_recrutamento_interno.sql
\ir ../supabase/migrations/20261129020000_recrutamento_etapa.sql
insert into public.recruitment_openings(titulo) values ('Vaga de teste'),('Vaga fechada');
insert into public.recruitment_candidates(id,nome,vaga) values('20000000-0000-0000-0000-000000000001','Ficha fictícia preservada','Vaga de teste');
insert into public.recruitment_resumes(candidate_id,pdf) values('20000000-0000-0000-0000-000000000001',encode(convert_to('%PDF-1.4','UTF8'),'base64'));
insert into public.recruitment_interviews(id,candidate_id,observacao,recorded_by) values('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','Nota fictícia','10000000-0000-0000-0000-000000000003');
\ir ../supabase/migrations/20261202134600_trabalhe_na_croma.sql
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
insert into public.recruitment_web_openings(opening,role_id,conditions,published,questions)
select 'Vaga de teste',id,'Condições fictícias',true,'[{"id":"40000000-0000-0000-0000-000000000001","text":"Pergunta de teste?","required":true}]'
from public.recruitment_job_roles where title='Atendimento';
insert into public.recruitment_web_openings(opening,role_id) select 'Vaga fechada',id from public.recruitment_job_roles where title='Atendimento';
reset role;
set role anon;
do $$begin
 if (select count(*) from public.recruitment_web_openings)<>1 then raise exception 'Apenas vagas publicadas devem ser visíveis'; end if;
 begin perform public.recruitment_submit('Vaga de teste',1,1,'{}'); raise exception 'anon enviou'; exception when insufficient_privilege then null; end;
end$$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
insert into public.recruitment_web_cvs(user_id,cv) values(auth.uid(),'{"nome":"Pessoa de teste","email":"teste@example.invalid","telefone":"32999999999","formacao":"Teste","disponibilidade":"Teste","primeiro_emprego":true}');
update public.recruitment_web_cvs set cv=cv||'{"habilidades":"Teste"}' where user_id=auth.uid() and revision=1;
do $$declare a uuid; b uuid; begin
 if (select revision from public.recruitment_web_cvs where user_id=auth.uid())<>2 then raise exception 'Versão de currículo não incrementada'; end if;
 begin
  perform public.recruitment_submit('Vaga de teste',1,2,'{}');
  raise exception 'Teste falhou: resposta obrigatória não exigida';
 exception when others then if sqlerrm not like '%Revise as respostas obrigatórias%' then raise; end if; end;
 a:=public.recruitment_submit('Vaga de teste',1,2,'{"40000000-0000-0000-0000-000000000001":"Resposta fictícia"}');
 b:=public.recruitment_submit('Vaga de teste',1,2,'{"40000000-0000-0000-0000-000000000001":"Tentativa repetida"}');
 if a is null or a<>b then raise exception 'Reenvio não idempotente'; end if;
 if (select count(*) from public.recruitment_web_applications)<>1 then raise exception 'Quantidade inesperada'; end if;
 if (select count(*) from public.recruitment_candidates)<>0 or (select count(*) from public.recruitment_resumes)<>0 or (select count(*) from public.recruitment_interviews)<>0 then raise exception 'Vazamento de dados internos'; end if;
 begin perform public.recruitment_submit('Vaga fechada',1,2,'{}');raise exception 'Teste falhou: vaga fechada aceitou envio'; exception when others then if sqlerrm not like '%Vaga encerrada%' then raise; end if; end;
 update public.recruitment_web_cvs set cv=cv||'{"habilidades":"Alterado depois"}' where user_id=auth.uid();
 if (select cv->>'habilidades' from public.recruitment_web_applications where candidate_id=a)<>'Teste' then raise exception 'Snapshot alterado'; end if;
end$$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
do $$begin
 if (select count(*) from public.recruitment_web_cvs)<>0 or (select count(*) from public.recruitment_web_applications)<>0 then raise exception 'Vazamento entre usuários'; end if;
 update public.recruitment_web_cvs set cv='{}' where user_id='10000000-0000-0000-0000-000000000001';
 if found then raise exception 'Alteração de currículo alheio'; end if;
 update public.recruitment_web_openings set published=false where opening='Vaga de teste';
 if found then raise exception 'Candidato alterou publicação'; end if;
end$$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
do $$begin
 if (select count(*) from public.recruitment_candidates where vaga='Vaga de teste')<>2 then raise exception 'Ficha não integrada ou duplicada'; end if;
 if (select count(*) from public.recruitment_resumes)<>1 or (select count(*) from public.recruitment_interviews)<>1 then raise exception 'Registro legado alterado'; end if;
 if (select count(*) from public.recruitment_web_applications)<>1 then raise exception 'Owner não recebeu candidatura'; end if;
 update public.recruitment_web_openings set published=false where opening='Vaga de teste';
end$$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
do $$begin
 if public.recruitment_submit('Vaga de teste',1,2,'{}') is null then raise exception 'Reenvio após fechamento perdeu protocolo'; end if;
end$$;
reset role;
select 'OK: publicação, versões, RLS, idempotência, fechamento e preservação de fichas simuladas' as result;
