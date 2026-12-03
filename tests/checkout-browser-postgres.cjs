// Opt-in homologation with Chromium and a fresh disposable PostgreSQL on loopback.
// Create it with initdb -U croma_fixture, listen only on 127.0.0.1 and set
// CROMA_PG_TEST_PORT, CROMA_PG_CLIENT_MODULE (pg@8.16.3) and CROMA_CHROMIUM_BIN.
// The browser cannot contact production or transmit a WhatsApp message.
// Set CROMA_CHECKOUT_SCENARIO=lost-response to exercise a retry after commit.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {randomBytes}=require('node:crypto');
const {setTimeout:delay}=require('node:timers/promises');
const fixture=String.raw`
CREATE SCHEMA auth;
CREATE SCHEMA app_private;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT '00000000-0000-4000-8000-000000000001'::uuid$$;
CREATE FUNCTION app_private.current_customer_id() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT '00000000-0000-4000-8000-000000000002'::uuid$$;
CREATE TABLE public.carts(id uuid primary key,customer_id uuid,status text,converted_at timestamptz,updated_at timestamptz);
CREATE TABLE public.products(id uuid primary key,bling_product_id bigint,product_type text);
CREATE TABLE public.product_stock_snapshots(product_id uuid,source text,available_stock numeric,synced_at timestamptz);
CREATE TABLE public.cart_items(id uuid primary key,cart_id uuid,product_id uuid,variant_id uuid,product_name text,quantity integer,unit_price numeric,created_at timestamptz default now());
CREATE TABLE public.cart_item_options(cart_item_id uuid,option_name text,option_value text,position int);
CREATE TABLE public.cart_files(cart_item_id uuid,bucket text,storage_path text,original_name text,mime_type text,size_bytes bigint);
CREATE TABLE public.orders(id uuid primary key default gen_random_uuid(),order_code text,customer_id uuid,status text,fulfillment text,payment_method text,subtotal numeric,delivery_fee numeric,total numeric,notes text,checkout_reference text,delivery_street text,delivery_number text,delivery_complement text,delivery_neighborhood text,delivery_city text,delivery_state text,delivery_zip text,delivery_address jsonb,unique(customer_id,checkout_reference));
CREATE TABLE public.order_items(id uuid primary key default gen_random_uuid(),order_id uuid,customer_id uuid,product_id uuid,variant_id uuid,product_name text,quantity int,unit_price numeric,total numeric,options jsonb);
CREATE TABLE public.order_item_options(order_item_id uuid,option_name text,option_value text,position int);
CREATE TABLE public.order_files(order_id uuid,order_item_id uuid,customer_id uuid,bucket text,storage_path text,original_name text,mime_type text,size_bytes bigint);
CREATE TABLE public.order_stock_reservations(order_id uuid,order_item_id uuid,product_id uuid,variant_id uuid,quantity int,status text);
INSERT INTO public.carts VALUES ('00000000-0000-4000-8000-000000000003',app_private.current_customer_id(),'active',null,null);
INSERT INTO public.products VALUES ('00000000-0000-4000-8000-000000000004',1000,'produto');
INSERT INTO public.product_stock_snapshots VALUES ('00000000-0000-4000-8000-000000000004','bling',20,now());
INSERT INTO public.cart_items(id,cart_id,product_id,product_name,quantity,unit_price) VALUES ('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004','Produto fictício',2,10);
`;
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const port=process.env.CROMA_PG_TEST_PORT||'';
assert.match(port,/^\d{1,5}$/);
const {Client}=require(process.env.CROMA_PG_CLIENT_MODULE);
const database='croma_checkout_ui_'+randomBytes(8).toString('hex');
const options={host:'127.0.0.1',port:Number(port),user:'croma_fixture',connectionTimeoutMillis:2000,statement_timeout:12000};
const admin=new Client({...options,database:'postgres'});
const [observer,first,second]=Array.from({length:3},()=>new Client({...options,database}));
const stateSql=`SELECT (select count(*) from orders)::int orders,
 (select count(*) from order_items)::int items,
 (select count(*) from order_stock_reservations)::int reservations,
 (select status from orders limit 1) status`;
const inspect=async()=> (await observer.query(stateSql)).rows[0];
const expected={orders:1,items:1,reservations:1,status:'aguardando_pagamento'};
const lostResponse=process.env.CROMA_CHECKOUT_SCENARIO==='lost-response';
const ref=lostResponse?'croma-lost-response-fixture':'croma-two-tabs-fixture';
const stub=`
export const getSessionUser=async()=>({id:'test-user'}),getCustomerContext=async()=>({customerId:'test-client',customer:{}}),requireUser=async()=>null,onlyDigits=s=>s.replace(/[^0-9]/g,'');
export const supabase={from(){return{select(){return this},eq(){return this},maybeSingle:async()=>({data:null})}},functions:{invoke:async()=>({data:{enabled:false}})},async rpc(name,args){return (await fetch('/__fixture/rpc',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,args})})).json()}};
`;
let browser,created=false,release;
const committed=new Promise(resolve=>{release=resolve;});
const errors=[],disallowed=[],calls=[],httpErrors=[];
const waitFor=async(pred,label)=>{
 for(let i=0;i<150;i++){ if(await pred())return; await delay(20); }
 throw Error(label);
};
async function tab(client,tag){
 const context=await browser.newContext({serviceWorkers:'block'}), page=await context.newPage();
 page.on('pageerror',err=>errors.push(err.message));
 await context.addInitScript(()=>{window.waEvents=[];window.open=url=>{
  if(url!=='about:blank')throw Error('Unexpected popup URL');
  window.waEvents.push(['placeholder']);
  return {location:{set href(value){window.waEvents.push(['navigate',value]);}},close(){window.waEvents.push(['closed']);}};
 };});
 await context.route('**/*', async route=>{
  const u=new URL(route.request().url());
  if(u.origin!=='http://checkout.test'){disallowed.push(u.hostname);return route.abort();}
  let body='',contentType='application/javascript';
  if(u.pathname==='/carrinho/'){body=read('carrinho/index.html');contentType='text/html';}
  else if(u.pathname==='/js/checkout.js')body=read('js/checkout.js');
  else if(u.pathname==='/js/croma-supabase.js')body=stub;
  else if(u.pathname==='/js/cart.js')body=`window.CromaCart={rows:[{id:'fixture-item',name:'Produto fictício',qty:2,unitPrice:10}],read(){return this.rows},cartRef(){return '${ref}'},syncNow:async()=>{},afterCheckout(){this.rows=[];document.dispatchEvent(new Event('croma:cart-updated'));}};`;
  else if(u.pathname==='/meus-pedidos/'){body='<title>Pedidos simulados</title>';contentType='text/html';}
  else if(u.pathname.startsWith('/css/'))contentType='text/css';
  else if(u.pathname==='/__fixture/rpc'){
   contentType='application/json';
   try{
    const {name,args}=route.request().postDataJSON();
    assert.equal(name,'checkout_active_cart');
    assert.deepEqual([args.p_checkout_reference,args.p_fulfillment,args.p_payment_method],[ref,'retirada','pix']);
    const attempt={tag};
    calls.push(attempt);
    const {rows}=await client.query('select * from public.checkout_active_cart($1,$2,$3)',[ref,'retirada','pix']);
    // First response deliberately waits for COMMIT; the second waits on the cart lock.
    if(!lostResponse&&tag==='first')await committed;
    assert.deepEqual(await inspect(),expected);
    attempt.order=rows[0];
    // The database already committed; drop only the HTTP response.
    if(lostResponse&&calls.length===1)return await route.abort('connectionreset');
    body=JSON.stringify({data:rows});
   }catch(err){httpErrors.push(err.message);body=JSON.stringify({error:{message:err.message}});}
  } else return route.fulfill({status:204,body:''});
  return route.fulfill({body,contentType});
 });
 await page.goto('http://checkout.test/carrinho/');
 await page.waitForFunction(()=>document.querySelector('#to2').textContent.includes('recebimento'));
 await page.locator('#to2').click();
 await page.locator('#to3').click();
 return page;
}
(async()=>{
 try{
  await admin.connect();await admin.query('CREATE DATABASE '+database);created=true;
  await Promise.all([observer.connect(),first.connect(),second.connect()]);
  await observer.query(fixture);
  await observer.query(read('supabase/migrations/20261024023431_checkout_orders_await_payment_before_confirmation.sql'));
  await observer.query(read('supabase/migrations/20261130123000_checkout_return_existing_order_after_cart_lock.sql'));
  browser=await chromium.launch({executablePath:process.env.CROMA_CHROMIUM_BIN||undefined,args:['--no-sandbox']});
  if(lostResponse){
   const a=await tab(first,'retry');
   await a.locator('#finish').click();
   await a.waitForFunction(()=>window.waEvents.some(x=>x[0]==='closed')&&!document.querySelector('#finish').disabled);
   assert.equal(calls.length,1);
   assert.ok(calls[0].order?.order_id);
   assert.deepEqual(await inspect(),expected);
   assert.deepEqual(await a.evaluate(()=>window.waEvents),[['placeholder'],['closed']]);
   assert.equal(await a.evaluate(()=>CromaCart.read().length),1);
   await a.locator('#finish').click();
   await a.waitForFunction(()=>window.waEvents.some(x=>x[0]==='navigate'));
   assert.equal(calls.length,2);
   assert.deepEqual(calls[1].order,calls[0].order);
   assert.deepEqual(await inspect(),expected);
   const events=await a.evaluate(()=>window.waEvents);
   assert.deepEqual(events.map(e=>e[0]),['placeholder','closed','placeholder','navigate']);
   const url=new URL(events[3][1]);
   assert.equal(url.host,'wa.me');
   assert.ok(url.searchParams.get('text').includes(calls[0].order.order_code));
   assert.deepEqual([httpErrors,errors,disallowed],[[],[],[]]);
   const pg=(await observer.query('SHOW server_version')).rows[0].server_version;
   console.log(`PASS: response lost after commit in PostgreSQL ${pg}; Chromium retry returned the original order, with one item, one reservation and one simulated WhatsApp navigation.`);
   return;
  }
  const [a,b]=await Promise.all([tab(first,'first'),tab(second,'second')]);
  await first.query('BEGIN ISOLATION LEVEL READ COMMITTED');
  await a.locator('#finish').click();
  await waitFor(async()=>calls.length===1&&(await observer.query('select state from pg_stat_activity where pid=$1',[first.processID])).rows[0].state==='idle in transaction','First UI request did not acquire the lock');
  await b.locator('#finish').click();
  await waitFor(async()=> (await observer.query('select $2::int=any(pg_blocking_pids($1::int)) blocked',[second.processID,first.processID])).rows[0].blocked,'Second UI request did not wait on the lock');
  assert.deepEqual(await inspect(),{orders:0,items:0,reservations:0,status:null});
  for(const page of [a,b]){
   assert.deepEqual(await page.evaluate(()=>window.waEvents),[['placeholder']]);
   assert.equal(await page.locator('#finish').isDisabled(),true);
  }
  await first.query('COMMIT');release();
  for(const page of [a,b])await page.waitForFunction(()=>window.waEvents.some(x=>x[0]==='navigate'));
  assert.deepEqual(httpErrors,[]);
  assert.deepEqual(errors,[]);
  assert.ok(calls[0].order?.order_id);
  assert.deepEqual(calls[0].order,calls[1].order);
  for(const page of [a,b]){
   const events=await page.evaluate(()=>window.waEvents);
   assert.equal(events.length,2);
   const url=new URL(events[1][1]);
   assert.equal(url.host,'wa.me');
   assert.ok(url.searchParams.get('text').includes(calls[0].order.order_code));
  }
  assert.deepEqual(await inspect(),expected);
  assert.deepEqual(disallowed,[]);
  const pg=(await observer.query('SHOW server_version')).rows[0].server_version;
  console.log(`PASS: two overlapping Chromium checkouts, PostgreSQL ${pg}, one order/item/reservation, matching simulated WhatsApp summaries after commit.`);
 }finally{
  release();
  if(browser)await browser.close();
  await Promise.allSettled([first.end(),second.end(),observer.end()]);
  try{if(created)await admin.query('DROP DATABASE '+database);}
  finally{await admin.end();}
 }
})().catch(err=>{console.error(err);process.exitCode=1;});
