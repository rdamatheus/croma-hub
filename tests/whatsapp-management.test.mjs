import test from 'node:test';
import assert from 'node:assert/strict';
import {bucket,compare,createManagement,negotiated} from '../js/whatsapp-management.js';
import {summarize} from '../js/whatsapp-dashboard.js';
const day='2027-01-01';
test('prioridade e precedência de prazos e decisões',()=>{
 for(const [date,mode] of [['2026-12-25','recent'],['2026-12-24','late'],['2026-12-02','late'],['2026-12-01','old']])assert.equal(bucket({date},null,day),mode);
 for(const [t,mode] of [[{data_inicio:'2027-01-02'},'later'],[{data_limite:'2026-12-31'},'late'],[{status:'concluida'},'done'],[{status:'cancelada'},'discard']])assert.equal(bucket({},t,day),mode);
});
test('valor final prevalece, alternativas e preços por unidade não',()=>{
 const calc=(...priceTexts)=>negotiated({prices:new Set(priceTexts),priceTexts});
 assert.equal(calc('total r$ 479,90','à vista ficando por *r$ 450,00*'),45000);
 for(const v of ['total r$ 30 cada','total r$ 40 ou r$ 60','total r$ 35/m','desconto de r$ 55'])assert.equal(calc(v),null);
 assert.equal(calc('total r$ 490','r$ 500'),null);
});
test('reconciliação restrita ao cliente, sem somar pedido compatível novamente',()=>{
 const row={contact:{id:1},date:day,first:day,reference:10000,amount:10000,tags:['open','potential']};
 const order={customer_id:1,created_at:day+'T14:00:00Z',total:100,order:true,status:'pago',code:'teste'};
 compare(row,[{...order,customer_id:2}]);assert.equal(row.amount,10000);
 assert.match(compare(row,[order])[0],/compatíveis/);assert.equal(row.amount,null);
 assert.deepEqual(row.tags,['open']);
});
test('ação independente por tipo e referência estável',async()=>{
 const contact={id:1};
 const r=summarize(contact,['Orçamento','Total R$ 85','Pode imprimir','Use Pix'].map((body,i)=>({body,id:'m'+i,direction:i%2?'enviada':'recebida',message_date:day})));
 assert.equal(r.rows[0].anchor,'m0');
 const m=createManagement({session:{profile:{role:'equipe'}},queryAll:async table=>table==='tasks'?[{whatsapp_signal_key:'wa:m0:finance',status:'concluida'}]:[]});
 await m.load([r]);
 const old=globalThis.document;
 try{
  globalThis.document={getElementById:()=>({value:'done'})};
  assert.deepEqual(m.view(r.rows,'')[0].tags,['finance']);
  globalThis.document={getElementById:()=>({value:'all'})};
  assert.ok(m.view(r.rows,'')[0].tags.includes('production'));
 }finally{globalThis.document=old;}
});
