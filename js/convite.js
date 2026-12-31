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
const key='croma.invite.'+new URLSearchParams(location.search).get('retorno');
for(const k of Object.keys(localStorage))if(k.startsWith('croma.invite.')&&Number(localStorage.getItem(k)?.split(':')[0])<Date.now())localStorage.removeItem(k);
const token=location.hash.slice(1)||localStorage.getItem(key)?.split(':')[1];
async function check(started=false){
 if(!/^[a-f0-9]{64}$/.test(token))throw Error('Abra o link original recebido pelo WhatsApp.');
 const {error}=await db.rpc('staff_link_check',{token,started});
 if(error)throw error;
}
async function resume(){
 await check();
 $('first').hidden=false;
 const {data:{session}}=await db.auth.getSession();
 if(!session)return say('Confirme seu e-mail para continuar.');
 const claims=JSON.parse(atob(session.access_token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));
 if(!claims.amr?.some(a=>['otp','magiclink'].includes(a.method)&&a.timestamp>Date.now()/1000-1800))return say('Solicite a confirmação por e-mail neste convite.');
 $('first').hidden=true;$('last').hidden=false;
 $('account').textContent=session.user.email;
 say('Confira a conta e complete seus dados.');
}
$('send').onsubmit=e=>{
 e.preventDefault();
 run(async()=>{
 await check(true);
 const nonce=crypto.randomUUID();
 localStorage.setItem('croma.invite.'+nonce,(Date.now()+1800000)+':'+token);
 const {error}=await db.auth.signInWithOtp({email:$('email').value.trim(),options:{emailRedirectTo:buildAuthRedirectUrl('confirmation','/convite/?retorno='+nonce)}});
 if(error)throw error;
 say('Abra o link enviado por e-mail neste navegador. Se necessário, reabra o convite do WhatsApp.');
 });
};
$('resume').onclick=()=>run(resume);
$('change').onclick=()=>{$('last').hidden=true;$('first').hidden=false;say('Informe seu e-mail.')};
$('keep').onchange=()=>{for(const id of ['pw','pass','repeat'])$(id).hidden=$(id).disabled=$('keep').checked};
$('finish').onsubmit=e=>{
 e.preventDefault();
 run(async()=>{
 const phone=$('phone').value.replace(/\D/g,'');
 if(!/^\d{10,15}$/.test(phone))throw Error('Confira o telefone com DDD.');
 await check();
 const {data:{user}}=await db.auth.getUser();
 if(!user||user.email!==$('account').textContent)throw Error('A conta mudou. Reabra o convite.');
 const payload={token,email:user.email,nome:$('nome').value,phone,consent:true};
 const hasPassword=await rpc('validate',payload);
 if(!hasPassword&&$('keep').checked)throw Error('Desmarque a opção e defina sua senha.');
 if(hasPassword&&!$('keep').checked&&!confirm('Substituir a senha atual desta conta? Para manter a senha, cancele e marque a opção acima.'))return say('Senha preservada.');
 if(!$('keep').checked){
 if($('pass').value!==$('repeat').value)throw Error('As senhas não coincidem.');
 const {error}=await db.auth.updateUser({password:$('pass').value});
 if(error)throw error;
 $('keep').checked=true;$('keep').onchange();
 }
 await rpc('accept',payload);
 $('finish').reset();$('last').hidden=true;$('go').hidden=false;
 say('Cadastro concluído. Seu acesso está ativo.');
 history.replaceState(null,'','/convite/');
 for(const k of Object.keys(localStorage))if(k.startsWith('croma.invite.')&&localStorage.getItem(k)?.endsWith(':'+token))localStorage.removeItem(k);
 });
};
run(resume);
