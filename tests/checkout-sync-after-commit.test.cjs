// Disposable PostgreSQL on loopback only. Set CROMA_PG_TEST_PORT and
// CROMA_PG_CLIENT_MODULE (absolute path to pg@8.16.3).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {randomBytes}=require('node:crypto');
const {setTimeout:delay}=require('node:timers/promises');
const {join}=require('node:path');
const read=name=>readFileSync(join(__dirname,'../supabase/migrations',name),'utf8');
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
ALTER TABLE carts ALTER COLUMN id SET DEFAULT gen_random_uuid(), ALTER COLUMN status SET DEFAULT 'active';
ALTER TABLE carts ADD COLUMN client_reference text;
CREATE UNIQUE INDEX one_active_cart ON carts(customer_id) WHERE status='active';
ALTER TABLE cart_items ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE cart_items ADD COLUMN customer_id uuid, ADD COLUMN client_item_id text;
ALTER TABLE cart_files ADD COLUMN cart_id uuid, ADD COLUMN customer_id uuid, ADD COLUMN client_file_id text;
ALTER TABLE cart_files ADD UNIQUE (storage_path);
CREATE TABLE public.public_catalog_products(id uuid, nome text, preco numeric, product_type text);
CREATE TABLE public.public_product_commercial_actions(product_id uuid, commercial_action text);
INSERT INTO products VALUES ('00000000-0000-4000-8000-000000000004',1000,'produto');
INSERT INTO product_stock_snapshots VALUES ('00000000-0000-4000-8000-000000000004','bling',20,now());
INSERT INTO public_catalog_products VALUES ('00000000-0000-4000-8000-000000000004','Produto fictício',10,'produto');
INSERT INTO public_product_commercial_actions VALUES ('00000000-0000-4000-8000-000000000004','buy');
`;
const port=process.env.CROMA_PG_TEST_PORT;
const modulePath=process.env.CROMA_PG_CLIENT_MODULE;
test('Lost response cannot restore a converted cart or replace a newer cart', {skip:!port||!modulePath}, async()=>{
 assert.match(port,/^\d{1,5}$/);
 const {Client}=require(modulePath);
 const options={host:'127.0.0.1',port:Number(port),user:'croma_fixture',statement_timeout:8000,connectionTimeoutMillis:2000};
 const database='croma_sync_'+randomBytes(8).toString('hex');
 const admin=new Client({...options,database:'postgres'});
 const db=new Client({...options,database});
 const second=new Client({...options,database});
 let retry;
 let created=false;
 const reference='fixture-lost-response';
 const sync=(ref,qty,client=db)=>client.query("select public.sync_active_cart($1,$2::jsonb,'[]'::jsonb)",[ref,JSON.stringify([{id:'line',productId:'00000000-0000-4000-8000-000000000004',qty}])]);
 const checkout=async ref=>(await db.query("select * from public.checkout_active_cart($1,'retirada','pix')",[ref])).rows[0];
 const active=async()=>(await db.query("select c.client_reference,i.quantity from carts c join cart_items i on i.cart_id=c.id where c.status='active'")).rows;
 try{
  await admin.connect();await admin.query('CREATE DATABASE '+database);created=true;await db.connect();
  await db.query(fixture);
  const identity=read('20261008021000_customer_auth_identity_foundation.sql');
  const original=identity.match(/create or replace function public\.sync_active_cart\([\s\S]*?\$function\$;/i);
  assert.ok(original,'source of the original sync function');
  await db.query(original[0]);
  await db.query(read('20261024023431_checkout_orders_await_payment_before_confirmation.sql'));
  await db.query(read('20261130123000_checkout_return_existing_order_after_cart_lock.sql'));
  // Baseline: the old sync recreates the active cart before the order retry.
  await db.query('BEGIN');
  await sync(reference,2);const baseline=await checkout(reference);
  await sync(reference,2);
  assert.deepEqual(await checkout(reference),baseline);
  assert.deepEqual(await active(),[{client_reference:reference,quantity:2}]);
  await db.query('ROLLBACK');
  // Fixed: no ghost cart, and a new cart with other contents is left alone.
  await db.query(read('20261203123000_cart_sync_preserve_checked_out_reference.sql'));
  await sync(reference,2);const first=await checkout(reference);assert.ok(first.order_id);
  await sync(reference,2);
  assert.deepEqual(await checkout(reference),first);
  assert.deepEqual(await active(),[]);
  await sync('new-cart',4);
  await sync(reference,2);
  assert.deepEqual(await active(),[{client_reference:'new-cart',quantity:4}]);
  const totals=(await db.query("select (select count(*) from orders)::int orders,(select count(*) from order_items)::int items,(select count(*) from order_stock_reservations)::int reservations,(select status from orders) status")).rows[0];
  assert.deepEqual(totals,{orders:1,items:1,reservations:1,status:'aguardando_pagamento'});
  await second.connect();
  await db.query('BEGIN');
  const other=await checkout('new-cart');assert.ok(other.order_id);
  retry=sync('new-cart',4,second).then(r=>({r}),e=>({e}));
  let waiting=false;
  for(let i=0;i<80&&!waiting;i++){
   waiting=(await db.query('select $2::int=any(pg_blocking_pids($1::int)) as waiting',[second.processID,db.processID])).rows[0].waiting;
   if(!waiting)await delay(20);
  }
  assert.ok(waiting,'the real sync must wait for the checkout lock');
  await db.query('COMMIT');
  const resolved=await retry;
  assert.ifError(resolved.e);
  assert.equal(resolved.r.rows[0].sync_active_cart,null);
  assert.deepEqual(await active(),[]);
  assert.deepEqual(await checkout('new-cart'),other);
 }finally{
  await db.end().catch(()=>{});
  if(retry)await retry;
  await second.end().catch(()=>{});
  try{if(created)await admin.query('DROP DATABASE '+database);}finally{await admin.end();}
 }
});
