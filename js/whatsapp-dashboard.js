import {createReview} from './whatsapp-review.js?v=20261231-3';

const labels={
 open:'Oportunidades abertas', waiting:'Orçamentos sem decisão', lost:'Vendas perdidas',
 repeat:'Recompras possíveis', finance:'Conferir pagamento', production:'Conferir produção', potential:'Potencial estimado'
};
const money=cents=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(cents/100);
const fold=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
const formatDate=date=>/^\d{4}-\d{2}-\d{2}$/.test(date)?date.split('-').reverse().join('/'):date||'Sem data';

export function totalCents(deal){
 if(deal.prices.size!==1||deal.priceTexts?.length!==1)return null;
 const text=deal.priceTexts[0];
 if((text.match(/r\$/g)||[]).length!==1||/\b(cada|unitario|unidade|parcela|desconto|entrada|frete|opcao|ou|por metro|a partir)\b|\/|%|\d\s*x\b/.test(text))return null;
 const value=text.match(/\btotal(?: geral| do pedido| do orcamento)?\s*[:=\-]?\s*r\$\s*((?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{2})?)(?![\d.,]|\w)/);
 if(!value)return null;
 const cents=Math.round(Number(value[1].replaceAll('.','').replace(',','.'))*100);
 return Number.isSafeInteger(cents)&&cents>0?cents:null;
}
export function summarize(contact,messages){
 const authors=[...new Set(messages.map(m=>m.author).filter(Boolean))];
 const shop=authors.find(a=>fold(a)==='croma grafica e papelaria');
 const buyer=shop&&authors.length===2?authors.find(a=>a!==shop):undefined;
 const report=createReview()(contact.id,messages,[],shop,buyer);
 const rows=[];
 const push=(deal,tags,amount,reason)=>{
  rows.push({contact,product:deal.product||'Serviço a conferir',date:deal.date,tags,amount,reason,
   evidence:[...deal.signals].map(([label,list])=>[label,list.at(-1)])});
 };
 for(const d of report.deals){
  const tags=[];
  if(d.repeat)tags.push('repeat');
  if(d.lost)tags.push('lost');
  if(d.signals.has('Financeiro · conferir pagamento'))tags.push('finance');
  if(d.signals.has('Produção · verificar conclusão'))tags.push('production');
  let amount=null;
  if(!d.lost&&!d.paid&&!d.approved&&!d.ready&&!d.repeat&&!d.receipt&&(d.prices.size||d.signals.has('Solicitação'))){
   tags.push('open');
   if(d.prices.size)tags.push('waiting');
   if(!report.unknown&&!contact.pending)amount=totalCents(d);
   if(amount!==null)tags.push('potential');
  }
  if(tags.length)push(d,tags,amount,tags.includes('open')&&!tags.includes('waiting')?'Preparar orçamento':'');
  if(!d.lost&&d.signals.has('Possível etapa futura'))push(d,['open'],null,'Etapa futura · confirmar interesse');
 }
 return {contact,rows,unknown:report.unknown,count:messages.length,inferred:messages.some(m=>!['recebida','enviada'].includes(m.direction)&&
   !!m.author&&(m.author===shop||m.author===buyer))};
}
export function totals(rows){
 const counts=Object.fromEntries(Object.keys(labels).map(key=>[key,0]));
 for(const row of rows)for(const tag of row.tags)counts[tag]+=tag==='potential'?row.amount:1;
 return counts;
}
export async function directoryPages(fetchPage){
 const rows=[],seen=new Set();
 let expected;
 for(;;){
  const page=await fetchPage(rows.length);
  if(!page.length){
   if(rows.length)throw Error('Diretório alterado');
   break;
  }
  expected??=Number(page[0].total_count);
  if(!Number.isSafeInteger(expected)||expected!==Number(page[0].total_count)||rows.length+page.length>expected)throw Error('Diretório incompleto');
  for(const row of page){
   if(seen.has(row.id))throw Error('Diretório alterado');
   seen.add(row.id);rows.push(row);
  }
  if(rows.length===expected)break;
 }
 return rows;
}

export function mountDashboard({contacts,read,open}){
 const $=id=>document.getElementById('wa-'+id);
 const el=(tag,text,cls)=>{
  const n=document.createElement(tag);n.textContent=text||'';if(cls)n.className=cls;return n;
 };
 let results=[],filter='',page=0,running=false;
 function draw(){
  const query=fold($('search').value);
  const selected=results.filter(x=>fold(x.contact.label).includes(query));
  const rows=selected.flatMap(x=>x.rows).filter(r=>!$('since').value||r.date>=$('since').value)
   .sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
  const counts=totals(rows);
  $('metrics').replaceChildren();
  for(const [key,label] of Object.entries(labels)){
   const btn=el('button','','wa-metric');btn.type='button';
   btn.setAttribute('aria-pressed',String(filter===key));
   btn.append(el('span',label),el('strong',key==='potential'?(rows.some(r=>r.amount!==null)?money(counts[key]):'—'):String(counts[key])));
   btn.onclick=()=>{filter=filter===key?'':key;page=0;draw();};$('metrics').append(btn);
  }
  const visible=rows.filter(r=>!filter||r.tags.includes(filter));
  $('list').replaceChildren();
  $('result').textContent=(labels[filter]||'Todos os sinais')+' · '+visible.length+' registro(s) · '+rows.filter(r=>r.tags.includes('open')&&r.amount===null).length+' oportunidade(s) fora da soma.';
  for(const row of visible.slice(page*15,page*15+15)){
   const item=el('article','','wa-row');
   const info=el('div');
   info.append(el('strong',row.contact.label+' · '+row.product),el('small',formatDate(row.date)+' · '+[row.reason,...row.tags.filter(t=>t!=='potential').map(t=>labels[t]),row.amount!==null?money(row.amount):''].filter(Boolean).join(' · ')));
   const details=el('details');details.append(el('summary','Ver evidências'));
   for(const [label,text] of row.evidence)details.append(el('p',label+' — '+text));
   info.append(details);
   const btn=el('button','Histórico','internal-btn secondary');btn.type='button';btn.onclick=()=>open(row.contact);
   item.append(info,btn);$('list').append(item);
  }
  $('prev').disabled=page===0;$('next').disabled=(page+1)*15>=visible.length;
  $('page').textContent=visible.length?'Página '+(page+1)+' de '+Math.ceil(visible.length/15):'Nenhum sinal neste recorte.';
 }
 $('prev').onclick=()=>{page--;draw();};$('next').onclick=()=>{page++;draw();};
 $('search').oninput=$('since').onchange=()=>{page=0;draw();};
 $('clear').onclick=()=>{filter='';page=0;$('search').value=$('since').value='';draw();};
 $('run').onclick=async()=>{
  if(running)return;
  running=true;$('run').disabled=true;$('body').hidden=true;results=[];filter='';page=0;
  $('status').textContent='Consultando históricos disponíveis…';
  try{
   const list=await contacts();
   for(const c of list){
    $('status').textContent='Triagem local · '+results.length+' de '+list.length+' históricos';
    const messages=await read(c);
    if(Number(c.data.message_count)>messages.length)throw Error('Histórico parcial');
    results.push(summarize(c,messages));
   }
   const unknown=results.reduce((n,x)=>n+x.unknown,0);
   $('status').textContent=list.length+' históricos · '+results.reduce((n,x)=>n+x.count,0)+' mensagens · '+unknown+' sem direção · '+results.filter(x=>x.inferred).length+' históricos com autor inferido · '+new Date().toLocaleString('pt-BR');
   $('coverage').replaceChildren();
   for(const x of results){
    const b=el('button',x.contact.label+' · '+x.count+' mensagens · '+x.rows.length+' registros'+(x.unknown?' · '+x.unknown+' sem direção':'')+(x.inferred?' · autor inferido':''),'internal-btn secondary');
    b.type='button';b.onclick=()=>open(x.contact);$('coverage').append(b);
   }
   draw();$('body').hidden=false;
  }catch{
   results=[];$('status').textContent='Não foi possível conferir todos os históricos. Totais ocultos. Atualize o painel para tentar novamente.';
  }finally{running=false;$('run').disabled=false;}
 };
}
