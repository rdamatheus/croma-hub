import {test} from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {readOriginalImage,verifyFixtureRoundTrip} from './bridge.mjs';
const fixture=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAKAAAABkCAIAAACO1KzYAAABHklEQVR4nO3YwQ3CQAwAQQ5RJQXSplNBeKCEKKuZ731srfy5NTMPup5XD8C5BI4TOE7gOIHjBI4TOE7gOIHjXt+f1/rPGAf7/Xfuc8+F37sLu+A4geMEjhM4TuA4geMEjhM4TuA4geMEjhM4TuA4geMEjhM4TuA4geMEjhM4TuA4geMEjhM4TuA4geMEjhM4TuA4geMEjhM4TuA4geMEjhM4TuA4geMEjhM4TuA4geMEjhM4TuA4geMEjhM4TuA4geMEjhM4TuA4geMEjhM4TuA4geMEjhM4TuA4geMEjhM4TuA4geMEjhM4TuA4geMEjhM4TuA4geMEjhM4TuA4geMEjhM4TuA4geMEjhM4TuA4geMEjhM4TuA4geMEjhM4TuA4geMEjhM4TuA4geMEjhM4bs3M1TNwIhccJ3CcwHECxwkcJ3CcwHECx21LVArD06OmNgAAAABJRU5ErkJggg==','base64');
const sha=createHash('sha256').update(fixture).digest('hex');
const owner='11111111-1111-4111-8111-111111111111', other='22222222-2222-4222-8222-222222222222', batchId='33333333-3333-4333-8333-333333333333', id='44444444-4444-4444-8444-444444444444';
const file={id,atendimento_id:batchId,created_by:owner,kind:'imagem',file_name:'fixture.png',mime_type:'image/png',size_bytes:fixture.length,content_sha256:sha,storage_path:`whatsapp-lab/${owner}/${batchId}/imagem/${sha}-fixture.png`};
function store(overrides={},bytes=fixture,source='whatsapp_cliente'){return {attachment:async()=>({...file,...overrides}),batch:async()=>({id:batchId,created_by:owner,source}),download:async()=>bytes};}
function read(s=store(),actor={id:owner,role:'equipe'}){return readOriginalImage({actor,attachmentId:id,store:s});}
test('imagem MCP preserva bytes e SHA-256',async()=>{const r=await read();assert.deepEqual(Buffer.from(r.content[0].data,'base64'),fixture);assert.equal(JSON.parse(r.content[1].text).sha256,sha);});
test('nega conta sem papel interno',async()=>{await assert.rejects(read(store(),{id:owner,role:'cliente'}),/Acesso negado/);});
test('nega equipe de outro atendimento',async()=>{await assert.rejects(read(store(),{id:other,role:'equipe'}),/Acesso negado/);});
test('rejeita objeto fora do caminho vinculado',async()=>{await assert.rejects(read(store({storage_path:'outro/fixture.png'})),/Caminho inválido/);});
test('rejeita bytes adulterados',async()=>{await assert.rejects(read(store({},Buffer.alloc(fixture.length))),/Integridade/);});
test('não permite histórico de laboratório',async()=>{await assert.rejects(read(store({},fixture,'manual')),/Histórico indisponível/);});
test('gravação e leitura de fixture em memória sem sobrescrita',async()=>{let saved;const r=await verifyFixtureRoundTrip({fixture,write:async(bytes,opts)=>{assert.equal(opts.upsert,false);saved=Buffer.from(bytes);},read:async()=>saved});assert.equal(r.sha256,sha);});
