"use client";

import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";
import { useWorkspace } from "@/components/app-shell";
import { useComments, useCompetitorAccounts, usePosts } from "@/components/competitor-context";
import { useProjects } from "@/components/project-context";
import { useActivityLog, useWorkspaceAccess } from "@/components/workspace-context";
import { EmptyState, Icon, Modal, PageHeading, Panel, PlatformBadge } from "@/components/ui";
import { compactNumber, normalizeHandle, nowIso, percent, platforms, uid, type Account, type Platform } from "@/lib/data";
import { accountStats, formatDateRange } from "@/lib/analytics";
import { parseCount } from "@/lib/csv";
import { deniedReason } from "@/lib/permissions";

type Draft = { handle: string; name: string; platform: Platform; followers: string; category: string; projectId: string; own: boolean };
type SortKey = "views" | "posts" | "er" | "followers";

/** Исследуемые аккаунты: свои и конкурентов. Показатели считаются по внесённым публикациям. */
export default function AccountsPage() {
  const { dateRange, toast } = useWorkspace();
  const access = useWorkspaceAccess();
  const { log } = useActivityLog(false);
  const [accounts, setAccounts] = useCompetitorAccounts();
  const [posts, setPosts] = usePosts();
  const [, setComments] = useComments();
  const [projects] = useProjects();
  const [query, setQuery] = useState("");
  const [platform, setPlatform] = useState<Platform | "all">("all");
  const [sort, setSort] = useState<SortKey>("views");
  const [editing, setEditing] = useState<{ id: string | null; draft: Draft } | null>(null);
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState<Account | null>(null);
  const canEdit = access.can("addCompetitor");

  const rows = useMemo(() => accounts.map((account) => ({ account, stats: accountStats(account, posts, dateRange) }))
    .filter(({ account }) => (platform === "all" || account.platform === platform) && `${account.name} ${account.handle} ${account.category}`.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => {
      const value = (row: typeof a) => sort === "er" ? row.stats.er : sort === "followers" ? row.account.followers : sort === "posts" ? row.stats.posts : row.stats.views;
      return (value(b) ?? -1) - (value(a) ?? -1);
    }), [accounts, posts, dateRange, platform, query, sort]);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    const { draft } = editing;
    const handle = normalizeHandle(draft.handle);
    if (!/^[a-z0-9._]{2,40}$/.test(handle)) { setError("Укажите ник аккаунта: латиница, цифры, точка или подчёркивание, 2–40 символов."); return; }
    if (accounts.some((item) => item.id !== editing.id && item.handle === handle && item.platform === draft.platform)) { setError("Такой аккаунт уже добавлен."); return; }
    const followers = draft.followers.trim() ? parseCount(draft.followers) : null;
    if (draft.followers.trim() && followers === null) { setError("Подписчики: только число, например 24600 или 24,6K."); return; }
    const previous = accounts.find((item) => item.id === editing.id);
    const account: Account = { id: editing.id ?? uid("acc"), handle, name: draft.name.trim() || handle, platform: draft.platform, followers, category: draft.category.trim().slice(0, 60), projectId: draft.projectId || null, own: draft.own, addedAt: previous?.addedAt ?? nowIso() };
    setAccounts((list) => editing.id ? list.map((item) => item.id === editing.id ? account : item) : [...list, account]);
    if (!editing.id) void log({ action: "competitor_added", title: `Добавлен ${account.own ? "свой аккаунт" : "конкурент"} @${handle}`, details: account.platform, targetLink: "/competitors/" });
    toast(editing.id ? "Аккаунт сохранён" : `@${handle} добавлен`);
    setEditing(null); setError("");
  }

  function remove(account: Account) {
    const postIds = new Set(posts.filter((post) => post.accountId === account.id).map((post) => post.id));
    setAccounts((list) => list.filter((item) => item.id !== account.id));
    setPosts((list) => list.filter((post) => post.accountId !== account.id));
    setComments((list) => list.filter((comment) => !postIds.has(comment.postId)));
    void log({ action: "competitor_removed", title: `Удалён аккаунт @${account.handle}`, details: `Вместе с публикациями: ${postIds.size}`, targetLink: "/competitors/" });
    toast(`@${account.handle} удалён вместе с публикациями`);
    setRemoving(null);
  }

  const draft = editing?.draft;
  const set = (patch: Partial<Draft>) => { setEditing((value) => value && { ...value, draft: { ...value.draft, ...patch } }); setError(""); };
  const newDraft = (): Draft => ({ handle: "", name: "", platform: "Instagram", followers: "", category: "", projectId: projects[0]?.id ?? "", own: accounts.length === 0 });

  return <>
    <PageHeading eyebrow="КОГО ИЗУЧАЕМ" title="Аккаунты" description="Ваши аккаунты и конкуренты. Показатели считаются по публикациям, которые вы внесли, за выбранный период.">
      <button className="btn btn-primary" onClick={() => { setEditing({ id: null, draft: newDraft() }); setError(""); }} disabled={!canEdit} title={deniedReason(access.role, "addCompetitor")}><Icon name="plus" size={17}/>Добавить аккаунт</button>
    </PageHeading>
    {accounts.length > 0 && <div className="mb-5 flex flex-wrap items-center gap-3">
      <label className="relative min-w-48 flex-1 sm:max-w-xs"><span className="sr-only">Поиск</span><Icon name="search" size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"/><input className="input !py-2.5 !pl-9 !text-xs" placeholder="Имя, ник или категория" value={query} onChange={(event) => setQuery(event.target.value)}/></label>
      <div className="flex gap-1 rounded-xl bg-surface p-1 ring-1 ring-border" role="group" aria-label="Платформа">{(["all", ...platforms] as const).map((item) => <button key={item} aria-pressed={platform === item} onClick={() => setPlatform(item)} className={`rounded-lg px-3 py-1.5 text-xs font-medium ${platform === item ? "bg-ink text-white" : "text-muted hover:text-ink"}`}>{item === "all" ? "Все" : item}</button>)}</div>
      <label className="ml-auto flex items-center gap-2 text-xs"><span className="text-muted">Сортировка</span><select className="input !w-auto !py-2 !text-xs" value={sort} onChange={(event) => setSort(event.target.value as SortKey)}><option value="views">по просмотрам</option><option value="er">по ER</option><option value="posts">по числу публикаций</option><option value="followers">по подписчикам</option></select></label>
    </div>}
    <Panel className="overflow-hidden">{rows.length ? <div className="relative overflow-x-auto"><table className="w-full min-w-[820px] text-left text-xs">
      <thead className="bg-canvas/60 text-muted"><tr>{["Аккаунт", "Подписчики", "Публикаций", "Просмотры", "ER (просм.)", "Динамика", ""].map((heading, index) => <th key={index} scope="col" className="px-5 py-3.5 font-medium">{heading || <span className="sr-only">Действия</span>}</th>)}</tr></thead>
      <tbody>{rows.map(({ account, stats }) => <tr key={account.id} className="border-t border-border/80 hover:bg-canvas/50">
        <th scope="row" className="px-5 py-4 font-normal"><span className="flex items-center gap-2 font-semibold">{account.name}{account.own && <span className="badge !py-0 text-accent">мой</span>}</span><span className="mt-1 flex items-center gap-2 text-muted"><PlatformBadge platform={account.platform}/>@{account.handle}{account.category && ` · ${account.category}`}</span></th>
        <td className="px-5">{compactNumber(account.followers)}</td>
        <td className="px-5">{stats.posts}<span className="text-muted"> / {stats.total}</span></td>
        <td className="px-5">{stats.postsWithViews ? compactNumber(stats.views) : "—"}</td>
        <td className="px-5 font-semibold">{percent(stats.er)}</td>
        <td className="px-5">{stats.growth === null ? <span className="text-muted">нет данных</span> : <span className={stats.growth >= 0 ? "text-positive" : "text-danger"}>{stats.growth >= 0 ? "+" : ""}{stats.growth.toLocaleString("ru-RU", { maximumFractionDigits: 1 })}%</span>}</td>
        <td className="px-5 text-right whitespace-nowrap"><Link href={`/posts/`} className="btn btn-ghost !min-h-8 !px-2 !py-1 !text-xs">Публикации</Link>{canEdit && <><button className="btn btn-ghost !min-h-8 !px-2 !py-1" aria-label={`Изменить @${account.handle}`} onClick={() => { setEditing({ id: account.id, draft: { handle: account.handle, name: account.name, platform: account.platform, followers: account.followers?.toString() ?? "", category: account.category, projectId: account.projectId ?? "", own: account.own } }); setError(""); }}><Icon name="edit" size={14}/></button><button className="btn btn-ghost !min-h-8 !px-2 !py-1" aria-label={`Удалить @${account.handle}`} onClick={() => setRemoving(account)}><Icon name="trash" size={14}/></button></>}</td>
      </tr>)}</tbody></table></div>
      : <EmptyState title={accounts.length ? "Ничего не найдено" : "Аккаунтов пока нет"} description={accounts.length ? "Измените поиск или фильтр платформы." : "Добавьте свой аккаунт и 2–5 конкурентов из вашей ниши. Затем внесите их публикации — вручную или CSV-файлом."}>{!accounts.length && canEdit && <button className="btn btn-primary" onClick={() => { setEditing({ id: null, draft: newDraft() }); setError(""); }}><Icon name="plus" size={16}/>Добавить первый аккаунт</button>}</EmptyState>}
    </Panel>
    {accounts.length > 0 && <p className="mt-4 text-xs leading-5 text-muted">Период: {formatDateRange(dateRange)}. «Публикаций» — за период / всего. Динамика — изменение просмотров к предыдущему такому же периоду.</p>}

    <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing?.id ? "Изменить аккаунт" : "Новый аккаунт"} description="Ник — как в адресе профиля. Подписчики — текущее число, нужно для ER по подписчикам.">
      {draft && <form onSubmit={save} className="space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="field-label" htmlFor="acc-platform">Платформа</label><select id="acc-platform" className="input" value={draft.platform} onChange={(event) => set({ platform: event.target.value as Platform })}>{platforms.map((item) => <option key={item}>{item}</option>)}</select></div>
          <div><label className="field-label" htmlFor="acc-handle">Ник или ссылка на профиль</label><input id="acc-handle" className="input" placeholder="@brand.account" value={draft.handle} onChange={(event) => set({ handle: event.target.value })}/></div>
          <div><label className="field-label" htmlFor="acc-name">Название</label><input id="acc-name" maxLength={60} className="input" placeholder="Как называть в отчётах" value={draft.name} onChange={(event) => set({ name: event.target.value })}/></div>
          <div><label className="field-label" htmlFor="acc-followers">Подписчики</label><input id="acc-followers" inputMode="numeric" className="input" placeholder="—" value={draft.followers} onChange={(event) => set({ followers: event.target.value })}/></div>
          <div><label className="field-label" htmlFor="acc-category">Категория</label><input id="acc-category" maxLength={60} className="input" placeholder="Например, кофейня" value={draft.category} onChange={(event) => set({ category: event.target.value })}/></div>
          <div><label className="field-label" htmlFor="acc-project">Проект</label><select id="acc-project" className="input" value={draft.projectId} onChange={(event) => set({ projectId: event.target.value })}><option value="">Без проекта</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></div>
        </div>
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={draft.own} onChange={(event) => set({ own: event.target.checked })}/>Это наш аккаунт (не конкурент)</label>
        {error && <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger">{error}</p>}
        <div className="flex justify-end gap-2 border-t border-border pt-4"><button type="button" className="btn btn-secondary" onClick={() => setEditing(null)}>Отмена</button><button type="submit" className="btn btn-primary">Сохранить</button></div>
      </form>}
    </Modal>
    <Modal open={removing !== null} onClose={() => setRemoving(null)} title="Удалить аккаунт?" description={removing ? `@${removing.handle} будет удалён вместе с публикациями (${posts.filter((post) => post.accountId === removing.id).length}) и их комментариями.` : ""}>
      <div className="flex justify-end gap-2"><button className="btn btn-secondary" onClick={() => setRemoving(null)}>Отмена</button><button className="btn btn-primary" onClick={() => removing && remove(removing)}>Удалить</button></div>
    </Modal>
  </>;
}
