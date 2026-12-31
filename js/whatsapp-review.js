import {ANALYSIS_SCHEMA} from './whatsapp-lab-model.js';

// Dry-run contract with the existing model. No transport, key or storage.
export function* prepareAnalysis(parts){
 for(const {id,offset,direction,text} of parts){
  yield {source:id,offset,request:{store:false,input:JSON.stringify({direction,text}),
   text:{format:{type:'json_schema',name:'croma_lab_analysis',strict:true,schema:ANALYSIS_SCHEMA}}}};
 }
}

// Transient cache scoped to one open customer. Never persist chat text on the device.
const rules = [
 ['Orçamento solicitado', /orcamento|cotacao|quanto (fica|custa)|qual (o )?valor|preco/, 'recebida'],
 ['Possível proposta enviada', /r\$\s*\d|segue (o |a )?(orcamento|proposta)|enviei (o |a )?(orcamento|proposta)/, 'enviada'],
 ['Possível aprovação', /\b(aprovado|aprovada|pode produzir|pode imprimir|fechado)\b/, 'recebida'],
 ['Arquivo a conferir', /aguardando (a |o )?(arte|arquivo)|falta (a |o )?(arte|arquivo)|enviar (a |o )?(arte|arquivo)/],
 ['Possível desistência', /desisti|nao vou (querer|fechar)|fechei com outr|ficou caro|cancelar o pedido/, 'recebida'],
 ['Serviços mencionados', /\b(adesivos?|panfletos?|cartao|cartoes|lonas?|banners?|placas?|folders?|impressao|impressoes|cardapios?|crachas?)\b/]
];

function scan(text, direction) {
 const normalized = text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const hits=[];
 for(const [label,pattern,side] of rules){
  if(side && side!==direction)continue;
  const match=pattern.exec(normalized);
  if(!match)continue;
  const start=Math.max(0,match.index-55);
  if(label==='Possível aprovação' && /\b(nao|nunca|sem)\b/.test(normalized.slice(start,match.index+match[0].length)))continue;
  hits.push([label,(start?'…':'')+text.slice(start,match.index+110)]);
 }
 return hits;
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
  let unknown=0,last=null;
  function add(label,evidence){
   if(!groups.has(label))groups.set(label,[]);
   groups.get(label).push(evidence);
  }
  function visit(id,text,direction,stamp){
   const old=previous.get(id);
   let item=old;
   if(!old||old.text!==text||old.direction!==direction){
    item={id,text,direction,hits:scan(text,direction)};
    changed.push(item);
   }
   next.set(id,item);
   for(const [label,excerpt] of item.hits)add(label,stamp+' · '+excerpt);
  }
  for(const m of messages){
   const direction=['recebida','enviada'].includes(m.direction)?m.direction:
    author&&m.author===author?'enviada':customer&&m.author===customer?'recebida':'indefinida';
   if(direction==='indefinida')unknown++;
   const stamp=[m.message_date,m.message_time,m.author].filter(Boolean).join(' ')||'Sem data';
   visit('m:'+m.id,String(m.body||''),direction,stamp);
   last={direction,stamp};
  }
  if(last?.direction==='recebida')add('Conferir retorno',last.stamp+' · Última mensagem recebida no histórico disponível.');
  for(const f of files)visit('f:'+f.id,f.text,'arquivo',f.file_name);
  previous=next;
  return {groups,unknown,changed:changed.length,parts:fragments(changed)};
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
    status.textContent=messages.length+' mensagens · '+docs.length+' de '+files.length+' anexos com texto aproveitado · '+report.changed+' itens novos ou alterados nesta aba · '+parts+' segmentos preparados localmente · 0 chamadas pagas.'+
     (report.unknown?' '+report.unknown+' mensagens sem direção. Sinais que dependem do remetente podem faltar.':'');
    if(!report.groups.size)results.textContent='Nenhum sinal encontrado pelas regras locais. Confira a conversa.';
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
