const title={open:'Oportunidade',lost:'Perda',repeat:'Recompra',finance:'Pagamento',production:'Produção'};
export const statuses={recent:'Recentes',late:'Atrasadas',old:'Históricas',later:'Adiadas',done:'Concluídas',discard:'Descartadas'};
const day=86400000;
const iso=d=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(d);
const date=s=>s?String(s).split('-').reverse().join('/'):'—';
const brl=n=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(n);
export function bucket(row,t,today){
 if(t?.status==='concluida')return 'done';
 if(t?.status==='cancelada')return 'discard';
 if(t?.data_inicio>today)return 'later';
 if(t?.data_limite&&t.data_limite<today)return 'late';
 if(t?.data_inicio)return 'recent';
 const age=(Date.parse(today)-Date.parse(row.date))/day;
 return !Number.isFinite(age)||age>30?'old':age>7?'late':'recent';
}
export function negotiated(d){
 const list=d.priceTexts||[];
 if(!list.length)return null;
 const last=list.at(-1);
 if(list.length>1&&!/valor final|total final|total atualizado|fica por|ficando por|com desconto|valor atualizado/.test(last))return null;
 if(/\/|\b(cada|unitario|unidade|parcela[s]?|entrada|frete|opcao|ou|por metro|a partir|sinal|desconto de|desconto r|por cento|saldo)\b|%|\d\s*x\b|desconto\s*(de\s*)?r\$/.test(last))return null;
 if((last.match(/r\$/g)||[]).length!==1)return null;
 const m=last.replaceAll('*','').match(/(?:\btotal(?: geral| final| atualizado| do pedido| do orcamento)?|valor (?:final|atualizado)|fica por|ficando por|com desconto fica)\s*[:=\-]?\s*r\$\s*((?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{2})?)(?![\d\w]|[.,]\d)/);
 const cents=m&&Math.round(Number(m[1].replaceAll('.','').replace(',','.'))*100);
 return Number.isSafeInteger(cents)&&cents>0?cents:null;
}

export function compare(row,ledger){
 if(row.contact.pending)return ['Sem cadastro vinculado. Identifique o cliente antes de conciliar.'];
 const lines=[];
 for(const x of ledger){
  if(x.customer_id!==row.contact.id)continue;
  const when=iso(new Date(x.created_at));
  const near=when>=row.first&&when<=row.date||Math.min(...[row.first,row.date].map(d=>Math.abs(Date.parse(d)-Date.parse(when))))<=7*day;
  const exact=row.reference!=null&&x.total!=null&&Math.round(Number(x.total)*100)===row.reference;
  const relation=near&&exact?'Data e valor compatíveis':near?'Data próxima':exact?'Mesmo valor em outro período':'Outro registro do cliente';
  lines.push([relation,x.code,date(when),x.total==null?'Valor a conferir':brl(x.total),x.status,x.erp,...(x.payments||[])].filter(Boolean).join(' · '));
  if(near&&exact&&x.order&&!/cancel/.test(x.status)&&row.amount!=null){
   row.amount=null;row.tags=row.tags.filter(k=>k!=='potential');row.reason='Possível pedido existente · fora da previsão';
  }
 }
 return lines.length?lines:['Sem pedido ou proposta visível para este cadastro.'];
}
export function createManagement({supabase,session,queryAll}){
 const owner=session.profile.role==='owner',manager=owner||session.profile.role==='manager';
 const tasks=new Map(),fields='id,whatsapp_signal_key,status,data_inicio,data_limite,responsavel_id,updated_at';
 let staff=[],today;
 const query=(table,cols,apply)=>queryAll(table,cols,q=>apply(q).order('id'));
 const by=async(table,cols,key,ids,extra=q=>q)=>{
  const out=[];
  for(let i=0;i<ids.length;i+=40)out.push(...await query(table,cols,q=>extra(q.in(key,ids.slice(i,i+40)))));
  return out;
 };
 const key=(r,k)=>'wa:'+r.anchor+':'+(r.future?'future':k);
 const task=(r,k)=>tasks.get(key(r,k));
 const parts=r=>r.tags.filter(k=>title[k]);
 const scope=k=>k==='waiting'||k==='potential'?'open':k;
 async function load(results){
  today=iso(new Date());
  const ids=results.filter(x=>!x.contact.pending).map(x=>x.contact.id);
  const rows=results.flatMap(r=>r.rows);
  const [people,current,orders,quotes]=await Promise.all([
   query('profiles','id,nome',q=>q.eq('ativo',true).in('role',['owner','manager','equipe'])),
   by('tasks',fields,'whatsapp_signal_key',rows.flatMap(r=>parts(r).map(k=>key(r,k)))),
   by('orders','id,customer_id,order_code,status,total,created_at','customer_id',ids),
   manager?by('sales_proposals','id,customer_id,proposal_no,status,created_at,bling_sync_status,bling_proposal_id','customer_id',ids):[]
  ]);
  staff=people;tasks.clear();for(const t of current)tasks.set(t.whatsapp_signal_key,t);
  const [payments,maps,items]=await Promise.all([
   by('payments','id,order_id,status,amount,environment','order_id',orders.map(o=>o.id),q=>q.eq('environment','production')),
   owner?by('erp_entity_mappings','id,local_id,external_id,sync_status,last_synced_at','local_id',orders.map(o=>o.id),q=>q.eq('provider','bling').eq('entity_type','order')):[],
   manager?by('sales_proposal_items','id,proposal_id,is_selected,line_total','proposal_id',quotes.map(x=>x.id)):[]]);
  const ledger=orders.map(o=>{
   const m=maps.find(x=>x.local_id===o.id);
   return {...o,order:true,code:'Pedido '+o.order_code,erp:!owner?'Bling restrito':m?'Bling '+m.external_id+' · '+m.sync_status:'Sem vínculo Bling visível',
    payments:payments.filter(p=>p.order_id===o.id&&p.environment==='production').map(p=>'Pagamento '+brl(p.amount)+' · '+p.status)};
  });
  for(const p of quotes){
   const lines=items.filter(i=>i.proposal_id===p.id&&i.is_selected);
   ledger.push({...p,code:'Proposta '+p.proposal_no,total:lines.length===1?lines[0].line_total:null,
    erp:p.bling_proposal_id?'Bling '+p.bling_proposal_id+' · '+p.bling_sync_status:'Sem vínculo Bling visível'});
  }
  for(const row of rows)row.matches=compare(row,ledger);
  return manager?'Conciliação por cadastro com pedidos, propostas, pagamentos de produção e vínculos Bling disponíveis.':'Propostas e vínculos Bling restritos à gestão.';
 }
 function view(rows,filter){
  const mode=document.getElementById('wa-priority').value;
  const out=[];
  for(const row of rows){
   const selected=parts(row).filter(k=>{
    const state=bucket(row,task(row,k),today);
    return mode==='all'||mode===state||mode==='active'&&['recent','late'].includes(state);
   });
   if(!selected.length)continue;
   const tags=row.tags.filter(k=>selected.includes(scope(k))&&(k!=='potential'||['recent','late'].includes(bucket(row,task(row,'open'),today))));
   out.push({...row,tags,amount:tags.includes('potential')?row.amount:null});
  }
  const rank=r=>Math.min(...parts(r).filter(k=>!filter||scope(filter)===k).map(k=>['late','recent','old','later','done','discard'].indexOf(bucket(r,task(r,k),today))));
  return out.sort((a,b)=>rank(a)-rank(b));
 }
 function render(row,info,el,draw){
  const box=el('details'),heading=el('summary','Conciliação · '+row.matches.length+' referência(s)');
  box.append(heading);
  for(const line of row.matches)box.append(el('p',line));
  info.append(box);
  for(const k of parts(row)){
   const t=task(row,k),state=bucket(row,t,today);
   const name=staff.find(p=>p.id===t?.responsavel_id)?.nome;
   const b=el('button',[title[k],statuses[state],state==='later'?date(t.data_inicio):'',name||'Sem responsável','Gerenciar'].filter(Boolean).join(' · '),'internal-btn secondary');
   b.type='button';b.dataset.stage=state;
   b.onclick=()=>edit(row,k,draw,b);
   info.append(b);
  }
 }
 function edit(row,k,draw,trigger){
  const $=id=>document.getElementById('wa-'+id);
  const dialog=$('manage'),old=task(row,k);
  $('subject').textContent=row.contact.label+' · '+row.product+' · '+title[k];
  $('owner').replaceChildren(new Option('Sem responsável',''));
  for(const p of staff)$('owner').add(new Option(p.nome||'Equipe',p.id));
  if(old?.responsavel_id&&!staff.some(x=>x.id===old.responsavel_id))$('owner').add(new Option('Conta inativa',old.responsavel_id));
  $('owner').value=old?.responsavel_id||'';
  $('action').value='assign';$('until').min=iso(new Date(Date.now()+day));$('until').value='';
  $('action').onchange=()=>{const later=$('action').value==='later';$('until').disabled=!later;$('until').required=later;};
  $('action').onchange();$('feedback').textContent='';
  const lock=v=>{for(const id of ['apply','cancel','owner','action'])$(id).disabled=v;$('until').disabled=v||$('action').value!=='later';};
  $('cancel').onclick=()=>dialog.close();
  dialog.oncancel=e=>{if($('apply').disabled)e.preventDefault();};
  dialog.onclose=()=>{if(trigger.isConnected)trigger.focus();else $('run').focus();};
  $('form').onsubmit=async e=>{
   e.preventDefault();if($('apply').disabled)return;
   const action=$('action').value,until=$('until').value;
   if(action==='later'&&(!until||until<=iso(new Date()))){$('feedback').textContent='Escolha uma data futura.';return;}
   const values={responsavel_id:$('owner').value||null,updated_at:new Date().toISOString()};
   if(action!=='assign')Object.assign(values,{
    status:action==='done'?'concluida':action==='discard'?'cancelada':'pendente',
    data_inicio:action==='later'?until:null,data_limite:action==='later'?until:null,
    concluida_em:action==='done'?values.updated_at:null
   });
   if(!old&&action==='assign'&&!values.responsavel_id){$('feedback').textContent='Escolha um responsável ou outra ação.';return;}
   lock(true);$('feedback').textContent='Salvando…';
   try{
    const q=old?supabase.from('tasks').update(values).eq('id',old.id).eq('updated_at',old.updated_at):
     supabase.from('tasks').insert({...values,whatsapp_signal_key:key(row,k),titulo:('WhatsApp · '+title[k]+' · '+row.contact.label+' · '+row.product).slice(0,180),
      descricao:'Triagem comercial · '+date(row.date)+' · /interno/whatsapp-lab/clientes/#inteligencia-comercial',
      origem:'pontual',visibility_level:'all_staff',created_by:session.user.id});
    const {data,error}=await q.select(fields).single();
    if(error||!data||data.whatsapp_signal_key!==key(row,k))throw Error();
    tasks.set(key(row,k),data);today=iso(new Date());dialog.close();draw();
    $('notice').textContent='Tarefa atualizada · '+title[k]+' · '+statuses[bucket(row,data,today)];
   }catch{$('feedback').textContent='Não foi possível confirmar. Atualize o painel antes de tentar novamente.';}
   finally{lock(false);}
  };
  dialog.showModal();$('action').focus();
 }
 return {load,view,render};
}
