"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth-context";
import { useBrowserState } from "./browser-storage";
import { supabase, supabaseConfigured } from "./supabase";
import { initialSupportTickets, type SupportTicket } from "./support";

type Row = { id: string; author_id: string; data: SupportTicket };

/**
 * Обращения в поддержку.
 * Вошедший пользователь: хранятся в Supabase (support_tickets). Пользователь видит свои обращения,
 * администратор (запись в app_admins) — все и может отвечать. Без входа — демо в браузере.
 */
export function useSupportTickets() {
  const { user, ready } = useAuth();
  const userId = user?.id;
  const cloud = supabaseConfigured && Boolean(userId);
  const [local, setLocal] = useBrowserState<SupportTicket[]>("support-tickets", initialSupportTickets);
  const [remote, setRemote] = useState<SupportTicket[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const reload = useCallback(async () => {
    if (!userId) return;
    const [rows, admin] = await Promise.all([
      supabase.from("support_tickets").select("id, author_id, data").order("created_at", { ascending: false }),
      supabase.from("app_admins").select("user_id").eq("user_id", userId).maybeSingle(),
    ]);
    if (!alive.current) return;
    if (rows.error) { setError("Не удалось загрузить обращения. Проверьте соединение и обновите страницу."); setLoaded(true); return; }
    setError("");
    setIsAdmin(Boolean(admin.data));
    setRemote((rows.data as Row[]).map((row) => row.data));
    setLoaded(true);
  }, [userId]);

  useEffect(() => {
    if (!cloud || !ready) return;
    // Подписка на изменения: ответ администратора появляется у пользователя без перезагрузки.
    const first = setTimeout(() => { void reload(); }, 0);
    const channel = supabase.channel(`support-${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "support_tickets" }, () => { void reload(); })
      .subscribe();
    const onFocus = () => { void reload(); };
    window.addEventListener("focus", onFocus);
    return () => { clearTimeout(first); window.removeEventListener("focus", onFocus); void supabase.removeChannel(channel); };
  }, [cloud, ready, userId, reload]);

  const create = useCallback(async (ticket: SupportTicket) => {
    if (!cloud || !userId) { setLocal((previous) => [ticket, ...previous]); return; }
    const { error: insertError } = await supabase.from("support_tickets").insert({ id: ticket.id, author_id: userId, data: ticket });
    if (insertError) throw new Error("Не удалось отправить обращение. Повторите попытку.");
    setRemote((previous) => [ticket, ...previous]);
  }, [cloud, userId, setLocal]);

  /** Изменение обращения (статус, ответ). В облаке доступно только администратору. */
  const update = useCallback(async (id: string, change: (ticket: SupportTicket) => SupportTicket) => {
    if (!cloud) { setLocal((previous) => previous.map((ticket) => ticket.id === id ? change(ticket) : ticket)); return; }
    const current = remote.find((ticket) => ticket.id === id);
    if (!current) return;
    const next = change(current);
    const { error: updateError } = await supabase.from("support_tickets").update({ data: next }).eq("id", id);
    if (updateError) throw new Error("Не удалось сохранить изменение. Повторите попытку.");
    setRemote((previous) => previous.map((ticket) => ticket.id === id ? next : ticket));
  }, [cloud, remote, setLocal]);

  return {
    tickets: cloud ? remote : local,
    loading: cloud && !loaded,
    isAdmin: cloud ? isAdmin : true,
    cloud,
    error,
    create,
    update,
  };
}
