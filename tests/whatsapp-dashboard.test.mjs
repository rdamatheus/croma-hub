import {test} from 'node:test';
import assert from 'node:assert/strict';
import {summarize,totals,directoryPages,mountDashboard} from '../js/whatsapp-dashboard.js';
const contact={id:'one',label:'Cliente teste',data:{}};
const history=(...lines)=>lines.map((body,id)=>({id,message_date:'2026-12-15',author:body.startsWith('>')?'Croma Gráfica e Papelaria':'Pessoa',body:body.replace(/^>/,'')}));
const run=(...lines)=>summarize(contact,history(...lines)).rows;
test('soma em centavos somente para oportunidade aberta com total inequívoco',()=>{
 const a=run('Orçamento de banners','>Total do pedido: R$ 1.240,70');
 const b=run('Gostaria de cotar panfletos','>Total R$ 23,90');
 assert.deepEqual(totals([...a,...b]),{open:2,waiting:2,lost:0,repeat:0,finance:0,production:0,potential:126460});
 for(const value of ['R$ 20,00 cada','Total R$ 100 ou R$ 180','Total R$ 9,90 por unidade','Total R$ 3,00/m','Total R$ 40,00 de entrada','Total R$ 12,333']){
  assert.equal(totals(run('Orçamento','>'+value)).potential,0);
 }
 assert.equal(totals(run('Orçamento','>Total R$ 100','>Com desconto R$ 85')).potential,0);
});
test('perda, aprovação e pagamento não entram na previsão',()=>{
 for(const end of ['Desisti','Aprovado','>Pagamento confirmado','>Já está pronto']){
  assert.equal(totals(run('Orçamento','>Total R$ 155',end)).potential,0);
 }
 const rows=run('Orçamento','>Total R$ 150','Fechei com outro','Novo trabalho, quero cotar display','>Total R$ 25','Pode imprimir','>Pagamento confirmado','>Já está pronto','Quero fazer mais um display','Mesmo Pix?','<anexado: imagem.png>');
 assert.deepEqual(totals(rows),{open:0,waiting:0,lost:1,repeat:1,finance:1,production:1,potential:0});
});
test('etapa futura é separada do pedido anterior e não herda preço',()=>{
 const rows=run('Orçamento','>Total R$ 500','Resolvi fazer. O outro para o próximo mês','>Pagamento confirmado');
 assert.equal(totals(rows).open,1);assert.equal(totals(rows).potential,0);
 assert.ok(rows.some(x=>x.reason.includes('futura')));
});
test('direção incompleta e histórico sem cadastro não inflam o potencial',()=>{
 const lines=history('Orçamento','>Total R$ 40');
 assert.equal(summarize(contact,lines).unknown,0);
 assert.equal(totals(summarize({...contact,pending:true},lines).rows).potential,0);
 lines.push({id:3,body:'ok',author:'Terceiro'});
 const r=summarize(contact,lines);assert.equal(r.unknown,2);assert.equal(totals(r.rows).potential,0);
});
test('paginação integral e falhas de cobertura',async()=>{
 const items=Array.from({length:67},(_,id)=>({id,total_count:67}));
 assert.equal((await directoryPages(async offset=>items.slice(offset,offset+30))).length,67);
 await assert.rejects(directoryPages(async offset=>offset?[]:items.slice(0,30)));
 await assert.rejects(directoryPages(async()=>items.slice(0,30)));
});
test('painel filtra, abre histórico e oculta totais parciais em caso de erro',async t=>{
 class Element{
  children=[];value='';hidden=false;
  append(...items){this.children.push(...items);}
  replaceChildren(){this.children=[];}
  setAttribute(key,v){this[key]=v;}
 }
 const elements={}, get=id=>elements[id]??=new Element();
 const old=globalThis.document;
 t.after(()=>{if(old)globalThis.document=old;else delete globalThis.document;});
 globalThis.document={getElementById:get,createElement:()=>new Element()};
 let opened,fail=false;
 mountDashboard({contacts:async()=>[contact],read:async()=>{if(fail)throw Error();return history('Orçamento','>Total R$ 250');},open:c=>opened=c});
 await get('wa-run').onclick();assert.equal(get('wa-body').hidden,false);
 assert.equal(get('wa-metrics').children.length,7);
 get('wa-list').children[0].children[1].onclick();assert.equal(opened.id,'one');
 get('wa-metrics').children[2].onclick();assert.equal(get('wa-list').children.length,0);
 get('wa-clear').onclick();assert.equal(get('wa-list').children.length,1);
 get('wa-since').value='2026-12-20';get('wa-since').onchange();assert.equal(get('wa-list').children.length,0);
 fail=true;await get('wa-run').onclick();assert.equal(get('wa-body').hidden,true);
});
