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

const ROUTE_CHANNELS={instagram:'Instagram',feed:'Instagram Feed / Carrossel',stories:'Instagram Stories',reels:'Instagram Reels',whatsapp:'WhatsApp Status',tiktok:'TikTok',facebook:'Facebook',shorts:'YouTube Shorts',google:'Perfil da Empresa no Google',site:'Site',catalogo:'Catálogo',marketplace:'Marketplace'};
function routeSteps(c){
 const saved=c?.content_studio?.execution_route?.steps;
 if(Array.isArray(saved)&&saved.length)return saved;
 return [{id:'route-review',kind:'task',phase:'Preparação',when:'Antes de divulgar',title:'Conferir autorização e privacidade',task_ids:['imagens-10'],asset_ids:[],instructions:'Revise os materiais e registre a liberação antes de divulgar.'},...(c?.assets||[]).flatMap(a=>{
  const channel=String(a.channel||'Instagram');const low=channel.toLowerCase();
  const inferred=low.includes('stories')?'stories':low.includes('reel')?'reels':low.includes('whatsapp')?'whatsapp':low.includes('site')?'site':low.includes('bling')?'catalogo':low.includes('marketplace')?'marketplace':low.includes('tiktok')?'tiktok':low.includes('facebook')?'facebook':low.includes('shorts')?'shorts':'feed';
  return [...new Set(a.channels?.length?a.channels:[inferred])].map(ch=>({id:'route-'+a.id+'-'+ch,kind:['site','catalogo','marketplace'].includes(ch)?'task':'post',phase:'Distribuição',when:a.date||'Após aprovação',title:a.title,channel:ch,asset_ids:[a.id],task_ids:['site','catalogo','marketplace'].includes(ch)?['site-3']:[],instructions:'Abra o arquivo final, confira formato e perfil, use a legenda aprovada e execute no canal indicado. Registre apenas o que foi realizado.'}));
 })];
}
function routeAssets(c,s){return (s.asset_ids||[]).map(id=>(c.assets||[]).find(a=>a.id===id)).filter(Boolean)}
const isFinalMediaUrl=v=>{const url=safeUrl(v);return /^https:\/\/drive\.google\.com\/file\/d\/[A-Za-z0-9_-]+(?:\/|$)/.test(url)||(/^https:\/\//i.test(url)&&/\.(png|jpe?g|webp|gif|mp4|mov)(?:[?#]|$)/i.test(url));};
function routeFiles(a){
 const files=(Array.isArray(a.files)?a.files:[]).filter(f=>isFinalMediaUrl(f.drive_url||f.url));
 if(files.length)return files.map(f=>({name:f.name||a.title,url:safeUrl(f.drive_url||f.url),kind:f.kind||''}));
 const url=safeUrl(a.drive_url);return isFinalMediaUrl(url)?[{name:a.title,url,kind:''}]:[];
}
function routeHistory(a,s){return (Array.isArray(a.publication_history)?a.publication_history:[]).find(x=>x.channel===s.channel)}
function routeState(c,s){
 const assets=routeAssets(c,s);
 if(s.kind==='task'){
  if((s.task_ids||[]).includes('imagens-10')&&c.content_studio?.privacy_hold)return ['Revisão obrigatória','pending'];
  const tasks=(s.task_ids||[]).map(id=>(c.content_studio?.checklist||[]).find(t=>t.id===id));
  return tasks.length&&tasks.every(t=>t&&['concluida','nao_aplicavel'].includes(t.status))?['Concluído','done']:['A executar','pending'];
 }
 if(!assets.length)return ['Material não localizado','blocked'];
 if(assets.every(a=>routeHistory(a,s)))return ['Publicação registrada','done'];
 if(c.content_studio?.privacy_hold)return ['Bloqueado · revisão de privacidade','blocked'];
 if(assets.some(a=>a.planned_only||routeFiles(a).length<(String(a.channel).includes('Carrossel')?Number(String(a.format).match(/(\d+)\s*slides/i)?.[1]||1):1)))return ['Produzir / anexar todos os arquivos finais','blocked'];
 if(assets.some(a=>a.requires_price_validation===true))return ['Validar preço e estoque na ficha do produto','blocked'];
 if(assets.some(a=>!['pronto','publicado'].includes(a.status)))return ['Aguardar aprovação da peça','blocked'];
 return ['Pronto para publicar','ready'];
}
function routeCaption(s,assets){return s.caption||assets.map(a=>a.caption_publica||'').filter(Boolean).join('\n\n')}
function routeMedia(a,reference=false){
 const files=routeFiles(a);
 if(!files.length)return '<p class="meta">'+esc(a.title)+' — arquivo final pendente.</p>';
 return files.map(f=>{
  const id=f.url.match(/^https:\/\/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)(?:\/|$)/)?.[1];
  const thumb=id&&f.kind==='image'?'<img class="studio-route-thumb" loading="lazy" alt="Prévia de '+esc(f.name)+'" src="https://drive.google.com/thumbnail?id='+encodeURIComponent(id)+'&amp;sz=w320">':'';
  return '<div class="studio-route-media">'+thumb+'<div><strong>'+esc(f.name)+'</strong><br><small>'+esc(reference?'Base de produção — não é o arquivo final':'Arquivo vinculado')+'</small><br>'+link(f.url,reference?'Abrir referência no Drive':'Abrir arquivo no Drive')+'</div></div>';
 }).join('');
}
function renderRoute(c){
 const steps=routeSteps(c), states=steps.map(s=>routeState(c,s)),done=states.filter(s=>s[1]==='done').length,next=states.findIndex(s=>s[1]!=='done');
 return '<section class="studio-route" aria-label="Roteiro de execução"><h3>Roteiro prático — siga a ordem</h3><p>'+done+' de '+steps.length+' etapas concluídas. Dias sugeridos a partir da liberação, não são agendamentos.</p><progress max="'+Math.max(1,steps.length)+'" value="'+done+'"></progress>'+
 (next>=0?'<p class="note"><strong>Próxima ação:</strong> '+esc(steps[next].title)+' · '+esc(states[next][0])+'</p>':'<p class="note">Todas as etapas foram registradas como concluídas.</p>')+
 steps.map((s,i)=>{
  const [status,state]=states[i],assets=routeAssets(c,s),caption=routeCaption(s,assets),refs=[...new Set(assets.flatMap(a=>a.source_asset_ids||[]))].map(id=>(c.assets||[]).find(a=>a.id===id)).filter(Boolean);
  const label=ROUTE_CHANNELS[s.channel]||s.channel||'Operação interna';
  return '<details class="campaign-asset studio-route-step"'+(i===next||state==='ready'?' open':'')+'><summary><strong>'+String(i+1).padStart(2,'0')+' · '+esc(s.title)+'</strong><br><small>'+esc([s.when,s.phase,label,status].filter(Boolean).join(' · '))+'</small></summary><p>'+esc(s.instructions||'')+'</p>'+
  assets.map(a=>'<div><p><strong>'+esc(a.title)+'</strong> · '+esc(a.format||'')+'</p>'+routeMedia(a,!!a.planned_only)+'</div>').join('')+
  (refs.length?'<details><summary>Bases para produzir a peça ('+refs.length+')</summary>'+refs.map(a=>routeMedia(a,true)).join('')+'</details>':'')+
  (s.kind==='post'?'<div class="studio-route-caption"><strong>Legenda para '+esc(label)+'</strong><p>'+esc(caption||'Legenda final pendente.')+'</p>'+((state==='ready'||state==='done')&&!c.content_studio?.privacy_hold?'<button type="button" class="btn alt" data-route-action="copy" data-step="'+esc(s.id)+'">Copiar legenda</button>':'<small>Texto para revisão interna. Não publicar até a liberação.</small>')+'</div>':'')+
  '<div class="actions">'+assets.map(a=>'<button type="button" class="btn alt" data-route-action="edit" data-asset-id="'+esc(a.id)+'">'+(a.planned_only?'Preparar / anexar peça':'Revisar peça')+'</button>').join('')+
  (s.kind==='task'&&(s.task_ids||[]).length?'<button type="button" class="btn alt" data-route-action="task" data-step="'+esc(s.id)+'">Abrir atividades do checklist</button>':'')+
  (s.kind==='post'&&state==='ready'?'<button type="button" class="btn" data-route-action="record" data-step="'+esc(s.id)+'">Registrar publicação realizada</button>':'')+'</div>'+
  assets.map(a=>{const h=routeHistory(a,s);return h?'<p class="note">Publicado em '+esc(new Date(h.published_at).toLocaleString('pt-BR'))+' · '+link(h.published_url,'Ver publicação')+' '+esc(h.note||'')+'</p>':''}).join('')+'</details>';
 }).join('')+'</section>';
}
function openRoutePublication(c,s,trigger){
 if(routeState(c,s)[1]!=='ready')return message('A etapa não está liberada.',true);
 const dialog=document.createElement('dialog');dialog.className='studio-route-dialog';
 dialog.setAttribute('aria-labelledby','routePublicationHeading');
 dialog.innerHTML='<h3 id="routePublicationHeading">Registrar publicação realizada</h3><form><p>Confirme somente depois de publicar manualmente. Esta ação não publica conteúdo.</p><p><strong>'+esc(ROUTE_CHANNELS[s.channel]||s.channel)+'</strong></p><div class="field"><label for="routePublishedAt">Data e hora da publicação</label><input id="routePublishedAt" type="datetime-local" required></div><div class="field"><label for="routePublishedUrl">Link HTTPS (se houver)</label><input id="routePublishedUrl" type="url"></div><div class="field"><label for="routePublishedNote">Evidência ou observação (obrigatória sem link)</label><textarea id="routePublishedNote" maxlength="1000"></textarea></div><label><input id="routePublishedConfirm" type="checkbox" required> Confirmo que a publicação já foi realizada.</label><p id="routePublishedFeedback" role="status"></p><div class="actions"><button class="btn" type="submit">Salvar registro</button><button class="btn alt" type="button" data-close>Cancelar</button></div></form>';
 document.body.append(dialog);const form=dialog.querySelector('form'),get=id=>dialog.querySelector('#'+id),close=dialog.querySelector('[data-close]'),submit=form.querySelector('[type="submit"]');
 const local=new Date();get('routePublishedAt').value=new Date(local.getTime()-local.getTimezoneOffset()*60000).toISOString().slice(0,16);
 close.addEventListener('click',()=>dialog.close());dialog.addEventListener('close',()=>{dialog.remove();if(trigger.isConnected)trigger.focus()},{once:true});
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(busy)return;
  const now=findCampaign(currentCampaign),actual=routeSteps(now).find(x=>x.id===s.id),at=new Date(get('routePublishedAt').value),raw=get('routePublishedUrl').value.trim(),url=raw?safeUrl(raw):'',note=get('routePublishedNote').value.trim(),feedback=get('routePublishedFeedback');
  if(!now||now.id!==c.id||!actual||routeState(now,actual)[1]!=='ready'){feedback.textContent='Etapa não liberada. Atualize a campanha.';return}
  if(!get('routePublishedConfirm').checked||!Number.isFinite(at.getTime())||at.getTime()>Date.now()+60000||(raw&&!url.startsWith('https://'))||(!url&&!note)){feedback.textContent='Confirme a publicação, informe data válida e link HTTPS ou observação.';return}
  const old=structuredClone(campaigns);
  for(const a of routeAssets(now,actual)){if(routeHistory(a,actual))continue;const history=Array.isArray(a.publication_history)?a.publication_history:[];a.publication_history=[...history,{id:crypto.randomUUID(),channel:actual.channel,published_url:url,published_at:at.toISOString(),note,recorded_at:new Date().toISOString(),recorded_by:session.user?.id||null,method:'manual_confirmed',route_step_id:actual.id}];a.status='publicado';if(url)a.published_url=url;}
  now.updated_at=new Date().toISOString();submit.disabled=true;close.disabled=true;
  const noCancel=event=>event.preventDefault();dialog.addEventListener('cancel',noCancel);
  try{await persist();dialog.close();render();message('Publicação registrada no histórico da peça.')}
  catch(error){campaigns=old;feedback.textContent='Não foi possível salvar: '+error.message;submit.disabled=false;close.disabled=false;}
  finally{dialog.removeEventListener('cancel',noCancel)}
 });dialog.showModal();
}
studioPanel.addEventListener('click',async e=>{
 const b=e.target.closest('[data-route-action]');if(!b||busy)return;const c=findCampaign(currentCampaign);if(!c)return;
 const step=routeSteps(c).find(s=>s.id===b.dataset.step),action=b.dataset.routeAction;
 if(action==='edit'){const a=(c.assets||[]).find(a=>a.id===b.dataset.assetId);if(a){editAsset(a);$('campaignAssetForm').scrollIntoView({behavior:'smooth',block:'start'})}return}
 if(!step)return;
 if(action==='task'){const first=(step.task_ids||[])[0];const target=[...studioPanel.querySelectorAll('[data-task]')].find(n=>n.dataset.task===first);if(target){target.closest('details').open=true;target.scrollIntoView({behavior:'smooth',block:'center'});target.focus()}return}
 if(action==='copy'){if(!['ready','done'].includes(routeState(c,step)[1])||c.content_studio?.privacy_hold)return message('Legenda bloqueada até a revisão.',true);try{await navigator.clipboard.writeText(routeCaption(step,routeAssets(c,step)));message('Legenda copiada.')}catch{message('Selecione a legenda no roteiro para copiar.',true)}return}
 if(action==='record')openRoutePublication(c,step,b);
});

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
 renderRoute(c)+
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
function editAsset(a){currentAsset=a.id;$('assetTitle').value=a.title||'';$('assetChannel').value=a.channel||'Instagram Feed';$('assetFormat').value=a.format||'';$('assetStatus').value=a.status||'rascunho';$('assetDrive').value=a.drive_url||'';$('assetFinalFiles').value=(a.files||[]).map(f=>f.drive_url||f.url||'').filter(Boolean).join('\n');$('assetCanva').value=a.canva_url||'';$('assetDate').value=a.date||'';$('assetPublished').value=a.published_url||'';$('assetCaption').value=a.caption||'';$('assetPublicCaption').value=a.caption_publica||'';$('assetTitle').focus()}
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
  const previousUrls=(previous?.files||[]).map(f=>f.drive_url||f.url||'').filter(Boolean);
  const urls=$('assetFinalFiles').value.split(/\r?\n/).map(v=>v.trim()).filter(Boolean);
  if(urls.some(v=>!isFinalMediaUrl(v))||new Set(urls).size!==urls.length){message('Informe links individuais HTTPS de arquivos de mídia, sem duplicatas. Pastas e documentos não são arquivos finais.',true);return}
  const oldPrimary=previous?.drive_url||'';
  const changedList=JSON.stringify(urls)!==JSON.stringify(previousUrls);
  if(previous&&oldPrimary!==a.drive_url&&isFinalMediaUrl(a.drive_url)&&previousUrls.length&&!changedList){message('A mídia principal mudou. Atualize também os links dos arquivos finais para não reutilizar a versão anterior.',true);return}
  const newUrls=urls.length?urls:isFinalMediaUrl(a.drive_url)?[a.drive_url]:[];
  const mediaChanged=!!previous&&(changedList||oldPrimary!==a.drive_url);
  if(mediaChanged||!previous){
   a.files=newUrls.map((url,i)=>{const old=(previous?.files||[]).find(f=>(f.drive_url||f.url)===url);return old||{name:'Arquivo '+String(i+1).padStart(2,'0')+' — '+a.title,drive_url:url,kind:/reel|vídeo|video|tiktok|shorts/i.test(a.channel)?'video':'image'};});
   if(previous&&mediaChanged){
    a.media_versions=[...(previous.media_versions||[]),{saved_at:new Date().toISOString(),drive_url:oldPrimary,files:previous.files||[]}];
    if(['pronto','publicado'].includes(a.status)){message('A mídia foi alterada. Salve em revisão antes de aprovar a nova versão.',true);return}
   }
  }
  const proposed={...previous,...a};
  const finalCount=routeFiles(proposed).length,required=String(a.channel).includes('Carrossel')?Number(String(a.format).match(/(\d+)\s*slides/i)?.[1]||1):1;
  if(previous?.planned_only&&['pronto','publicado'].includes(a.status)&&finalCount<required){message('Anexe todos os arquivos finais antes de aprovar.',true);return}
  
  if(c.content_studio?.privacy_hold&&['pronto','publicado'].includes(a.status)){message('Campanha bloqueada para divulgação. Conclua a revisão e registre a liberação.',true);return}
  const old=structuredClone(campaigns);
  if(previous){Object.assign(previous,a);if(previous.planned_only&&finalCount>=required){previous.planned_only=false;}}else{c.assets||=[];c.assets.push(a)}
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

