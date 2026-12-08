"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase, supabaseConfigured } from "./supabase";

export const ticketStatuses = ["Открыто", "В работе", "Решено"] as const;
export type TicketStatus = (typeof ticketStatuses)[number];

export type SupportReply = {
  id: string;
  authorName: string;
  message: string;
  createdAt: string;
};

export type SupportTicket = {
  id: string;
  authorId: string;
  authorName: string;
  authorEmail: string;
  subject: string;
  topic: string;
  message: string;
  status: TicketStatus;
  createdAt: string;
  updatedAt: string;
  replies: SupportReply[];
};

type ReplyRow = { id: string; author_name: string; message: string; created_at: string };
type TicketRow = {
  id: string; author_id: string; author_name: string; author_email: string; subject: string; topic: string;
  message: string; status: string; created_at: string; updated_at: string; support_replies: ReplyRow[] | null;
};

const MIGRATION_HINT = "Примените миграцию supabase/migrations/202612080001_roles_and_support.sql.";

function toTicket(row: TicketRow): SupportTicket {
  const status = (ticketStatuses as readonly string[]).includes(row.status) ? row.status as TicketStatus : "Открыто";
  return {
    id: row.id,
    authorId: row.author_id,
    authorName: row.author_name,
    authorEmail: row.author_email,
    subject: row.subject,
    topic: row.topic,
    message: row.message,
    status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    replies: [...(row.support_replies ?? [])]
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((reply) => ({ id: reply.id, authorName: reply.author_name, message: reply.message, createdAt: reply.created_at })),
  };
}

/**
 * Обращения из Supabase. Права определяет RLS: обычный пользователь получает
 * только свои обращения, администратор — все. `authorId` дополнительно
 * ограничивает выборку (страница «Поддержка» у администратора).
 */
export function useSupportTickets(userId: string | undefined, options: { authorId?: string } = {}) {
  const { authorId } = options;
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(Boolean(userId));
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!userId || !supabaseConfigured) { setTickets([]); setLoading(false); return; }
    setLoading(true);
    let query = supabase.from("support_tickets").select("*, support_replies(id, author_name, message, created_at)").order("created_at", { ascending: false });
    if (authorId) query = query.eq("author_id", authorId);
    const { data, error: loadError } = await query;
    if (loadError) setError(`Не удалось загрузить обращения. ${MIGRATION_HINT}`);
    else { setTickets((data as TicketRow[]).map(toTicket)); setError(""); }
    setLoading(false);
  }, [userId, authorId]);

  useEffect(() => {
    // Загрузка из внешнего источника при смене пользователя.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const create = useCallback(async (ticket: { authorName: string; authorEmail: string; subject: string; topic: string; message: string }) => {
    const { error: createError } = await supabase.from("support_tickets").insert({
      author_name: ticket.authorName, author_email: ticket.authorEmail, subject: ticket.subject, topic: ticket.topic, message: ticket.message,
    });
    if (createError) throw new Error(`Не удалось отправить обращение. ${MIGRATION_HINT}`);
    await load();
  }, [load]);

  const reply = useCallback(async (ticket: SupportTicket, authorName: string, message: string, nextStatus?: TicketStatus) => {
    const { error: replyError } = await supabase.from("support_replies").insert({ ticket_id: ticket.id, author_name: authorName, message });
    if (replyError) throw new Error("Не удалось отправить ответ. Проверьте права доступа.");
    if (nextStatus && nextStatus !== ticket.status) {
      await supabase.from("support_tickets").update({ status: nextStatus, updated_at: new Date().toISOString() }).eq("id", ticket.id);
    }
    await load();
  }, [load]);

  const setStatus = useCallback(async (ticket: SupportTicket, status: TicketStatus) => {
    const { error: updateError } = await supabase.from("support_tickets").update({ status, updated_at: new Date().toISOString() }).eq("id", ticket.id);
    if (updateError) throw new Error("Не удалось изменить статус. Это может сделать только администратор.");
    await load();
  }, [load]);

  return { tickets, loading, error, reload: load, create, reply, setStatus };
}

export function supportDate(value: string) {
  return new Date(value).toLocaleString("ru-RU", {
    day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
}
