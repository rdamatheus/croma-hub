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
