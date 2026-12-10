"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useWorkspace } from "@/components/app-shell";
import { useProjects } from "@/components/project-context";
import { Icon, Modal, PageHeading, Panel, PlatformBadge } from "@/components/ui";
import { nowIso, uid, type Platform, type Project } from "@/lib/data";
import { useCompetitorAccounts, usePosts } from "@/components/competitor-context";
import { EmptyState } from "@/components/ui";
import { useActivityLog, useWorkspaceAccess } from "@/components/workspace-context";
import { historyDate, projectHref } from "@/lib/projects";
import { deniedReason } from "@/lib/permissions";

const statusStyle: Record<Project["status"], string> = { "Активный": "bg-success-soft text-positive", "На паузе": "bg-warning-soft text-warning", "Завершён": "bg-soft text-muted" };

export default function ProjectsPage() {
  const { toast } = useWorkspace();
  const access = useWorkspaceAccess();
  const [projects, setProjects] = useProjects();
  const [accounts] = useCompetitorAccounts();
  const [posts] = usePosts();
  const [open, setOpen] = useState(false);
  const { log } = useActivityLog(false);
  const [name, setName] = useState("");
  const [goal, setGoal] = useState("");
  const [platforms, setPlatforms] = useState<Platform[]>(["Instagram"]);
  const [error, setError] = useState("");

  function toggle(platform: Platform) { setPlatforms((previous) => previous.includes(platform) ? previous.filter((item) => item !== platform) : [...previous, platform]); setError(""); }
  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (name.trim().length < 3) { setError("Название проекта — не менее 3 символов."); return; }
    if (!platforms.length) { setError("Выберите хотя бы одну платформу."); return; }
    const today = historyDate();
    setProjects((previous) => [{ id: uid("project"), name: name.trim(), goal: goal.trim() || "Цель пока не указана.", platforms, status: "Активный", updated: today, createdAt: nowIso(), history: [{ date: today, text: "Проект создан" }] }, ...previous]);
    void log({ action: "project_created", title: `Создан проект «${name.trim()}»`, details: platforms.join(", "), targetLink: "/projects/" });
    toast(`Проект «${name.trim()}» создан`);
    setOpen(false); setName(""); setGoal(""); setPlatforms(["Instagram"]); setError("");
  }

  return <>
    <PageHeading eyebrow="КЛИЕНТСКИЕ ИССЛЕДОВАНИЯ" title="Проекты" description="Каждый проект — отдельное исследование со своими конкурентами, целями и историей.">
      <button className="btn btn-primary" onClick={() => setOpen(true)} disabled={!access.can("createProject")} title={deniedReason(access.role, "createProject")}><Icon name="plus" size={17}/>Новый проект</button>
    </PageHeading>
    {!projects.length && <Panel><EmptyState title="Проектов пока нет" description="Проект — это исследование с целью: например, «понять, какие ролики приводят гостей в кофейню». Привяжите к нему аккаунты, и здесь появится сводка.">{access.can("createProject") && <button className="btn btn-primary" onClick={() => setOpen(true)}><Icon name="plus" size={16}/>Создать первый проект</button>}</EmptyState></Panel>}
    <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
      {projects.map((project) => {
        const body = <><div className="mb-4 flex items-center justify-between"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusStyle[project.status]}`}>{project.status}</span><span className="text-xs text-muted">Обновлён: {project.updated}</span></div>
          <h2 className="text-[17px] leading-snug font-semibold tracking-tight">{project.name}</h2><p className="mt-2.5 text-xs leading-6 text-muted">{project.goal}</p>
          <div className="mt-4 flex gap-2">{project.platforms.map((platform) => <PlatformBadge key={platform} platform={platform}/>)}</div>
          <div className="mt-5 grid grid-cols-2 gap-3 border-t border-border pt-4 text-xs"><div><p className="text-muted">Аккаунтов</p><p className="mt-1 text-lg font-semibold">{accounts.filter((account) => account.projectId === project.id).length}</p></div><div><p className="text-muted">Публикаций</p><p className="mt-1 text-lg font-semibold">{posts.filter((post) => accounts.some((account) => account.projectId === project.id && account.id === post.accountId)).length}</p></div></div></>;
        return <Link key={project.id} href={projectHref(project)} className="block"><Panel className="h-full p-6 transition-transform hover:-translate-y-1">{body}</Panel></Link>;
      })}
    </div>
    <p className="mt-6 flex items-start gap-2 text-xs leading-5 text-muted"><Icon name="info" size={13} className="mt-0.5 shrink-0"/>Проекты общие для всей команды рабочего пространства. Создавать их могут владелец и SMM-специалист.</p>
    <Modal open={open} onClose={() => setOpen(false)} title="Новый проект" description="Опишите, что хотите исследовать.">
      <form onSubmit={create} className="space-y-5" noValidate>
        <div><label htmlFor="project-name" className="field-label">Название <span className="text-accent">*</span></label><input id="project-name" className="input" value={name} maxLength={80} onChange={(event) => { setName(event.target.value); setError(""); }} placeholder="Например, Летнее меню"/></div>
        <div><label htmlFor="project-goal" className="field-label">Цель исследования</label><textarea id="project-goal" rows={3} className="input" value={goal} onChange={(event) => setGoal(event.target.value)} placeholder="Что вы хотите понять?"/></div>
        <fieldset><legend className="field-label">Платформы</legend><div className="flex gap-2">{(["Instagram", "TikTok"] as const).map((platform) => <button type="button" key={platform} aria-pressed={platforms.includes(platform)} onClick={() => toggle(platform)} className={`btn ${platforms.includes(platform) ? "btn-primary" : "btn-secondary"}`}>{platform}</button>)}</div></fieldset>
        {error && <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger">{error}</p>}
        <div className="flex justify-end gap-2 border-t border-border pt-5"><button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>Отмена</button><button type="submit" className="btn btn-primary">Создать проект</button></div>
      </form>
    </Modal>
  </>;
}
