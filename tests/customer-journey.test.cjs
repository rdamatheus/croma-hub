const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,'../js',name),'utf8').replace(/^import .*;\n/gm,'');
function node(){return {value:'',textContent:'',innerHTML:'',disabled:false,dataset:{},listeners:{},className:'',classList:{toggle(){},add(){},remove(){}},addEventListener(k,f){this.listeners[k]=f},querySelector(){return node()},querySelectorAll(){return []}}}
async function checkout(authenticated){
 const nodes=new Map(),events={},radios={fulfillment:{...node(),value:'retirada'},addressMode:{...node(),value:'outro'},payment:{...node(),value:'pix'}};
 const el=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id)};
 const calls=[],opens=[];let cart=[{id:'line',productId:'product',name:'Produto',qty:2,unitPrice:10}];
 const document={getElementById:el,addEventListener(k,f){events[k]=f},querySelector(s){const name=s.match(/name="(.*?)"/)?.[1];return radios[name]||node()},querySelectorAll(s){return s.startsWith('[name=')?[document.querySelector(s)]:[]}};
 const api={read:()=>cart,update(id,qty){cart[0].qty=Number(qty);events['croma:cart-updated']()},remove(){cart=[];events['croma:cart-updated']()},cartRef:()=> 'ref',syncNow:async()=>{calls.push('sync')},afterCheckout(){cart=[];events['croma:cart-updated']()}};
 const supabase={from(){return {select(){return this},eq(){return this},maybeSingle:async()=>({data:null})}},functions:{invoke:async()=>({data:{enabled:false}})},rpc:async(name,args)=>{calls.push([name,args]);return {data:[{order_id:'order',order_code:'CRO-TEST',total:20}]}}};
 const context=vm.createContext({document,window:{CromaCart:api,open:(...a)=>{const w={location:{},close(){}};opens.push(a);return w}},console,supabase,location:{href:'/carrinho/'},getSessionUser:async()=>authenticated?{id:'user'}:null,getCustomerContext:async()=>authenticated?{user:{id:'user'},customer:{id:'customer',email:'cliente@example.test'},customerId:'customer',status:'linked'}:null,requireUser:async()=>{calls.push('login');return null},onlyDigits:s=>s.replace(/\D/g,''),sessionStorage:{getItem:()=>null,setItem(){},removeItem(){}},setTimeout(){},scrollTo(){},alert(){},URLSearchParams});
 await vm.runInContext(`(async()=>{${read('checkout.js')}\nglobalThis.payload=checkoutPayload;})()`,context);
 return {nodes,el,events,radios,calls,opens,api,context};
}
test('Carrinho anônimo permite revisar, editar e remover; login só ao continuar',async()=>{
 const t=await checkout(false);assert.deepEqual(t.calls,[]);assert.match(t.el('items').innerHTML,/Produto/);assert.match(t.el('total').textContent,/20,00/);
 t.api.update('line',3);assert.match(t.el('total').textContent,/30,00/);
 await t.el('to2').onclick();assert.deepEqual(t.calls,['login']);t.api.remove();assert.equal(t.el('to2').disabled,true);
});
test('Entrega solicita cotação sem criar pedido, pagamento ou limpar carrinho',async()=>{
 const t=await checkout(true);t.radios.fulfillment.value='entrega';
 for(const [id,value] of Object.entries({cep:'36000000',logradouro:'Rua Teste',numero:'1',bairro:'Centro',cidade:'Juiz de Fora',estado:'MG'}))t.el(id).value=value;
 await t.radios.fulfillment.onchange();assert.match(t.el('finish').textContent,/cotação/);
 await t.el('finish').onclick();assert.deepEqual(t.calls,[]);assert.equal(t.api.read().length,1);assert.match(t.opens[0][0],/^https:\/\/wa.me\//);assert.match(decodeURIComponent(t.opens[0][0]),/frete não incluído/);
 assert.throws(()=>t.context.payload('credito'),/Confirme o frete/);
});
test('Retirada mantém sincronização e registro pelo endpoint existente',async()=>{
 const t=await checkout(true);await t.el('finish').onclick();assert.equal(t.calls[0],'sync');assert.equal(t.calls[1][0],'checkout_active_cart');assert.equal(t.calls[1][1].p_fulfillment,'retirada');assert.equal(t.calls[1][1].p_delivery_fee,0);assert.equal(t.api.read().length,0);
});
test('Busca ignora resultados atrasados e oferece nova tentativa após erro',async()=>{
 const nodes=new Map(),pending=[];const el=s=>{if(!nodes.has(s))nodes.set(s,node());return nodes.get(s)};
 const context=vm.createContext({document:{querySelector:el},location:{search:'?q=inicial',href:'https://example.test/busca/'},history:{replaceState(){}},console:{error(){}},URL,URLSearchParams,commercialName:item=>item?.nome||'',setupDirectCart(){},searchCommercialCatalog:q=>new Promise((resolve,reject)=>pending.push({q,resolve,reject}))});
 await vm.runInContext(`(async()=>{${read('search-commercial.js')}globalThis.runSearch=run})()`,context);
 const result=name=>({query:name,items:[{id:name,nome:name}],categories:[],families:[],media:new Map(),actions:new Map()});
 const latest=context.runSearch('nova');pending[1].resolve(result('nova'));await latest;pending[0].resolve(result('antiga'));await new Promise(r=>setImmediate(r));assert.match(el('#searchResults').innerHTML,/nova/);assert.doesNotMatch(el('#searchResults').innerHTML,/antiga/);
 const fail=context.runSearch('falha');pending[2].reject(Error('offline'));await fail;assert.match(el('#searchResults').innerHTML,/retrySearch/);
});
test('Banner público exige ativo e vigência sem exceção por UUID',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../js/home-v2.js'),'utf8');
 assert.match(source,/\.eq\('active',true\)/);
 assert.match(source,/function bannerIsCurrent/);
 assert.match(source,/starts_at/);
 assert.match(source,/ends_at/);
 assert.doesNotMatch(source,/4fd15cb1-9149-464c-b534-23f52d5451da/);
 assert.doesNotMatch(source,/select\('id,name,/);
});
test('Campanha mantém quatro referências reais e coleta material antes do WhatsApp',()=>{
 const config=fs.readFileSync(path.join(__dirname,'../js/campaigns-public-data.js'),'utf8');
 const selection=fs.readFileSync(path.join(__dirname,'../js/campaign-selection.js'),'utf8');
 for(const id of ['b7cb09f8-1949-4d91-a3bc-dcf584580c0e','c89ab487-a081-4733-bbd4-2c6f3a5fab28','bc444bb7-e0df-4d34-b364-6e117ef56f2f','c086cd87-507a-4d00-b7c5-df21656a2802'])assert.match(config,new RegExp(id));
 assert.match(selection,/name="material" required/);
 assert.match(selection,/effectiveAction/);
 assert.match(selection,/validPrice/);
 assert.doesNotMatch(selection,/proposta 6207cf2a/i);
 assert.doesNotMatch(selection,/<h3>\$\{esc\(product\.nome\)\}<\/h3>/);
});

test('Lote 2 normaliza busca sem acento e mantém RPC como security invoker',()=>{
 const migration=fs.readFileSync(path.join(__dirname,'../supabase/migrations/20261212043347_improve_public_catalog_search_lote2.sql'),'utf8');
 assert.match(migration,/croma_normalize_public_search/);
 assert.match(migration,/gin_trgm_ops/);
 assert.match(migration,/search_rank/);
 assert.match(migration,/security invoker/);
 assert.doesNotMatch(migration,/security definer/i);
});
test('Busca comercial tolera falhas auxiliares sem descartar os produtos encontrados',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../js/commercial-areas-data.js'),'utf8');
 assert.match(source,/loadLegacyCatalogByCategories/);
 assert.match(source,/search_categories_error/);
 assert.match(source,/search_families_error/);
 assert.match(source,/search_media_error/);
 assert.match(source,/search_actions_error/);
});
test('Detalhe do produto diferencia compra, configuração e orçamento com dados existentes',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../js/product-catalog.js'),'utf8');
 assert.match(source,/effectiveAction/);
 assert.match(source,/commercial_min_price/);
 assert.match(source,/A partir de/);
 assert.match(source,/Solicitar orçamento pelo WhatsApp/);
 assert.match(source,/plainText/);
});

test('Busca envia serviços para /servicos/ e produtos para /produtos/',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../js/search-commercial.js'),'utf8');
 assert.match(source,/product_type==='servico'/);
 assert.match(source,/\/servicos\/\?servico=/);
 assert.match(source,/\/produtos\/\?produto=/);
});
