import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve, extname, sep } from 'node:path';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const {chromium,webkit,devices}=require(process.env.RECRUITMENT_TEST_TOOLS+'/node_modules/playwright');
const browserName=process.env.RECRUITMENT_TEST_BROWSER??'chromium';
assert(['chromium','webkit'].includes(browserName),'Unexpected test browser');
const {createClient}=require(process.env.RECRUITMENT_TEST_TOOLS+'/node_modules/@supabase/supabase-js');
const {API_URL,ANON_KEY,SERVICE_ROLE_KEY}=process.env;
const origin='http://127.0.0.1:4173';
assert.equal(new URL(API_URL).hostname,'127.0.0.1','Only local Supabase is permitted');
assert(ANON_KEY&&SERVICE_ROLE_KEY);
const admin=createClient(API_URL,SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const ok=r=>{assert(!r.error,r.error?.message);return r.data};
const pw='TestOnly-2026!never-production';
const mk=async(email,name)=>ok(await admin.auth.admin.createUser({email,password:pw,email_confirm:true,user_metadata:{nome:name,telefone:'32999999999'}})).user;
const owner=await mk('owner@example.com','Owner de teste');
const existing=await mk('existing@example.com','Cliente de teste');
const other=await mk('other@example.com','Outra pessoa');
ok(await admin.from('profiles').insert({id:owner.id,nome:'Owner de teste',role:'owner'}));
ok(await admin.from('customer_profiles').insert({id:existing.id,auth_user_id:existing.id,nome:'Cliente existente',email:existing.email,telefone:'32999999999'}));
ok(await admin.from('recruitment_openings').insert([{titulo:'Atendimento fictício'},{titulo:'Vaga fechada fictícia'}]));
const role=ok(await admin.from('recruitment_job_roles').select('id').eq('title','Atendimento').single()).id;
const qid='40000000-0000-0000-0000-000000000001';
ok(await admin.from('recruitment_web_openings').insert([{opening:'Atendimento fictício',role_id:role,published:true,conditions:'Condições exclusivamente fictícias',questions:[{id:qid,text:'Como você atenderia este cliente?',required:true}]},{opening:'Vaga fechada fictícia',role_id:role,published:false,conditions:'',questions:[]}]));
const legacy='20000000-0000-0000-0000-000000000001';
ok(await admin.from('recruitment_candidates').insert({id:legacy,nome:'Ficha importada fictícia',vaga:'Atendimento fictício',etapa:'pre_selecionada'}));
ok(await admin.from('recruitment_resumes').insert({candidate_id:legacy,pdf:'JVBERi0xLjQ='}));
ok(await admin.from('recruitment_interviews').insert({id:'30000000-0000-0000-0000-000000000001',candidate_id:legacy,observacao:'Nota fictícia',recorded_by:owner.id}));
const root=process.cwd(),types={'.js':'text/javascript','.html':'text/html; charset=utf-8','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.json':'application/json'};
const server=createServer(async(req,res)=>{
 try{
  let p=decodeURIComponent(new URL(req.url,origin).pathname);
  if(p==='/__test/supabase.js'){
   res.writeHead(200,{'content-type':'text/javascript'});return res.end(await readFile(process.env.RECRUITMENT_TEST_TOOLS+'/supabase-browser.js'));
  }
  if(p.endsWith('/'))p+='index.html';
  const file=resolve(root,'.'+p);assert(file.startsWith(root+sep));
  let content=await readFile(file);
  if(p==='/js/croma-supabase.js'){
   content=content.toString().replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@[^'"]+/, '/__test/supabase.js')
    .replace(/(export const SUPABASE_URL = )'[^']+'/, '$1'+JSON.stringify(API_URL))
    .replace(/(export const SUPABASE_PUBLISHABLE_KEY = )'[^']+'/, '$1'+JSON.stringify(ANON_KEY))
    .replace(/(export const CROMA_SITE_ORIGIN = )'[^']+'/, '$1'+JSON.stringify(origin));
   assert(!content.includes('xtlubocepsbqanrjabog.supabase.co'));
  }
  res.writeHead(200,{'content-type':types[extname(p)]||'application/octet-stream'});res.end(content);
 }catch{res.writeHead(404);res.end('Not found')}
});
await new Promise(r=>server.listen(4173,'127.0.0.1',r));
let browser;
try{
 browser=await (browserName==='webkit'?webkit:chromium).launch({headless:true});
 const context=await browser.newContext(browserName==='webkit'?devices['iPhone 13']:{viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 console.log('Synthetic mobile test browser: '+browserName);
 // No calls to any external host, even if a checked-in page contains links or assets.
 const restrict=async route=>{const u=new URL(route.request().url());if(['127.0.0.1','localhost'].includes(u.hostname))await route.continue();else await route.abort();};
 await context.route('**/*',restrict);
 const p=await context.newPage();
 const wait=async(sel)=>p.locator(sel).waitFor({state:'visible',timeout:20000});
 const login=async(email)=>{await p.locator('#email').fill(email);await p.locator('#password').fill(pw);await p.locator('#loginForm button').click();};
 await p.goto(origin+'/trabalhe-na-croma/');
 await p.getByText('Atendimento fictício',{exact:true}).waitFor();
 assert.equal(await p.getByText('Vaga fechada fictícia',{exact:true}).count(),0);
 await p.getByRole('link',{name:'Quero me candidatar'}).click();
 await p.waitForURL('**/conta/?next=*');await login(existing.email);
 await p.waitForURL('**/minha-conta/curriculo/?vaga=*');await wait('#cv');
 assert.equal(await p.locator('#nome').inputValue(),'Cliente existente');
 await p.locator('#formacao').fill('Ensino médio fictício');await p.locator('#primeiro_emprego').check();await p.locator('#disponibilidade').fill('Manhã');
 await p.locator('#save').click();await p.getByText('Rascunho salvo na sua conta.',{exact:false}).waitFor();
 await p.evaluate(async()=>window.__cromaSupabase.auth.signOut());
 await p.reload();await p.waitForURL('**/conta/?next=*');await login(existing.email);await wait('#cv');
 assert.equal(await p.locator('#formacao').inputValue(),'Ensino médio fictício');
 await wait('#questions');await p.locator('#question-'+qid).fill('Eu confirmaria as informações do pedido.');await p.locator('#ack').check();
 await p.locator('#submit').click();await wait('#receipt');
 const receipt=await p.locator('#receiptText').innerText();
 const cid=receipt.match(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/)?.[0];assert(cid);
 await p.reload();await wait('#receipt');assert((await p.locator('#receiptText').innerText()).includes(cid));
 const app=ok(await admin.from('recruitment_web_applications').select('*').eq('candidate_id',cid).single());
 assert.equal(app.cv.nome,'Cliente existente');assert.equal(app.answers[qid],'Eu confirmaria as informações do pedido.');
 const retry=await p.evaluate(async({app,qid})=>window.__cromaSupabase.rpc('recruitment_submit',{p_opening:app.opening,p_opening_revision:app.opening_revision,p_cv_revision:app.cv_revision,p_answers:{[qid]:'reenvio'}}),{app,qid});
 assert.equal(ok(retry),cid);
 await p.goto(origin+'/minha-conta/curriculo/?vaga='+encodeURIComponent('Vaga fechada fictícia'));await wait('#cv');assert.equal(await p.locator('#questions').isVisible(),false);
 await p.evaluate(async()=>window.__cromaSupabase.auth.signOut());
 await p.goto(origin+'/trabalhe-na-croma/');await p.getByRole('link',{name:'Quero me candidatar'}).click();await p.waitForURL('**/conta/?next=*');
 await p.locator('#createAccount').click();await p.waitForURL('**/cadastro/?next=*');await p.locator('#nome').fill('Nova pessoa fictícia');await p.locator('#telefone').fill('32999999999');await p.locator('#email').fill('candidate@example.com');await p.locator('#senha').fill(pw);await p.locator('#senha2').fill(pw);
 assert.equal(await p.locator('#cpf').isVisible(),false);await p.locator('#form button[type=submit]').click();
 if (process.env.RECRUITMENT_CONFIRM_EMAIL === '1') {
  // Mailpit captures only the disposable stack's mail. Do not print confirmation links.
  await p.getByText('Confirme seu e-mail para voltar e continuar sua candidatura.',{exact:true}).waitFor();
  const inbox='http://127.0.0.1:54324';
  const until=Date.now()+20_000;
  let messageId;
  while(!messageId && Date.now()<until) {
   const response=await fetch(inbox+'/api/v1/messages',{redirect:'error'});
   assert(response.ok,'Local Mailpit inbox unavailable');
   const {messages}=await response.json();
   messageId=messages.find(m=>m.To?.some(r=>r.Address==='candidate@example.com'))?.ID;
   if(!messageId)await new Promise(r=>setTimeout(r,500));
  }
  assert(messageId,'No confirmation email in the local inbox');
  const message=await fetch(inbox+'/api/v1/message/'+encodeURIComponent(messageId),{redirect:'error'});
  assert(message.ok,'Could not read local test email');
  const mail=await message.json();
  const links=[...(mail.HTML??'').matchAll(/href=["']([^"']+)["']/gi)].map(m=>m[1].replaceAll('&amp;','&'));
  const target=links.map(link=>{try{return new URL(link)}catch{return null}}).find(u=>u?.origin===new URL(API_URL).origin&&u.pathname==='/auth/v1/verify');
  assert(target,'No expected local signup link');
  const destination=new URL(target.searchParams.get('redirect_to')??origin);
  assert(destination.origin===origin&&destination.pathname==='/conta/'&&destination.searchParams.get('confirmado')==='1'&&destination.searchParams.get('next')?.startsWith('/minha-conta/curriculo/?vaga='),'Confirmation email does not return to the local vacancy');
  await p.goto(target.href);
  await p.waitForURL(u=>u.pathname==='/minha-conta/curriculo/'||u.pathname==='/conta/');
  if (new URL(p.url()).pathname==='/conta/') {
   await Promise.race([p.waitForURL('**/minha-conta/curriculo/?vaga=*'),p.getByText('E-mail confirmado. Entre para continuar.',{exact:true}).waitFor()]);
   if(new URL(p.url()).pathname==='/conta/')await login('candidate@example.com');
  }
 }
 await p.waitForURL('**/minha-conta/curriculo/?vaga=*');await wait('#cv');assert.equal(await p.locator('#nome').inputValue(),'Nova pessoa fictícia');
 if(process.env.RECRUITMENT_CONFIRM_EMAIL==='1') console.log('PASS: synthetic signup confirmation captured in local Mailpit and returned to the requested vacancy.');

 const cross=await p.evaluate(async({cid,uid})=>{const s=window.__cromaSupabase;return Promise.all([s.from('recruitment_web_applications').select('candidate_id').eq('candidate_id',cid),s.from('recruitment_web_cvs').select('user_id').eq('user_id',uid),s.from('recruitment_candidates').select('id'),s.from('recruitment_resumes').select('candidate_id'),s.from('recruitment_interviews').select('id')])},{cid,uid:existing.id});
 for(const result of cross)assert.deepEqual(ok(result),[]);
 await p.evaluate(async()=>window.__cromaSupabase.auth.signOut());
 await p.goto(origin+'/conta/?next='+encodeURIComponent('/interno/recrutamento/'));await login(owner.email);await p.waitForURL('**/interno/recrutamento/');await wait('#area');
 await p.locator('#vaga').selectOption('Atendimento fictício');await p.locator('#lista button').filter({hasText:'Cliente existente'}).click();await wait('#ficha');
 assert((await p.locator('#webApplication').innerText()).includes('Origem: Site'));
 assert((await p.locator('#webApplication').innerText()).includes('Eu confirmaria as informações do pedido.'));
 await p.getByRole('button',{name:'Pré-selecionar para entrevista'}).click();await p.locator('#salvar').click();await p.getByRole('button',{name:'Iniciar entrevista / Retomar'}).click();await p.getByRole('button',{name:'Iniciar entrevista agora'}).click();
 const deadline=Date.now()+15000;let record=null;while(Date.now()<deadline&&!record){record=ok(await admin.from('recruitment_interviews').select('id,guided_status').eq('candidate_id',cid).maybeSingle());if(!record)await new Promise(r=>setTimeout(r,250));}assert.equal(record?.guided_status,'draft');
 assert.equal(ok(await admin.from('recruitment_resumes').select('pdf').eq('candidate_id',legacy).single()).pdf,'JVBERi0xLjQ=');
 assert.equal(ok(await admin.from('recruitment_interviews').select('observacao').eq('candidate_id',legacy).single()).observacao,'Nota fictícia');
 assert.equal(ok(await admin.from('recruitment_web_applications').select('candidate_id')).length,1);
 console.log('PASS: mobile UI, real local Auth and REST, existing and new account, CV draft, receipt, retry, closed vacancy, RLS, human preselection and guided interview, legacy fixtures unchanged.');
}finally{await browser?.close();await new Promise(r=>server.close(r));}
