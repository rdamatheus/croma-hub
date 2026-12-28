import {protectInternalPage} from './interno-auth.js';
import {supabase} from './croma-supabase.js';
const session=await protectInternalPage();
if(session){
const owner=session.profile.role==='owner', $=id=>document.getElementById(id);
$('private').hidden=session.profile.role==='equipe';
if(owner)$('heading').textContent='Propostas da equipe';
const dialog=$('proposal');
import('./nossa-direcao-identidade.js?v=20261227-2')
  .then(({startDirection})=>startDirection(supabase,owner))
  .catch(()=>{$('dirMessage').textContent='Falha ao abrir a identidade. Recarregue a página.'});
let active=null;
function add(parent,tag,value){
 const el=document.createElement(tag);
 el.textContent=value;parent.append(el);return el;
}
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
dialog.querySelector('form').onsubmit=async e=>{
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
}
