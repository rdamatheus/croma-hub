import { createClient } from 'npm:@supabase/supabase-js@2.57.4'

const allowed=new Set(['https://croma.app.br','https://www.croma.app.br','https://www.cromapel.com.br','https://cromapel.com.br'])
function cors(req:Request){const o=req.headers.get('Origin')||'';return{'Access-Control-Allow-Origin':allowed.has(o)?o:'https://www.cromapel.com.br','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS',Vary:'Origin'}}
function json(req:Request,data:any,status=200){return new Response(JSON.stringify(data),{status,headers:{...cors(req),'Content-Type':'application/json'}})}
const digits=(v:unknown)=>String(v??'').replace(/\D/g,'')
const txt=(v:unknown)=>String(v??'').trim()||null
const emailOk=(v:string)=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)

function validateContact(input:{nome:string,tipo:string,doc:string,telefone:string,celular:string,email:string|null}){
  const errors:{field:string,message:string}[]=[]
  if(input.nome.length<2) errors.push({field:'nome',message:'Informe um nome com pelo menos 2 caracteres.'})
  if(!['F','J','E'].includes(input.tipo)) errors.push({field:'tipo_pessoa',message:'Tipo de pessoa inválido.'})
  if(input.doc){
    if(input.tipo==='F'&&input.doc.length!==11) errors.push({field:'cpf',message:'Para pessoa física, informe um CPF com 11 dígitos.'})
    else if(input.tipo==='J'&&input.doc.length!==14) errors.push({field:'cpf',message:'Para pessoa jurídica, informe um CNPJ com 14 dígitos.'})
    else if(input.tipo==='E'&&![11,14].includes(input.doc.length)) errors.push({field:'cpf',message:'Documento deve ter 11 ou 14 dígitos quando informado.'})
  }
  if(input.telefone&&![10,11].includes(input.telefone.length)) errors.push({field:'telefone',message:'Telefone brasileiro deve ter 10 ou 11 dígitos, incluindo DDD.'})
  if(input.celular&&![10,11].includes(input.celular.length)) errors.push({field:'celular',message:'Celular brasileiro deve ter 10 ou 11 dígitos, incluindo DDD.'})
  if(input.email&&!emailOk(input.email)) errors.push({field:'email',message:'Informe um e-mail válido.'})
  return errors
}

Deno.serve(async(req)=>{
  if(req.method==='OPTIONS') return new Response('ok',{headers:cors(req)})
  if(req.method!=='POST') return json(req,{error:'Método não permitido.'},405)
  try{
    const url=Deno.env.get('SUPABASE_URL')!, key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const admin=createClient(url,key,{auth:{persistSession:false}})
    const auth=req.headers.get('Authorization')||'', token=auth.replace(/^Bearer\s+/i,'').trim()
    const {data:u,error:ue}=await admin.auth.getUser(token)
    if(ue||!u.user) return json(req,{error:'Não autorizado.'},401)
    const {data:staff}=await admin.from('profiles').select('role,ativo').eq('id',u.user.id).maybeSingle()
    if(!staff?.ativo||!['owner','manager'].includes(staff.role)) return json(req,{error:'Acesso restrito à gestão.'},403)

    const b=await req.json()
    const action=String(b.action||'save')
    if(!['save','deactivate','reactivate'].includes(action)) return json(req,{error:'Ação inválida.'},400)
    const id=String(b.id||'').trim()
    const isCreate=!id

    let current:any=null
    if(!isCreate){
      const q=await admin.from('customer_profiles').select('*').eq('id',id).single()
      if(q.error||!q.data) return json(req,{error:'Contato não encontrado.'},404)
      current=q.data
    }

    const nome=String(b.nome??current?.nome??'').trim()
    const tipo=txt(b.tipo_pessoa??current?.tipo_pessoa)||'F'
    const doc=digits(b.cpf??b.numero_documento??current?.cpf)
    const telefone=digits(b.telefone??current?.telefone)
    const celular=digits(b.celular??current?.celular)
    const email=txt(b.email??current?.email)?.toLowerCase()||null

    if(action==='save'){
      const validationErrors=validateContact({nome,tipo,doc,telefone,celular,email})
      if(validationErrors.length) return json(req,{error:'Revise os dados do contato antes de salvar.',validation_errors:validationErrors},422)
    }

    const ativo=action==='deactivate'?false:action==='reactivate'?true:(b.ativo!==false)
    const situacao=ativo?'A':'I'
    const payload:any={
      nome,
      nome_fantasia:txt(b.nome_fantasia??current?.nome_fantasia),
      tipo_pessoa:tipo,
      tipos_contato:Array.isArray(b.tipos_contato)?b.tipos_contato:(current?.tipos_contato||[]),
      cpf:doc||null,
      telefone:telefone||null,
      celular:celular||null,
      email,
      email_nota_fiscal:txt(b.email_nota_fiscal??current?.email_nota_fiscal)?.toLowerCase()||null,
      data_nascimento:txt(b.data_nascimento??current?.data_nascimento),
      rg:txt(b.rg??current?.rg),
      inscricao_estadual:txt(b.inscricao_estadual??current?.inscricao_estadual),
      indicador_ie:txt(b.indicador_ie??current?.indicador_ie),
      orgao_emissor:txt(b.orgao_emissor??current?.orgao_emissor),
      sexo:txt(b.sexo??current?.sexo),
      situacao,
      observacoes:txt(b.observacoes??current?.observacoes),
      ativo,
      bling_sync_status:'pendente',
      bling_sync_error:null,
      sync_source:'croma',
      updated_at:new Date().toISOString()
    }

    let saved:any
    if(isCreate){
      const q=await admin.from('customer_profiles').insert(payload).select('*').single()
      if(q.error) throw q.error
      saved=q.data
    }else{
      const q=await admin.from('customer_profiles').update(payload).eq('id',id).select('*').single()
      if(q.error) throw q.error
      saved=q.data
    }

    if(current?.auth_user_id){
      const authPayload:any={user_metadata:{nome}}
      if(email&&email!==current.email){authPayload.email=email;authPayload.email_confirm=true}
      const {error}=await admin.auth.admin.updateUserById(current.auth_user_id,authPayload)
      if(error) console.error('auth_profile_update',error)
    }

    if(b.endereco){
      const e=b.endereco
      const row={customer_id:saved.id,apelido:'Principal',tipo_endereco:'geral',cep:digits(e.cep)||null,logradouro:txt(e.logradouro),numero:txt(e.numero),complemento:txt(e.complemento),bairro:txt(e.bairro),cidade:txt(e.cidade),estado:txt(e.estado)?.toUpperCase()||null,pais:txt(e.pais)||'Brasil',principal:true}
      const {data:existing}=await admin.from('customer_addresses').select('id').eq('customer_id',saved.id).eq('tipo_endereco','geral').maybeSingle()
      const q=existing?admin.from('customer_addresses').update(row).eq('id',existing.id):admin.from('customer_addresses').insert(row)
      const {error}=await q
      if(error) throw error
    }

    let sync:any=null
    let syncOk=false
    try{
      const r=await fetch(`${url}/functions/v1/bling-contact-sync`,{method:'POST',headers:{'Content-Type':'application/json','Authorization':auth},body:JSON.stringify({action:'push_contact',id:saved.id})})
      sync=await r.json().catch(()=>({}))
      syncOk=r.ok && sync?.ok!==false
      if(!syncOk) console.error('contact_update_sync',sync)
    }catch(syncError){console.error('contact_update_sync',syncError);sync={error:syncError instanceof Error?syncError.message:String(syncError)}}

    const {data:fresh}=await admin.from('customer_profiles').select('id,bling_contact_id,bling_sync_status,bling_sync_error,ativo,situacao').eq('id',saved.id).single()
    return json(req,{ok:true,created:isCreate,local_saved:true,sync_ok:syncOk,sync,contact:fresh||saved})
  }catch(e){
    return json(req,{error:e instanceof Error?e.message:'Erro ao salvar contato.'},400)
  }
})
