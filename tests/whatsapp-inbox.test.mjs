import test from 'node:test'
import assert from 'node:assert/strict'
import {createHmac} from 'node:crypto'
import {receive,extract} from '../supabase/functions/whatsapp-receber/core.mjs'
import {createReview} from '../js/whatsapp-review.js'
const cfg={phone:'111111111111',sender:'5500000000000',secret:'s'.repeat(32),token:'t'.repeat(32)}
const msg={type:'text',id:'wamid.abc==',text:{body:'Quanto fica a impressão de 500 cartões de visita?'},timestamp:'1798800000',from:cfg.sender}
const payload={object:'whatsapp_business_account',entry:[{changes:[{field:'messages',value:{messaging_product:'whatsapp',metadata:{phone_number_id:cfg.phone},messages:[msg,msg]}}]}]}
const body=JSON.stringify(payload)
const url='https://example.org/?hub.mode=subscribe&hub.challenge=123&hub.verify_token='+cfg.token
const post=(raw=body,signed=raw)=>new Request(url,{method:'POST',body:raw,headers:{'X-Hub-Signature-256':'sha256='+createHmac('sha256',cfg.secret).update(signed).digest('hex')}})
test('desativado sem credenciais',async()=>assert.equal((await receive(post(),{})).status,503))
test('desafio correto',async()=>assert.equal(await (await receive(new Request(url),cfg)).text(),'123'))
test('token inválido',async()=>assert.equal((await receive(new Request(url+'X'),cfg)).status,403))
test('assinatura inválida',async()=>assert.equal((await receive(post(body+' ',body),cfg)).status,403))
test('sem assinatura',async()=>assert.equal((await receive(new Request(url,{method:'POST',body}),cfg)).status,403))
test('rejeita conteúdo inválido ou grande',async()=>{
 assert.equal((await receive(post('{'),cfg)).status,400)
 assert.equal((await receive(post('a'.repeat(1048577)),cfg)).status,413)
})
test('outros números, remetentes e status ignorados',()=>{
 assert.deepEqual(extract(payload,'222222222',cfg.sender),[])
 assert.deepEqual(extract(payload,cfg.phone,'222222222'),[])
 assert.deepEqual(extract({...payload,entry:[{changes:[{field:'statuses'}]}]},cfg.phone,cfg.sender),[])
})
test('falha de persistência solicita reenvio',async()=>assert.equal((await receive(post(),cfg,async()=>{throw Error()})).status,503))
test('mensagem assinada, deduplicada, triagem gratuita',async()=>{
 let saved=[]
 const res=await receive(post(),cfg,async rows=>saved.push(...rows))
 assert.equal(res.status,200)
 assert.equal(saved.length,1)
 assert.equal(saved[0].body,msg.text.body)
 assert.ok(createReview()('test',[{...saved[0],id:msg.id,direction:'recebida'}],[]).groups.size)
})
