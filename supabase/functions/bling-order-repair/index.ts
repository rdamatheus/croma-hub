import "jsr:@supabase/functions-js/edge-runtime.d.ts";
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: {
        "Access-Control-Allow-Origin": "https://croma.app.br",
        "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
        "Access-Control-Allow-Methods": "POST, OPTIONS"
      }
    });
  }
  return new Response(JSON.stringify({
    ok: false,
    error: "Função de manutenção desativada após a correção do pedido 58806."
  }), {
    status: 410,
    headers: { "Content-Type": "application/json" }
  });
});