import {supabase,SUPABASE_URL} from './croma-supabase.js'
import {createReview} from './whatsapp-review.js?v=20270101-1'

export function mountInbox(){
 const $=id=>document.getElementById(id)
 const panel=$('conexao-whatsapp'),status=$('wa-inbox-state'),list=$('wa-inbox-list'),refresh=$('wa-inbox-refresh')
 panel.hidden=false
 $('wa-endpoint').value=SUPABASE_URL+'/functions/v1/whatsapp-receber'
 const format=date=>new Date(date).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})
 function render(row){
  const item=document.createElement('li'),meta=document.createElement('strong'),body=document.createElement('p'),signals=document.createElement('small')
  meta.textContent='Final '+row.sender.slice(-4)+' · Recebida em '+format(row.received_at)
  body.textContent=row.body
  const result=createReview()(row.message_id,[{id:row.message_id,body:row.body,direction:'recebida',message_date:format(row.sent_at)}],[])
  signals.textContent='Triagem local · '+([...result.groups.keys()].join(' · ')||'Sem sinal identificado')
  item.append(meta,body,signals)
  return item
 }
 let busy=false
 async function check(){
  if(busy||document.hidden||!panel.open)return
  busy=refresh.disabled=true
  try{
   const {data,error}=await supabase.from('whatsapp_inbox_test').select('message_id,sender,body,sent_at,received_at').order('received_at',{ascending:false}).limit(20)
   if(error)throw error
   list.replaceChildren(...data.map(render))
   status.textContent=data.length?'Última entrada em '+format(data[0].received_at)+' · Até 20 mensagens.':'Nenhuma mensagem recebida. Conexão ainda não comprovada.'
  }catch{
   list.replaceChildren()
   status.textContent='Não foi possível consultar a caixa. Confira o acesso de proprietário e tente novamente.'
  }finally{busy=refresh.disabled=false}
 }
 let timer
 panel.ontoggle=()=>{
  clearInterval(timer)
  if(panel.open){check();timer=setInterval(check,15000)}
 }
 refresh.onclick=check
 document.addEventListener('visibilitychange',check)
 const open=()=>{if(location.hash==='#conexao-whatsapp'){panel.open=true;panel.scrollIntoView()}}
 window.addEventListener('hashchange',open)
 open()
}
