import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {createClient} from "https://esm.sh/@supabase/supabase-js@2.57.4";
const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false}});
const allowed=new Map([["image/jpeg","jpg"],["image/png","png"],["image/webp","webp"],["image/avif","avif"]]);
const maxBytes=8*1024*1024;
const cors={"Access-Control-Allow-Origin":"https://croma.app.br","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-croma-cron","Access-Control-Allow-Methods":"POST, OPTIONS"};
const reply=(obj:unknown,status=200)=>new Response(JSON.stringify(obj),{status,headers:{"Content-Type":"application/json",...cors}});
const err=(e:unknown)=>e instanceof Error?e.message:String(e);
async function authorized(req:Request){
 const cron=req.headers.get("x-croma-cron")||"";
 if(cron){const {data,error}=await db.rpc("erp_read_secret",{p_name:"erp_bling_cron_secret"});if(error)throw error;if(data&&cron===String(data))return true}
 const token=(req.headers.get("authorization")||"").replace(/^Bearer\s+/i,"");
 if(!token)return false;
 const {data,error}=await db.auth.getUser(token);if(error||!data.user)return false;
 const {data:profile}=await db.from("profiles").select("role,ativo").eq("id",data.user.id).maybeSingle();
 return !!profile?.ativo&&["owner","manager"].includes(profile.role);
}
function imageMagic(b:Uint8Array,mime:string){
 if(mime==="image/jpeg")return b[0]===255&&b[1]===216&&b[2]===255;
 if(mime==="image/png")return b[0]===137&&String.fromCharCode(...b.slice(1,4))==="PNG";
 if(mime==="image/webp")return String.fromCharCode(...b.slice(0,4))==="RIFF"&&String.fromCharCode(...b.slice(8,12))==="WEBP";
 if(mime==="image/avif")return String.fromCharCode(...b.slice(4,8))==="ftyp"&&String.fromCharCode(...b.slice(8,24)).includes("avif");
 return false;
}
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{headers:cors});
 if(req.method!=="POST")return reply({ok:false,error:"Método não permitido."},405);
 try{
  if(!await authorized(req))return reply({ok:false,error:"Não autorizado."},401);
  const input=await req.json();
  const productId=String(input.product_id||"");
  const mime=String(input.mime_type||"");
  const base64=String(input.base64||"").replace(/^data:[^,]+,/,"");
  if(!/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(productId))return reply({ok:false,error:"ID do produto inválido."},400);
  if(!allowed.has(mime)||base64.length>Math.ceil(maxBytes*4/3)+10||!base64||!/^[a-zA-Z0-9+/]*={0,2}$/.test(base64))return reply({ok:false,error:"Formato ou tamanho não permitido."},400);
  let bytes:Uint8Array;
  try{bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0))}catch{return reply({ok:false,error:"Imagem inválida."},400)}
  if(bytes.length<128||bytes.length>maxBytes||!imageMagic(bytes,mime))return reply({ok:false,error:"Conteúdo da imagem não corresponde ao formato informado."},400);
  const {data:product,error:pe}=await db.from("products").select("id,nome").eq("id",productId).maybeSingle();
  if(pe)throw pe;if(!product)return reply({ok:false,error:"Produto não encontrado."},404);
  const digest=await crypto.subtle.digest("SHA-256",bytes);
  const hash=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,"0")).join("");
  const path=`produtos/${productId}/imports/${hash}.${allowed.get(mime)}`;
  const {data:existing,error:ee}=await db.from("product_media").select("id,url").eq("product_id",productId).eq("storage_path",path).maybeSingle();
  if(ee)throw ee;
  if(existing)return reply({ok:true,duplicate:true,media_id:existing.id,url:existing.url,path});
  const {error:up}=await db.storage.from("product-media").upload(path,bytes,{contentType:mime,cacheControl:"31536000",upsert:false});
  let uploaded=!up;
  if(up&&!/already exists|Duplicate/i.test(up.message||""))throw up;
  const url=db.storage.from("product-media").getPublicUrl(path).data.publicUrl;
  const {data:all,error:ae}=await db.from("product_media").select("id,ordem,is_primary").eq("product_id",productId).eq("kind","image").order("ordem",{ascending:false}).limit(1);
  if(ae)throw ae;
  const count=all?.length||0;
  const alt=String(input.alt_text||product.nome||"Imagem do produto").slice(0,200);
  const source=String(input.source||"assistant_import").slice(0,80);
  const sourceFileId=String(input.source_file_id||"").slice(0,180);
  const {data:created,error:ie}=await db.from("product_media").insert({
   product_id:productId,kind:"image",url,alt_text:alt,ativo:true,is_primary:count===0,
   ordem:count?Number(all[0].ordem||0)+1:1,bucket:"product-media",storage_path:path,
   purpose:count?"gallery":"main",mime_type:mime,source,metadata:{sha256:hash,source_file_id:sourceFileId,imported_by:"croma_media_import"}
  }).select("id").single();
  if(ie){if(uploaded)await db.storage.from("product-media").remove([path]);throw ie}
  return reply({ok:true,duplicate:false,media_id:created.id,url,path,bytes:bytes.length});
 }catch(e){console.error("croma_media_import",err(e));return reply({ok:false,error:err(e)},500)}
});