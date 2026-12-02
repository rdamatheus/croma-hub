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
 candidate('active','Outros presentes',{image_desktop_url:'/card.svg',image_mobile_url:'/card-mobile.svg',subtitle:'Caneca térmica e chaveiro com foto.',target_url:'/#orcamento',cta_label:'Solicitar orçamento'}),
 candidate('text-only','Kits para presente',{image_desktop_url:null,image_mobile_url:null,target_url:'/#orcamento'}),
 candidate('duplicate-active','OUTROS PRESENTES'),
 candidate('same-title','SUA EMPRESA PRECISA APARECER'),
 candidate('same-art','Título alternativo',{image_desktop_url:'/hero.svg'}),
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
  await page.goto('http://croma.test/');
  await page.waitForFunction(()=>!document.querySelector('#home2Areas').textContent.includes('Carregando'));
  const section=page.locator('#promocoes');
  assert.equal(await section.count(),1);
  if(fixture.data.length){
   const next=section.getByRole('button',{name:'Próxima campanha'});
   const prev=section.getByRole('button',{name:'Campanha anterior'});
   await next.waitFor();
   assert.equal(await page.locator('.home2-hero.approved-art').count(),1);
   assert.equal(await page.locator('.home2-hero.approved-art').isVisible(),true);
   assert.match(await page.locator('.home2-hero picture img').evaluate(x=>x.currentSrc),fixture.width<620?/mobile\.svg$/:/hero\.svg$/);
   assert.deepEqual(await section.locator('article h2').allTextContents(),['Outros presentes','Kits para presente']);
   await next.click();
   await section.getByRole('heading',{name:'Outros presentes'}).waitFor();
   assert.equal(await page.locator('.home2-hero.approved-art').isVisible(),false);
   assert.equal(await section.getByRole('link',{name:'Solicitar orçamento'}).getAttribute('href'),'http://croma.test/#orcamento');
   assert.equal(await page.locator('form[role="search"]').isVisible(),true);
   await next.press('Enter');
   await section.getByRole('heading',{name:'Kits para presente'}).waitFor();
   await prev.click();
   await section.getByRole('heading',{name:'Outros presentes'}).waitFor();
   await page.evaluate(()=>location.hash='#promocoes');
   await prev.click();
   await page.reload();
   await section.getByRole('heading',{name:'Outros presentes'}).waitFor();
  } else {
   assert.equal(await section.locator('.home2-other-campaign').count(),0);
   assert.match(await section.textContent(),/Vitrine Croma/);
   assert.equal(await page.getByRole('button',{name:'Próxima campanha'}).count(),0);
  }
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('PASS home',fixture.width,fixture.error?'erro de rede':fixture.data.length?'só campanhas vigentes':'sem campanhas');
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
