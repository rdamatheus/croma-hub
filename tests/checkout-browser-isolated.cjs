// Run with Playwright installed in the test environment and a Chromium executable.
// All requests are intercepted; no order, payment, or WhatsApp request leaves the test.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const fixture=location=>fs.readFileSync(path.join(__dirname,'..',location),'utf8');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CROMA_CHROMIUM_BIN||undefined,args:['--no-sandbox']});
 try {
 for(const scenario of ['success','retry']){
  const ctx=await browser.newContext(),p=await ctx.newPage(),errors=[],unexpected=[];
  p.on('pageerror',e=>errors.push(e.message));
  await ctx.route('**/*',async r=>{
   const u=new URL(r.request().url());
   if(u.hostname!=='checkout.test'){unexpected.push(u.hostname);return r.abort();}
   let body='',type='application/javascript';
   if(u.pathname==='/carrinho/'){body=fixture('carrinho/index.html');type='text/html';}
   else if(u.pathname==='/js/checkout.js')body=fixture('js/checkout.js');
   else if(u.pathname==='/js/cart.js')body=`window.CromaCart={rows:[{id:'sku-test',name:'Produto fictício',qty:1,unitPrice:20}],read(){return this.rows},cartRef(){return 'ref-fixture'},syncNow:async()=>{},afterCheckout(){this.rows=[];document.dispatchEvent(new Event('croma:cart-updated'))}};`;
   else if(u.pathname==='/js/croma-supabase.js')body=`export const getSessionUser=async()=>({id:'test-user'}),getCustomerContext=async()=>({customerId:'test-client',customer:{}}),requireUser=async()=>null,onlyDigits=s=>s.replace(/[^0-9]/g,'');export const supabase={from(){return{select(){return this},eq(){return this},maybeSingle:async()=>({data:null})}},functions:{invoke:async()=>({data:{enabled:false}})},async rpc(name,args){window.calls.push(['rpc',name,args.p_checkout_reference]);await new Promise(r=>window.release=r);if(window.fail){window.fail=false;return {error:Error('Erro fictício')}}window.calls.push(['persisted']);return {data:[{order_id:'fixture-order',order_code:'CRO-TEST',total:20}]}}};`;
   else if(u.pathname.startsWith('/css/'))type='text/css';
   else if(u.pathname==='/meus-pedidos/'){type='text/html';body='<title>Pedidos simulados</title>';}
   return r.fulfill({body,contentType:type});
  });
  await ctx.addInitScript(fail=>{window.calls=[];window.fail=fail;window.open=u=>{window.calls.push(['open',u]);return {location:{set href(url){window.calls.push(['navigate',url])}},close(){window.calls.push(['closed'])}}};},scenario==='retry');
  await p.goto('http://checkout.test/carrinho/');
  await p.waitForFunction(()=>document.querySelector('#to2').textContent.includes('recebimento'));
  await p.locator('#to2').click();
  await p.locator('#to3').click();
  const click=async()=>{await p.locator('#finish').click();await p.waitForFunction(()=>typeof window.release==='function');};
  await click();
  assert.equal(await p.locator('#finish').isDisabled(),true);
  assert.deepEqual(await p.evaluate(()=>calls),[['open','about:blank'],['rpc','checkout_active_cart','ref-fixture']]);
  await p.evaluate(()=>{const r=window.release;window.release=null;r()});
  if(scenario==='retry'){
   await p.waitForFunction(()=>calls.some(x=>x[0]==='closed'));
   assert.equal(await p.evaluate(()=>calls.some(x=>x[0]==='navigate')),false);
   assert.equal(await p.evaluate(()=>CromaCart.read().length),1);
   await click();
   await p.evaluate(()=>{const r=window.release;window.release=null;r()});
  }
  await p.waitForFunction(()=>calls.some(x=>x[0]==='navigate'));
  const log=await p.evaluate(()=>calls);
  assert.equal(log.filter(x=>x[0]==='persisted').length,1);
  assert.equal(log.filter(x=>x[0]==='navigate').length,1);
  assert.ok(log.findIndex(x=>x[0]==='persisted')<log.findIndex(x=>x[0]==='navigate'));
  assert.ok(log.filter(x=>x[0]==='rpc').every(x=>x[2]==='ref-fixture'));
  assert.match(log.find(x=>x[0]==='navigate')[1],/^https:\/\/wa\.me\/.*CRO-TEST/);
  assert.deepEqual(errors,[]);
  console.log(`PASS Chromium (${scenario}): checkout, ordem de persistência, WhatsApp simulado`);
  await ctx.close();
 }
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
