import { loadPublicCatalogMeta, loadPublicCatalogPage, loadPublicCatalogItem, loadPrimaryMedia, rootCategories, categoryChildren, descendantIds, categoryPath } from './public-catalog-data.js?v=20261212-lote2';

import { loadCommercialActions } from './commercial-areas-data.js?v=20261212-lote2';
import { supabase } from './croma-supabase.js';
import { setupDirectCart } from './direct-cart.js';
import { commercialCopy, commercialName } from './product-commercial-copy.js';

const root=document.querySelector('#productCatalogRoot');
const esc=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const PAGE_SIZE=48;
const directItems=new Map();
setupDirectCart(root,directItems);
const params=new URLSearchParams(location.search);
let families=[],categories=[],categoryCounts=new Map(),page=1,selectedCategory='',selectedFamily='',searchTerm=(params.get('q')||'').trim().toLowerCase(),renderSeq=0,searchTimer=null;
const selectedProductRef=(params.get('produto')||'').trim();
const mediaCache=new Map();

function money(v){return Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}
function plainText(value){
  const raw=String(value??'').trim();
  if(!raw)return '';
  try{
    const doc=new DOMParser().parseFromString(raw,'text/html');
    return (doc.body.textContent||'').replace(/\u00a0/g,' ').replace(/\s+/g,' ').replace(/\s+([,.;:!?])/g,'$1').trim();
  }catch(_){
    return raw.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
  }
}
function familyMedia(f){return f?.image_url||''}
function categoryMedia(c,f){return c?.image_url||familyMedia(f)||''}
function categoryCount(id){return Number(categoryCounts.get(id)?.subtree||0)}
function categoryHasItems(id){return categoryCount(id)>0}
function familyCount(id){return categories.filter(c=>c.family_id===id).reduce((sum,c)=>sum+Number(categoryCounts.get(c.id)?.direct||0),0)}
function productRef(p){return p.slug||p.id}
function productHref(p){return `/produtos/?produto=${encodeURIComponent(productRef(p))}`}
function setUrl(family='',category=''){
  const u=new URL(location.href);u.searchParams.delete('familia');u.searchParams.delete('categoria');u.searchParams.delete('produto');
  if(family)u.searchParams.set('familia',family);if(category)u.searchParams.set('categoria',category);
  history.replaceState({},'',u.pathname+(u.search?u.search:''));
}
function visibleRoots(familyId){return rootCategories(categories,familyId).filter(c=>categoryHasItems(c.id))}
function visibleChildren(parentId){return categoryChildren(categories,parentId).filter(c=>categoryHasItems(c.id))}
async function cartApi(){
  if(window.CromaCart)return window.CromaCart;
  for(let i=0;i<30;i++){
    await new Promise(resolve=>setTimeout(resolve,100));
    if(window.CromaCart)return window.CromaCart;
  }
  throw new Error('Carrinho indisponível');
}

function hierarchyMarkup(f){
  const roots=visibleRoots(f.id);
  if(!roots.length)return '<div class="public-empty">Nenhum item disponível nesta família no momento.</div>';
  return `<div class="public-card-grid">${roots.map(cat=>{const media=categoryMedia(cat,f),children=visibleChildren(cat.id);return `<article class="public-card" style="padding:0;text-align:left"><button type="button" class="public-family-trigger" data-category-id="${cat.id}" data-category-slug="${esc(cat.slug)}" style="width:100%;border:0;background:transparent;text-align:left;padding:0;cursor:pointer"><div class="public-card-media">${media?`<img src="${esc(media)}" alt="${esc(cat.image_alt||cat.nome)}" loading="lazy">`:''}</div><div class="public-card-copy"><h3>${esc(cat.nome)}</h3><p>${esc(cat.descricao||'Ver produtos desta categoria.')}</p><span class="public-family-action">${categoryCount(cat.id)} item(ns)</span></div></button>${children.length?`<div style="padding:0 18px 18px;display:flex;flex-wrap:wrap;gap:8px">${children.map(child=>`<button class="public-close" type="button" data-category-id="${child.id}" data-category-slug="${esc(child.slug)}">${esc(child.nome)}</button>`).join('')}</div>`:''}</article>`}).join('')}</div>`;
}

function familyCard(f){
  const media=familyMedia(f),count=familyCount(f.id);
  return `<article class="public-family-card" data-family-card="${esc(f.slug)}"><button type="button" class="public-family-trigger" data-family-trigger="${esc(f.slug)}" aria-expanded="false"><div class="public-family-media">${media?`<img src="${esc(media)}" alt="${esc(f.image_alt||f.nome)}" loading="lazy">`:''}</div><div class="public-family-copy"><h2>${esc(f.nome)}</h2><p>${esc(f.descricao||'Conheça as categorias desta família.')}</p><span class="public-family-action">${count} item(ns) ↓</span></div></button><div class="public-family-detail" data-family-detail></div></article>`;
}

async function renderProductDetail(product){
  await ensureMedia([product.id]);
  const media=mediaCache.get(product.id),path=categoryPath(categories,families,product.catalog_category_id),backHref='/produtos/';
  const copy=commercialCopy(product);
  const displayName=copy.name;
  const description=plainText(copy.description||product.short_description||product.descricao||'');
  const {data:galleryRows,error:galleryError}=await supabase.from('product_media')
    .select('id,url,alt_text,is_primary,ordem')
    .eq('product_id',product.id).eq('kind','image').eq('ativo',true)
    .order('is_primary',{ascending:false}).order('ordem',{ascending:true}).limit(24);
  if(galleryError)console.warn('Galeria indisponível:',galleryError.message);
  const gallery=galleryError?[]:(galleryRows||[]).filter(item=>item.url);
  if(!gallery.length&&media?.url)gallery.push(media);
  const firstImage=gallery[0]||media;
  const galleryHtml=gallery.length>1?`<div class="croma-product-thumbnails" aria-label="Fotos do produto" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">${gallery.map((m,i)=>`<button type="button" class="croma-gallery-thumb" data-gallery-index="${i}" aria-label="Ver foto ${i+1} do produto" aria-pressed="${i===0?'true':'false'}" style="width:72px;height:72px;padding:3px;border:2px solid ${i===0?'#30297f':'#ddd'};border-radius:10px;background:#fff;cursor:pointer"><img src="${esc(m.url)}" alt="" loading="lazy" style="width:100%;height:100%;object-fit:contain;border-radius:6px"></button>`).join('')}</div>`:'';

  const breadcrumbItems=path.map((item,i)=>{
    const isFamily=i===0;
    const family=isFamily?item:path[0];
    const href=isFamily?`/produtos/?familia=${encodeURIComponent(item.slug)}`:`/produtos/?familia=${encodeURIComponent(family.slug)}&categoria=${encodeURIComponent(item.slug)}`;
    return `<span aria-hidden="true">›</span><a href="${esc(href)}">${esc(item.nome)}</a>`;
  }).join('');

  const actions=await loadCommercialActions([product.id]).catch(error=>{console.warn('product_detail_action_error',error);return new Map()});
  const rawAction=actions.get(product.id)||'quote';
  const directPrice=Number(product.preco||0);
  const minimumPrice=Number(product.commercial_min_price||0);
  const effectiveAction=rawAction==='buy'&&directPrice>0?'buy':rawAction==='configure'?'configure':'quote';
  const categoryLabel=path.slice(1).map(x=>x.nome).join(' › ')||path.at(-1)?.nome||'Produto Croma';
  const actionLabel=effectiveAction==='buy'?'Compra online':effectiveAction==='configure'?'Configuração antes da compra':'Orçamento personalizado';
  const consultMessage=effectiveAction==='configure'
    ?`Olá! Vim pelo site da Croma e gostaria de configurar o produto ${displayName} antes da compra.`
    :`Olá! Vim pelo site da Croma e gostaria de solicitar orçamento para ${displayName}.`;
  const consultUrl=`https://wa.me/553230253588?text=${encodeURIComponent(consultMessage)}`;
  const priceHtml=effectiveAction==='buy'
    ?`<p class="public-price" style="font-size:1.55rem!important;margin:16px 0!important">${esc(money(directPrice))}</p>`
    :effectiveAction==='configure'&&minimumPrice>0
      ?`<p class="public-price croma-product-from-price"><small>A partir de</small> ${esc(money(minimumPrice))}</p>`
      :`<p class="croma-product-commercial-state">Orçamento personalizado</p>`;
  const facts=[
    categoryLabel?['Categoria',categoryLabel]:null,
    product.sku?['Código',product.sku]:null,
    ['Atendimento',actionLabel]
  ].filter(Boolean);
  const factsHtml=`<dl class="croma-product-facts">${facts.map(([label,value])=>`<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>`;
  const availability=effectiveAction==='buy'
    ?'A disponibilidade será conferida antes de registrar o pedido.'
    :effectiveAction==='configure'
      ?'O preço final e a disponibilidade dependem das opções escolhidas e serão confirmados antes do pedido.'
      :'Prazo, disponibilidade e valor final são confirmados no orçamento.';
  const purchase=effectiveAction==='buy'
    ?`<div class="croma-product-action-box"><strong>Comprar este produto</strong><div class="croma-product-buy-row"><label>Quantidade<input id="productQty" type="number" min="1" step="1" value="1" inputmode="numeric"></label><button class="public-cta" type="button" id="addProductToCart">Adicionar ao carrinho</button><a class="public-close" href="/carrinho/">Ir para o carrinho</a></div><p id="cartFeedback" class="tx-meta" role="status" aria-live="polite"></p></div>`
    :effectiveAction==='configure'
      ?`<div class="croma-product-action-box"><strong>Configure antes de comprar</strong><p class="tx-meta">Este item precisa de definição de opções antes de fechar o valor e o pedido.</p><a class="public-cta" href="${consultUrl}" target="_blank" rel="noopener noreferrer">Consultar configuração pelo WhatsApp</a></div>`
      :`<div class="croma-product-action-box"><strong>Solicite um orçamento</strong><p class="tx-meta">Quantidade, acabamento, prazo e demais condições serão confirmados no atendimento.</p><a class="public-cta" href="${consultUrl}" target="_blank" rel="noopener noreferrer">Solicitar orçamento pelo WhatsApp</a></div>`;

  root.innerHTML=`
    <nav class="public-breadcrumb" aria-label="Caminho de navegação" style="display:flex;align-items:center;gap:7px;flex-wrap:wrap"><a href="/">Início</a><span aria-hidden="true">›</span><a href="${backHref}">Produtos</a>${breadcrumbItems}<span aria-hidden="true">›</span><strong aria-current="page">${esc(displayName)}</strong></nav>
    <section class="public-editorial-hero" style="align-items:start">
      <div class="croma-product-gallery"><div class="croma-product-main-media">${firstImage?.url?`<button type="button" id="cromaProductZoom" class="croma-product-zoom" aria-label="Ampliar foto do produto"><img id="cromaProductMainImage" src="${esc(firstImage.url)}" alt="${esc(firstImage.alt_text||displayName)}" loading="eager" referrerpolicy="no-referrer"><span class="croma-zoom-hint">Ampliar imagem ↗</span></button>`:'<div class="public-card-media" style="border-radius:20px;min-height:320px"></div>'}</div>${galleryHtml}</div>
      <div>
        <span class="public-eyebrow">${esc(categoryLabel)}</span>
        <h1 style="color:var(--pc-deep);font-size:clamp(2rem,4vw,3.8rem);line-height:1.02;margin:10px 0 14px">${esc(displayName)}</h1>
        ${priceHtml}
        ${copy.tagline?`<p class="croma-product-tagline">${esc(copy.tagline)}</p>`:''}
        <p class="public-lead">${esc(description||'Consulte as condições deste produto com a Croma.')}</p>
        ${factsHtml}
        ${copy.highlights.length?`<section class="croma-product-highlights" aria-label="Destaques do produto"><h2>Destaques</h2><ul>${copy.highlights.map(item=>`<li>${esc(item)}</li>`).join('')}</ul></section>`:''}
        <div class="tx-meta"><p><strong>Disponibilidade:</strong> ${esc(availability)}</p><p><strong>Recebimento:</strong> retirada na Croma ou entrega com frete a confirmar. Aguarde a confirmação antes de se deslocar.</p></div>
        ${purchase}
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:22px"><a class="public-close" href="${backHref}" style="text-decoration:none">← Voltar aos produtos</a></div>
      </div>
    </section>
    ${firstImage?.url?`<dialog id="cromaProductLightbox" class="croma-product-lightbox" aria-label="Foto ampliada do produto"><button type="button" id="cromaLightboxClose" class="croma-lightbox-close" aria-label="Fechar foto ampliada">Fechar ×</button><img id="cromaLightboxImage" src="${esc(firstImage.url)}" alt="${esc(firstImage.alt_text||displayName)}"></dialog>`:''}`;
  const lightbox=root.querySelector('#cromaProductLightbox');
  root.querySelector('#cromaProductZoom')?.addEventListener('click',()=>{
    if(!lightbox?.showModal)return;
    const current=root.querySelector('#cromaProductMainImage');
    const large=root.querySelector('#cromaLightboxImage');
    if(current&&large){large.src=current.src;large.alt=current.alt}
    lightbox.showModal();
  });
  root.querySelector('#cromaLightboxClose')?.addEventListener('click',()=>lightbox?.close());
  lightbox?.addEventListener('click',event=>{if(event.target===lightbox)lightbox.close()});
  root.querySelectorAll('[data-gallery-index]').forEach(button=>button.addEventListener('click',()=>{
    const selected=gallery[Number(button.dataset.galleryIndex)];
    const main=root.querySelector('#cromaProductMainImage');
    if(!selected?.url||!main)return;
    main.src=selected.url;
    main.alt=selected.alt_text||displayName;
    root.querySelectorAll('[data-gallery-index]').forEach(item=>{
      const active=item===button;
      item.setAttribute('aria-pressed',String(active));
      item.style.borderColor=active?'#30297f':'#ddd';
    });
  }));
  document.title=`${displayName} | Croma Papelaria & Presentes`;
  const addButton=root.querySelector('#addProductToCart');
  if(addButton){
    addButton.addEventListener('click',async()=>{
      const qtyInput=root.querySelector('#productQty'),feedback=root.querySelector('#cartFeedback');
      const qty=Math.max(1,Math.floor(Number(qtyInput?.value)||1));
      if(qtyInput)qtyInput.value=String(qty);
      addButton.disabled=true;feedback.textContent='Adicionando ao carrinho...';
      try{
        const cart=await cartApi();
        cart.add({productId:product.id,variantId:null,name:product.nome,qty,unitPrice:directPrice,options:{}});
        document.dispatchEvent(new CustomEvent('croma:cart-updated'));
        feedback.textContent=`${qty} unidade${qty>1?'s':''} adicionada${qty>1?'s':''} ao carrinho.`;
        addButton.textContent='Adicionado';
        setTimeout(()=>{addButton.textContent='Adicionar ao carrinho'},1200);
      }catch(error){
        console.error(error);feedback.textContent='Não foi possível adicionar o produto agora. Tente novamente.';
      }finally{addButton.disabled=false}
    });
  }
}

function renderShell(){
  const familyList=families.filter(f=>visibleRoots(f.id).length);
  root.innerHTML=`<div class="public-breadcrumb"><a href="/">Início</a><span>›</span><strong>Produtos</strong></div><div class="public-intro"><span class="public-eyebrow">Croma Papelaria & Presentes</span><h1>Produtos</h1><p class="public-lead">Papelaria, presentes e itens criativos organizados por família, categoria e subcategoria para você encontrar mais rápido.</p></div><section><div class="public-family-grid">${familyList.map(familyCard).join('')||'<div class="public-empty">O catálogo de produtos está sendo atualizado.</div>'}</div></section><section class="public-section"><div class="public-section-head"><div><span class="public-eyebrow">Busca</span><h2 class="public-section-title">Encontre um produto</h2><p>Pesquise pelo nome ou navegue pelas categorias acima.</p></div><input class="public-search" id="productSearch" type="search" placeholder="Buscar produto"></div><div id="productResults"></div></section>`;
  root.querySelectorAll('[data-family-trigger]').forEach(b=>b.addEventListener('click',()=>toggleFamily(b.dataset.familyTrigger)));
  const search=root.querySelector('#productSearch');search.value=searchTerm;search.addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{searchTerm=search.value.trim().toLowerCase();page=1;renderProducts()},250)});
  const current=new URLSearchParams(location.search),familySlug=current.get('familia')||'',catSlug=current.get('categoria')||'';
  if(catSlug){const cat=categories.find(c=>c.slug===catSlug);if(cat){selectedCategory=cat.id;selectedFamily=cat.family_id;const fam=families.find(f=>f.id===cat.family_id);if(fam)requestAnimationFrame(()=>openFamily(fam.slug,false))}}else if(familySlug){const fam=families.find(f=>f.slug===familySlug);if(fam){selectedFamily=fam.id;requestAnimationFrame(()=>openFamily(familySlug,false))}}
  renderProducts();
}

function closeFamilies(update=true){root.querySelectorAll('[data-family-card]').forEach(card=>{card.classList.remove('is-expanded');card.querySelector('[data-family-trigger]')?.setAttribute('aria-expanded','false');const detail=card.querySelector('[data-family-detail]');if(detail)detail.innerHTML=''});if(update){selectedCategory='';selectedFamily='';setUrl('','');renderProducts()}}
function toggleFamily(slug){const card=root.querySelector(`[data-family-card="${CSS.escape(slug)}"]`);if(card?.classList.contains('is-expanded'))closeFamilies();else openFamily(slug,true)}
function openFamily(slug,scroll=true){const f=families.find(x=>x.slug===slug),card=root.querySelector(`[data-family-card="${CSS.escape(slug)}"]`);if(!f||!card)return;closeFamilies(false);selectedFamily=f.id;if(scroll){selectedCategory='';page=1;}card.classList.add('is-expanded');card.querySelector('[data-family-trigger]')?.setAttribute('aria-expanded','true');const detail=card.querySelector('[data-family-detail]');detail.innerHTML=`<div class="public-family-detail-head"><div><h3>${esc(f.nome)}</h3><p>Escolha uma categoria ou subcategoria.</p></div><button class="public-close" type="button" data-family-close>Fechar</button></div>${hierarchyMarkup(f)}`;detail.querySelector('[data-family-close]')?.addEventListener('click',e=>{e.stopPropagation();closeFamilies()});detail.querySelectorAll('[data-category-id]').forEach(b=>b.addEventListener('click',()=>selectCategory(f,b.dataset.categoryId,b.dataset.categorySlug)));if(scroll){setUrl(f.slug,'');renderProducts();requestAnimationFrame(()=>card.scrollIntoView({behavior:'smooth',block:'nearest'}))}}
function selectCategory(f,id,slug){selectedFamily=f.id;selectedCategory=id;page=1;searchTerm='';const search=root.querySelector('#productSearch');if(search)search.value='';setUrl(f.slug,slug);renderProducts();root.querySelector('#productResults')?.scrollIntoView({behavior:'smooth',block:'start'})}

async function ensureMedia(ids){const missing=ids.filter(id=>!mediaCache.has(id));if(!missing.length)return;const map=await loadPrimaryMedia(missing);for(const id of missing)mediaCache.set(id,map.get(id)||null)}

async function renderProducts(){
  const box=root.querySelector('#productResults');if(!box)return;
  const seq=++renderSeq;
  const categoryIds=selectedCategory?[...descendantIds(categories,selectedCategory)]:selectedFamily?categories.filter(c=>c.family_id===selectedFamily).map(c=>c.id):[];
  box.innerHTML='<div class="public-empty">Carregando produtos...</div>';
  try{
    const result=await loadPublicCatalogPage('produto',{requirePublished:false,categoryIds,search:searchTerm,page,pageSize:PAGE_SIZE});
    if(seq!==renderSeq)return;
    const total=result.total,pages=Math.max(1,Math.ceil(total/PAGE_SIZE));
    if(page>pages){page=pages;return renderProducts()}
    const shown=result.items;
    await ensureMedia(shown.map(p=>p.id));
    if(seq!==renderSeq)return;
    const selectedPath=selectedCategory?categoryPath(categories,families,selectedCategory).map(x=>x.nome).join(' → '):'';
    const actions=await loadCommercialActions(shown.map(p=>p.id)).catch(()=>new Map());
    if(seq!==renderSeq)return;
    directItems.clear();
    for(const p of shown){if(actions.get(p.id)==='buy'&&Number(p.preco)>0)directItems.set(String(p.id),{...p,action:'buy'})}
    box.innerHTML=`<div style="display:flex;justify-content:space-between;gap:12px;align-items:center;margin:0 0 14px"><div><strong style="color:var(--pc-deep)">${total} produto(s)</strong>${selectedPath?`<div class="tx-meta">${esc(selectedPath)}</div>`:''}</div>${selectedCategory?'<button type="button" class="public-close" id="clearProductCategory">Limpar categoria</button>':''}</div>${shown.length?`<div class="public-card-grid">${shown.map(p=>{const m=mediaCache.get(p.id),path=categoryPath(categories,families,p.catalog_category_id).map(x=>x.nome);return `<article class="public-card" style="display:block;text-decoration:none;color:inherit;overflow:hidden"><a href="${productHref(p)}" aria-label="Ver ${esc(p.nome)}" style="display:block;text-decoration:none;color:inherit"><div class="public-card-media">${m?.url?`<img src="${esc(m.url)}" alt="${esc(m.alt_text||p.nome)}" loading="lazy" referrerpolicy="no-referrer">`:''}</div><div class="public-card-copy"><span class="public-eyebrow">${esc(path.slice(1).join(' › '))}</span><h3>${esc(commercialName(p))}</h3>${Number(p.preco)>0?`<p class="public-price">${esc(money(p.preco))}</p>`:''}</div></a><div style="padding:0 16px 16px">${directItems.has(String(p.id))?`<button type="button" class="public-cta" data-direct-cart="${esc(p.id)}" style="width:100%;border:0;cursor:pointer">Comprar</button>`:`<a class="public-family-action" href="${productHref(p)}">Ver produto →</a>`}</div></article>`}).join('')}</div>`:'<div class="public-empty">Nenhum produto encontrado.</div>'}${pages>1?`<div style="display:flex;justify-content:center;gap:10px;align-items:center;margin-top:24px"><button class="public-close" type="button" id="prevProductPage" ${page<=1?'disabled':''}>Anterior</button><span>Página ${page} de ${pages}</span><button class="public-close" type="button" id="nextProductPage" ${page>=pages?'disabled':''}>Próxima</button></div>`:''}`;
    box.querySelector('#clearProductCategory')?.addEventListener('click',()=>{selectedCategory='';page=1;setUrl('','');renderProducts()});
    box.querySelector('#prevProductPage')?.addEventListener('click',()=>{if(page>1){page--;renderProducts();box.scrollIntoView({behavior:'smooth',block:'start'})}});
    box.querySelector('#nextProductPage')?.addEventListener('click',()=>{if(page<pages){page++;renderProducts();box.scrollIntoView({behavior:'smooth',block:'start'})}});
  }catch(e){console.error(e);if(seq===renderSeq)box.innerHTML='<div class="public-empty">Não foi possível carregar os produtos agora.</div>'}
}

try{
  const data=await loadPublicCatalogMeta('produto',{requirePublished:false});families=data.families;categories=data.categories;categoryCounts=data.counts;
  if(selectedProductRef){
    const product=await loadPublicCatalogItem('produto',selectedProductRef,{requirePublished:false});
    if(product)await renderProductDetail(product);
    else{root.innerHTML='<div class="public-empty">Produto não encontrado. <a href="/produtos/">Voltar ao catálogo</a>.</div>';document.title='Produto não encontrado | Croma'}
  }else renderShell();
}catch(e){console.error('Falha ao carregar catálogo público de produtos.',e);root.innerHTML='<div class="public-empty">Não foi possível carregar os produtos agora. Tente novamente em instantes.</div>'}
