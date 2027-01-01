const digits = value => typeof value === 'string' && /^\d{6,22}$/.test(value)
const list = value => Array.isArray(value) ? value : []
export function extract(payload, phone, sender) {
  const rows = new Map()
  if (payload?.object !== 'whatsapp_business_account' || !digits(phone) || !digits(sender)) return []
  for (const entry of list(payload.entry)) for (const change of list(entry?.changes)) {
    const v = change?.value
    if (change?.field !== 'messages' || v?.messaging_product !== 'whatsapp' || v.metadata?.phone_number_id !== phone) continue
    for (const m of list(v.messages)) {
      if (m?.from !== sender || m.type !== 'text' || typeof m.text?.body !== 'string' || !m.text.body.trim() || m.text.body.length > 8192 || m.text.body.includes('\0')) continue
      if (typeof m.id !== 'string' || !/^wamid\.[A-Za-z0-9_+/=-]{1,500}$/.test(m.id) || !/^\d{10}$/.test(String(m.timestamp))) continue
      rows.set(m.id,{message_id:m.id,phone_id:phone,sender,body:m.text.body,sent_at:new Date(Number(m.timestamp)*1000).toISOString()})
    }
  }
  return [...rows.values()]
}
export async function receive(req, cfg, save) {
  const reply = (status, data='') => new Response(data,{status,headers:{'Cache-Control':'no-store','Content-Type':'text/plain'}})
  if (!['POST','GET'].includes(req.method)) return reply(405)
  if (!digits(cfg.phone) || !digits(cfg.sender) || !cfg.secret || cfg.secret.length<24 || !cfg.token || cfg.token.length<24 || cfg.token===cfg.secret) return reply(503,'Configuração pendente')
  if (req.method==='GET') {
    const q=new URL(req.url).searchParams
    const challenge=q.get('hub.challenge')
    if(q.get('hub.mode')!=='subscribe'||q.get('hub.verify_token')!==cfg.token||!challenge||!/^\d{1,80}$/.test(challenge))return reply(403)
    return reply(200,challenge)
  }
  const sig=req.headers.get('x-hub-signature-256')||''
  if(!/^sha256=[0-9a-f]{64}$/.test(sig))return reply(403)
  const reader=req.body?.getReader()
  if(!reader)return reply(400)
  const chunks=[]
  let size=0
  while(true){
    const {done,value}=await reader.read()
    if(done)break
    if((size+=value.length)>1048576){await reader.cancel();return reply(413)}
    chunks.push(value)
  }
  const bytes=await new Blob(chunks).arrayBuffer()
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(cfg.secret),{name:'HMAC',hash:'SHA-256'},false,['verify'])
  const mac=Uint8Array.from(sig.slice(7).match(/../g),x=>parseInt(x,16))
  if(!await crypto.subtle.verify('HMAC',key,mac,bytes))return reply(403)
  let payload
  try {payload=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))} catch{return reply(400)}
  const rows=extract(payload,cfg.phone,cfg.sender)
  if(rows.length)try{await save(rows)}catch{return reply(503)}
  return reply(200,'OK')
}
