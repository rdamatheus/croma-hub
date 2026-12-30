import {protectInternalPage} from './interno-auth.js';
import {supabase} from './croma-supabase.js';
const session=await protectInternalPage();
if(!session)throw Error('Sessão necessária');
const owner=session.profile.role==='owner', $=id=>document.getElementById(id);
$('private').hidden=session.profile.role==='equipe';
if(owner)$('heading').textContent='Propostas da equipe';
const dialog=document.querySelector('dialog');
let active=null;
function add(parent,tag,value){
 const el=document.createElement(tag);
 el.textContent=value;parent.append(el);return el;
}
const letters = [...'CROMA'];
const keys = ['mission', 'vision', ...letters.map(l => 'value_' + l.toLowerCase())];
async function loadIdentity() {
  const status = $('identity-status'), retry = $('identity-retry');
  status.hidden = false;
  status.textContent = 'Carregando missão, visão e valores…';
  retry.hidden = true;
  try {
    const {data, error} = await supabase.from('direction_current')
      .select('item_key,live_rev,direction_revisions!inner(rev,stage,headline,complement)')
      .in('item_key', keys);
    if (error) throw error;
    const items = new Map();
    for (const {item_key, live_rev, direction_revisions: row} of data) {
      if (row?.stage === 'vigente' && row.rev === live_rev && row.headline.trim()) {
        items.set(item_key, row);
      }
    }
    if (!keys.every(key => items.has(key))) throw Error('Identidade incompleta');
    const fragment = document.createDocumentFragment();
    for (const [key, title] of [['mission', 'Missão'], ['vision', 'Visão']]) {
      const row = items.get(key);
      add(fragment, 'h2', title);
      add(fragment, 'p', row.headline).className = 'statement';
      if (row.complement) add(fragment, 'p', row.complement);
    }
    add(fragment, 'h2', 'Nossos valores');
    const list = add(fragment, 'ul', '');
    for (const letter of letters) {
      const row = items.get('value_' + letter.toLowerCase());
      const li = add(list, 'li', '');
      add(li, 'span', letter).setAttribute('aria-hidden', 'true');
      const label = add(li, 'div', '');
      add(label, 'strong', row.headline);
      if (row.complement) add(label, 'p', row.complement);
    }
    $('identity-content').replaceChildren(fragment);
    status.hidden = true;
  } catch {
    status.textContent = 'Não foi possível carregar a missão, a visão e os valores. Tente novamente.';
    retry.hidden = false;
  }
}
$('identity-retry').onclick = loadIdentity;
loadIdentity();

function edit(row){
 active=row;
 $('title').textContent=row?'Avaliar proposta':'Registrar contribuição';
 $('review').hidden=!row;
 $('write').hidden=$('kind').hidden=!!row;
 $('error').textContent='';
 if(row){
  $('original').textContent=row.message;
  for(const key of ['status','priority','reply'])$(key).value=row[key];
 }
 dialog.showModal();
}
$('new').onclick=()=>edit(null);
$('close').onclick=()=>dialog.close();
dialog.oncancel=e=>{if($('save').disabled)e.preventDefault()};
const table=()=>supabase.from('team_proposals');
async function refresh(){
 $('refresh').disabled=true;
 const {data,error}=await table().select('id,category,message,status,priority,reply,created_at').order('created_at',{ascending:false});
 $('refresh').disabled=false;
 const list=$('list');
 list.textContent=error?'Falha ao carregar. Tente atualizar.':data.length?'':'Nenhuma proposta registrada.';
 for(const row of data||[]){
  const card=add(list,'article','');
  add(card,'strong',row.category+' · '+row.status);
  add(card,'p',new Date(row.created_at).toLocaleString('pt-BR')+' · Prioridade: '+row.priority);
  add(card,'p',row.message);
  if(row.reply)add(card,'p','Retorno: '+row.reply);
  if(owner)add(card,'button','Avaliar').onclick=()=>edit(row);
 }
}
$('refresh').onclick=refresh;
document.querySelector('form').onsubmit=async e=>{
 e.preventDefault();
 if($('save').disabled)return;
 const message=$('message').value.trim(),reply=$('reply').value.trim(),status=$('status').value;
 if(!active&&message.length<5){$('error').textContent='Descreva em pelo menos cinco caracteres.';return}
 if(active&&status!=='Em análise'&&!reply){$('error').textContent='Explique a decisão.';return}
 $('save').disabled=$('close').disabled=true;
 try{
  const query=active?table().update({reply,status,priority:$('priority').value}).eq('id',active.id).eq('status',active.status).eq('reply',active.reply).eq('priority',active.priority):table().insert({category:$('category').value,message});
  const {data,error}=await query.select('id').single();
  if(error||!data)throw Error();
  if(!active)$('message').value='';
  $('notice').textContent=active?'Avaliação salva.':'Contribuição enviada para análise.';
  dialog.close();await refresh();
 }catch{$('error').textContent='Não foi possível confirmar. Atualize a lista antes de tentar novamente.'}
 finally{$('save').disabled=$('close').disabled=false}
};
refresh();
const {data,error}=await supabase.from('team_meetings').select('title,day,agenda,decisions').order('day',{ascending:false}).limit(5);
$('meet').textContent=error?'Não foi possível consultar as reuniões.':data.length?'':'Sem reuniões.';
for(const row of data||[]){
 const el=add($('meet'),'details','');
 add(el,'summary',row.title+' · '+row.day.split('-').reverse().join('/'));
 add(el,'p',row.agenda);
 if(row.decisions)add(el,'p','Decisões: '+row.decisions);
}