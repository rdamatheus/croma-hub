import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";
import { receive } from "./core.mjs";
const env = (k:string) => Deno.env.get(k)?.trim() || "";
const db=createClient(env("SUPABASE_URL"),env("SUPABASE_SERVICE_ROLE_KEY"),{auth:{persistSession:false}});
Deno.serve(async req=>{
  try {
    return await receive(req,{
      secret:env("WA_APP_SECRET"),token:env("WA_VERIFY_TOKEN"),
      phone:env("WA_PHONE_ID"),sender:env("WA_TEST_FROM")
    },async (rows:Record<string,string>[])=>{
      const {error}=await db.from("whatsapp_inbox_test").upsert(rows,{onConflict:"message_id",ignoreDuplicates:true});
      if(error)throw error;
    });
  }catch{return new Response("Indisponível",{status:503})}
});
