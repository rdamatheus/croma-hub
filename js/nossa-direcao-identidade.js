// A página autentica a pessoa pelo módulo compartilhado. As políticas do banco
// decidem quais versões ela pode ler e quem pode gravar uma nova revisão.
const $ = id => document.getElementById(id);
const fields = [
  ['headline','Frase principal ou título',450,3],
  ['complement','Complemento',1200,3],
  ['foundation','Por que escolhemos essa expressão?',3000,5],
  ['conduct','Que atitudes esperamos?',1600,4],
  ['boundaries','Que limites devem ser respeitados?',1600,4],
  ['relations','Clientes, parceiros e fornecedores',1600,4],
  ['capability','O que precisa existir na Croma?',1600,4],
  ['example','Exemplo de decisão',1600,4],
  ['pending','O que falta decidir?',1200,3],
  ['reason','Motivo da revisão',600,2]
];
const columns = ['item_key','rev','stage','recorded_at',...fields.map(f=>f[0])].join(',');
const states = {vigente:'Versão da equipe',rascunho:'Rascunho',arquivado:'Arquivado'};
const sequence = ['mission','vision',...'croma'.split('').map(c=>'value_'+c),'topic_plano','topic_missao','topic_visao'];
const rank = key => sequence.includes(key) ? sequence.indexOf(key) : 20;
const date = t => new Date(t).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});
const isValue = k => k.startsWith('value_');
const label = k => ({mission:'Missão',vision:'Visão'}[k] || (isValue(k)?'Valor '+k.slice(-1).toUpperCase():'Tema'));
function node(parent,tag,text='',cls=''){
  const el=document.createElement(tag);
  if(cls)el.className=cls;
  el.textContent=text;
  parent.appendChild(el);
  return el;
}
function button(parent,text,action,cls='secondary'){
  const el=node(parent,'button',text,cls);
  el.type='button';el.onclick=action;return el;
}
function details(parent,text){
  const group=node(parent,'details');node(group,'summary',text);return group;
}
function readings(parent,row,all=false){
  const keys=fields.filter(([k])=>row[k] && (all || !['headline','complement','reason','pending'].includes(k)));
  if(!keys.length)return;
  const block=node(all?parent:details(parent,'Ver fundamento e prática'),'div','','dir-detail');
  for(const [key,title] of keys){
    node(block,'strong',title);node(block,'p',row[key]);
  }
}

export function startDirection(supabase,owner){
  const table=()=>supabase.from('direction_revisions');
  const dialog=$('directionDialog'), form=$('directionForm'), body=$('directionBody'), actions=$('directionActions');
  const message=$('dirMessage'), error=$('dirError');
  let busy=false, dirty=false, groups=new Map(), retrying=false;
  function report(text,failed=false){
    message.dataset.failed=String(failed);message.textContent=text;
  }
  async function load(saved='',focusKey=''){
    if(retrying)return;
    retrying=true;
    $('dirRetry').disabled=true;$('createDirection').hidden=true;
    if(!saved)report('Atualizando…');
    try{
      const rows=[];
      for(let from=0;;){
        const {data,error}=await table().select(columns).order('recorded_at').order('item_key').order('rev').range(from,from+199);
        if(error||!data)throw error||Error();
        rows.push(...data);from+=data.length;
        if(data.length<200)break;
      }
      groups=new Map();
      for(const row of rows){
        if(!groups.has(row.item_key))groups.set(row.item_key,{key:row.item_key,history:[]});
        groups.get(row.item_key).history.push(row);
      }
      for(const item of groups.values()){
        item.history.sort((a,b)=>b.rev-a.rev);
        item.latest=item.history[0];
        const last=item.history.find(x=>x.stage!=='rascunho');
        item.active=last?.stage==='vigente'?last:null;
        item.draft=item.latest.stage==='rascunho'?item.latest:null;
      }
      render();
      $('dirRetry').hidden=true;
      $('createDirection').hidden=!owner;
      report(saved||(!rows.length?'Nenhum registro disponível.':''));
      if(focusKey){
        const target=document.querySelector('[data-dir-key="'+focusKey+'"] button')||$('createDirection');
        target.focus({preventScroll:true});
      }
    }catch{
      report((saved?saved+' ':'')+'Não foi possível atualizar a lista. Tente novamente antes de editar.',true);
      $('dirRetry').hidden=false;
      document.querySelectorAll('.dir-actions button').forEach(b=>b.disabled=true);
    }finally{retrying=false;$('dirRetry').disabled=false}
  }

  function render(){
    const live=$('dirLive'), drafts=$('dirDrafts'), archive=$('dirArchive');
    [live,drafts,archive].forEach(el=>el.replaceChildren());
    const pair=node(live,'div','','dir-pair');
    const sorted=[...groups.values()].sort((a,b)=>rank(a.key)-rank(b.key)||a.key.localeCompare(b.key));
    const values=sorted.filter(g=>g.active&&isValue(g.key));
    const topics=sorted.filter(g=>g.active&&g.key.startsWith('topic_'));
    for(const g of sorted.filter(g=>g.active&&['mission','vision'].includes(g.key)))card(pair,g,g.active);
    if(values.length)node(live,'h3','Valores','dir-kicker');
    values.forEach(g=>card(live,g,g.active));
    if(topics.length)node(live,'h3','Temas da equipe','dir-kicker');
    topics.forEach(g=>card(live,g,g.active));
    if(!sorted.some(g=>g.active))node(live,'p','Ainda não há textos em vigor.');
    if(!owner)return;
    const pending=sorted.filter(g=>g.draft);
    const retired=sorted.filter(g=>g.latest.stage==='arquivado');
    $('pauta').hidden=$('jumpDrafts').hidden=false;
    $('jumpDrafts').textContent='Em revisão ('+pending.length+')';
    if(!pending.length)node(drafts,'p','Sem rascunhos para revisar.');
    pending.forEach(g=>card(drafts,g,g.draft));
    $('archiveSection').hidden=!retired.length;
    $('archiveLabel').textContent='Arquivados ('+retired.length+')';
    retired.forEach(g=>card(archive,g,g.latest));
  }

  function card(parent,item,row){
    const key=item.key, live=row.stage==='vigente', retired=row.stage==='arquivado';
    const el=node(parent,'article','',isValue(key)&&live?'dir-value':'');
    el.dataset.dirKey=key;
    if(isValue(key)&&live)node(el,'span',key.slice(-1).toUpperCase(),'initial');
    const text=node(el,'div');
    if(!isValue(key)||!live)node(text,'small',label(key).toUpperCase()+(live?'':' · '+states[row.stage]));
    node(text,'h3',row.headline);
    if(row.complement)node(text,'p',row.complement);
    if(!retired)readings(text,row);
    if(!owner)return;
    if(row.pending&&!retired)node(text,'p','Em aberto — '+row.pending,'dir-pending');
    const bar=node(el,'div','','dir-actions');
    if(retired){
      button(bar,'Restaurar',()=>edit(item,row,true));
    }else if(live&&item.draft){
      button(bar,'Revisar rascunho',()=>edit(item,item.draft));
      button(bar,'Editar vigente',()=>edit(item,row));
    }else{
      button(bar,live?'Editar':'Revisar',()=>edit(item,row));
    }
    button(bar,'Histórico',()=>history(item));
    if(!retired&&(!item.active||live))button(bar,'Arquivar',()=>archiveItem(item),'danger');
    if(!live&&!retired&&item.active)button(bar,'Descartar rascunho',()=>discard(item),'secondary');
    for(const b of bar.children)b.setAttribute('aria-label',b.textContent+' · '+(key.startsWith('topic_')?row.headline:label(key)));
  }

  function open(title){
    $('directionTitle').textContent=title;
    form.onsubmit=e=>e.preventDefault();
    dirty=false;body.replaceChildren();actions.replaceChildren();error.replaceChildren();
    if(!dialog.open)dialog.showModal();
    dialog.scrollTop=0;
    $('dirClose').focus({preventScroll:true});
  }
  function close(){
    if(busy)return;
    if(dirty&&!window.confirm('Sair sem salvar as alterações?'))return;
    dirty=false;dialog.close();
  }
  $('dirClose').onclick=close;
  dialog.oncancel=e=>{e.preventDefault();close()};
  form.oninput=()=>{dirty=true};
  window.addEventListener('beforeunload',e=>{
    if(busy||dirty){e.preventDefault();e.returnValue=''}
  });
  function history(item){
    open('Histórico · '+label(item.key));
    for(const row of item.history){
      const el=node(body,'article');
      node(el,'small','V'+row.rev+' · '+date(row.recorded_at)+' · '+(row===item.active?'Vigente':row===item.latest?states[row.stage]:'Anterior'));
      const view=details(el,row.headline);
      readings(view,row,true);
      if(row!==item.latest)button(view,'Usar como nova versão',()=>edit(item,row,true));
    }
    button(actions,'Fechar',close);
  }
  function archiveItem(item){
    open('Arquivar '+label(item.key).toLocaleLowerCase('pt-BR')+'?');
    node(body,'h3',item.latest.headline);
    node(body,'p','O registro sai da lista ativa, inclusive seu rascunho. O histórico é mantido e você pode restaurar o texto depois.');
    button(actions,'Cancelar',close);
    button(actions,'Confirmar arquivamento',()=>save(item,{...item.latest,reason:'Arquivamento pelo painel.'},'arquivado'),'danger');
  }
  function discard(item){
    open('Descartar o rascunho?');
    node(body,'p','O texto vigente continua com a equipe. O rascunho ficará no histórico.');
    button(actions,'Cancelar',close);
    button(actions,'Descartar',()=>save(item,{...item.active,reason:'Rascunho retirado. Texto vigente mantido.'},'vigente'),'danger');
  }
  function edit(item=null,row={},restore=false){
    open(!item?'Novo registro':(restore?'Restaurar · ':'Editar · ')+label(item.key));
    let pick;
    if(!item){
      const group=node(body,'label','Tipo de registro');
      pick=node(group,'select');
      for(const [value,name] of [['topic','Tema ou pauta'],['mission','Missão'],['vision','Visão'],...'croma'.split('').map(l=>['value_'+l,'Valor '+l.toUpperCase()])]){
        if(!groups.has(value))pick.add(new Option(name,value));
      }
      node(body,'p','Para mudar uma missão, visão ou letra já cadastrada, use Editar ou Restaurar no registro original.','dir-muted');
    }else if(item.draft&&row!==item.draft){
      node(body,'p','Ao salvar, o rascunho atual ficará no histórico. Confira o texto escolhido.','dir-pending');
    }
    if(restore)node(body,'p','Esta é uma cópia da versão '+row.rev+'. Confira antes de salvar.');
    const controls={};
    let extra, notes;
    for(const [key,name,max,rows] of fields){
      if(key==='foundation')extra=details(body,'Fundamento, atitudes e limites');
      if(key==='pending'){
        notes=details(body,'Pendência e motivo da revisão');
        notes.open=Boolean(row.pending||restore||!item);
      }
      const box=notes||extra||body;
      const field=node(box,'label',name+(key==='headline'?' *':''));
      const input=node(field,'textarea');
      input.name=key;input.rows=rows;input.maxLength=max;input.required=key==='headline';
      input.value=key==='reason'?(restore?'Restaurado a partir da versão '+row.rev+'.':''):(row[key]||'');
      controls[key]=input;
    }
    controls.pending.placeholder='Preencha só para rascunhos.';
    controls.reason.placeholder='Opcional. Exemplo: ajustamos duas palavras para esclarecer o prazo.';
    node(body,'p','Salvar para a equipe torna o texto e o motivo da revisão visíveis internamente. O rascunho fica só com você.','dir-muted');
    const token=item?.key||'topic_'+crypto.randomUUID();
    const submit=async stage=>{
      if(busy||!form.reportValidity())return;
      const values=Object.fromEntries(Object.entries(controls).map(([k,v])=>[k,v.value.trim()]));
      if(!values.headline){error.textContent='Preencha a frase principal.';controls.headline.focus();return}
      if(stage==='vigente'&&values.pending&&values.pending!==(row.pending||'').trim()){
        error.textContent='Salve a questão nova como rascunho antes de concluir ou retire a pendência.';
        notes.open=true;controls.pending.focus();return;
      }
      if(stage==='vigente'&&values.pending){
        if(!window.confirm('Considera a questão resolvida? O texto em aberto ficará apenas no histórico do rascunho.'))return;
        values.pending='';
      }
      if(stage==='vigente'&&(restore||!item||row.stage!=='vigente')&&
         !window.confirm('Confirmar esta versão para a equipe?'))return;
      const key=pick&&pick.value!=='topic'?pick.value:token;
      await save(item||{key},values,stage);
    };
    button(actions,'Salvar para a equipe',()=>submit('vigente'),'');
    button(actions,'Salvar rascunho',()=>submit('rascunho'));
    button(actions,'Cancelar',close);
    form.onsubmit=e=>{e.preventDefault();submit('rascunho')};
    controls.headline.focus({preventScroll:true});
  }
  async function save(item,values,stage){
    if(!owner||busy)return;
    const payload={item_key:item.key,rev:(item.latest?.rev||0)+1,stage};
    fields.forEach(([key])=>{payload[key]=values[key]||''});
    busy=true;
    const inputs=[...form.elements];
    inputs.forEach(i=>i.disabled=true);
    error.textContent='Salvando…';
    let written=false;
    try{
      const {data,error:issue}=await table().insert(payload).select('item_key,rev,stage').single();
      if(issue||data?.rev!==payload.rev||data?.item_key!==item.key||data.stage!==stage)throw issue||Error();
      written=true;
    }catch(e){
      const conflict=['40001','23505'].includes(e?.code);
      error.textContent=conflict?'Outra versão foi salva. Copie suas mudanças antes de fechar e atualizar.':'Não foi possível confirmar a gravação. Confira a lista antes de repetir.';
      $('dirRetry').hidden=false;
      report('Atualize a lista antes de tentar novamente.',true);
      error.scrollIntoView({block:'nearest'});
    }finally{
      busy=false;inputs.forEach(i=>i.disabled=false);
    }
    if(written){
      dirty=false;dialog.close();
      const note={arquivado:'Registro arquivado. O histórico foi preservado.',vigente:'Versão salva para a equipe.',rascunho:'Rascunho salvo. Só você pode vê-lo.'};
      await load(note[stage],item.key);
    }
  }
  $('dirRetry').onclick=()=>load();
  if(owner)$('createDirection').onclick=()=>edit();
  return load();
}
