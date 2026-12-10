"use client";

import Link from "next/link";
import { useState } from "react";
import { useWorkspace } from "@/components/app-shell";
import { useAuth } from "@/components/auth-context";
import { EmptyState, Icon, Modal, PageHeading, Panel, PlatformBadge } from "@/components/ui";
import { downloadText } from "@/lib/data";
import { useStudioDrafts } from "@/lib/studio-drafts";
import { useContentReviews, useWorkspaceAccess, useWorkspaceState } from "@/components/workspace-context";
import { VideoDraftPlayer } from "@/components/video-draft-player";
import { availableTransitions, isEditable, MIN_REASON_LENGTH, nextSteps, statusOf, statusTone, studioStage, type Transition } from "@/lib/approval";
import { roleLabels } from "@/lib/permissions";

const steps = ["Идея", "Сценарий", "Подтверждение", "Видеочерновик", "Правки", "Экспорт"];

export default function VideoStudioPage() {
  const { toast } = useWorkspace();
  const { ready } = useAuth();
  const [drafts] = useStudioDrafts();
  const [active, setActive] = useState(0);
  const [titles, setTitles] = useWorkspaceState<Record<string, string>>("video-titles", {});
  const [sceneIndex, setSceneIndex] = useState(0);
  const access = useWorkspaceAccess();
  const reviews = useContentReviews();
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState<Transition | null>(null);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState("");

  if (!ready) return <p className="py-20 text-center text-xs text-muted" role="status">Загружаем черновики…</p>;
  if (!drafts.length) return <>
    <PageHeading eyebrow="ОТ СЦЕНАРИЯ К ЧЕРНОВИКУ" title="Видеостудия" description="Раскадровка, видеочерновик и согласование ролика."/>
    <Panel><EmptyState title="Сценариев пока нет" description="Сгенерируйте идею в AI-студии, откройте сценарий и нажмите «Сохранить черновик» — он появится здесь для согласования."><Link href="/ai-studio/" className="btn btn-primary">В AI-студию<Icon name="arrow-right" size={16}/></Link></EmptyState></Panel>
  </>;
  const list = drafts;
  const draft = list[Math.min(active, list.length - 1)];
  const idea = draft.ideas[Math.min(draft.selected, draft.ideas.length - 1)];
  const status = statusOf(reviews.state, draft.id);
  const review = reviews.state.items[draft.id];
  const history = reviews.state.events.filter((event) => event.itemId === draft.id);
  const title = titles[draft.id] ?? idea.title;
  const scene = idea.scenes[Math.min(sceneIndex, idea.scenes.length - 1)];
  const stage = studioStage(status);
  const canEditTitle = isEditable(status) && access.canWrite("video-titles");
  const actions = availableTransitions(access.role, status);
  const waiting = nextSteps(status).filter((step) => !actions.includes(step));
  const statusFor = (id: string) => statusOf(reviews.state, id);

  async function move(transition: Transition, why?: string) {
    if (transition.rejection && (why ?? "").trim().length < MIN_REASON_LENGTH) { setReasonError(`Причина — не менее ${MIN_REASON_LENGTH} символов.`); return; }
    setBusy(true);
    try {
      await reviews.transition(draft.id, title, transition.to, why);
      toast(transition.rejection ? `Возвращено: «${transition.to}». Причина сохранена.` : `Статус: «${transition.to}»`);
      setRejecting(null); setReason(""); setReasonError("");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Не удалось изменить статус.";
      if (transition.rejection) setReasonError(message); else toast(message);
    } finally { setBusy(false); }
  }

  function exportPlan() {
    const text = `${title}\nПлатформа: ${draft.brief.platform}, ${draft.brief.duration} с\nСтатус: ${status}\n\nВступление: ${idea.hook}\n\n${idea.scenes.map((item, i) => `${i + 1}. [${item.time}] ${item.title}\n   Кадр: ${item.visual}\n   Озвучка: ${item.voice}`).join("\n\n")}\n\nПризыв: ${idea.cta}\nОписание: ${idea.description}\n${idea.hashtags}\n\nЭто раскадровка видеочерновика. Сам ролик (WebM) можно скачать в видеостудии после утверждения.`;
    downloadText("pleep-peep-storyboard.txt", text);
    toast("Раскадровка скачана");
  }

  return <>
    <PageHeading eyebrow="ОТ СЦЕНАРИЯ К ЧЕРНОВИКУ" title="Видеостудия" description="Просмотрите раскадровку, отредактируйте название и отправьте черновик на утверждение.">
      <button className="btn btn-secondary" onClick={exportPlan}><Icon name="download" size={16}/>Скачать раскадровку</button>
    </PageHeading>
    <ol className="mb-6 flex flex-wrap gap-2 text-xs" aria-label="Этапы создания видео">{steps.map((name, index) => <li key={name} aria-current={index === stage ? "step" : undefined} className={`rounded-full px-3 py-1.5 font-semibold ${index < stage ? "bg-success-soft text-positive" : index === stage ? "bg-ink text-white" : "bg-soft text-muted"}`}>{index + 1}. {name}</li>)}</ol>
    <div className="grid gap-5 xl:grid-cols-[260px_minmax(0,1fr)]">
      <Panel className="self-start p-4"><h2 className="section-kicker mb-3 px-2">Черновики</h2>
        <ul className="space-y-1.5">{list.map((item, index) => <li key={item.id}><button onClick={() => { setActive(index); setSceneIndex(0); }} aria-pressed={index === active} className={`w-full rounded-xl px-3 py-3 text-left text-xs ${index === active ? "bg-[#fae9e0] text-[#bd5738]" : "hover:bg-soft"}`}><span className="block truncate font-semibold">{titles[item.id] ?? item.ideas[item.selected]?.title ?? item.ideas[0].title}</span><span className="mt-1 block text-xs text-muted">{item.savedAt} · {statusFor(item.id)}</span></button></li>)}</ul>
      </Panel>
      <div className="min-w-0 space-y-5">
        <Panel className="p-6">
          <div className="flex flex-wrap items-center gap-3"><PlatformBadge platform={draft.brief.platform}/><span className="badge">{draft.brief.duration} с</span><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusTone[status]}`}>{status}</span></div>
          {review?.reason && (status === "Черновик" || status === "В генерации") && <p role="note" className="mt-4 rounded-xl bg-danger-soft px-4 py-3 text-xs leading-6 text-danger"><b>Возвращено на доработку:</b> {review.reason}</p>}
          <label htmlFor="video-title" className="field-label mt-5">Название ролика</label>
          <input id="video-title" className="input" value={title} maxLength={90} disabled={!canEditTitle} onChange={(event) => setTitles((previous) => ({ ...previous, [draft.id]: event.target.value }))}/>
          <p className="mt-4 text-xs leading-6 text-muted"><b className="text-ink">Вступление:</b> {idea.hook}</p>
        </Panel>
        <Panel className="p-6"><h2 className="text-base font-semibold tracking-tight">Раскадровка</h2>
          <div className="mt-4 grid gap-5 md:grid-cols-[180px_minmax(0,1fr)]">
            <div className="mx-auto flex aspect-[9/16] w-full max-w-[180px] flex-col justify-end rounded-2xl bg-[#424b3c] p-4 text-[#ebeadf]"><p className="text-[11px] tracking-widest opacity-70">{scene.time}</p><p className="mt-2 text-sm font-semibold leading-snug">{scene.title}</p><p className="mt-2 text-xs leading-4 opacity-80">{scene.visual}</p></div>
            <div><div className="flex flex-wrap gap-2" role="tablist" aria-label="Сцены">{idea.scenes.map((item, index) => <button key={index} role="tab" aria-selected={index === sceneIndex} onClick={() => setSceneIndex(index)} className={`rounded-lg px-3 py-2 text-xs font-medium ${index === sceneIndex ? "bg-ink text-white" : "bg-canvas text-muted hover:text-ink"}`}>{index + 1}. {item.title}</button>)}</div>
              <dl className="mt-4 space-y-3 text-xs leading-6"><div><dt className="text-xs font-semibold tracking-wide text-muted">ВРЕМЯ</dt><dd>{scene.time}</dd></div><div><dt className="text-xs font-semibold tracking-wide text-muted">КАДР</dt><dd>{scene.visual}</dd></div><div><dt className="text-xs font-semibold tracking-wide text-muted">ОЗВУЧКА</dt><dd>{scene.voice}</dd></div></dl></div>
          </div>
          <div className="mt-5 border-t border-border pt-4 text-xs leading-6 text-muted"><p><b className="text-ink">Призыв:</b> {idea.cta}</p><p><b className="text-ink">Описание:</b> {idea.description} <span className="text-[#7b856f]">{idea.hashtags}</span></p></div>
        </Panel>
        <Panel className="p-6"><h2 className="text-base font-semibold tracking-tight">Видеочерновик</h2>
          <div className="mt-4"><VideoDraftPlayer key={draft.id} idea={idea} title={title} canExport={(status === "Утверждён" || status === "Архивирован")} exportHint={"Скачать видео можно после утверждения владельцем проекта."} onExported={(_ok, message) => toast(message)}/></div>
        </Panel>
        <Panel className="p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-md"><h2 className="text-base font-semibold tracking-tight">Согласование</h2>
              <p className="mt-1 text-xs leading-5 text-muted">Черновик → На согласовании → Одобрен → В генерации → Готов к проверке → Утверждён → Архивирован. Одобрять и утверждать может только владелец проекта{access.mode === "shared" ? ", это проверяет база данных" : ""}.</p>
              {waiting.length > 0 && <p className="mt-2 text-xs text-muted">Следующий шаг: {waiting.map((step) => `«${step.label}» (${step.roles.map((role) => roleLabels[role]).join(", ")})`).join(" или ")}.</p>}
            </div>
            <div className="flex flex-wrap gap-2">{actions.map((transition) => <button key={transition.to} disabled={busy} className={`btn ${transition.rejection ? "btn-secondary" : "btn-primary"}`} onClick={() => transition.rejection ? (setRejecting(transition), setReason(""), setReasonError("")) : move(transition)}>{transition.to === "Утверждён" || transition.to === "Одобрен" ? <Icon name="check" size={16}/> : null}{transition.label}</button>)}</div>
          </div>
          {history.length > 0 && <ol className="mt-5 space-y-2 border-t border-border pt-4 text-xs" aria-label="История согласования">{history.slice(0, 12).map((event) => <li key={event.id} className="flex flex-wrap gap-x-2 leading-6"><span className="text-muted">{new Date(event.createdAt).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span><span><b>{event.actorName || "Участник"}</b> <span className="text-muted">({event.actorRole})</span>: {event.from} → {event.to}</span>{event.reason && <span className="w-full pl-4 text-danger">Причина: {event.reason}</span>}</li>)}</ol>}
        </Panel>
      </div>
    </div>
    {!list.length && <EmptyState title="Нет черновиков" description="Создайте сценарий в AI-студии."/>}
    <Modal open={rejecting !== null} onClose={() => setRejecting(null)} title={rejecting?.label ?? ""} description="Опишите, что нужно исправить. Причина сохранится в истории согласования и будет видна автору.">
      <form className="space-y-4" noValidate onSubmit={(event) => { event.preventDefault(); if (rejecting) void move(rejecting, reason); }}>
        <div><label htmlFor="reject-reason" className="field-label">Причина</label><textarea id="reject-reason" className="input min-h-28" maxLength={1000} value={reason} onChange={(event) => { setReason(event.target.value); setReasonError(""); }} placeholder="Например: вступление длиннее 3 секунд, нет логотипа в финале"/></div>
        {reasonError && <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger">{reasonError}</p>}
        <div className="flex justify-end gap-2 border-t border-border pt-4"><button type="button" className="btn btn-secondary" onClick={() => setRejecting(null)}>Отмена</button><button type="submit" disabled={busy} className="btn btn-primary">Вернуть</button></div>
      </form>
    </Modal>
  </>;
}
