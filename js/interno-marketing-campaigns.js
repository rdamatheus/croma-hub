import {supabase} from './croma-supabase.js';
import {protectInternalPage} from './interno-auth.js';
import {loadModuleState,saveModuleState} from './interno-store.js';

const session=await protectInternalPage();
if(!session)throw new Error('Acesso restrito');
const KEY='marketing_campaigns_v1';
const $=id=>document.getElementById(id);
const esc=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const safeUrl=value=>{try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)?u.href:''}catch{return ''}};
const link=(url,label)=>safeUrl(url)?`<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`:'';
const statuses={rascunho:'Rascunho',aprovacao:'Em aprovação',pronto:'Pronto para postar',publicado:'Publicado'};
let campaigns=[],currentCampaign=null,currentAsset=null,productMatches=[],busy=false,revision=null;

const STUDIO_GROUPS=[["planejamento","Identificação e planejamento",["Identificar produto/serviço","Vincular cliente e pedido","Classificar arquivos originais","Verificar campanhas existentes","Definir público e objetivo","Definir conceito e argumentos"]],["imagens","Produção de imagens",["Editorial premium","Ambiente contextual","Produto em uso","Detalhes técnicos","Flat lay","Apresentação final","Imagem de catálogo 1:1","Capa de campanha","Adaptar Feed/Stories","Validar identidade, fidelidade e privacidade"]],["video","Audiovisual",["Storyboard","Selecionar trechos reais","Gravar cenas complementares","Reel 15–30 s","Reel 6–10 s","Legendas, trilha licenciada e identidade","Validar vídeo final"]],["instagram","Instagram",["Feed de apresentação","Carrossel informativo","Post de detalhes","Reel principal","Três Stories","Chamadas para ação","Programar somente após validação","Registrar links de publicações"]],["whatsapp","WhatsApp Business",["Status de apresentação","Status de demonstração","Status de conversão","Catálogo WhatsApp","Mensagem de atendimento","Link do produto no site"]],["site","Site e catálogo",["Verificar cadastro existente","Nome, categoria e descrição","Imagens/vídeos aprovados","Especificações técnicas","Fornecedor, custo, preço e margem","Variações e quantidades","Estoque/prazo","Compra ou orçamento","SEO e compartilhamento","Testar compra móvel","Publicar após validação","Avaliar destaque na home","Portfólio autorizado"]],["canais","Canais complementares",["Facebook","Perfil da Empresa no Google","TikTok","YouTube Shorts","Pinterest","Marketplaces","Material de loja"]],["resultados","Acompanhamento comercial",["Alcance e visualizações","Interações e contatos","Orçamentos originados","Vendas e conversão","Melhores conteúdos","Reaproveitamento"]]];
const taskStates={pendente:'Pendente',em_andamento:'Em andamento',revisao:'Em revisão',bloqueada:'Bloqueada',concluida:'Concluída',nao_aplicavel:'Não se aplica'};
const manager=['owner','manager'].includes(session.profile?.role);
const studioPanel=document.createElement('section');studioPanel.id='campaignContentStudio';studioPanel.className='card';$('campaignEditingName').after(studioPanel);
function buildStudio(){return {version:1,privacy_hold:true,checklist:STUDIO_GROUPS.flatMap(([group,section,labels])=>labels.map((label,i)=>({id:group+'-'+(i+1),group,section,label,status:'pendente',asset_ids:[],owner:null,due_date:null}))),formats:{feed:'1080 × 1350',stories_status_reel:'1080 × 1920',catalogo:'1200 × 1200'}}}
function renderStudio(c){
 const s=c?.content_studio;
 if(!c){studioPanel.hidden=true;return}
 studioPanel.hidden=false;
 if(!s){studioPanel.innerHTML='<h3>Content Studio</h3><p>Adicione o checklist padrão sem modificar as peças anteriores.</p><button type="button" class="btn alt" data-studio-action="init">Ativar checklist</button>';return}
 const tasks=Array.isArray(s.checklist)?s.checklist:[],applicable=tasks.filter(t=>t.status!=='nao_aplicavel'),done=applicable.filter(t=>t.status==='concluida').length;
 const taskGroups=[...new Set(tasks.map(t=>t.group))];
 const originals=Array.isArray(c.originals)?c.originals:[];
 const storyboard=s.storyboard, catalog=s.catalog;
 studioPanel.innerHTML='<h3>Content Studio · Checklist v'+esc(s.version)+'</h3><p><strong>'+done+' de '+applicable.length+' atividades aplicáveis concluídas</strong></p><progress style="width:100%" max="'+Math.max(1,applicable.length)+'" value="'+done+'"></progress>'+
 (s.privacy_hold?'<p class="note" role="alert"><strong>Divulgação bloqueada.</strong> Revise privacidade, fidelidade e autorização do cliente. As imagens não são peças públicas liberadas.</p>':'<p class="note">Revisão de divulgação registrada. Cada peça ainda exige aprovação editorial e comercial.</p>')+
 (s.goal||s.audience||s.concept?'<p>'+esc([s.concept,s.goal,s.audience].filter(Boolean).join(' · '))+'</p>':'')+
 (originals.length?'<details><summary>Registros de origem ('+originals.length+')</summary><p>Referências internas; acesso depende das permissões do Drive.</p><ul>'+originals.map(a=>'<li>'+esc(a.name)+' — '+link(a.drive_url,'Abrir original')+'</li>').join('')+'</ul></details>':'')+
 (storyboard?'<details><summary>Storyboard · '+esc(storyboard.duration_seconds)+' s</summary>'+((storyboard.scenes||[]).map(t=>'<p><strong>'+esc(t.time)+' · '+esc(t.stage)+'</strong><br>'+esc([t.type,t.source,t.direction,t.copy].filter(Boolean).join(' · '))+'</p>').join(''))+'<p><strong>Narração:</strong> '+esc(storyboard.narration)+'</p><p><strong>Áudio:</strong> '+esc(storyboard.audio)+'</p>'+((storyboard.complementary_prompts||[]).map(p=>'<p>'+esc(p)+'</p>').join(''))+'</details>':'')+
 (catalog?'<details><summary>Produto e catálogo</summary><p>'+esc(catalog.name)+' · '+esc(catalog.mode)+'</p><p>'+esc(catalog.candidate_note||'')+'</p>'+((catalog.candidates||[]).filter(id=>/^[a-f0-9-]{36}$/i.test(id)).map(id=>'<p><a href="/interno/produtos/?produto='+encodeURIComponent(id)+'&modo=ficha">Conferir candidato de cadastro ↗</a></p>').join(''))+'</details>':'')+
 (s.publication_plan?'<p class="note">'+esc(s.publication_plan)+'</p>':'')+
 taskGroups.map(g=>{const ts=tasks.filter(t=>t.group===g);return '<details class="campaign-asset" style="margin-top:8px"><summary><strong>'+esc(ts[0]?.section||g)+'</strong> · '+ts.filter(t=>t.status==='concluida').length+'/'+ts.filter(t=>t.status!=='nao_aplicavel').length+'</summary>'+ts.map(t=>'<div class="campaign-asset" style="margin-top:8px"><strong>'+esc(t.label)+'</strong><div class="grid2"><div class="field"><label>Situação<select data-task="'+esc(t.id)+'" data-field="status">'+Object.entries(taskStates).map(([v,l])=>'<option value="'+v+'"'+(v===t.status?' selected':'')+'>'+l+'</option>').join('')+'</select></label></div><div class="field"><label>Responsável<input data-task="'+esc(t.id)+'" data-field="owner" maxlength="100" value="'+esc(t.owner||'')+'"></label></div><div class="field"><label>Prazo<input type="date" data-task="'+esc(t.id)+'" data-field="due_date" value="'+esc(t.due_date||'')+'"></label></div><div class="field"><label>Materiais vinculados<select multiple data-task="'+esc(t.id)+'" data-field="asset_ids">'+(c.assets||[]).map(a=>'<option value="'+esc(a.id)+'"'+((t.asset_ids||[]).includes(a.id)?' selected':'')+'>'+esc(a.title)+'</option>').join('')+'</select></label></div></div><div class="field"><label>Instruções<textarea data-task="'+esc(t.id)+'" data-field="notes" maxlength="2000">'+esc(t.notes||'')+'</textarea></label></div>'+(t.asset_ids||[]).map(id=>(c.assets||[]).find(a=>a.id===id)).filter(Boolean).map(a=>'<p>'+esc(a.title)+' · '+link(a.drive_url,'Abrir mídia')+'<br>'+esc(a.caption_publica||'')+'</p>').join('')+'</div>').join('')+'</details>'}).join('')+
 '<div class="actions"><button type="button" class="btn" data-studio-action="save">Salvar checklist</button>'+(s.privacy_hold&&manager?'<button type="button" class="btn alt" data-studio-action="release">Registrar liberação de privacidade</button>':'')+'</div><p class="empty">A liberação não publica nem aprova automaticamente as peças.</p>';
}
studioPanel.addEventListener('click',async e=>{
 const button=e.target.closest('[data-studio-action]');if(!button||busy)return;
 const c=findCampaign(currentCampaign);if(!c)return;const action=button.dataset.studioAction;
 const old=structuredClone(campaigns);
 if(action==='init'){if(c.content_studio)return;c.content_studio=buildStudio()}
 else if(action==='save'){
  const tasks=c.content_studio?.checklist||[];
  for(const field of studioPanel.querySelectorAll('[data-task][data-field]')){
   const t=tasks.find(x=>x.id===field.dataset.task);if(!t)continue;
   const k=field.dataset.field;
   if(k==='status'&&Object.hasOwn(taskStates,field.value))t.status=field.value;
   else if(k==='asset_ids')t.asset_ids=[...field.selectedOptions].map(o=>o.value).filter(id=>(c.assets||[]).some(a=>a.id===id));
   else if(['owner','due_date','notes'].includes(k))t[k]=field.value.trim()||null;
  }
 }else if(action==='release'){
  if(!manager||!c.content_studio?.privacy_hold)return;
  if(c.content_studio.checklist?.find(t=>t.id==='imagens-10')?.status!=='concluida'){message('Salve a validação de identidade, fidelidade e privacidade como concluída antes da liberação.',true);return}
  if(!window.confirm('Confirma que o cliente autorizou a divulgação e que não há informação confidencial nem divergência material nas peças a serem aprovadas? Esta ação não publica.'))return;
  c.content_studio.privacy_hold=false;c.content_studio.privacy_release={at:new Date().toISOString(),by:session.user?.id||null};
 }else return;
 c.updated_at=new Date().toISOString();button.disabled=true;
 try{await persist();render();message('Content Studio salvo.')}
 catch(error){campaigns=old;message('Não foi possível salvar: '+error.message,true);button.disabled=false;return}
});

function message(text,bad=false){$('campaignStatus').textContent=text;$('campaignStatus').style.color=bad?'#a43b3b':'#537b23'}
function statusLabel(v){return statuses[v]||statuses.rascunho}
function findCampaign(id){return campaigns.find(c=>c.id===id)}
function render(){
  $('campaignList').innerHTML=campaigns.length?campaigns.map(c=>{
    const pieces=c.assets||[];
    return `<article class="campaign-card"><h3>${esc(c.title)}</h3><div class="meta">${esc(c.product_name||'Sem produto vinculado')} · ${pieces.length} peças · ${pieces.filter(x=>x.status==='publicado').length} publicadas</div><p>${esc(c.notes||'')}</p><div class="actions">${link(c.drive_url,'Pasta Drive')} ${link(c.canva_url,'Canva')} ${c.product_slug?`<a href="/produtos/?produto=${encodeURIComponent(c.product_slug)}" target="_blank" rel="noopener">Ver produto ↗</a>`:''}<button type="button" class="btn alt" data-campaign="${esc(c.id)}">Abrir / editar</button></div></article>`;
  }).join(''):'<p class="empty">Nenhuma campanha cadastrada.</p>';
  const c=findCampaign(currentCampaign);
  $('campaignAssetEditor').hidden=!c;
  renderStudio(c);
  if(!c)return;
  $('campaignEditingName').textContent=c.title+' · '+(c.product_name||'Sem produto');
  $('campaignAssets').innerHTML=(c.assets||[]).map(a=>`<article class="campaign-asset"><strong>${esc(a.title)}</strong> <span class="pill">${esc(statusLabel(a.status))}</span><p class="meta">${esc(a.channel)} · ${esc(a.format)} ${a.date?'· '+esc(a.date):''}</p>${a.planned_only?'<p class="note">Peça planejada · arquivo final pendente</p>':''}<p>${esc(a.caption_publica||'Legenda comercial pendente de revisão.')}</p>${(a.source_asset_ids||[]).map(id=>(c.assets||[]).find(x=>x.id===id)).filter(Boolean).map(x=>'<p class="meta">Base: '+esc(x.title)+' · '+link(x.drive_url,'Abrir referência')+'</p>').join('')}<div class="actions">${link(a.drive_url,'Arquivo Drive')} ${link(a.canva_url,'Editar no Canva')} ${link(a.published_url,'Publicação')}<button type="button" class="btn alt" data-copy="${esc(a.id)}">Copiar legenda</button><button type="button" class="btn alt" data-asset="${esc(a.id)}">Editar</button></div></article>`).join('')||'<p class="empty">Adicione a primeira peça da campanha.</p>';
}
function resetCampaign(){currentCampaign=null;currentAsset=null;$('campaignForm').reset();$('campaignFormTitle').textContent='Nova campanha vinculada a produto';$('campaignAssetEditor').hidden=true;render()}
function editCampaign(c){currentCampaign=c.id;currentAsset=null;$('campaignFormTitle').textContent='Editar campanha';$('campaignProduct').value=c.product_name||'';$('campaignTitle').value=c.title||'';$('campaignDrive').value=c.drive_url||'';$('campaignCanva').value=c.canva_url||'';$('campaignNotes').value=c.notes||'';resetAsset();render();$('campaignAssetEditor').scrollIntoView({behavior:'smooth',block:'start'})}
function resetAsset(){currentAsset=null;$('campaignAssetForm').reset();$('assetStatus').value='rascunho'}
function editAsset(a){currentAsset=a.id;$('assetTitle').value=a.title||'';$('assetChannel').value=a.channel||'Instagram Feed';$('assetFormat').value=a.format||'';$('assetStatus').value=a.status||'rascunho';$('assetDrive').value=a.drive_url||'';$('assetCanva').value=a.canva_url||'';$('assetDate').value=a.date||'';$('assetPublished').value=a.published_url||'';$('assetCaption').value=a.caption||'';$('assetPublicCaption').value=a.caption_publica||'';$('assetTitle').focus()}
async function persist(){if(busy)throw new Error('Outra gravação está em andamento');busy=true;try{if(revision){const {data,error}=await supabase.from('internal_module_state').update({data:campaigns,updated_by:session.user.id,updated_at:new Date().toISOString()}).eq('module_key',KEY).eq('updated_at',revision).select('updated_at').maybeSingle();if(error)throw error;if(!data)throw Error('A biblioteca foi alterada em outra sessão. Recarregue a página antes de salvar.');revision=data.updated_at;}else{await saveModuleState(KEY,campaigns);const {data,error}=await supabase.from('internal_module_state').select('updated_at').eq('module_key',KEY).single();if(error)throw error;revision=data.updated_at;}window.dispatchEvent(new CustomEvent('croma:marketing-campaigns-changed'))}finally{busy=false}}
async function searchProducts(term){if(term.trim().length<2)return;const {data,error}=await supabase.from('products').select('id,nome,slug').ilike('nome','%'+term.trim().replace(/[%_,]/g,' ')+'%').limit(20);if(error)throw error;productMatches=data||[];$('campaignProducts').innerHTML=productMatches.map(p=>`<option value="${esc(p.nome)}"></option>`).join('')}
let searchTimer;
$('campaignProduct').addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>searchProducts($('campaignProduct').value).catch(e=>message(e.message,true)),350)});
$('campaignForm').addEventListener('submit',async e=>{
  e.preventDefault();const title=$('campaignTitle').value.trim();if(!title)return;
  const productName=$('campaignProduct').value.trim();const match=productMatches.find(p=>p.nome===productName);
  const previous=findCampaign(currentCampaign);
  const record={id:previous?.id||crypto.randomUUID(),product_id:match?.id||(previous?.product_name===productName?previous?.product_id:null)||null,product_slug:match?.slug||(previous?.product_name===productName?previous?.product_slug:null)||null,product_name:productName,title,drive_url:safeUrl($('campaignDrive').value),canva_url:safeUrl($('campaignCanva').value),notes:$('campaignNotes').value.trim(),assets:previous?.assets||[],updated_at:new Date().toISOString()};
  const old=structuredClone(campaigns);
  if(previous)Object.assign(previous,record);else {record.content_studio=buildStudio();campaigns.unshift(record);}
  try{await persist();currentCampaign=record.id;resetAsset();render();message('Campanha salva.');}catch(error){campaigns=old;render();message('Erro ao salvar: '+error.message,true)}
});
$('campaignReset').addEventListener('click',resetCampaign);
$('campaignAssetForm').addEventListener('submit',async e=>{
  e.preventDefault();const c=findCampaign(currentCampaign);if(!c)return;
  const previous=(c.assets||[]).find(a=>a.id===currentAsset);
  const a={id:previous?.id||crypto.randomUUID(),title:$('assetTitle').value.trim(),channel:$('assetChannel').value,format:$('assetFormat').value.trim(),status:$('assetStatus').value,drive_url:safeUrl($('assetDrive').value),canva_url:safeUrl($('assetCanva').value),date:$('assetDate').value,published_url:safeUrl($('assetPublished').value),caption:$('assetCaption').value.trim(),caption_publica:$('assetPublicCaption').value.trim()};
  if(!a.title||!a.format)return;
  if(previous?.planned_only&&['pronto','publicado'].includes(a.status)&&!a.drive_url){message('Anexe o arquivo final da peça planejada antes de aprová-la.',true);return}
  if(c.content_studio?.privacy_hold&&['pronto','publicado'].includes(a.status)){message('Campanha bloqueada para divulgação. Conclua a revisão e registre a liberação.',true);return}
  const old=structuredClone(campaigns);
  if(previous){Object.assign(previous,a);if(previous.planned_only&&a.drive_url){previous.planned_only=false;}}else{c.assets||=[];c.assets.push(a)}
  c.updated_at=new Date().toISOString();
  try{await persist();resetAsset();render();message('Peça e legenda salvas.')}catch(error){campaigns=old;render();message('Erro ao salvar: '+error.message,true)}
});
$('assetReset').addEventListener('click',resetAsset);
$('campaignList').addEventListener('click',e=>{const btn=e.target.closest('[data-campaign]');if(!btn)return;const c=findCampaign(btn.dataset.campaign);if(c)editCampaign(c)});
$('campaignAssets').addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b)return;
  const c=findCampaign(currentCampaign);const a=c?.assets?.find(x=>x.id===(b.dataset.copy||b.dataset.asset));if(!a)return;
  if(b.dataset.asset){editAsset(a);return}
  if(c.content_studio?.privacy_hold){message('Legenda comercial bloqueada até a revisão de privacidade.',true);return}
  try{await navigator.clipboard.writeText(a.caption_publica||a.caption||'');message('Legenda copiada.')}catch{message('Não foi possível copiar a legenda automaticamente.',true)}
});
try{const {data:row,error}=await supabase.from('internal_module_state').select('data,updated_at').eq('module_key',KEY).maybeSingle();if(error)throw error;revision=row?.updated_at||null;campaigns=Array.isArray(row?.data)?row.data:[];render()}catch(error){message('Não foi possível carregar campanhas: '+error.message,true)}

// Abre a mesma biblioteca a partir da ficha do produto, sem criar registros duplicados.
const deepLink=new URLSearchParams(location.search);
if(deepLink.get('aba')==='campaigns'){
  document.querySelectorAll('.tabs .tab').forEach(b=>b.classList.toggle('active',b.dataset.tab==='campaigns'));
  document.querySelectorAll('.panel').forEach(p=>p.classList.toggle('active',p.id==='campaigns'));
  const campaignId=deepLink.get('campanha');
  const productId=deepLink.get('produto');
  if(campaignId){
    const selected=findCampaign(campaignId);
    if(selected)editCampaign(selected);
    else message('Campanha não encontrada nos registros atuais.',true);
  }else if(productId&&/^[a-f0-9-]{36}$/i.test(productId)){
    const {data,error}=await supabase.from('products').select('id,nome,slug').eq('id',productId).maybeSingle();
    if(error)message('Não foi possível consultar o produto: '+error.message,true);
    else if(data){
      productMatches=[data];
      $('campaignProduct').value=data.nome;
      $('campaignProducts').innerHTML='<option value="'+esc(data.nome)+'"></option>';
      $('campaignFormTitle').textContent='Nova campanha vinculada a '+data.nome;
    }else message('Produto não encontrado para vincular à campanha.',true);
  }
}

