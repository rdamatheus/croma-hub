// Experimental; do not deploy without verified OAuth/RLS and binary transport.
import { createHash } from 'node:crypto';
const MAX=2*1024*1024;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hash=b=>createHash('sha256').update(b).digest('hex');
const mimeByExt={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg'};
function assert(ok,msg){if(!ok)throw new Error(msg)}
// Identity and role must be verified server-side. Adapter must use the user's JWT, never service_role.
export async function readOriginalImage({actor,attachmentId,store}){
 assert(actor?.id&&UUID.test(actor.id)&&['owner','manager','equipe'].includes(actor.role),'Acesso negado');
 assert(UUID.test(attachmentId),'ID inválido');
 const f=await store.attachment(attachmentId);
 assert(f&&f.id===attachmentId,'Arquivo indisponível');
 const batch=await store.batch(f.atendimento_id);
 assert(batch&&batch.id===f.atendimento_id&&['whatsapp_cliente','whatsapp_pendente'].includes(batch.source),'Histórico indisponível');
 assert(['owner','manager'].includes(actor.role)||(f.created_by===actor.id&&batch.created_by===actor.id),'Acesso negado');
 assert(UUID.test(f.created_by)&&UUID.test(batch.id),'Vínculo inválido');
 assert(/^[a-f0-9]{64}$/.test(f.content_sha256),'Hash inválido');
 const prefix=`whatsapp-lab/${f.created_by}/${batch.id}/imagem/${f.content_sha256}-`;
 assert(f.kind==='imagem'&&f.storage_path?.startsWith(prefix)&&/^[a-zA-Z0-9._-]+$/.test(f.storage_path.slice(prefix.length)),'Caminho inválido');
 const mime=mimeByExt[f.file_name.split('.').pop().toLowerCase()];
 assert(mime&&f.mime_type===mime,'Formato não permitido no piloto');
 const length=Number(f.size_bytes);
 assert(Number.isSafeInteger(length)&&length>0&&length<=MAX,'Limite do piloto');
 const bytes=Buffer.from(await store.download('croma-arquivos',f.storage_path));
 assert(bytes.length===length&&hash(bytes)===f.content_sha256,'Integridade não confirmada');
 return {content:[{type:'image',mimeType:mime,data:bytes.toString('base64')},{type:'text',text:JSON.stringify({attachmentId,fileName:f.file_name,sizeBytes:length,sha256:f.content_sha256})}]};
}
export function scopedStorageAdapter(scoped){
 return {
 async attachment(id){const {data,error}=await scoped.from('lab_whatsapp_anexos').select('id,atendimento_id,created_by,kind,file_name,mime_type,size_bytes,storage_path,content_sha256').eq('id',id).maybeSingle();if(error)throw Error('Consulta indisponível');return data;},
 async batch(id){const {data,error}=await scoped.from('lab_whatsapp_atendimentos').select('id,created_by,source').eq('id',id).maybeSingle();if(error)throw Error('Histórico indisponível');return data;},
 async download(bucket,path){const {data,error}=await scoped.storage.from(bucket).download(path);if(error||!data)throw Error('Download indisponível');return new Uint8Array(await data.arrayBuffer());}
 };
}
// Isolated test only. Do not use with production storage.
export async function verifyFixtureRoundTrip({fixture,write,read}){
 const original=Buffer.from(fixture);const expected=hash(original);
 assert(original.length>0&&original.length<=MAX,'Fixture inválida');
 await write(original,{upsert:false});
 const returned=Buffer.from(await read());
 assert(returned.length===original.length&&hash(returned)===expected,'Falha de round-trip');
 return {sizeBytes:original.length,sha256:expected};
}
