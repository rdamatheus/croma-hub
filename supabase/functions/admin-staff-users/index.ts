import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://croma.app.br",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders });

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "METHOD_NOT_ALLOWED" }, 405);

  const authHeader = request.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return json({ error: "UNAUTHORIZED" }, 401);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const publishableKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!url || !serviceKey || !publishableKey) return json({ error: "SERVER_NOT_CONFIGURED" }, 500);

  const callerClient = createClient(url, publishableKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: callerData, error: callerError } = await callerClient.auth.getUser();
  if (callerError || !callerData.user) return json({ error: "UNAUTHORIZED" }, 401);

  const { data: ownerProfile } = await service
    .from("profiles")
    .select("id,role,ativo")
    .eq("id", callerData.user.id)
    .maybeSingle();
  if (!ownerProfile?.ativo || ownerProfile.role !== "owner") {
    return json({ error: "OWNER_REQUIRED" }, 403);
  }

  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return json({ error: "INVALID_JSON" }, 400); }
  const action = String(body.action || "");

  if (action === "list") {
    const { data: authData, error: authError } = await service.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (authError) return json({ error: authError.message }, 400);
    const { data: profiles, error: profileError } = await service
      .from("profiles")
      .select("id,nome,cargo,role,ativo,created_at,profile_departments(department_id,departments(code,label))")
      .order("nome");
    if (profileError) return json({ error: profileError.message }, 400);
    const emailById = new Map(authData.users.map((user) => [user.id, user.email || ""]));
    return json({ users: (profiles || []).map((profile) => ({ ...profile, email: emailById.get(profile.id) || "" })) });
  }

  const validRoles = new Set(["owner", "manager", "equipe"]);
  const role = String(body.role || "");
  if (!validRoles.has(role)) return json({ error: "INVALID_ROLE" }, 400);

  const departmentIds = Array.isArray(body.department_ids)
    ? [...new Set(body.department_ids.map(String).filter(Boolean))]
    : [];

  if (departmentIds.length) {
    const { data: validDepartments } = await service
      .from("departments").select("id").in("id", departmentIds).eq("active", true);
    if ((validDepartments || []).length !== departmentIds.length) {
      return json({ error: "INVALID_DEPARTMENT" }, 400);
    }
  }

  if (action === "create") {
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const nome = String(body.nome || "").trim();
    const cargo = String(body.cargo || "").trim() || null;
    if (!email || !email.includes("@") || nome.length < 2 || password.length < 12) {
      return json({ error: "Informe nome, e-mail válido e senha temporária com pelo menos 12 caracteres." }, 400);
    }

    const { data: created, error: createError } = await service.auth.admin.createUser({
      email, password, email_confirm: true,
      app_metadata: { internal_user: true, role },
      user_metadata: { nome },
    });
    if (createError || !created.user) return json({ error: createError?.message || "CREATE_FAILED" }, 400);

    const { error: profileInsertError } = await service.from("profiles").insert({
      id: created.user.id, nome, cargo, role, ativo: true,
    });
    if (profileInsertError) {
      await service.auth.admin.deleteUser(created.user.id);
      return json({ error: profileInsertError.message }, 400);
    }

    if (departmentIds.length) {
      const rows = departmentIds.map((department_id, index) => ({
        profile_id: created.user.id, department_id, is_primary: index === 0,
      }));
      const { error } = await service.from("profile_departments").insert(rows);
      if (error) return json({ error: error.message }, 400);
    }
    return json({ success: true, id: created.user.id });
  }

  if (action === "update") {
    const id = String(body.id || "");
    const nome = String(body.nome || "").trim();
    const cargo = String(body.cargo || "").trim() || null;
    const ativo = body.ativo !== false;
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    if (!id || nome.length < 2 || !email.includes("@")) return json({ error: "INVALID_FIELDS" }, 400);

    const { data: current } = await service.from("profiles").select("role,ativo").eq("id", id).maybeSingle();
    if (!current) return json({ error: "USER_NOT_FOUND" }, 404);
    if (current.role === "owner" && current.ativo && (role !== "owner" || !ativo)) {
      const { count } = await service.from("profiles")
        .select("id", { head: true, count: "exact" }).eq("role", "owner").eq("ativo", true);
      if ((count || 0) <= 1) return json({ error: "LAST_OWNER_PROTECTED" }, 409);
    }

    const authChanges: Record<string, unknown> = {
      email, app_metadata: { internal_user: true, role }, user_metadata: { nome },
    };
    if (password) {
      if (password.length < 12) return json({ error: "A nova senha deve ter pelo menos 12 caracteres." }, 400);
      authChanges.password = password;
    }
    const { error: authUpdateError } = await service.auth.admin.updateUserById(id, authChanges);
    if (authUpdateError) return json({ error: authUpdateError.message }, 400);

    const { error: profileUpdateError } = await service.from("profiles")
      .update({ nome, cargo, role, ativo }).eq("id", id);
    if (profileUpdateError) return json({ error: profileUpdateError.message }, 400);

    await service.from("profile_departments").delete().eq("profile_id", id);
    if (departmentIds.length) {
      const rows = departmentIds.map((department_id, index) => ({
        profile_id: id, department_id, is_primary: index === 0,
      }));
      const { error } = await service.from("profile_departments").insert(rows);
      if (error) return json({ error: error.message }, 400);
    }
    return json({ success: true });
  }

  return json({ error: "INVALID_ACTION" }, 400);
});