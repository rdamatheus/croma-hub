import { commercialName } from './product-commercial-copy.js';
import { searchCommercialCatalog } from './commercial-areas-data.js?v=20261212-lote2';
import { setupDirectCart } from './direct-cart.js';

const root=document.querySelector('#searchResults');
const form=document.querySelector('#commercialSearchForm');
const input=document.querySelector('#commercialSearchInput');
const status=document.querySelector('#searchStatus');
const esc=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const money=v=>Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const params=new URLSearchParams(location.search);
const initial=(params.get('q')||'').trim();
const quoteBase='https://wa.me/553230253588?text=';

function label(action){return action==='configure'?'Configurar e comprar':action==='quote'?'Solicitar orçamento':'Comprar'}
function cls(action){return action==='configure'?'configure':action==='quote'?'quote':''}
function price(item,action){
  if(action==='quote')return 'Orçamento personalizado';
  const value=Number(item.preco||item.commercial_min_price||0);
  return value>0?money(value):'Solicite orçamento';
}
function detailHref(item){
  const ref=encodeURIComponent(item.slug||item.id);
  return item.product_type==='servico'?\`/servicos/?servico=\${ref}\`:\`/produtos/?produto=\${ref}\`;
}
function hrefFor(item,action){
  if(action==='quote')return `${quoteBase}${encodeURIComponent(`Olá! Vim pela busca do site da Croma e gostaria de solicitar orçamento para ${item.nome}.`)}`;
  return detailHref(item);
}

let runId=0;
const directItems=new Map();
setupDirectCart(root,directItems);
async function run(term){
  const requestId=++runId;
  const q=String(term||'').trim();
  if(!q){status.textContent='Digite o que você procura.';root.innerHTML='<div class="search-empty">Exemplos: cartão, adesivo, caderno, placa, cabo, presente, site.</div>';return}
  status.textContent='Buscando no catálogo...';root.innerHTML='';
  try{
    const data=await searchCommercialCatalog(q,{limit:80});
    if(requestId!==runId)return;
    const categoryById=new Map(data.categories.map(c=>[c.id,c]));
    const familyById=new Map(data.families.map(f=>[f.id,f]));
    const count=data.items.length;
    status.textContent=count?`${count} resultado${count===1?'':'s'} para “${data.query}”.`:`Nenhum resultado para “${data.query}”.`;
    if(!count){root.innerHTML='<div class="search-empty">Não encontrei um item com esse termo. Tente uma palavra mais ampla ou solicite um orçamento para um projeto personalizado.</div>';return}
    directItems.clear();
    root.innerHTML=`<div class="search-grid">${data.items.map(item=>{
      const category=categoryById.get(item.catalog_category_id),family=category?familyById.get(category.family_id):null,action=data.actions.get(item.id)||'quote',media=data.media.get(item.id),href=hrefFor(item,action),external=action==='quote'?' target="_blank" rel="noopener noreferrer"':'';
      const detail=detailHref(item);
      if(action==='buy')directItems.set(String(item.id),{...item,action});
      const button=action==='buy'?`<button type="button" class="search-action" data-direct-cart="${esc(item.id)}">Comprar</button>`:`<a class="search-action ${cls(action)}" href="${esc(href)}"${external}>${esc(label(action))}</a>`;
      return `<article class="search-card"><a class="search-media" href="${esc(detail)}" aria-label="Ver ${esc(item.nome)}">${media?.url?`<img src="${esc(media.url)}" alt="${esc(media.alt_text||item.nome)}" loading="lazy">`:''}</a><div class="search-copy"><small>${esc(category?.nome||family?.nome||'Croma')}</small><h2><a href="${esc(detail)}">${esc(commercialName(item))}</a></h2><div class="search-price">${esc(price(item,action))}</div>${button}</div></article>`
    }).join('')}</div>`;
  }catch(error){if(requestId!==runId)return;console.error('commercial_search_error',error);status.textContent='Não foi possível concluir a busca agora.';root.innerHTML='<div class="search-empty"><button type="button" id="retrySearch">Tentar novamente</button> <a href="/comunicacao-marketing/">Explorar produtos e serviços</a></div>';root.querySelector('#retrySearch').onclick=()=>run(q)}
}

form?.addEventListener('submit',event=>{event.preventDefault();const q=input.value.trim();const url=new URL(location.href);if(q)url.searchParams.set('q',q);else url.searchParams.delete('q');history.replaceState({},'',url.pathname+url.search);run(q)});
input.value=initial;
run(initial);
