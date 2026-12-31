import {supabase as db, CROMA_SITE_ORIGIN, buildAuthRedirectUrl} from './croma-supabase.js';
const $=id=>document.getElementById(id);
const say=t=>$('msg').textContent=t;
async function rpc(op,p={}){
 const {data,error}=await db.rpc('staff_link',{op,p});
 if(error)throw error;
 return data;
}
let busy=false;
async function run(fn){
 if(busy)return;
 busy=true;
 document.querySelectorAll('button').forEach(b=>b.disabled=true);
 say('Aguarde…');
 try{await fn()}catch(e){
 const msg=e.message||'Falha de conexão. Tente novamente.';
 say(msg);
 if($('err'))$('err').textContent=msg;
 }finally{busy=false;document.querySelectorAll('button').forEach(b=>b.disabled=false)}
}
import {requireStaff,roleLabel} from './interno-auth.js';
const dialog=document.querySelector('dialog'), form=document.querySelector('form');
function share(token){
 const url=CROMA_SITE_ORIGIN+'/convite/#'+token;
 $('url').value=url;
 $('wa').href='https://wa.me/?text='+encodeURIComponent('Olá! Você recebeu um convite pessoal para a equipe da Croma. Confirme seu e-mail e conclua o cadastro aqui: '+url+' Não encaminhe o link.');
 $('share').hidden=false;
 $('url').focus();
}
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('url').value);say('Link copiado.')}catch{$('url').select();say('Copie o link selecionado.')}};
$('new').onclick=()=>{form.reset();$('err').textContent='';dialog.showModal()};
dialog.oncancel=e=>{if(busy)e.preventDefault()};
$('close').onclick=()=>dialog.close();
form.onsubmit=e=>{
 e.preventDefault();
 const p=Object.fromEntries(new FormData(form));
 p.denied=Array.from(form.querySelectorAll('input[type=checkbox]:not(:checked)'),el=>el.value);
 run(async()=>{
 const token=await rpc('create',p);
 dialog.close();share(token);await refresh();
 });
};
function action(box,l,op,label){
 const b=document.createElement('button');
 b.textContent=label;b.className='secondary';
 b.onclick=()=>{
 if(!confirm(label+'? '+(op==='rotate'?'O link anterior deixará de funcionar.':'Esta ação afeta o acesso.')))return;
 run(async()=>{
 const result=await rpc(op,{id:l.id});
 $('share').hidden=true;
 if(op==='rotate')share(result);
 await refresh();
 });
 };
 box.append(b);
}
const date=v=>new Date(v).toLocaleString('pt-BR');
async function refresh(){
 const {links,departments}=await rpc('list');
 $('panel').hidden=false;
 $('dept').length=1;
 for(const d of departments||[])$('dept').add(new Option(d.label,d.id));
 $('list').replaceChildren();
 for(const l of links||[]){
 const box=document.createElement('article'),title=document.createElement('strong'),detail=document.createElement('p');
 const state=l.revoked?'Acesso revogado':l.accepted?'Aceito':l.cancelled?'Cancelado':l.expired?'Expirado':l.started?'Em andamento':'Pendente';
 title.textContent=(l.nome||l.label||l.email||'Convite sem nome')+' · '+state;
 detail.textContent=[roleLabel(l.perfil),l.cargo,l.actual_email||l.email||'E-mail livre',l.phone,'Criado em '+date(l.issued),l.accepted?'Aceito em '+date(l.accepted):l.cancelled?'Cancelado em '+date(l.cancelled):'Validade até '+date(l.expires)].filter(Boolean).join(' · ');
 box.append(title,detail);
 if(!l.accepted&&!l.cancelled&&!l.expired){action(box,l,'rotate','Gerar novo link para reenviar');action(box,l,'cancel','Cancelar convite')}
 if(l.accepted&&l.ativo&&!l.revoked)action(box,l,'revoke','Revogar acesso');
 $('list').append(box);
 }
 say(links?.length?'Lista atualizada.':'Nenhum convite emitido.');
}
$('refresh').onclick=()=>run(refresh);
run(async()=>{if(await requireStaff({roles:['owner']}))await refresh()});
