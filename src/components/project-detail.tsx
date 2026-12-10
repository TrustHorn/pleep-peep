"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useWorkspace } from "./app-shell";
import { useProjects } from "./project-context";
import { useActivityLog, useWorkspaceAccess } from "./workspace-context";
import { EmptyState, Icon, Modal, PageHeading, Panel, PlatformBadge } from "./ui";
import type { Platform, Project } from "@/lib/data";
import { useCompetitorAccounts, usePosts } from "./competitor-context";
import { formatDateRange, summarize } from "@/lib/analytics";
import { percent } from "@/lib/data";
import { addProjectHistory, describeProjectChanges } from "@/lib/projects";

const statuses: Project["status"][] = ["Активный", "На паузе", "Завершён"];

/** Страница проекта: цели, настройки, история. Работает и для демо-проектов, и для созданных пользователем. */
export function ProjectDetail({ id }: { id: string }) {
  const router = useRouter();
  const { toast } = useWorkspace();
  const access = useWorkspaceAccess();
  const { log } = useActivityLog(false);
  const [projects, setProjects] = useProjects();
  const [accounts] = useCompetitorAccounts();
  const [posts] = usePosts();
  const { dateRange } = useWorkspace();
  const project = projects.find((item) => item.id === id);
  const [editing, setEditing] = useState<Pick<Project, "name" | "goal" | "status" | "platforms"> | null>(null);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const canEdit = access.canWrite("projects");
  const canDelete = access.role === "owner";

  if (!project) return <div className="py-10"><EmptyState title="Проект не найден" description="Возможно, его удалили или он принадлежит другому рабочему пространству."><Link href="/projects/" className="btn btn-primary mt-4">Все проекты</Link></EmptyState></div>;
  const current = project;
  const projectAccounts = accounts.filter((account) => account.projectId === project.id);
  const projectPosts = posts.filter((post) => projectAccounts.some((account) => account.id === post.accountId));
  const projectSummary = summarize(projectPosts);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    const next = { ...editing, name: editing.name.trim(), goal: editing.goal.trim() || "Цель пока не указана." };
    if (next.name.length < 3) { setError("Название проекта — не менее 3 символов."); return; }
    if (!next.platforms.length) { setError("Выберите хотя бы одну платформу."); return; }
    const change = describeProjectChanges(current, next);
    if (!change) { setEditing(null); return; }
    setProjects((previous) => addProjectHistory(previous.map((item) => item.id === current.id ? { ...item, ...next } : item), current.id, change));
    void log({ action: "project_updated", title: `Проект «${next.name}» обновлён`, details: change, targetLink: "/projects/" });
    toast("Проект сохранён");
    setEditing(null); setError("");
  }

  function remove() {
    setProjects((previous) => previous.filter((item) => item.id !== current.id));
    void log({ action: "project_updated", title: `Проект «${current.name}» удалён`, targetLink: "/projects/" });
    toast("Проект удалён");
    router.push("/projects/");
  }

  const togglePlatform = (platform: Platform) => setEditing((value) => value && { ...value, platforms: value.platforms.includes(platform) ? value.platforms.filter((item) => item !== platform) : [...value.platforms, platform] });

  return <>
    <Link href="/projects/" className="mb-5 inline-flex items-center gap-1.5 text-xs text-muted hover:text-accent"><Icon name="arrow-right" size={13} className="rotate-180"/>Все проекты</Link>
    <PageHeading eyebrow={`ПРОЕКТ · ${project.status.toUpperCase()}`} title={project.name} description={project.goal}>
      {canEdit && <button className="btn btn-secondary" onClick={() => { setEditing({ name: project.name, goal: project.goal, status: project.status, platforms: project.platforms }); setError(""); }}><Icon name="edit" size={16}/>Изменить</button>}
      <Link href="/reports/" className="btn btn-secondary"><Icon name="file" size={16}/>AI Summary</Link>
      <Link href="/ai-studio/" className="btn btn-primary"><Icon name="sparkles" size={16}/>В AI-студию</Link>
    </PageHeading>
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(280px,1fr)]">
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <Panel className="p-5"><p className="text-xs text-muted">Аккаунтов</p><p className="mt-3 text-3xl font-semibold tracking-tight">{projectAccounts.length}</p></Panel>
          <Panel className="p-5"><p className="text-xs text-muted">Публикаций</p><p className="mt-3 text-3xl font-semibold tracking-tight">{projectPosts.length}</p></Panel>
          <Panel className="col-span-2 p-5 sm:col-span-1"><p className="text-xs text-muted">Платформы</p><div className="mt-3 flex flex-wrap gap-2">{project.platforms.map((platform) => <PlatformBadge key={platform} platform={platform}/>)}</div></Panel>
        </div>
        <Panel className="p-6"><h2 className="text-base font-semibold tracking-tight">Настройки исследования</h2>
          <dl className="mt-4 divide-y divide-border text-xs">{[["Текущий период", formatDateRange(dateRange)], ["ER по просмотрам (все публикации проекта)", percent(projectSummary.er)], ["Аккаунты", projectAccounts.map((account) => `@${account.handle}`).join(", ") || "не привязаны — выберите проект у аккаунта"], ["Последнее обновление", project.updated || "—"]].map(([term, value]) => <div key={term} className="flex justify-between gap-4 py-3"><dt className="text-muted">{term}</dt><dd className="font-medium">{value}</dd></div>)}</dl>
        </Panel>
        <div className="grid gap-3 sm:grid-cols-3">{[{ href: "/competitors/", label: "Конкуренты", icon: "users" }, { href: "/analytics/", label: "Аналитика", icon: "chart" }, { href: "/hashtags/", label: "Хештеги", icon: "hash" }].map((link) => <Link key={link.href} href={link.href} className="flex items-center gap-3 rounded-2xl border border-border bg-surface p-4 text-sm font-medium hover:border-[#b9c1b4]"><Icon name={link.icon} size={18} className="text-accent"/>{link.label}<Icon name="arrow-up-right" size={15} className="ml-auto text-muted"/></Link>)}</div>
        {canDelete && <p className="text-xs text-muted"><button className="font-semibold text-danger hover:underline" onClick={() => setConfirmDelete(true)}>Удалить проект</button> — доступно только владельцу.</p>}
      </div>
      <Panel className="self-start p-6"><h2 className="text-base font-semibold tracking-tight">История</h2>
        <p className="mt-1 text-xs text-muted">Изменения проекта и сохранённые отчёты AI Summary.</p>
        {project.history.length
          ? <ol className="mt-5 space-y-5 border-l border-border pl-5">{project.history.map((item, index) => <li key={`${item.date}-${index}`} className="relative"><span className="absolute top-1.5 -left-[25px] h-2 w-2 rounded-full bg-accent"/><p className="text-xs text-muted">{item.date}</p><p className="mt-1 text-xs leading-5 whitespace-pre-line">{item.text}</p></li>)}</ol>
          : <p className="mt-5 text-xs text-muted">Пока пусто.</p>}
      </Panel>
    </div>

    <Modal open={editing !== null} onClose={() => setEditing(null)} title="Изменить проект" description="Изменения попадут в историю проекта.">
      {editing && <form onSubmit={save} className="space-y-5" noValidate>
        <div><label htmlFor="edit-name" className="field-label">Название</label><input id="edit-name" className="input" maxLength={80} value={editing.name} onChange={(event) => { setEditing({ ...editing, name: event.target.value }); setError(""); }}/></div>
        <div><label htmlFor="edit-goal" className="field-label">Цель исследования</label><textarea id="edit-goal" rows={3} className="input" maxLength={500} value={editing.goal} onChange={(event) => setEditing({ ...editing, goal: event.target.value })}/></div>
        <div><label htmlFor="edit-status" className="field-label">Статус</label><select id="edit-status" className="input" value={editing.status} onChange={(event) => setEditing({ ...editing, status: event.target.value as Project["status"] })}>{statuses.map((item) => <option key={item}>{item}</option>)}</select></div>
        <fieldset><legend className="field-label">Платформы</legend><div className="flex gap-2">{(["Instagram", "TikTok"] as const).map((platform) => <button type="button" key={platform} aria-pressed={editing.platforms.includes(platform)} onClick={() => { togglePlatform(platform); setError(""); }} className={`btn ${editing.platforms.includes(platform) ? "btn-primary" : "btn-secondary"}`}>{platform}</button>)}</div></fieldset>
        {error && <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger">{error}</p>}
        <div className="flex justify-end gap-2 border-t border-border pt-5"><button type="button" className="btn btn-secondary" onClick={() => setEditing(null)}>Отмена</button><button type="submit" className="btn btn-primary">Сохранить</button></div>
      </form>}
    </Modal>
    <Modal open={confirmDelete} onClose={() => setConfirmDelete(false)} title="Удалить проект?" description={`«${project.name}» и его история будут удалены для всей команды.`}>
      <div className="flex justify-end gap-2"><button className="btn btn-secondary" onClick={() => setConfirmDelete(false)}>Отмена</button><button className="btn btn-primary" onClick={remove}>Удалить</button></div>
    </Modal>
  </>;
}
