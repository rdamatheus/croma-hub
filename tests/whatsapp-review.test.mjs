import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
import {createReview,prepareAnalysis,fragments} from '../js/whatsapp-review.js';
const source=await readFile(new URL('../supabase/functions/whatsapp-lab-processar/index.ts',import.meta.url),'utf8');
test('histórico longo, documentos, incremento, edição, remoção e troca de contato',()=>{
 const review=createReview();
 const messages=Array.from({length:2590},(_,id)=>({id,body:'x'.repeat(80),direction:'recebida'}));
 messages[0].body='Solicito orçamento';
 messages.at(-1).body='Pode imprimir';
 const docs=[{id:0,file_name:'prova',text:'Lona'}];
 const first=review('a',messages,docs);
 assert.equal(first.changed,2591);
 assert.equal(first.groups.get('Orçamento solicitado').length,1);
 assert.ok(first.groups.has('Possível aprovação'));
 assert.ok(first.groups.has('Serviços mencionados'));
 assert.equal([...prepareAnalysis(first.parts)].length,2591);
 assert.equal(review('a',messages,docs).changed,0);
 messages[0].body='Não aprovado';
 messages.push({id:2590,body:'Segue orçamento',direction:'enviada'});
 const next=review('a',messages,[]);
 assert.equal(next.changed,2);
 assert.equal(next.groups.get('Possível aprovação').length,1);
 assert.ok(!next.groups.has('Serviços mencionados')&&!next.groups.has('Conferir retorno'));
 assert.equal(review('b',messages,[]).changed,2591);
});
test('sem inferir remetente ou substituir sentido conhecido',()=>{
 const r=createReview(), rows=[{id:1,author:'A',body:'quanto custa?'},{id:2,author:'B',body:'R$ 20'}];
 assert.equal(r('a',rows,[]).unknown,2);
 const report=r('a',rows,[],'B','A');
 assert.equal(report.unknown,0);
 assert.ok(report.groups.has('Orçamento solicitado')&&report.groups.has('Possível proposta enviada'));
 rows[1].direction='recebida';
 assert.ok(!r('a',rows,[],'B','A').groups.has('Possível proposta enviada'));
});
test('texto sem cortes, inclusive emoji na fronteira',()=>{
 const text='x'.repeat(11999)+'🙂'+'y'.repeat(144000);
 const parts=[...fragments([{id:'1',text}])];
 assert.equal(parts.map(p=>p.text).join(''),text);
 assert.ok(parts.every(p=>p.text.length<=12000&&p.text.isWellFormed()));
 assert.equal([...prepareAnalysis(parts)][0].request.store,false);
});
test('a função autenticada bloqueia inclusive cliente antigo e sinal de autorização forjado',async()=>{
 const body=stripTypeScriptTypes(source.replace(/^import .*$/gm,''));
 let handler, calls=0;
 const db={auth:{getUser:async()=>({data:{user:{id:'x'}}})},from(name){assert.equal(name,'profiles');return this},select(){return this},eq(){return this},maybeSingle:async()=>({data:{ativo:true,role:'owner'}})};
 const deno={serve:fn=>handler=fn,env:{get:k=>{assert.notEqual(k,'OPENAI_API_KEY');return 'stub'}}};
 const guard=new Function('Deno','createClient','globalThis','fetch',body+';return paidFetch')(deno,()=>db,{fetch:()=>calls++},()=>calls++);
 for(const req of [{},{action:'process_official_attachment',confirm_ai:true},{action:'analyze_official',limit:100},{atendimento_id:crypto.randomUUID()}]){
  const response=await handler(new Request('https://example.invalid',{method:'POST',headers:{authorization:'Bearer test'},body:JSON.stringify(req)}));
  assert.equal(response.status,403);assert.equal((await response.json()).code,'WHATSAPP_AI_LOCKED');
 }
 await assert.rejects(guard('https://example.invalid',{}),/LOCKED/);
 assert.equal(calls,0);
 assert.doesNotMatch(source,/\bfetch\("https:\/\/api.openai/);
});

function timeline(lines,docs=[]){
 const messages=lines.map(([direction,body,message_date='2026-01-01'],id)=>({id,direction,body,message_date}));
 return createReview()('example',messages,docs);
}
const shop='enviada',client='recebida';
test('desconto, pagamento, cortesia e cópia do histórico',()=>{
 const r=timeline([[shop,'Panfletos R$ 200'],[shop,'À vista R$ 175'],[shop,'Pagamento confirmado!'],[client,'Ok obrigada']],
  [{id:2,file_name:'_chat.txt',text:'Adesivos'}]);
 assert.equal(r.ignored,1);
 assert.equal(r.deals.length,1);
 assert.equal(r.deals[0].prices.size,2);
 assert.equal(r.groups.get('Possível proposta enviada').length,1);
 assert.ok(r.deals[0].paid&&!r.groups.has('Conferir retorno'));
 assert.ok(r.groups.has('Produção · verificar conclusão'));
 assert.equal(r.groups.get('Serviços mencionados').length,1);
});
test('perda e nova demanda na mesma mensagem, aceite e recompra',()=>{
 const r=timeline([[client,'Orçamento de livretos'],[shop,'Livretos R$ 3'],
  [client,'Vamos realizar em outro lugar. Novo trabalho. Dessa vez gostaria de cotar um display.'],
  [shop,'R$ 25'],[client,'Vamos querer fazer sim'],[shop,'Pagamento confirmado'],[shop,'Já está prontinho.'],
  [client,'Quero fazer mais um display'],[client,'Mesma chave pix?'],[client,'<anexado: imagem.png>']]);
 assert.equal(r.deals.length,3);
 assert.ok(r.deals[0].lost&&r.deals[1].approved&&r.deals[1].ready);
 assert.ok(r.deals[2].repeat&&!r.deals[2].paid);
 assert.equal(r.groups.get('Financeiro · conferir pagamento').length,1);
 assert.equal(r.groups.get('Conferir retorno').length,1);
});
test('revisão de escopo, repetição do valor e aviso automático',()=>{
 const r=timeline([[shop,'Adesivo R$ 30'],[shop,'Orcamento_Envelopamento.pdf','2026-01-20'],
  [client,'Resolvi fazer. Deixo a outra parte para o próximo mês.','2026-01-21'],
  [shop,'Pode pagar no cartão ou Pix','2026-01-21'],[shop,'R$ 400','2026-01-21'],
  [shop,'link atualizado R$400','2026-01-21'],[shop,'Combinado','2026-01-21'],
  [client,'Sua IA está aprendendo com essa conversa comercial','2026-01-21']]);
 assert.equal(r.deals.length,2);
 assert.equal(r.deals[1].prices.size,2);
 assert.ok(r.groups.has('Comercial · etapa futura'));
 assert.equal(r.groups.get('Serviços mencionados').length,2);
 assert.ok(!r.groups.has('Conferir retorno'));
});
test('aviso automático não apaga pergunta pendente, cartão e negativas',()=>{
 const r=timeline([[shop,'Cartão de visita R$ 100'],[shop,'Pagamento não confirmado'],[client,'Não aprovado'],[client,'Aceita cartão?'],[client,'Sua empresa usa um serviço seguro da Meta']]);
 assert.equal(r.groups.get('Serviços mencionados').length,1);
 assert.ok(!r.deals[0].approved&&!r.deals[0].paid);
 assert.match(r.groups.get('Conferir retorno')[0],/Aceita cartão/);
});

test('interface apresenta evidências como texto e limpa a revisão na troca de contato',async t=>{
 const {mountReview}=await import('../js/whatsapp-review.js');
 class Element {
  children=[];options=[];value='';textContent='';
  append(...items){this.children.push(...items);}
  replaceChildren(){this.children=[];}
  add(item){this.options.push(item);}
 }
 const saved={document:globalThis.document,Option:globalThis.Option};
 t.after(()=>{for(const [key,value] of Object.entries(saved)){
  if(value===undefined)delete globalThis[key];else globalThis[key]=value;
 }});
 globalThis.document={createElement:()=>new Element()};
 globalThis.Option=class{constructor(name,value){this.value=value;}};
 const el={},get=id=>el[id]??=new Element();
 const view=mountReview(get);
 view.reset();
 view.ready('example',[{id:1,author:'Loja',body:'Display R$ 22'},{id:2,author:'Cliente',body:'Vamos querer fazer sim <b>teste</b>'}],[],async()=>[]);
 get('reviewAuthor').value='Loja';get('reviewCustomer').value='Cliente';
 await get('reviewRun').onclick();
 const result=JSON.stringify(get('reviewResults').children);
 assert.match(result,/Negociações sugeridas \(1\)/);
 assert.match(result,/Aceite a conferir/);assert.match(result,/verificar conclusão/);
 assert.match(result,/Display R\$ 22/);assert.match(result,/<b>teste<\/b>/);
 assert.doesNotMatch(result,/innerHTML/);
 view.reset();assert.equal(get('reviewResults').children.length,0);
 assert.equal(get('reviewRun').disabled,true);
});
