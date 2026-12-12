import {supabase} from '/js/croma-supabase.js';
import {template,decisions,openingFields,messages} from './entrevista-modelo.js?v=20261201';
const el=id=>document.getElementById(id);
const db=()=>supabase.from('recruitment_interviews');
const candidates=()=>supabase.from('recruitment_candidates');
const opening=()=>supabase.from('recruitment_openings');
const fields='id,candidate_id,guided_status,guided_data,template_version,started_at,finished_at,revision,recorded_by,created_at';
const phases=['Pré-seleção','Contato inicial','Agendamento','Preparação','Entrevista guiada','Simulação','Avaliação','Decisão','Encaminhamento para admissão'];
const clone=x=>JSON.parse(JSON.stringify(x));
function ok(r){if(r.error)throw new Error('Não foi possível confirmar a operação. Confira a conexão e o acesso.');return r.data;}
function node(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;}
function button(text,fn,cls){const b=node('button',text,cls);b.type='button';b.onclick=()=>Promise.resolve().then(fn).catch(report);return b;}
function report(e){const target=el('guiadaAviso');if(el('guiada').open)target.textContent=e.message;else el('status').textContent=e.message;}
function label(parent,title,control){const l=node('label',title);l.append(control);parent.append(l);return control;}
function input(parent,title,value,onChange,type='textarea',disabled=false){const c=node(type==='textarea'?'textarea':'input');if(type!=='textarea')c.type=type;c.value=value??'';c.disabled=disabled;c.oninput=()=>onChange(c.value);return label(parent,title,c);}
function select(parent,title,value,options,change,disabled=false){const c=node('select');for(const item of options){const [v,t]=Array.isArray(item)?item:[item,item];c.append(new Option(t,v));}c.value=value??'';c.disabled=disabled;c.onchange=()=>change(c.value);return label(parent,title,c);}
function check(parent,title,value,change,disabled=false){const l=node('label',null,'guided-check');const c=node('input');c.type='checkbox';c.checked=!!value;c.disabled=disabled;c.onchange=()=>change(c.checked);l.append(c,node('span',title));parent.append(l);return c;}
function details(parent,title,content){const d=node('details');d.append(node('summary',title),content);parent.append(d);return d;}
function formatDate(v){return v?new Date(v).toLocaleString('pt-BR'):'—';}
function textBlock(parent,title,value){parent.append(node('h4',title),node('p',value||'—','guided-pre'));}
let row=null, session=null, refresh=null, record=null, data=null, vacancy={}, view=0, dirty=0, persisted=0, timer=null, saving=null, finishing=false, screen='other', generation=0;
const dialog=()=>el('guiada'), body=()=>el('guiadaConteudo'), notice=()=>el('guiadaAviso');
function header(title){el('guiadaTitulo').textContent=title;body().replaceChildren();notice().textContent='';if(!dialog().open)dialog().showModal();}
function status(text){notice().textContent=text;}
function pending(){return screen==='interview'&&record&&dirty!==persisted;}
function touch(){if(!record||finishing)return;dirty++;status('Alterações ainda não salvas…');clearTimeout(timer);timer=setTimeout(()=>save().catch(report),650);}
async function save(finish=false){
  clearTimeout(timer);
  if(!record)return;
  while(saving){await saving;if(!finish&&dirty===persisted)return;}
  if(!finish&&dirty===persisted)return;
  const version=dirty,id=record.id,rev=record.revision,snapshot=clone(data);
  const patch={guided_data:snapshot,revision:rev+1};
  if(finish){patch.guided_status='finished';patch.finished_at=new Date().toISOString();}
  status('Salvando…');
  const task=(async()=>{
    const result=ok(await db().update(patch).eq('id',id).eq('revision',rev).select(fields).maybeSingle());
    if(!result)throw new Error('Conflito de edição ou acesso. Suas alterações continuam na tela; não recarregue antes de copiar os dados.');
    record=result;persisted=version;status(dirty===persisted?'Salvo no Supabase · '+new Date().toLocaleTimeString('pt-BR'):'Alterações ainda não salvas…');
  })();
  saving=task;
  try{await task;}catch(e){status('Não salvo. '+e.message+' Use Salvar agora para tentar novamente.');throw e;}finally{if(saving===task)saving=null;}
  if(!finish&&dirty!==persisted){clearTimeout(timer);timer=setTimeout(()=>save().catch(report),300);}
}
async function close(){
  if(finishing)return;
  if(screen==='interview'){if(saving)await saving;if(pending())await save();if(pending())throw new Error('Ainda há alterações não salvas.');}
  clearTimeout(timer);dialog().close();screen='other';record=null;data=null;dirty=persisted=0;
  if(refresh)await refresh();
}
window.addEventListener('beforeunload',e=>{if(pending()||saving){e.preventDefault();e.returnValue='';}});
window.addEventListener('online',()=>{if(pending())save().catch(report);});
window.addEventListener('offline',()=>{if(screen==='interview')status('Sem conexão. Mantenha esta tela aberta; as alterações serão reenviadas ao reconectar.');});
function initializeDialog(){
 if(el('guiada'))return;
 const d=node('dialog');d.id='guiada';d.setAttribute('aria-labelledby','guiadaTitulo');
 const h=node('div',null,'guided-head');const t=node('h2');t.id='guiadaTitulo';h.append(t,button('Fechar',close));
 const n=node('p');n.id='guiadaAviso';n.setAttribute('role','status');n.setAttribute('aria-live','polite');
 const b=node('div');b.id='guiadaConteudo';d.append(h,n,b);document.querySelector('main').append(d);
 d.oncancel=e=>{e.preventDefault();close().catch(report);};
}
async function getOpening(v){return ok(await opening().select('details').eq('titulo',v).single()).details||{};}
function showOpeningInfo(parent,info){const box=node('div');for(const [key,name] of Object.entries(openingFields))textBlock(box,name,String(info[key]??'')||'A confirmar');details(parent,'Condições completas da vaga',box);}
async function editOpening(){
 const title=el('vaga').value;if(!title)return;
 const old=await getOpening(title),draft=clone(old);screen='other';header('Cadastro da vaga · '+title);
 for(const [key,name] of Object.entries(openingFields))input(body(),name,draft[key]??'',v=>draft[key]=v);
 body().append(button('Salvar condições da vaga',async()=>{ok(await opening().update({details:draft}).eq('titulo',title).select('titulo').single());status('Condições salvas no Supabase.');},'guided-primary'));
}
async function process(){
 const c=row, old=ok(await candidates().select('selection_process').eq('id',c.id).single()).selection_process||{},draft=clone(old);
 screen='other';header('Acompanhamento · '+c.nome);
 select(body(),'Fase interna',draft.phase||phases[0],phases,v=>draft.phase=v);
 input(body(),'Histórico de contatos e acompanhamento',draft.contacts,v=>draft.contacts=v);
 input(body(),'Agendamento (horário local de Brasília)',draft.schedule,v=>draft.schedule=v,'datetime-local');
 input(body(),'Experiências profissionais declaradas no currículo',draft.experience,v=>draft.experience=v);
 input(body(),'Próxima ação',draft.next,v=>draft.next=v);
 input(body(),'Prazo',draft.deadline,v=>draft.deadline=v,'date');
 body().append(button('Salvar acompanhamento',async()=>{ok(await candidates().update({selection_process:draft}).eq('id',c.id).select('id').single());status('Acompanhamento salvo. A etapa original não foi alterada.');},'guided-primary'));
}
function communication(){
 const c=row;screen='other';header('Mensagens · '+c.nome);
 const edit=node('textarea');edit.rows=7;const fill=k=>{edit.value=messages[k].replaceAll('[nome]',c.nome.split(' ')[0]).replaceAll('[vaga]',c.vaga);};
 select(body(),'Modelo','Convite',Object.keys(messages),fill);fill('Convite');label(body(),'Mensagem editável',edit);
 body().append(button('Copiar mensagem',async()=>{await navigator.clipboard.writeText(edit.value);status('Mensagem copiada. Nenhum envio automático.');},'guided-primary'));
}
async function prepare(){
 const c=row;if(!c)return;
 const g=++generation;const [existing,info,profile]=await Promise.all([db().select(fields).eq('candidate_id',c.id).eq('guided_status','draft').maybeSingle(),getOpening(c.vaga),candidates().select('selection_process').eq('id',c.id).single()]);
 if(g!==generation||row!==c)return;
 const saved=ok(existing);vacancy=info;
 if(saved){openRecord(saved);return;}
 if(c.etapa!=='pre_selecionada'){throw new Error('Esta rodada está restrita às candidaturas pré-selecionadas.');}
 const draft=clone(template),p=ok(profile).selection_process||{};draft.contacts=p.contacts||'';draft.experience=p.experience||'';draft.openingSnapshot=clone(info);
 screen='other';header('Preparação · '+c.nome);
 body().append(node('p',c.vaga+' · '+(p.schedule?'Agendamento: '+p.schedule.replace('T',' '):'Agendamento a confirmar')));
 select(body(),'Modelo de entrevista',template.version,[[template.version,template.name]],()=>{});
 body().append(node('p','Padrão completo: previsto para evolução futura.','guided-muted'));
 const siteCV=el('webApplication')?.firstElementChild;
 const hasSiteCV=!!siteCV?.childElementCount;
 if(hasSiteCV)details(body(),'Currículo e respostas enviados pelo site',siteCV.cloneNode(true));
 if(!el('baixar').hidden)body().append(button('Abrir currículo privado (PDF)',()=>el('baixar').click()));
 else if(!hasSiteCV)body().append(node('p','Currículo não localizado na ficha. Confira antes da entrevista.'));
 showOpeningInfo(body(),info);
 for(const item of draft.prep)check(body(),item.label,item.done,v=>item.done=v);
 input(body(),'Experiências profissionais declaradas (consulta ao currículo da ficha)',draft.experience,v=>draft.experience=v);
 input(body(),'Histórico de contatos',draft.contacts,v=>draft.contacts=v);
 input(body(),'Perguntas personalizadas para a entrevista','',v=>draft.customPrep=v);
 const prev=ok(await db().select('created_at,observacao,guided_status').eq('candidate_id',c.id).order('created_at',{ascending:false}));
 if(prev.length){const h=node('div');for(const i of prev)h.append(node('p',formatDate(i.created_at)+' · '+i.guided_status+' · '+i.observacao));details(body(),'Histórico de entrevistas',h);}
 let starting=false;
 const start=button('Iniciar entrevista agora',async()=>{
  if(starting)return;starting=true;start.disabled=true;finishing=true;
  try{
   if(draft.customPrep?.trim())for(const q of draft.customPrep.split('\n').map(s=>s.trim()).filter(Boolean))draft.stages[2].questions.push({text:q,answer:'',note:'',na:false,optional:true});
   delete draft.customPrep;
   const id=crypto.randomUUID();
   const result=await db().insert({id,candidate_id:c.id,observacao:'Entrevista guiada — consulte a ficha estruturada.',guided_status:'draft',template_version:template.version,guided_data:draft,started_at:new Date().toISOString()}).select(fields).single();
   if(result.error){const prior=ok(await db().select(fields).eq('candidate_id',c.id).eq('guided_status','draft').maybeSingle());if(prior){openRecord(prior);return;}}
   openRecord(ok(result));
  }finally{starting=false;start.disabled=false;finishing=false;}
 },'guided-primary');
 body().append(start);
}
function openRecord(item){
 record=item;data=clone(item.guided_data);vacancy=data.openingSnapshot||vacancy;dirty=persisted=0;screen='interview';view=item.guided_status==='finished'?data.stages.length:Math.min(Math.max(Number(data.stage)||0,0),data.stages.length);
 render();
}
function go(i){if(finishing)return;view=i;if(record.guided_status==='draft'){data.stage=i;touch();}render();}
function question(parent,q,locked,index){
 const card=node('article',null,'guided-question');card.append(node('h4',(index+1)+'. '+q.text+(q.optional?' (opcional)':'')));
 const qa=node('div');
 input(qa,'Pergunta (editável)',q.text,v=>{q.text=v;touch();},'textarea',locked);
 details(card,'Editar pergunta',qa);
 check(card,'Não aplicável',q.na,v=>{q.na=v;touch();},locked);
 input(card,'Resposta da candidata',q.answer,v=>{q.answer=v;touch();},'textarea',locked);
 input(card,'Observações do entrevistador',q.note,v=>{q.note=v;touch();},'textarea',locked);
 parent.append(card);
}
function summary(parent){
 const box=node('div');
 for(const s of data.stages){const c=node('div');for(const q of s.questions){if(q.na||q.answer||q.note)textBlock(c,q.text,q.na?'Não aplicável':(q.answer||'Sem resposta')+(q.note?'\nObservação: '+q.note:''));}if(!c.childNodes.length)c.append(node('p','Sem respostas registradas.'));details(box,s.title,c);}
 details(parent,'Resumo de respostas (por etapa)',box);
}
function assessment(parent,locked){
 parent.append(node('h3','Avaliação estruturada'),node('p','1: dificuldade mesmo com orientação; 2: abaixo do esperado; 3: adequado com orientação; 4: bom; 5: muito bom. Não avaliados e não aplicáveis não entram na média.'));
 const score=node('p');score.setAttribute('aria-live','polite');
 const average=()=>{const vals=data.criteria.map(c=>Number(c.score)).filter(n=>n>=1&&n<=5);score.textContent=vals.length?'Média descritiva: '+(vals.reduce((a,b)=>a+b,0)/vals.length).toFixed(2).replace('.',',')+' / 5 · '+vals.length+' critérios avaliados':'Nenhum critério avaliado. Não há classificação automática.';};
 parent.append(score);
 for(const c of data.criteria){const group=node('article',null,'guided-question');select(group,c.label,c.score,[['','Não avaliado'],['na','Não aplicável'],'1','2','3','4','5'],v=>{c.score=v;touch();average();},locked);input(group,'Observação',c.note,v=>{c.note=v;touch();},'textarea',locked);parent.append(group);}
 average();parent.append(node('h3','Requisitos objetivos'));
 for(const c of data.requirements){const group=node('article',null,'guided-question');select(group,c.label,c.value,[['','Não verificado'],'Confirmado','Não confirmado','A esclarecer','Não aplicável'],v=>{c.value=v;touch();},locked);input(group,'Detalhes',c.note,v=>{c.note=v;touch();},'textarea',locked);parent.append(group);}
 for(const [key,title] of [['positive','Pontos positivos'],['develop','Aspectos a desenvolver'],['training','Necessidades de treinamento'],['pending','Dúvidas pendentes'],['general','Observações gerais']])input(parent,title,data[key],v=>{data[key]=v;touch();},'textarea',locked);
 summary(parent);
 parent.append(node('h3','Decisão humana e próxima ação'));
 select(parent,'Decisão',data.decision,[['','Ainda não decidida'],...decisions],v=>{data.decision=v;touch();});
 input(parent,'Justificativa profissional',data.reason,v=>{data.reason=v;touch();});
 input(parent,'Próxima ação',data.next,v=>{data.next=v;touch();});
 input(parent,'Prazo de acompanhamento',data.deadline,v=>{data.deadline=v;touch();},'date');
}
function render(){
 const locked=record.guided_status==='finished';
 header((locked?'Entrevista finalizada · ':'Entrevista guiada · ')+row.nome);
 const p=node('p',data.name+' · '+record.template_version+' · '+(locked?'Finalizada':'Em andamento'),'guided-muted');
 body().append(p,node('p','Início: '+formatDate(record.started_at)+(locked?' · Término: '+formatDate(record.finished_at)+' · '+Math.max(0,Math.round((new Date(record.finished_at)-new Date(record.started_at))/60000))+' min':'')+' · Responsável: '+(record.recorded_by===session.user.id?session.profile.nome||'Proprietário':record.recorded_by)));
 const nav=node('div',null,'guided-nav');
 const progress=node('progress');progress.max=data.stages.length+1;progress.value=view+1;progress.setAttribute('aria-label','Progresso da navegação');nav.append(progress,node('span',(view+1)+' de '+(data.stages.length+1)));
 const choice=node('select');for(let i=0;i<data.stages.length;i++)choice.append(new Option((i+1)+' · '+data.stages[i].title,String(i)));choice.append(new Option('Avaliação e decisão',String(data.stages.length)));choice.value=String(view);choice.onchange=()=>go(Number(choice.value));choice.setAttribute('aria-label','Ir para etapa');nav.append(choice);body().append(nav);
 const all=node('div');for(const s of data.stages){textBlock(all,s.title,s.speech);for(const q of s.questions)all.append(node('p','• '+q.text));}textBlock(all,'Despedida',data.farewell);details(body(),'Consultar roteiro completo',all);
 if(view<data.stages.length){
  const s=data.stages[view];body().append(node('h3',s.title+' · '+s.minutes+' min'));
  const speech=s.speech.replaceAll('[nome]',row.nome.split(' ')[0]);
  const speechBox=node('div',null,'guided-speech');speechBox.append(node('strong','O que falar'),node('p',speech,'guided-pre'));body().append(speechBox);
  const edit=node('div');input(edit,'Fala ou transição',s.speech,v=>{s.speech=v;speechBox.lastChild.textContent=v.replaceAll('[nome]',row.nome.split(' ')[0]);touch();},'textarea',locked);details(body(),'Editar fala',edit);
  const observe=node('aside',null,'guided-observe');observe.append(node('strong','O que observar · uso interno'),node('p',s.observe));body().append(observe);
  if(view===7)showOpeningInfo(body(),vacancy);
  for(let i=0;i<s.questions.length;i++)question(body(),s.questions[i],locked,i);
  if(!locked)body().append(button('Adicionar pergunta personalizada',()=>{s.questions.push({text:'Nova pergunta',answer:'',note:'',na:false,optional:true});touch();render();}));
  if(view===data.stages.length-1){const farewell=node('div',null,'guided-speech');farewell.append(node('strong','Despedida'),node('p',data.farewell));body().append(farewell);const edit=node('div');input(edit,'Despedida editável',data.farewell,v=>{data.farewell=v;farewell.lastChild.textContent=v;touch();},'textarea',locked);details(body(),'Editar despedida',edit);}
 }else assessment(body(),locked);
 const controls=node('div',null,'guided-controls');
 if(view>0)controls.append(button('← Etapa anterior',()=>go(view-1)));
 controls.append(button('Salvar agora',()=>save()));
 if(view<data.stages.length)controls.append(button('Próxima etapa →',()=>go(view+1),'guided-primary'));
 if(view===data.stages.length&&!locked)controls.append(button('Finalizar entrevista',async()=>{if(!confirm('Finalizar esta entrevista? As respostas e avaliações serão preservadas; a decisão poderá ser editada posteriormente.'))return;if(data.decision&&!data.reason.trim())throw new Error('Registre a justificativa profissional da decisão.');finishing=true;body().inert=true;try{await save(true);render();status('Entrevista finalizada e salva no Supabase.');}finally{finishing=false;body().inert=false;}},'guided-primary'));
 body().append(controls);status(dirty===persisted?'Dados carregados do Supabase.':'Alterações ainda não salvas…');
}
async function history(){
 const c=row;const rows=ok(await db().select(fields).eq('candidate_id',c.id).neq('guided_status','legacy').order('created_at',{ascending:false}));
 screen='other';header('Histórico guiado · '+c.nome);
 if(!rows.length)body().append(node('p','Nenhuma entrevista guiada registrada.'));
 for(const item of rows){body().append(button(formatDate(item.started_at)+' · '+(item.guided_status==='draft'?'Retomar entrevista':'Consultar avaliação e decisão'),()=>openRecord(item)));}
}
async function compare(){
 const v=el('vaga').value;if(!v)return;
 const list=ok(await candidates().select('id,nome,etapa,selection_process').eq('vaga',v).eq('etapa','pre_selecionada').order('created_at'));
 const records=list.length?ok(await db().select(fields).in('candidate_id',list.map(c=>c.id)).neq('guided_status','legacy').order('created_at',{ascending:false})):[];
 screen='other';header('Comparação · '+v);body().append(node('p','Apoio à decisão humana. Sem ranking ou aprovação automática.'));
 const grid=node('div',null,'guided-compare');
 for(const c of list){const col=node('article',null,'guided-question');col.append(node('h3',c.nome));const r=records.find(i=>i.candidate_id===c.id);if(!r){col.append(node('p','Entrevista guiada ainda não registrada.'));grid.append(col);continue;}const d=r.guided_data;col.append(node('p',r.guided_status==='finished'?'Finalizada':'Em andamento'));
 for(const q of d.requirements||[])textBlock(col,q.label,(q.value||'Não verificado')+(q.note?' · '+q.note:''));
 for(const q of d.criteria||[])textBlock(col,q.label,(q.score==='na'?'Não aplicável':q.score||'Não avaliado')+(q.note?' · '+q.note:''));
 for(const [key,title] of [['positive','Pontos positivos'],['develop','Aspectos a desenvolver'],['training','Treinamento'],['pending','Pendências'],['general','Observações'],['decision','Decisão'],['reason','Justificativa'],['next','Próxima ação'],['deadline','Prazo']])textBlock(col,title,d[key]);
 const answers=node('div');for(const s of d.stages||[])for(const q of s.questions)if(q.answer||q.note||q.na)textBlock(answers,q.text,q.na?'Não aplicável':(q.answer||'—')+(q.note?'\n'+q.note:''));details(col,'Respostas relevantes e observações',answers);grid.append(col);}
 body().append(grid);
}
export function initGuided(owner){
 session=owner;initializeDialog();
 const bar=node('div',null,'guided-controls');
 bar.append(button('Cadastro completo da vaga',editOpening),button('Comparar pré-selecionadas',compare));
 el('vaga').closest('section').append(bar);
}
export function attachGuided(candidate,callback){
 row=candidate;refresh=callback;generation++;
 let bar=el('guided-actions');if(!bar){bar=node('div',null,'guided-controls');bar.id='guided-actions';el('registrar').after(bar);}
 bar.replaceChildren();
 if(candidate.etapa==='pre_selecionada')bar.append(button('Iniciar entrevista / Retomar',prepare,'guided-primary'),button('Acompanhamento da seleção',process),button('Modelos de comunicação',communication));
 bar.append(button('Histórico de entrevistas guiadas',history));
}
