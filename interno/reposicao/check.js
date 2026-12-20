import {requireStaff} from '/js/interno-auth.js?v=20261124-2';
import {supabase} from '/js/croma-supabase.js';
const $=id=>document.getElementById(id), table=()=>supabase.from('restock_checks');
const norm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const states=['Pendente','Suficiente','Repor','Em falta','Novo'];
let rows=[], names=new Map(), current, saving=false, loading=false;
function draw(){
 const done=rows.filter(r=>r.status!==states[0]).length;
 $('bar').max=rows.length;$('bar').value=done;
 $('count').textContent=done+' de '+rows.length+' conferidos · '+(rows.length-done)+' pendentes';
 $('summary').textContent=states.slice(1).map(s=>s+' '+rows.filter(r=>r.status===s).length).join(' · ');
 const list=rows.filter(r=>(!$('filter').value||r.category===$('filter').value)&&(!$('state').value||r.status===$('state').value)&&norm(r.item).includes(norm($('search').value)));
 $('found').textContent=list.length+' itens · Toque para conferir';
 $('items').replaceChildren(...list.map(r=>{
  const b=document.createElement('button'), line=document.createElement('span');
  b.className='row';b.dataset.s=r.status;b.textContent=r.item;
  line.textContent=r.status+(r.qty===null?'':' · '+r.qty+' '+r.unit);
  b.append(line);
  if(r.changed_at){
   const meta=document.createElement('small');
   meta.textContent=(names.get(r.responsible)||'Equipe')+' · '+new Date(r.changed_at).toLocaleString('pt-BR')+(r.note?' · '+r.note:'');
   b.append(meta);
  }
  b.onclick=()=>edit(r);return b;
 }));
}
async function refresh(){
 if(loading||saving||$('edit').open)return false;
 loading=true;$('msg').textContent='Atualizando…';
 try{
  const {data,error}=await table().select('*').order('position').order('item');
  if(error||!data?.length)throw Error();
  rows=data;
  const cats=[...new Set(rows.map(r=>r.category))];
  for(const id of ['cat','filter'])if($(id).options.length<2)cats.forEach(c=>$(id).add(new Option(c,c)));
  draw();$('app').hidden=false;$('msg').textContent='Atualizado às '+new Date().toLocaleTimeString('pt-BR');return true;
 }catch{$('msg').textContent='Falha ao atualizar. Confira a conexão e recarregue a página.';return false}
 finally{loading=false}
}
function adjust(){
 const s=$('status').value,zero=['Em falta','Novo'].includes(s);
 $('qty').readOnly=zero;$('qty').required=s!=='Pendente';$('qty').min=['Repor','Suficiente'].includes(s)?1:0;
 if(zero)$('qty').value=0;
}
function edit(r){
 if(loading||saving)return;
 current=r;$('error').textContent='';$('title').textContent=r?.item||'Adicionar produto';
 $('extra').hidden=!!r;$('name').disabled=!!r;$('name').required=!r;$('name').value='';
 $('cat').value=r?.category||$('filter').value||$('cat').options[0].value;
 $('status').value=r?.status||'Em falta';$('qty').value=r?.qty??'';$('unit').value=r?.unit||'un';$('note').value=r?.note||'';
 adjust();$('edit').showModal();
}
$('status').onchange=adjust;
$('cancel').onclick=()=>$('edit').close();
$('edit').oncancel=e=>{if(saving)e.preventDefault()};
window.onbeforeunload=e=>{if($('edit').open){e.preventDefault();e.returnValue=''}};
$('form').onsubmit=async e=>{
 e.preventDefault();if(saving)return;
 const patch={qty:$('qty').value===''?null:Number($('qty').value),unit:$('unit').value,status:$('status').value,note:$('note').value.trim()};
 const item=$('name').value.trim();
 if(!current&&(item.length<2||rows.some(r=>norm(r.item)===norm(item)))){$('error').textContent='Informe um produto diferente ou procure o item existente.';return}
 saving=true;$('error').textContent='Salvando…';
 const fields=[...$('form').elements].filter(el=>!el.disabled);fields.forEach(el=>el.disabled=true);
 try{
  const q=current?table().update(patch).eq('id',current.id).eq('revision',current.revision):table().insert({...patch,item,category:$('cat').value});
  const {data,error}=await q.select().maybeSingle();
  if(error)throw error;
  if(!data){$('error').textContent='Outro registro alterou este item. Cancele, atualize a lista e confira novamente.';return}
  if(current)rows[rows.indexOf(current)]=data;else rows.push(data);
  $('edit').close();draw();$('msg').textContent='Salvo · '+data.item;
 }catch(err){$('error').textContent=err.code==='23505'?'Item já incluído. Atualize a lista.':'Gravação não confirmada. Confira a conexão e tente novamente.'}
 finally{saving=false;fields.forEach(el=>el.disabled=false)}
};
function prepare(){
 const list=rows.filter(r=>['Repor','Em falta'].includes(r.status)||($('new').checked&&r.status==='Novo'));
 $('warning').textContent=list.length+' para cotar · '+rows.filter(r=>r.status==='Pendente').length+' pendentes fora da cotação. Revise os nomes antes de enviar.';
 $('text').value=list.length?'Olá! Gostaria de cotar para a Croma os seguintes produtos no atacado:\n\n'+list.map(r=>'• '+r.item).join('\n')+'\n\nPor favor, informe marca, preço, unidades por embalagem, pedido mínimo, pagamento e entrega para Juiz de Fora. Obrigado!':'';
 $('copy').disabled=!list.length;$('problem').textContent='';
}
$('new').onchange=prepare;$('close').onclick=()=>$('out').close();
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('text').value);$('problem').textContent='Texto copiado.'}catch{$('text').select();$('problem').textContent='Use Copiar no texto selecionado.'}};
$('add').onclick=()=>edit(null);$('reload').onclick=refresh;
for(const id of ['search','filter','state'])$(id).oninput=draw;
for(const id of ['status','state'])states.forEach(s=>$(id).add(new Option(s,s)));
try{
 const session=await requireStaff();
 if(session){
  const {data}=await supabase.from('profiles').select('id,nome');
  names=new Map((data||[]).map(p=>[p.id,p.nome]));
  if(['owner','manager'].includes(session.profile.role)){
   $('quote').hidden=false;
   $('quote').onclick=async()=>{if(await refresh()){$('new').checked=false;prepare();$('out').showModal()}};
  }
  await refresh();
 }
}catch{$('msg').textContent='Não foi possível verificar o acesso. Entre novamente pelo painel.'}
