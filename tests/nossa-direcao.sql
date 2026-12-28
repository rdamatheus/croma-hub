-- Ensaio reversível. Usar somente em banco de testes com um proprietário ativo.
begin;
do $$begin if (select count(*) from public.profiles where role='owner' and ativo)<>1 then raise exception 'unverified owner'; end if; end$$;
select set_config('request.jwt.claim.sub',(select id::text from public.profiles where role='owner' and ativo),true);
set local role authenticated;

insert into public.direction_revisions(item_key,rev,stage,headline) values ('topic_fixture_revision_test',1,'vigente','A');
insert into public.direction_revisions(item_key,rev,stage,headline,pending) values ('topic_fixture_revision_test',2,'rascunho','B','X');
do $$begin
 if (select live_rev from public.direction_current where item_key='topic_fixture_revision_test') is distinct from 1 then raise exception 'draft displaced current'; end if;
 begin insert into public.direction_revisions(item_key,rev,stage,headline) values ('topic_fixture_revision_test',2,'vigente','concorrente');
 raise exception 'conflict missed'; exception when serialization_failure then null; end;
end$$;
insert into public.direction_revisions(item_key,rev,stage,headline) values ('topic_fixture_revision_test',3,'vigente','B');
insert into public.direction_revisions(item_key,rev,stage,headline) values ('topic_fixture_revision_test',4,'arquivado','B');
do $$begin if exists(select from public.direction_current where item_key='topic_fixture_revision_test') then raise exception 'archive failed'; end if; end$$;
insert into public.direction_revisions(item_key,rev,stage,headline) values ('topic_fixture_revision_test',5,'vigente','A');
select count(rev) as revisions,max(live_rev) as restored from public.direction_revisions join public.direction_current using(item_key) where item_key='topic_fixture_revision_test';
do $$begin
 if (select live_rev from public.direction_current where item_key='topic_fixture_revision_test') is distinct from 5 then raise exception 'restore failed'; end if;
 begin
  update public.direction_revisions set headline='alteração indevida' where item_key='topic_fixture_revision_test';
  raise exception 'history changed';
 exception when insufficient_privilege then null; end;
end$$;
rollback;
