"use client";

import { useState, type FormEvent } from "react";
import { useWorkspace } from "@/components/app-shell";
import { useAuth } from "@/components/auth-context";
import { SupportThread, TicketStatusBadge } from "@/components/support-thread";
import { EmptyState, Icon, PageHeading, Panel } from "@/components/ui";
import { useUserState } from "@/components/auth-context";
import { supportDate, useSupportTickets } from "@/lib/support";

const faq = [
  { q: "Откуда берутся данные?", a: "Их вносит ваша команда: вручную или загрузкой CSV-выгрузки из TikTok Studio и Meta Business Suite на странице «Публикации». Официальные API платформ требуют одобрения приложения — подключим, когда оно будет получено." },
  { q: "Как работает AI?", a: "Разбор комментариев, идеи сценариев и выводы отчёта формирует Google Gemini по данным вашего пространства — только когда вы нажимаете кнопку AI. Выводы AI помечены и являются гипотезами." },
  { q: "Как пригласить коллегу?", a: "Владелец пространства открывает «Команда» → «Пригласить», указывает почту и роль. Коллега регистрируется или входит с этой почтой и сразу попадает в команду." },
  { q: "Как считается ER?", a: "(лайки + комментарии + репосты + сохранения) / база × 100%. База — просмотры или подписчики, её можно выбрать в «Аналитике»." },
  { q: "Гарантирует ли платформа просмотры?", a: "Нет. Алгоритмы соцсетей закрыты, мы анализируем только наблюдаемые закономерности." },
  { q: "Где сохраняются мои данные?", a: "Данные аккаунта и рабочего пространства сохраняются в Supabase и доступны после входа с любого устройства." },
];

export default function SupportPage() {
  const { toast } = useWorkspace();
  const { user, ready } = useAuth();
  const authorId = user?.id ?? "demo";
  // У администратора RLS отдаёт все обращения, поэтому здесь явно берём только свои.
  const { tickets: myTickets, loading, error: loadError, create } = useSupportTickets(user?.id, { authorId: user?.id });
  const [form, setForm] = useUserState(`support-draft:${authorId}`, { subject: "", topic: "Вопрос", message: "" });
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || sending) return;
    if (!user) { setError("Войдите в аккаунт, чтобы отправить обращение."); return; }
    if (form.subject.trim().length < 3) { setError("Укажите тему обращения."); return; }
    if (form.message.trim().length < 10) { setError("Опишите вопрос подробнее: не менее 10 символов."); return; }
    setSending(true);
    try {
      await create({ authorName: user.name, authorEmail: user.email, subject: form.subject.trim(), topic: form.topic, message: form.message.trim() });
      setForm({ subject: "", topic: "Вопрос", message: "" }); setError("");
      toast("Обращение отправлено. Ответ появится здесь");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось отправить обращение.");
    } finally { setSending(false); }
  }

  return <>
    <PageHeading eyebrow="МЫ РЯДОМ" title="Поддержка" description="Напишите нам или найдите ответ среди частых вопросов."/>
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <Panel className="self-start p-6"><h2 className="text-base font-semibold tracking-tight">Новое обращение</h2>
        <form onSubmit={submit} className="mt-5 space-y-4" noValidate>
          <div><label htmlFor="ticket-subject" className="field-label">Тема</label><input id="ticket-subject" className="input" maxLength={100} value={form.subject} onChange={(event) => { setForm({ ...form, subject: event.target.value }); setError(""); }}/></div>
          <div><label htmlFor="ticket-topic" className="field-label">Тип</label><select id="ticket-topic" className="input" value={form.topic} onChange={(event) => setForm({ ...form, topic: event.target.value })}>{["Вопрос", "Ошибка", "Предложение", "Доступ и права"].map((item) => <option key={item}>{item}</option>)}</select></div>
          <div><label htmlFor="ticket-message" className="field-label">Сообщение</label><textarea id="ticket-message" rows={5} className="input" value={form.message} onChange={(event) => { setForm({ ...form, message: event.target.value }); setError(""); }}/></div>
          {error && <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger">{error}</p>}
          <button type="submit" disabled={!ready || sending} className="btn btn-primary w-full disabled:opacity-50">{sending ? "Отправляем…" : "Отправить"}</button>
          <p className="text-xs leading-5 text-muted">{user ? "Обращение увидит администратор, ответ придёт сюда." : "Чтобы написать в поддержку, войдите в аккаунт."}</p>
        </form></Panel>
      <div className="space-y-5">
        <Panel className="p-6"><h2 className="text-base font-semibold tracking-tight">Мои обращения</h2>
          {!ready || loading ? <p className="mt-4 text-xs text-muted">Загружаем обращения…</p> : loadError ? <p role="alert" className="mt-4 rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger">{loadError}</p> : !user ? <EmptyState title="Нужен вход" description="Обращения привязаны к аккаунту. Войдите, чтобы увидеть свои."/> : myTickets.length ? <ul className="mt-4 divide-y divide-border">{myTickets.map((ticket) => <li key={ticket.id} className="py-4 text-xs"><div className="flex items-start justify-between gap-3"><span className="min-w-0 break-words font-semibold">{ticket.subject}</span><TicketStatusBadge status={ticket.status}/></div><p className="mt-1 mb-3 text-xs text-muted">{ticket.id.slice(0, 10)} · {ticket.topic} · {supportDate(ticket.createdAt)}</p><SupportThread ticket={ticket}/></li>)}</ul> : <EmptyState title="Обращений нет" description="Создайте первое обращение."/>}</Panel>
        <Panel className="p-6"><h2 className="text-base font-semibold tracking-tight">Частые вопросы</h2>
          <ul className="mt-3 divide-y divide-border">{faq.map((item, index) => <li key={item.q}><button aria-expanded={openFaq === index} onClick={() => setOpenFaq(openFaq === index ? null : index)} className="flex w-full items-center justify-between gap-3 py-3.5 text-left text-xs font-semibold">{item.q}<Icon name="chevron-down" size={15} className={openFaq === index ? "rotate-180" : ""}/></button>{openFaq === index && <p className="pb-3.5 text-xs leading-6 text-muted">{item.a}</p>}</li>)}</ul></Panel>
      </div>
    </div>
  </>;
}
