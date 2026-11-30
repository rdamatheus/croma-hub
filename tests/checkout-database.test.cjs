// Run from the repo root. Install @electric-sql/pglite@0.6.1 in a scratch
// prefix and set CROMA_PGLITE_MODULE to that module's absolute path.
// Uses only a fresh in-memory database; never reads production credentials.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const modulePath=process.env.CROMA_PGLITE_MODULE;
const migration=path.join(__dirname,'../supabase/migrations/20261024023431_checkout_orders_await_payment_before_confirmation.sql');
const fixture="CREATE SCHEMA auth;\nCREATE SCHEMA app_private;\nCREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT '00000000-0000-4000-8000-000000000001'::uuid$$;\nCREATE FUNCTION app_private.current_customer_id() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT '00000000-0000-4000-8000-000000000002'::uuid$$;\nCREATE TABLE public.carts(id uuid primary key,customer_id uuid,status text,converted_at timestamptz,updated_at timestamptz);\nCREATE TABLE public.products(id uuid primary key,bling_product_id bigint,product_type text);\nCREATE TABLE public.product_stock_snapshots(product_id uuid,source text,available_stock numeric,synced_at timestamptz);\nCREATE TABLE public.cart_items(id uuid primary key,cart_id uuid,product_id uuid,variant_id uuid,product_name text,quantity integer,unit_price numeric,created_at timestamptz default now());\nCREATE TABLE public.cart_item_options(cart_item_id uuid,option_name text,option_value text,position int);\nCREATE TABLE public.cart_files(cart_item_id uuid,bucket text,storage_path text,original_name text,mime_type text,size_bytes bigint);\nCREATE TABLE public.orders(id uuid primary key default gen_random_uuid(),order_code text,customer_id uuid,status text,fulfillment text,payment_method text,subtotal numeric,delivery_fee numeric,total numeric,notes text,checkout_reference text,delivery_street text,delivery_number text,delivery_complement text,delivery_neighborhood text,delivery_city text,delivery_state text,delivery_zip text,delivery_address jsonb,unique(customer_id,checkout_reference));\nCREATE TABLE public.order_items(id uuid primary key default gen_random_uuid(),order_id uuid,customer_id uuid,product_id uuid,variant_id uuid,product_name text,quantity int,unit_price numeric,total numeric,options jsonb);\nCREATE TABLE public.order_item_options(order_item_id uuid,option_name text,option_value text,position int);\nCREATE TABLE public.order_files(order_id uuid,order_item_id uuid,customer_id uuid,bucket text,storage_path text,original_name text,mime_type text,size_bytes bigint);\nCREATE TABLE public.order_stock_reservations(order_id uuid,order_item_id uuid,product_id uuid,variant_id uuid,quantity int,status text);\nINSERT INTO public.carts VALUES ('00000000-0000-4000-8000-000000000003',app_private.current_customer_id(),'active',null,null);\nINSERT INTO public.products VALUES ('00000000-0000-4000-8000-000000000004',1000,'produto');\nINSERT INTO public.product_stock_snapshots VALUES ('00000000-0000-4000-8000-000000000004','bling',20,now());\nINSERT INTO public.cart_items(id,cart_id,product_id,product_name,quantity,unit_price) VALUES ('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004','Produto fictício',2,10);\n";
const check="DO $$\nDECLARE first_order uuid; retried_order uuid;\nBEGIN\n SELECT order_id INTO STRICT first_order FROM public.checkout_active_cart('fixture-ref','retirada','pix');\n SELECT order_id INTO STRICT retried_order FROM public.checkout_active_cart('fixture-ref','retirada','pix');\n IF first_order IS DISTINCT FROM retried_order THEN RAISE EXCEPTION 'Retry criou outro pedido'; END IF;\n IF (SELECT count(*) FROM public.orders) <> 1 THEN RAISE EXCEPTION 'Esperado um pedido'; END IF;\n IF (SELECT count(*) FROM public.order_items) <> 1 THEN RAISE EXCEPTION 'Esperado um item'; END IF;\n IF (SELECT count(*) FROM public.order_stock_reservations) <> 1 THEN RAISE EXCEPTION 'Esperada uma reserva'; END IF;\n IF (SELECT status FROM public.orders WHERE id=first_order) <> 'aguardando_pagamento' THEN RAISE EXCEPTION 'Pagamento não deve ser presumido'; END IF;\n IF (SELECT status FROM public.carts) <> 'converted' THEN RAISE EXCEPTION 'Carrinho não convertido'; END IF;\n RAISE NOTICE 'PASS: retry devolveu o mesmo pedido, sem duplicar pedido, item ou reserva';\nEND $$;\n";
test('Checkout: repetir a mesma referência não duplica pedido, item ou reserva', {skip:!modulePath&&'Defina CROMA_PGLITE_MODULE para rodar a transação isolada'}, async()=>{
 const { PGlite }=require(modulePath);
 const db=new PGlite();
 try{
  await db.exec(fixture);
  await db.exec(fs.readFileSync(migration,'utf8'));
  await db.exec(check);
  const [{orders,items,reservations}]=(await db.query('SELECT (SELECT count(*) FROM orders)::int orders,(SELECT count(*) FROM order_items)::int items,(SELECT count(*) FROM order_stock_reservations)::int reservations')).rows;
  assert.deepEqual([orders,items,reservations],[1,1,1]);
 } finally {await db.close();}
});

// Optional real PostgreSQL test: start a disposable local server (no production
// credentials) with a croma_fixture role allowed to create databases; set
// CROMA_PG_TEST_PORT and CROMA_PG_CLIENT_MODULE (absolute path to pg@8.16.3).
const pgTestPort=process.env.CROMA_PG_TEST_PORT;
const pgClientModule=process.env.CROMA_PG_CLIENT_MODULE;
test('Checkout: duas sessões simultâneas recebem o mesmo pedido', {
 skip:(!pgTestPort||!pgClientModule)&&'Configure PostgreSQL local descartável e módulo pg',
 timeout:20000
}, async()=>{
 const {Client}=require(pgClientModule);
 const {randomBytes}=require('node:crypto');
 const {setTimeout:delay}=require('node:timers/promises');
 assert.match(pgTestPort,/^\d{1,5}$/);
 const opts={host:'127.0.0.1',port:Number(pgTestPort),user:'croma_fixture',connectionTimeoutMillis:2000,statement_timeout:8000};
 const database='croma_checkout_'+randomBytes(8).toString('hex');
 const admin=new Client({...opts,database:'postgres'});
 const [observer,a,b]=Array.from({length:3},()=>new Client({...opts,database}));
 let created=false, retry;
 try{
  await admin.connect();
  await admin.query('CREATE DATABASE '+database);
  created=true;
  await Promise.all([observer.connect(),a.connect(),b.connect()]);
  await observer.query(fixture);
  await observer.query(fs.readFileSync(migration,'utf8'));
  await observer.query(fs.readFileSync(path.join(path.dirname(migration),'20261130123000_checkout_return_existing_order_after_cart_lock.sql'),'utf8'));
  const call="select * from public.checkout_active_cart('two-sessions','retirada','pix')";
  await a.query('begin isolation level read committed');
  const first=(await a.query(call)).rows[0];
  assert.ok(first.order_id);
  retry=b.query(call).then(result=>({row:result.rows[0]}),error=>({error:error.message}));
  let blocked=false;
  for(let i=0;i<100 && !blocked;i++){
   blocked=(await observer.query('select $2::int=any(pg_blocking_pids($1::int)) blocked',[b.processID,a.processID])).rows[0].blocked;
   if(!blocked) await delay(20);
  }
  assert.ok(blocked,'A segunda sessão deve efetivamente aguardar a primeira');
  await a.query('commit');
  const other=await retry;
  const {rows:[counts]}=await observer.query("select (select count(*) from orders)::int orders,(select count(*) from order_items)::int items,(select count(*) from order_stock_reservations)::int reservations,(select status from orders limit 1) status");
  assert.deepEqual(counts,{orders:1,items:1,reservations:1,status:'aguardando_pagamento'});
  assert.deepEqual(other,{row:first},'As duas sessões devem receber o mesmo pedido');
 }finally{
  await a.end().catch(()=>{});
  if(retry) await retry;
  await Promise.allSettled([b.end(),observer.end()]);
  try{if(created) await admin.query('DROP DATABASE '+database);}
  finally{await admin.end();}
 }
});
