create or replace function public.croma_normalize_public_search(value text)
returns text
language sql
immutable
parallel safe
security invoker
set search_path = ''
as $function$
  select btrim(
    regexp_replace(
      translate(
        lower(coalesce(value, '')),
        'áàâãäéèêëíìîïóòôõöúùûüç',
        'aaaaaeeeeiiiiooooouuuuc'
      ),
      '[^a-z0-9]+',
      ' ',
      'g'
    )
  );
$function$;

revoke all on function public.croma_normalize_public_search(text) from public;
grant execute on function public.croma_normalize_public_search(text) to anon, authenticated;

create index if not exists products_public_catalog_nome_norm_trgm_idx
  on public.products using gin ((public.croma_normalize_public_search(nome)) extensions.gin_trgm_ops)
  where ativo = true and is_sellable = true and is_input = false;

create index if not exists products_public_catalog_sku_norm_trgm_idx
  on public.products using gin ((public.croma_normalize_public_search(sku)) extensions.gin_trgm_ops)
  where ativo = true and is_sellable = true and is_input = false and sku is not null;

create index if not exists products_public_catalog_short_description_norm_trgm_idx
  on public.products using gin ((public.croma_normalize_public_search(short_description)) extensions.gin_trgm_ops)
  where ativo = true and is_sellable = true and is_input = false and short_description is not null;

create or replace function public.public_catalog_products_fast(
  p_scope text default null::text,
  p_category_ids uuid[] default null::uuid[],
  p_search text default null::text,
  p_require_published boolean default null::boolean,
  p_limit integer default 60,
  p_offset integer default 0
)
returns table(
  id uuid,
  nome text,
  sku text,
  slug text,
  descricao text,
  short_description text,
  preco numeric,
  catalog_category_id uuid,
  product_type text,
  ativo boolean,
  published_on_site boolean,
  is_sellable boolean,
  is_input boolean,
  metadata jsonb,
  child_count integer,
  commercial_min_price numeric,
  total_count bigint
)
language sql
stable
security invoker
set search_path = ''
as $function$
with params as (
  select
    nullif(public.croma_normalize_public_search(p_search), '') as q,
    greatest(1, least(100, coalesce(p_limit, 60))) as lim,
    greatest(0, coalesce(p_offset, 0)) as off
),
filtered as materialized (
  select
    p.id,
    p.nome,
    case
      when params.q is null then 100
      when public.croma_normalize_public_search(p.nome) = params.q then 0
      when public.croma_normalize_public_search(p.sku) = params.q then 1
      when public.croma_normalize_public_search(p.nome) like (params.q || '%') then 2
      when public.croma_normalize_public_search(p.nome) like ('% ' || params.q || '%') then 3
      when public.croma_normalize_public_search(p.sku) like (params.q || '%') then 4
      when public.croma_normalize_public_search(p.nome) like ('%' || params.q || '%') then 5
      else 6
    end as search_rank
  from public.products p
  join public.catalog_categories c on c.id = p.catalog_category_id
  cross join params
  where p.ativo = true
    and p.is_sellable = true
    and p.is_input = false
    and c.ativo = true
    and c.public_visible = true
    and (p.product_type = 'produto' or (p.product_type = 'servico' and p.published_on_site = true))
    and (p_scope is null or p.product_type = p_scope)
    and (coalesce(p_require_published, false) = false or p.published_on_site = true)
    and (p_category_ids is null or cardinality(p_category_ids) = 0 or p.catalog_category_id = any(p_category_ids))
    and (
      params.q is null
      or public.croma_normalize_public_search(p.nome) like ('%' || params.q || '%')
      or public.croma_normalize_public_search(p.sku) like ('%' || params.q || '%')
      or public.croma_normalize_public_search(p.short_description) like ('%' || params.q || '%')
    )
),
paged as materialized (
  select filtered.id
  from filtered
  order by filtered.search_rank, filtered.nome, filtered.id
  limit (select lim from params)
  offset (select off from params)
),
total as (
  select count(*)::bigint as value from filtered
)
select
  pc.id,
  pc.nome,
  pc.sku,
  pc.slug,
  pc.descricao,
  pc.short_description,
  pc.preco,
  pc.catalog_category_id,
  pc.product_type,
  pc.ativo,
  pc.published_on_site,
  pc.is_sellable,
  pc.is_input,
  pc.metadata,
  pc.child_count,
  pc.commercial_min_price,
  total.value as total_count
from paged
join public.public_catalog_products pc on pc.id = paged.id
cross join total
order by (
  select f.search_rank from filtered f where f.id = pc.id
), pc.nome, pc.id;
$function$;

revoke all on function public.public_catalog_products_fast(text, uuid[], text, boolean, integer, integer) from public;
grant execute on function public.public_catalog_products_fast(text, uuid[], text, boolean, integer, integer) to anon, authenticated;
