import {ANALYSIS_SCHEMA} from './whatsapp-lab-model.js';

// Dry-run contract with the existing model. No transport, key or storage.
export function* prepareAnalysis(parts){
 for(const {id,offset,direction,text} of parts){
  yield {source:id,offset,request:{store:false,input:JSON.stringify({direction,text}),
   text:{format:{type:'json_schema',name:'croma_lab_analysis',strict:true,schema:ANALYSIS_SCHEMA}}}};
 }
}

// Transient cache scoped to one open customer. Never persist chat text on the device.
const normalize=s=>s.normalize('NFD').replace(/[\u0300-\u036f\u200e\u200f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
const products=[
 ['Display',/\bdisplays?\b/],['Livreto',/\b(livretos?|revistas?)\b/],
 ['Panfleto',/\b(panfletos?|flyers?|folhetos?)\b/],['Envelopamento',/\benvelopamento\b/],
 ['Adesivo',/\badesivos?\b/],['Cartão gráfico',/\b(cartao|cartoes) (de visita|fidelidade|personalizad|postal|de agradecimento)/],
 ['Impressão',/\b(impressao|impressoes)\b/],
 ['Outros impressos',/\b(lonas?|banners?|placas?|folders?|cardapios?|crachas?)\b/]
];
function scan(text,direction){
 const t=normalize(text);
 const incoming=direction==='recebida',outgoing=direction==='enviada';
 const system=/^(sua (ia esta aprendendo|empresa (agora )?usa um servico seguro)|as mensagens e (as )?ligacoes sao protegidas|voce apagou esta mensagem|esta mensagem foi apagada)/.test(t);
 if(!t||system)return null;
 const loss=incoming&&/\b(desisti|nao vou (querer|fechar)|fechei com outr|cancelar o pedido|(?:fazer|realizar|fizemos|fechamos|contratamos).{0,45}(?:outro lugar|outra grafica|outro fornecedor))/.test(t);
 const repeat=incoming&&/\b(fazer|pedir|preciso de|encomendar|repetir) (mais uma?|outr[oa]|novamente)\b/.test(t)&&!loss;
 const fresh=incoming&&/novo (trabalho|pedido|servico)|outra demanda|novo orcamento/.test(t);
 const target=loss&&fresh?t.split(/dessa vez|agora (?:eu )?queria/).at(-1):t;
 const service=products.find(([,pattern])=>pattern.test(target.replaceAll('_',' ')))?.[0];
 const quote=incoming&&!/ja (passei|enviei)|agradeco pelo orcamento anterior/.test(target)&&(!loss||fresh)
  &&/gostaria.{0,25}orcamento|preciso.{0,20}orcamento|pode.{0,25}orcamento|passar o orcamento|\b(orcamento|cotacao|orcar|cotar|quanto (fica|custa)|qual (o )?valor|preco)\b/.test(target);
 const price=outgoing&&!/pagamento (recebido|confirmado)|comprovante de pagamento|pix recebido/.test(t)&&/r\$\s*\d|segue (o |a )?(orcamento|proposta)|enviei (o |a )?(orcamento|proposta)|orcamento[_ -].*\.pdf/.test(t);
 const approval=incoming&&!/\b(nao|nunca|sem|ainda vou|se for)\b/.test(t)&&!t.includes('?')&&/\b(aprovado|aprovada|pode produzir|pode imprimir|fechado|vamos querer fazer|resolvi fazer|pode fazer|vou fazer o (quarto|pedido))\b/.test(t);
 const paid=outgoing&&/\b(pagamento (confirmado|recebido)|recebemos o pagamento|pix (confirmado|recebido))\b/.test(t)&&!/(nao|aguard|\bse |quando |assim que |pendente|\?)/.test(t);
 const ready=outgoing&&/\b(ja esta (pront|concluid|liberad)|pronto para retirada|liberado para retirada|pedido (foi )?entregue)/.test(t)&&!/(nao |quando |assim que |\?)/.test(t);
 const closed=incoming&&/^(?:(?:ok+|obrigad[ao]+|muito|beleza|otimo|perfeito|valeu|combinado|ta bom|joia|vou buscar|sim|👍|🙏)[\s,.!✅😊]*)+$/u.test(t);
 const media=incoming&&/<anexado:|imagem ocultada|foto omitida/.test(t);
 const pendingFile=/aguardando (a |o )?(arte|arquivo)|falta (a |o )?(arte|arquivo)|enviar (a |o )?(arte|arquivo)/.test(t);
 const follow=incoming&&/proximo mes|mais (pra|para) frente|deixo .{1,60}para depois/.test(t);
 const payTalk=/\b(pix|comprovante|pagamento|pagar)\b/.test(t);
 return {t,service,quote,price,approval,paid,ready,loss,repeat,fresh,closed,media,pendingFile,follow,payTalk,incoming,outgoing};
}

// Rebuild the sequence from cached signals so edits and removals invalidate later states.
function commercialTimeline(events,add){
 const deals=[];
 let current=null,last=null;
 const mark=(deal,label,evidence)=>{
  if(!deal.signals.has(label))deal.signals.set(label,[]);
  deal.signals.get(label).push(evidence);
 };
 for(const {signal:s,stamp,text,date,id} of events){
  if(!s)continue;
  const evidence=stamp+' · '+text.slice(0,320);
  last=s.closed?null:{s,evidence};
  if(s.service)add('Serviços mencionados',s.service+' · '+evidence);
  if(s.pendingFile)add('Arquivo a conferir',evidence);
  if(s.loss){
   add('Possível desistência',evidence);
   if(current&&!current.paid&&!current.ready){current.lost=true;mark(current,'Perda informada',evidence);}
  }
  const gap=current?(Date.parse(date)-Date.parse(current.date))/86400000:0;
  const newDocument=s.price&&/orcamento[_ -].*\.pdf/.test(s.t)&&current?.prices.size&&
   Date.parse(date)-Date.parse(current.lastPriceDate)>7*86400000;
  const returning=s.repeat&&deals.some(d=>!d.lost&&(d.approved||d.paid||d.ready));
  const split=!current||s.fresh||s.repeat||newDocument||gap>45||
    ((current.ready||current.lost)&&!s.loss&&(s.quote||s.price||s.approval));
  if(split&&(s.quote||s.price||s.approval||s.repeat||s.fresh||s.paid)){
   current={anchor:id,date,first:date,signals:new Map(),prices:new Set(),product:s.service};
   deals.push(current);
  }
  if(!current||(gap>45 && current.first!==date))continue;
  const d=current;
  d.date=date;
  if(s.service&&(!d.product||s.service==='Livreto'||s.service==='Envelopamento'))d.product=s.service;
  if(returning){d.repeat=true;mark(d,'Possível recompra',evidence);add('Possível recompra',evidence);}
  if(s.quote){mark(d,'Solicitação',evidence);add('Orçamento solicitado',evidence);}
  if(s.price){
   d.lastPriceDate=date;
   d.priceTexts??=[];
   if(!d.priceTexts.includes(s.t))d.priceTexts.push(s.t);
   const amount=s.t.match(/r\$\s*\d[\d.,]*/)?.[0]?.replace(/\s/g,'');
   const key=amount||s.t.split('<anexado:')[0].trim();
   if(!d.prices.has(key)){
    const revision=d.prices.size>0;
    const label=revision?'Revisão ou alternativa de valor':'Possível proposta enviada';
    d.prices.add(key);mark(d,label,evidence);add(label,evidence);
   }
  }
  if(s.approval){d.approved=true;mark(d,'Aceite a conferir',evidence);add('Possível aprovação',evidence);}
  if(s.payTalk)d.payment=evidence;
  if(s.media&&d.payment&&!d.paid)d.receipt=evidence;
  if(s.paid){d.paid=true;mark(d,'Pagamento confirmado na conversa',evidence);add('Pagamento confirmado na conversa',evidence);}
  if(s.ready){d.ready=true;mark(d,'Conclusão informada',evidence);}
  if(s.follow){mark(d,'Possível etapa futura',evidence);add('Comercial · etapa futura',evidence);}
  if(s.incoming&&/ficou caro/.test(s.t))mark(d,'Objeção de preço',evidence);
 }
 if(last?.s.incoming&&!last.s.loss)add('Conferir retorno',last.evidence);
 for(const d of deals){
  if(d.lost)continue;
  if(!d.paid&&(d.receipt||d.approved&&d.payment)){
   const evidence=d.receipt||d.payment;
   mark(d,'Financeiro · conferir pagamento',evidence);
   add('Financeiro · conferir pagamento',evidence);
  }
  if(!d.ready&&(d.paid||d.approved||d.repeat)){
   const evidence=d.signals.get('Pagamento confirmado na conversa')?.at(-1)||
    d.signals.get('Aceite a conferir')?.at(-1)||d.signals.get('Possível recompra')?.at(-1);
   mark(d,'Produção · verificar conclusão',evidence);add('Produção · verificar conclusão',evidence);
  }else if(!d.ready&&!d.approved&&!d.paid&&!d.prices.size&&d.signals.has('Solicitação')){
   add('Comercial · conferir orçamento',d.signals.get('Solicitação').at(-1));
  }
 }
 return deals;
}

// Local preparation only. Each fragment keeps its source and position for future review.
export function* fragments(rows,limit=12000){
 if(!Number.isSafeInteger(limit)||limit<2)throw new RangeError('Tamanho inválido');
 for(const row of rows){
  for(let offset=0;offset<row.text.length;){
   let end=Math.min(offset+limit,row.text.length);
   if(end<row.text.length && /[\uD800-\uDBFF]/.test(row.text[end-1]))end--;
   yield {id:row.id,offset,direction:row.direction,text:row.text.slice(offset,end)};
   offset=end;
  }
 }
}

export function createReview(){
 let previous=new Map(),scope;
 return function review(key,messages,files,author='',customer=''){
  if(scope!==key){previous.clear();scope=key;}
  const next=new Map(),groups=new Map(),changed=[];
  let unknown=0;const events=[];
  function add(label,evidence){
   if(!groups.has(label))groups.set(label,[]);
   groups.get(label).push(evidence);
  }
  function visit(id,text,direction,stamp){
   const old=previous.get(id);
   let item=old;
   if(!old||old.text!==text||old.direction!==direction){
    item={id,text,direction,signal:scan(text,direction)};
    changed.push(item);
   }
   next.set(id,item);
   return item.signal;
  }
  for(const m of messages){
   const direction=['recebida','enviada'].includes(m.direction)?m.direction:
    author&&m.author===author?'enviada':customer&&m.author===customer?'recebida':'indefinida';
   if(direction==='indefinida')unknown++;
   const stamp=[m.message_date,m.message_time,m.author].filter(Boolean).join(' ')||'Sem data';
   const text=String(m.body||'');
   const signal=visit('m:'+m.id,text,direction,stamp);
   events.push({id:m.id,signal,stamp,text,date:m.message_date});
  }
  const deals=commercialTimeline(events,add);
  let ignored=0;
  for(const f of files){
   if(messages.length&&/(^|[\\/])_chat(?:\s*\(\d+\))?\.txt$/i.test(f.file_name)){ignored++;continue;}
   const signal=visit('f:'+f.id,f.text,'arquivo',f.file_name);
   if(signal?.service)add('Serviços mencionados',f.file_name+' · '+signal.service);
   if(signal?.pendingFile)add('Arquivo a conferir',f.file_name);
  }
  previous=next;
  return {groups,deals,ignored,unknown,changed:changed.length,parts:fragments(changed)};
 };
}

export function mountReview($){
 const customer=$('reviewCustomer');
 const run=$('reviewRun'),author=$('reviewAuthor'),status=$('reviewStatus'),results=$('reviewResults');
 let version=0, scope, analyze=createReview();
 function reset(){
  version++;
  run.disabled=true;run.onclick=null;author.disabled=true;
  customer.disabled=true;customer.options.length=1;author.options.length=1;results.replaceChildren();status.textContent='';
 }
 function ready(key,messages,files,read){
  const token=version;
  if(scope!==key){analyze=createReview();scope=key;}
  const names=new Set(messages.filter(m=>!['recebida','enviada'].includes(m.direction)).map(m=>m.author).filter(Boolean));
  for(const name of names)for(const select of [author,customer])select.add(new Option(name,name));
  customer.disabled=author.disabled=!names.size;
  customer.onchange=author.onchange=()=>{results.replaceChildren();status.textContent='Refaça a triagem para aplicar a identificação.';};
  const done=files.filter(f=>f.processing_status==='concluido');
  run.disabled=!messages.length&&!done.length;
  run.onclick=async()=>{
   if(run.disabled)return;
   if(author.value&&author.value===customer.value){status.textContent='Escolha autores diferentes.';return;}
   run.disabled=true;customer.disabled=author.disabled=true;results.replaceChildren();
   status.textContent='Conferindo o histórico e as leituras disponíveis…';
   try{
    const docs=[];
    for(let i=0;i<done.length;i+=25){
     const batch=done.slice(i,i+25);
     const rows=await read(batch.map(f=>f.id));
     if(token!==version)return;
     for(const file of batch){
      const row=rows.find(r=>r.id===file.id);
      const text=row?.transcription||row?.extracted_text;
      if(text)docs.push({id:file.id,file_name:file.file_name,text});
     }
    }
    const report=analyze(key,messages,docs,author.value,customer.value);
    let parts=0;
    for(const part of prepareAnalysis(report.parts))if(part.request.input)parts++;
    status.textContent=messages.length+' mensagens · '+(docs.length-report.ignored)+' de '+files.length+' anexos com texto aproveitado · '+report.changed+' itens novos ou alterados nesta aba · '+parts+' segmentos preparados localmente · 0 chamadas pagas.'+
     (report.unknown?' '+report.unknown+' mensagens sem direção. Sinais que dependem do remetente podem faltar.':'');
    if(report.ignored)status.textContent+=' '+report.ignored+' cópia(s) da conversa excluída(s) da contagem de anexos.';
    if(report.deals.length){
     const heading=document.createElement('h4');
     heading.textContent='Negociações sugeridas ('+report.deals.length+')';results.append(heading);
     for(const deal of [...report.deals].reverse()){
      const box=document.createElement('details'),title=document.createElement('summary');
      const state=deal.lost?'Perda informada':deal.ready?'Conclusão informada':deal.paid?'Pagamento informado':deal.approved?'Aceite a conferir':deal.signals.has('Possível recompra')?'Possível recompra':'Em negociação';
      title.textContent=[deal.first,deal.product||'Serviço a conferir',state].filter(Boolean).join(' · ');
      box.append(title);
      for(const [label,entries] of deal.signals){
       const line=document.createElement('p'),tag=document.createElement('strong');
       tag.textContent=label+' · ';line.append(tag,entries.at(-1));box.append(line);
      }
      results.append(box);
     }
     const evidence=document.createElement('h4');evidence.textContent='Sinais e trechos para revisão';results.append(evidence);
    }
    if(!report.deals.length&&!report.groups.size)results.textContent='Nenhum sinal encontrado pelas regras locais. Confira a conversa.';
    for(const [label,entries] of report.groups){
     const box=document.createElement('details'), title=document.createElement('summary');
     title.textContent=label+' ('+entries.length+')';box.append(title);
     let cursor=entries.length;
     const more=document.createElement('button');
     more.type='button';more.className='internal-btn secondary';more.textContent='Ver anteriores';
     function page(){
      const stop=Math.max(0,cursor-10);
      while(cursor>stop){
       const line=document.createElement('p');line.textContent=entries[--cursor];box.append(line);
      }
      if(cursor)box.append(more);else more.remove();
     }
     more.onclick=page;page();results.append(box);
    }
   }catch{status.textContent='Triagem interrompida. Atualize o histórico e tente novamente.';}
   finally{if(token===version){run.disabled=false;customer.disabled=author.disabled=!names.size;}}
  };
 }
 return {ready,reset};
}
