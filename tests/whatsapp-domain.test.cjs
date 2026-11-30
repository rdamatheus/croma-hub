const { test }=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');

test('exportador de WhatsApp abre origem principal e limita postMessage ao mesmo destino',()=>{
  const src=read('js/croma-whatsapp-exportador.js');
  assert.match(src, /const HUB_ORIGIN = "https:\/\/croma\.app\.br"/);
  assert.match(src, /window\.open\(HUB_ORIGIN \+ "\/interno\/whatsapp-lab\/\?receber=whatsapp"/);
  assert.match(src, /target\.postMessage\(\{ type: "croma-whatsapp-import", payload: data \}, HUB_ORIGIN\)/);
  assert.doesNotMatch(src, /www\.cromapel\.com\.br/);
});
test('receptor conserva verificação da origem do WhatsApp Web',()=>{
 const src=read('js/whatsapp-lab.js');
 assert.match(src, /event\.origin !== 'https:\/\/web\.whatsapp\.com'/);
 assert.match(src, /croma-whatsapp-exportador\.js\?v=20261129-domain-1/);
 const html=read('interno/whatsapp-lab/index.html');
 assert.match(html, /whatsapp-lab\.js\?v=20261129-domain-1/);
});
