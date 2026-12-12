import {supabase,requireUser,getCustomerContext} from '/js/croma-supabase.js';
const $=id=>document.getElementById(id), fields=['nome','email','telefone','cidade','formacao','cursos','experiencia','habilidades','disponibilidade'];
const vaga=new URLSearchParams(location.search).get('vaga');
let user,opening,revision,photo='',busy=false;
const checked=result=>{if(result.error)throw new Error(result.error.message);return result.data};
function status(message){$('status').textContent=message}
function showPhoto(){const img=$('photo');img.hidden=!photo;if(photo)img.src=photo;else img.removeAttribute('src')}
function readCV(){const cv=Object.fromEntries(fields.map(k=>[k,$(k).value.trim()]));cv.primeiro_emprego=$('primeiro_emprego').checked;cv.foto=photo;return cv}
function writeCV(cv){for(const k of fields)$(k).value=cv[k]??'';$('primeiro_emprego').checked=!!cv.primeiro_emprego;photo=typeof cv.foto==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(cv.foto)?cv.foto:'';showPhoto();experience()}
function experience(){$('experiencia').required=!$('primeiro_emprego').checked}
function lock(value){busy=value;$('save').disabled=value;$('submit').disabled=value;$('foto').disabled=value;$('removePhoto').disabled=value}
async function saveCV(){
 const table=supabase.from('recruitment_web_cvs'), cv=readCV();
 const result=revision==null?await table.insert({user_id:user.id,cv}).select('revision').single():await table.update({cv}).eq('user_id',user.id).eq('revision',revision).select('revision').single();
 if(result.error)throw new Error('Não foi possível confirmar o currículo. Atualize a página para verificar a versão salva.');
 const data=checked(result);
 revision=data.revision;$('draftStatus').textContent='Rascunho salvo na sua conta. Você pode voltar depois.';return revision
}
function receipt(row){$('cv').hidden=true;$('receipt').hidden=false;$('receiptText').textContent='Sua candidatura para '+row.opening+' foi recebida em '+new Date(row.submitted_at).toLocaleString('pt-BR')+'. Protocolo: '+row.candidate_id;status('Envio confirmado pelo sistema.');$('receipt').scrollIntoView({block:'start'});}
async function existing(){return checked(await supabase.from('recruitment_web_applications').select('candidate_id,opening,submitted_at').eq('user_id',user.id).eq('opening',vaga).maybeSingle())}
$('primeiro_emprego').addEventListener('change',experience);
$('cv').addEventListener('input',()=>{$('draftStatus').textContent='Há alterações não salvas.'});
$('removePhoto').onclick=()=>{photo='';$('foto').value='';showPhoto();$('draftStatus').textContent='Há alterações não salvas.'};
$('foto').addEventListener('change',async()=>{
 const f=$('foto').files[0];if(!f)return;
 if(!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>10*1024*1024){$('draftStatus').textContent='Use JPG, PNG ou WebP de até 10 MB.';$('foto').value='';return;}
 lock(true);
 try{const bmp=await createImageBitmap(f);const c=document.createElement('canvas'),ratio=Math.min(1,480/Math.max(bmp.width,bmp.height));c.width=Math.max(1,Math.round(bmp.width*ratio));c.height=Math.max(1,Math.round(bmp.height*ratio));const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(bmp,0,0,c.width,c.height);bmp.close();const result=c.toDataURL('image/jpeg',.75);if(result.length>350000)throw new Error('Foto muito grande.');photo=result;showPhoto();$('draftStatus').textContent='Foto pronta. Salve o rascunho.';}catch{$('draftStatus').textContent='Não foi possível processar a foto.';}finally{lock(false)}
});
$('save').onclick=async()=>{if(busy)return;lock(true);try{await saveCV()}catch(error){$('draftStatus').textContent=error.message}finally{lock(false)}};
$('cv').addEventListener('submit',async event=>{
 event.preventDefault();if(busy||!opening)return;
 if(!$('ack').checked){status('Leia as informações sobre a candidatura e marque a confirmação.');$('ack').focus();return}
 if(!/^\d{10,13}$/.test($('telefone').value.replace(/\D/g,''))){status('Informe um telefone com DDD.');$('telefone').focus();return;}
 lock(true);
 try {
  const before=await existing();if(before){receipt(before);return}
  const cvRevision=await saveCV();
  const answers=Object.fromEntries(opening.questions.map(q=>[q.id,$('question-'+q.id).value.trim()]));
  const id=checked(await supabase.rpc('recruitment_submit',{p_opening:opening.opening,p_opening_revision:opening.revision,p_cv_revision:cvRevision,p_answers:answers}));
  const row=await existing();if(!row||row.candidate_id!==id)throw new Error('Confirmação indisponível');receipt(row)
 }catch(error){
  try{const row=await existing();if(row){receipt(row);return}}catch{}
  status('Não foi possível confirmar o envio. '+(/Vaga encerrada|Perguntas alteradas|Revise as respostas|currículo|campos obrigatórios/.test(error.message)?error.message:'Tente novamente sem criar outra conta. O sistema evita duplicações.'))
 }finally{lock(false)}
});
try{
 user=await requireUser(location.href);if(!user)throw new Error('auth');
 if(vaga){const row=await existing();if(row){receipt(row);throw new Error('already-submitted')}}
 const draft=checked(await supabase.from('recruitment_web_cvs').select('cv,revision').eq('user_id',user.id).maybeSingle());
 if(draft){writeCV(draft.cv);revision=draft.revision;$('draftStatus').textContent='Rascunho recuperado.'}
 else{let profile=null;try{profile=(await getCustomerContext({claim:false})).customer}catch{}writeCV({nome:profile?.nome||user.user_metadata?.nome||'',email:user.email||profile?.email||'',telefone:profile?.telefone||user.user_metadata?.telefone||''})}
 $('cv').hidden=false;status(vaga?'Revise seu currículo e responda às perguntas da vaga.':'Edite seu currículo para usar nas próximas candidaturas.');
 if(vaga){
  opening=checked(await supabase.from('recruitment_web_openings').select('opening,conditions,questions,revision').eq('opening',vaga).eq('published',true).maybeSingle());
  if(!opening){status('Esta vaga não recebe novas candidaturas. Seu currículo continua disponível.');}
  else{
   $('jobTitle').textContent=opening.opening;$('conditions').textContent=opening.conditions;$('job').hidden=false;
   for(const q of opening.questions){const l=document.createElement('label'),t=document.createElement('textarea');l.htmlFor='question-'+q.id;l.textContent=q.text+(q.required?' *':' (opcional)');t.id=l.htmlFor;t.required=q.required;t.maxLength=3000;$('questionFields').append(l,t);}
   $('questions').hidden=false;
  }
 }
}catch(error){if(!['auth','already-submitted'].includes(error.message))status('Não foi possível carregar os dados. Atualize a página e tente novamente.')}
