// Edge Function «account»: удаление своего аккаунта.
// Браузер не может удалить пользователя сам — для этого нужен служебный ключ, который есть только здесь.
// Перед удалением проверяем, что пользователь не владеет пространством с другими участниками:
// иначе команда потеряла бы данные. Вместе с аккаунтом удаляются профиль, личные данные,
// его пространства без других участников, сообщения, аватар и баннер.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8" } });

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (request.method !== "POST") return json(405, { error: "Только POST" });
  try {
    const { action, confirm } = await request.json() as { action?: string; confirm?: string };
    if (action !== "delete") return json(400, { error: "Неизвестное действие." });
    const url = Deno.env.get("SUPABASE_URL")!;
    const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: request.headers.get("Authorization") ?? "" } } });
    const { data: userData } = await asUser.auth.getUser();
    const user = userData.user;
    if (!user) return json(401, { error: "Войдите в аккаунт." });
    if ((confirm ?? "").trim().toLowerCase() !== (user.email ?? "").toLowerCase()) return json(400, { error: "Для подтверждения введите свою почту." });

    const { data: blocking, error: blockingError } = await asUser.rpc("account_blocking_workspaces");
    if (blockingError) return json(500, { error: blockingError.message });
    if (Array.isArray(blocking) && blocking.length) {
      return json(409, { error: `Вы владелец пространств с участниками: ${blocking.map((item: { name: string }) => `«${item.name}»`).join(", ")}. Сначала удалите их или удалите из них участников.` });
    }

    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    for (const bucket of ["profile-avatars", "profile-banners"]) {
      const { data: files } = await admin.storage.from(bucket).list(user.id);
      if (files?.length) await admin.storage.from(bucket).remove(files.map((file) => `${user.id}/${file.name}`));
    }
    const { error } = await admin.auth.admin.deleteUser(user.id);
    if (error) return json(500, { error: error.message });
    return json(200, { ok: true });
  } catch (error) {
    return json(500, { error: error instanceof Error ? error.message : "Не удалось удалить аккаунт." });
  }
});
