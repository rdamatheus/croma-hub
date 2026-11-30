// Run with Playwright installed; optionally set CROMA_CHROMIUM_BIN.
const {chromium}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const repo=path.join(__dirname,'..');
const read=p=>fs.readFileSync(path.join(repo,p),'utf8');
const candidate=(id,title,attrs={})=>({id,title,placement:'home_promo',active:true,target_url:'/comunicacao-marketing/#campanha-empresa',cta_label:'Conhecer soluções',...attrs});
const rows=[
 candidate('hero','Sua empresa precisa aparecer.',{placement:'home_hero',image_desktop_url:'/hero.svg',image_mobile_url:'/mobile.svg'}),
 candidate('active','Campanha de teste',{image_desktop_url:'/card.svg',subtitle:'Uma campanha visível.'}),
 candidate('expired','Não mostrar vencida',{ends_at:'2001-01-01T00:00:00Z'}),
 candidate('future','Não mostrar futura',{starts_at:'2099-01-01T00:00:00Z'}),
 candidate('inactive','Não mostrar inativa',{active:false}),
 candidate('invalid-date','Não mostrar data ruim',{ends_at:'invalida'}),
 candidate('unsafe','Card sem link inseguro',{target_url:'javascript:alert(1)'})
];
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CROMA_CHROMIUM_BIN||undefined});
 try {
 for (const fixture of [{width:1440,data:rows},{width:390,data:rows},{width:390,data:[]},{width:390,data:[],error:true}]){
  const page=await browser.newPage({viewport:{width:fixture.width,height:1000}}), errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.hostname!=='croma.test')return route.abort();
   let body='',contentType='application/javascript';
   if(u.pathname==='/'){body=read('index.html');contentType='text/html';}
   else if(u.pathname==='/js/home-v2.js')body=read('js/home-v2.js');
   else if(u.pathname==='/css/home-v2.css'){body=read('css/home-v2.css');contentType='text/css';}
   else if(u.pathname.startsWith('/css/')){contentType='text/css';}
   else if(u.pathname.endsWith('.svg')){body='<svg xmlns="http://www.w3.org/2000/svg" width="720" height="220"><rect width="720" height="220" fill="#e9dcfd"/></svg>';contentType='image/svg+xml';}
   else if(u.pathname==='/js/croma-supabase.js')body=`export const supabase={from(table){return{select(){return this},in(){return this},eq(){return this},order(){return this},limit:async()=>table==='site_banners'?{data:${JSON.stringify(fixture.data)},error:${JSON.stringify(fixture.error?{message:'offline'}:null)}}:{data:[],error:null}}}};`;
   else if(u.pathname==='/js/product-commercial-copy.js')body='export const commercialName=x=>x.nome;';
   else if(u.pathname==='/js/direct-cart.js')body='export const setupDirectCart=()=>{};';
   else if(u.pathname==='/js/commercial-areas-data.js')body='export const loadCommercialAreas=async()=>[];export const loadCommercialArea=async()=>null;';
   return route.fulfill({body,contentType});
  });
  await page.goto('http://croma.test/#promocoes');
  await page.waitForFunction(()=>!document.querySelector('#home2Campaigns').textContent.includes('Carregando'));
  const section=page.locator('#promocoes');
  assert.equal(await section.getByRole('heading',{name:'Campanhas da Croma'}).count(),1);
  if(fixture.data.length){
   assert.deepEqual(await section.locator('article h3').allTextContents(),['Sua empresa precisa aparecer.','Campanha de teste','Card sem link inseguro']);
   assert.equal(await section.locator('a[href^="javascript:"]').count(),0);
   assert.equal(await section.getByRole('link',{name:'Conhecer soluções'}).first().getAttribute('href'),'http://croma.test/comunicacao-marketing/#campanha-empresa');
   assert.equal(await page.locator('.home2-hero.approved-art').count(),1);
   assert.match(await page.locator('.home2-hero picture img').evaluate(x=>x.currentSrc),fixture.width<620?/mobile\.svg$/:/hero\.svg$/);
   assert.equal(await page.evaluate(()=>document.querySelector('#promocoes').compareDocumentPosition(document.querySelector('#areas'))&Node.DOCUMENT_POSITION_FOLLOWING),4);
  } else {
   assert.equal(await section.locator('article').count(),0);
   assert.match(await section.textContent(),fixture.error?/Não foi possível carregar/:/Não há campanhas ativas/);
  }
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('PASS home',fixture.width,fixture.error?'erro de rede':fixture.data.length?'só campanhas vigentes':'sem campanhas');
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
