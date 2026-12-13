import {supabase} from '/js/croma-supabase.js';
const $=id=>document.getElementById(id);
const checked=r=>{if(r.error)throw new Error(r.error.message);return r.data};
function node(tag,text){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n}
const suggestions=[
 'Um cliente pede preço de convites para amanhã, mas não informa quantidade nem tamanho. O que você perguntaria antes de responder?',
 'Um cliente chega à loja enquanto você está finalizando outro atendimento. Como você organiza a situação?',
 'Um cliente pergunta se a impressão ficará pronta hoje, mas você ainda não confirmou o prazo com a produção. O que responderia?',
 'Um cliente diz que recebeu um material diferente do pedido. Como você conduz o atendimento?'
];
function questionRow(q){
 const row=node('fieldset'),legend=node('legend','Pergunta'),label=node('label','Texto da pergunta'),text=node('textarea'),requiredLabel=node('label'),required=node('input'),up=node('button','Subir'),down=node('button','Descer'),remove=node('button','Remover');
 row.dataset.id=q.id||crypto.randomUUID();text.maxLength=500;text.required=true;text.value=q.text||'';label.append(text);required.type='checkbox';required.checked=q.required??true;requiredLabel.append(required,' Obrigatória');
 for(const b of [up,down,remove])b.type='button';
 up.onclick=()=>{const prev=row.previousElementSibling;if(prev)row.parentNode.insertBefore(row,prev)};
 down.onclick=()=>{const next=row.nextElementSibling;if(next)row.parentNode.insertBefore(next,row)};
 remove.onclick=()=>row.remove();
 row.append(legend,label,requiredLabel,up,down,remove);return row;
}
export function initWebRecruitment(){
 const area=$('webConfig'),form=$('webConfigForm'),status=$('webConfigStatus'),role=$('webRole'),conditions=$('webConditions'),published=$('webPublished'),rows=$('webQuestions'),title=$('webConfigTitle');
 let selected=null,revision=null,busy=false,loadId=0;
 const note=t=>status.textContent=t;
 function setBusy(v){busy=v;for(const el of form.querySelectorAll('button,input,select,textarea'))el.disabled=v}
 async function loadRoles(preferred){const roles=checked(await supabase.from('recruitment_job_roles').select('id,title').order('title'));role.replaceChildren(new Option('Selecione o cargo',''),...roles.map(r=>new Option(r.title,r.id)));if(preferred)role.value=preferred;return roles;}
 async function open(){
  const opening=$('vaga').value;if(!opening)return;
  const n=++loadId;selected=null;area.hidden=false;form.hidden=true;note('Carregando configuração…');
  try{
   const [config,roles]=await Promise.all([supabase.from('recruitment_web_openings').select('*').eq('opening',opening).maybeSingle().then(checked),loadRoles()]);
   if(n!==loadId||$('vaga').value!==opening)return;
   selected=opening;revision=config?.revision??null;title.textContent='Candidaturas pelo site · '+opening;
   conditions.value=config?.conditions||'';published.checked=!!config?.published;role.value=config?.role_id||(/atend|vend/i.test(opening)?roles.find(r=>r.title==='Atendimento')?.id||'':'');
   rows.replaceChildren(...(config?.questions||(/atend|vend/i.test(opening)?suggestions.map(text=>({text,required:true})):[])).map(questionRow));
   form.hidden=false;note(config?.published?'Vaga publicada.':'Vaga não publicada. Revise as condições e marque a publicação somente quando decidir abrir inscrições.');
  }catch{note('Não foi possível carregar a configuração. Confira a conexão e a migração.');}
 }
 $('webConfigure').onclick=open;
 $('vaga').addEventListener('change',()=>{++loadId;selected=null;area.hidden=true});
 $('webClose').onclick=()=>{++loadId;selected=null;area.hidden=true};
 $('webAddQuestion').onclick=()=>{if(!busy&&rows.children.length<20)rows.append(questionRow({required:true}));};
 $('webAddRole').onclick=async()=>{
  if(busy||!selected)return;const input=$('webNewRole'),name=input.value.trim();if(!name){note('Informe o nome do cargo.');input.focus();return;}
  setBusy(true);try{const added=checked(await supabase.from('recruitment_job_roles').insert({title:name}).select('id').single());await loadRoles(added.id);input.value='';note('Cargo registrado.');}catch{note('Não foi possível confirmar o cadastro do cargo. Verifique se já existe.');}finally{setBusy(false)}
 };
 form.onsubmit=async e=>{
  e.preventDefault();if(busy||!selected||selected!==$('vaga').value)return;
  const opening=selected,questions=Array.from(rows.children).map(row=>({id:row.dataset.id,text:row.querySelector('textarea').value.trim(),required:row.querySelector('input').checked}));
  if(!role.value||questions.some(q=>!q.text)||questions.length>20||(published.checked&&(!conditions.value.trim()||!questions.length))){note('Escolha o cargo, preencha as perguntas e informe as condições antes de publicar.');return;}
  const values={role_id:role.value,conditions:conditions.value.trim(),published:published.checked,questions};
  setBusy(true);
  try{
   const table=supabase.from('recruitment_web_openings');
   const result=revision===null?await table.insert({opening,...values}).select('revision,published').single():await table.update(values).eq('opening',opening).eq('revision',revision).select('revision,published').single();
   const saved=checked(result);if(selected!==opening)return;revision=saved.revision;note(saved.published?'Vaga publicada no site.':'Configuração salva. Vaga fechada para novas inscrições.');
  }catch{note('Não foi possível confirmar a configuração. Reabra para conferir se houve alteração concorrente.');}finally{setBusy(false)}
 };
}
export async function siteApplication(candidateId){
 const app=checked(await supabase.from('recruitment_web_applications').select('opening,submitted_at,cv_revision,opening_revision,cv,questions,answers').eq('candidate_id',candidateId).maybeSingle());
 const box=node('div');
 if(!app)return box;
 box.append(node('h3','Candidatura pelo site'),node('p','Origem: Site · '+new Date(app.submitted_at).toLocaleString('pt-BR')),node('p','Versão do currículo: '+app.cv_revision+' · Versão da vaga: '+app.opening_revision));
 const names={nome:'Nome',email:'E-mail',telefone:'Telefone',cidade:'Cidade e bairro',formacao:'Formação',cursos:'Cursos',experiencia:'Experiência',habilidades:'Habilidades',disponibilidade:'Disponibilidade'};
 const dl=node('dl');for(const [key,label] of Object.entries(names)){const dt=node('dt',label),dd=node('dd',app.cv[key]||'Não informado');dd.style.whiteSpace='pre-wrap';dd.style.overflowWrap='anywhere';dl.append(dt,dd);}
 dl.append(node('dt','Primeiro emprego'),node('dd',app.cv.primeiro_emprego?'Sim':'Não'));box.append(dl);
 if(typeof app.cv.foto==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(app.cv.foto)){const img=node('img');img.src=app.cv.foto;img.alt='Foto opcional do currículo';img.style.maxWidth='160px';box.append(img);}
 box.append(node('h3','Respostas enviadas'));
 const answers=node('dl');for(const q of app.questions){const dd=node('dd',app.answers[q.id]||'Não respondida');dd.style.whiteSpace='pre-wrap';dd.style.overflowWrap='anywhere';answers.append(node('dt',q.text),dd);}box.append(answers);return box;
}
