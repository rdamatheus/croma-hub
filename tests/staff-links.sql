begin;
do $$
declare own uuid:=(select id from profiles where role='owner' limit 1); usr uuid:=gen_random_uuid(); sid uuid:=gen_random_uuid(); t text; x jsonb; k text;
begin
insert into auth.users(encrypted_password,id,email,email_confirmed_at) values('dummy',usr,usr||'@example.invalid',now());
insert into auth.sessions(id,user_id,created_at,updated_at) values(sid,usr,now(),now());
perform set_config('request.jwt.claim.sub',own::text,true);
t:=public.staff_link('create','{"days":7,"perfil":"equipe","denied":["team_meetings"]}')#>>'{}';
perform public.staff_link_check(t,true);
perform set_config('request.jwt.claim.sub',usr::text,true);
perform set_config('request.jwt.claims',jsonb_build_object('sub',usr,'email',usr||'@example.invalid','session_id',sid)::text,true);
x:=jsonb_build_object('token',t,'email',usr||'@example.invalid','nome','Teste','phone','32999999999','consent',true,'perfil','owner');
begin perform public.staff_link('accept',x);raise exception 'failed password' using errcode='P0002';exception when raise_exception then if sqlerrm not like 'Confirme%' then raise;end if;end;
insert into auth.mfa_amr_claims(id,session_id,authentication_method,created_at,updated_at) values(gen_random_uuid(),sid,'otp',clock_timestamp(),clock_timestamp());
perform public.staff_link('accept',x);
assert exists(select from profiles where id=usr and role='equipe');
assert not app_private.staff_feature('team_meetings');
begin perform public.staff_link('create','{"days":7,"perfil":"equipe"}');raise exception 'failed owner' using errcode='P0002';exception when raise_exception then if sqlerrm not like 'Apenas%' then raise;end if;end;
foreach k in array array['used','cancel','expired'] loop
 if k<>'used' then
 perform set_config('request.jwt.claim.sub',own::text,true);
 t:=public.staff_link('create','{"days":7,"perfil":"manager"}')#>>'{}';
 if k='cancel' then 
 perform public.staff_link('cancel',jsonb_build_object('id',(select id from app_private.staff_links where digest=sha256(convert_to(t,'UTF8')))));
 else update app_private.staff_links set expires=now()-interval '1 day' where accepted is null;end if;
 end if;
 begin perform public.staff_link_check(t);raise exception 'failed token' using errcode='P0002';exception when raise_exception then if sqlerrm not like 'Convite%' then raise;end if;end;
end loop;
perform public.staff_link('revoke',jsonb_build_object('id',(select id from app_private.staff_links where member=usr)));
assert exists(select from profiles where id=usr and not ativo);
end $$; select 'ok' result;
rollback;