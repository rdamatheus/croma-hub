-- Atualiza apenas os links operacionais do cadastro unico Croma Hub.
-- Nao altera usuarios, e-mails, outros projetos, clientes, senhas ou historicos.
DO $migration$
DECLARE
  current_site text;
  current_admin text;
BEGIN
  SELECT site_url, admin_url
    INTO STRICT current_site, current_admin
    FROM public.managed_projects
   WHERE slug = 'croma-hub'
   FOR UPDATE;

  IF current_site NOT IN ('https://www.cromapel.com.br/', 'https://croma.app.br/')
     OR current_admin NOT IN ('https://www.cromapel.com.br/interno/', 'https://croma.app.br/interno/') THEN
    RAISE EXCEPTION 'Croma Hub URLs fora do estado esperado. Atualizacao cancelada.';
  END IF;

  UPDATE public.managed_projects
     SET site_url = 'https://croma.app.br/',
         admin_url = 'https://croma.app.br/interno/'
   WHERE slug = 'croma-hub'
     AND (
       site_url IS DISTINCT FROM 'https://croma.app.br/'
       OR admin_url IS DISTINCT FROM 'https://croma.app.br/interno/'
     );
END;
$migration$;
