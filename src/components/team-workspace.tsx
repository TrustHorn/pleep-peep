"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useAuth } from "./auth-context";
import { useWorkspace } from "./app-shell";
import { EmptyState, Icon, Modal, PageHeading, Panel } from "./ui";
import { useWorkspaceAccess } from "./workspace-context";
import { ActivityLogModal } from "./activity-log-modal";
import { supabase } from "@/lib/supabase";
import { accessFor, invitableRoles, isWorkspaceRole, permissionRows, roleLabels, workspaceRoles, type Access, type WorkspaceRole } from "@/lib/permissions";

const accessLabel = (value: Access) => value === true ? "Да" : value === "own" ? "Свой" : "Нет";
const accessStyle = (value: Access) => value === true ? "bg-success-soft text-positive" : value === "own" ? "bg-warning-soft text-warning" : "bg-soft text-muted";

/** Матрица прав из ТЗ (п. 5.2), построенная по тем же правилам, что применяются в приложении. */
export function PermissionMatrix({ highlight }: { highlight?: WorkspaceRole }) {
  return <Panel className="mt-6 overflow-hidden"><div className="border-b border-border px-5 py-4"><h2 className="text-base font-semibold tracking-tight">Матрица прав доступа</h2><p className="mt-1 text-xs text-muted">«Свой» — в пределах назначенного проекта. Права проверяются в базе данных, а не только в интерфейсе.</p></div>
    <div className="relative overflow-x-auto"><table className="w-full min-w-[720px] text-left text-xs"><thead className="bg-canvas/60 text-xs text-muted"><tr><th scope="col" className="px-5 py-3.5 font-medium">Функция</th>{workspaceRoles.map((item) => <th key={item} scope="col" className={`px-3 py-3.5 text-center font-medium ${highlight === item ? "text-ink" : ""}`}>{roleLabels[item]}{highlight === item && <span className="block text-[11px] font-semibold text-accent">это вы</span>}</th>)}</tr></thead>
      <tbody>{permissionRows.map((row) => <tr key={row.feature} className="border-t border-border/80"><th scope="row" className="px-5 py-3.5 font-normal">{row.feature}</th>{workspaceRoles.map((item) => { const value = accessFor(item, row.action); return <td key={item} className={`px-3 text-center ${highlight === item ? "bg-canvas/60" : ""}`}><span className={`rounded-md px-2 py-1 text-xs font-semibold ${accessStyle(value)}`}>{accessLabel(value)}</span></td>; })}</tr>)}</tbody></table></div></Panel>;
}

type MemberRow = { user_id: string; name: string; email: string; avatar_url: string | null; role: string; joined_at: string };
type InviteRow = { id: string; email: string; role: string; created_at: string };

/** Команда в Supabase: настоящие участники, приглашения по почте и роли. */
export function SharedTeam() {
  const { toast } = useWorkspace();
  const { user } = useAuth();
  const access = useWorkspaceAccess();
  const { current, role } = access;
  const isOwner = role === "owner";
  const [members, setMembers] = useState<MemberRow[] | null>(null);
  const [invites, setInvites] = useState<InviteRow[]>([]);
  const [loadError, setLoadError] = useState("");
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<WorkspaceRole>("viewer");
  const [error, setError] = useState("");
  const [logOpen, setLogOpen] = useState(false);
  const [spaceOpen, setSpaceOpen] = useState<"create" | "rename" | "delete" | null>(null);
  const [spaceName, setSpaceName] = useState("");
  const [spaceError, setSpaceError] = useState("");
  const reload = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    let active = true;
    Promise.all([
      supabase.rpc("workspace_member_list", { p_workspace: current.id }),
      supabase.from("workspace_invites").select("id, email, role, created_at").eq("workspace_id", current.id).order("created_at"),
    ]).then(([list, pending]) => {
      if (!active) return;
      if (list.error) { setLoadError(list.error.message); setMembers([]); return; }
      setLoadError("");
      setMembers((list.data ?? []) as MemberRow[]);
      setInvites((pending.data ?? []) as InviteRow[]);
    });
    return () => { active = false; };
  }, [current.id, revision]);

  async function run(action: () => PromiseLike<{ error: { message: string } | null }>, success: string) {
    setBusy(true);
    try {
      const { error } = await action();
      if (error) { toast(error.message); return false; }
      toast(success);
      reload();
      return true;
    } finally { setBusy(false); }
  }

  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)) { setError("Введите корректный адрес почты."); return; }
    if (members?.some((member) => member.email.toLowerCase() === value)) { setError("Этот участник уже в команде."); return; }
    const ok = await run(() => supabase.rpc("workspace_invite", { p_workspace: current.id, p_email: value, p_role: inviteRole }), `Приглашение для ${value} создано`);
    if (ok) { setInviteOpen(false); setEmail(""); setInviteRole("viewer"); setError(""); }
  }

  async function submitSpace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSpaceError("");
    try {
      if (spaceOpen === "create") { await access.createWorkspace(spaceName); toast("Пространство создано, вы его владелец"); }
      if (spaceOpen === "rename") { await access.renameWorkspace(spaceName); toast("Пространство переименовано"); }
      if (spaceOpen === "delete") {
        if (spaceName.trim() !== current.name) { setSpaceError("Название не совпадает."); return; }
        await access.deleteWorkspace(); toast("Пространство удалено");
      }
      setSpaceOpen(null); setSpaceName("");
    } catch (cause) { setSpaceError(cause instanceof Error ? cause.message : "Не удалось выполнить действие."); }
  }

  async function leave() {
    try { await access.leaveWorkspace(); toast("Вы вышли из пространства"); }
    catch (cause) { toast(cause instanceof Error ? cause.message : "Не удалось выйти из пространства."); }
  }

  return <>
    <PageHeading eyebrow="СОВМЕСТНАЯ РАБОТА" title="Команда" description={`Участники пространства «${current.name}» и их права. Ваша роль: ${roleLabels[role]}.`}>
      <button className="btn btn-secondary text-xs" onClick={() => setLogOpen(true)}><Icon name="clock" size={15}/>Журнал действий</button>
      {isOwner && <button className="btn btn-primary" onClick={() => { setInviteOpen(true); setError(""); }}><Icon name="plus" size={17}/>Пригласить</button>}
    </PageHeading>
    <ActivityLogModal open={logOpen} onClose={() => setLogOpen(false)}/>
    {loadError && <p role="alert" className="mb-5 rounded-xl bg-danger-soft px-4 py-3 text-xs text-danger">{loadError}</p>}
    <Panel className="overflow-hidden"><div className="relative overflow-x-auto"><table className="w-full min-w-[640px] text-left text-xs"><thead className="bg-canvas/60 text-xs text-muted"><tr>{["Участник", "Роль", "Статус", ""].map((heading, i) => <th key={i} scope="col" className="px-5 py-3.5 font-medium">{heading || <span className="sr-only">Действия</span>}</th>)}</tr></thead>
      <tbody>
        {members === null && <tr><td colSpan={4} className="px-5 py-8 text-center text-muted" role="status">Загружаем участников…</td></tr>}
        {members?.map((member) => {
          const memberRole = isWorkspaceRole(member.role) ? member.role : "viewer";
          const self = member.user_id === user?.id;
          return <tr key={member.user_id} className="border-t border-border/80">
            <th scope="row" className="px-5 py-4 font-normal"><Link href={self ? "/profile/" : `/u/?id=${member.user_id}`} className="block font-semibold hover:text-accent hover:underline">{member.name}{self && <span className="ml-1.5 text-muted">(вы)</span>}</Link><span className="text-xs text-muted">{member.email}</span></th>
            <td className="px-5">{isOwner && memberRole !== "owner"
              ? <><label className="sr-only" htmlFor={`role-${member.user_id}`}>Роль {member.name}</label><select id={`role-${member.user_id}`} disabled={busy} className="input !w-auto !py-2 !text-xs" value={memberRole} onChange={(event) => run(() => supabase.rpc("workspace_set_role", { p_workspace: current.id, p_user: member.user_id, p_role: event.target.value }), `Роль ${member.name}: ${roleLabels[event.target.value as WorkspaceRole]}`)}>{invitableRoles.map((item) => <option key={item} value={item}>{roleLabels[item]}</option>)}</select></>
              : <span className="font-medium">{roleLabels[memberRole]}</span>}</td>
            <td className="px-5"><span className="rounded-full bg-success-soft px-2.5 py-1 text-xs font-semibold text-positive">Активен</span></td>
            <td className="px-5 text-right">{memberRole !== "owner" && (isOwner || self) && <button disabled={busy} className="btn btn-ghost !min-h-8 !px-2.5 !py-1.5 !text-xs" aria-label={self ? "Выйти из пространства" : `Удалить ${member.name}`} title={self ? "Выйти из пространства" : "Удалить из команды"} onClick={() => self ? leave() : run(() => supabase.rpc("workspace_remove_member", { p_workspace: current.id, p_user: member.user_id }), `${member.name} убран из команды`)}><Icon name={self ? "arrow-right" : "trash"} size={14}/></button>}</td>
          </tr>;
        })}
        {invites.map((item) => <tr key={item.id} className="border-t border-border/80">
          <th scope="row" className="px-5 py-4 font-normal"><span className="block font-semibold">{item.email}</span><span className="text-xs text-muted">Войдёт с этой почтой — и сразу окажется в команде</span></th>
          <td className="px-5 font-medium">{isWorkspaceRole(item.role) ? roleLabels[item.role] : item.role}</td>
          <td className="px-5"><span className="rounded-full bg-warning-soft px-2.5 py-1 text-xs font-semibold text-warning">Приглашён</span></td>
          <td className="px-5 text-right">{isOwner && <button disabled={busy} className="btn btn-ghost !min-h-8 !px-2.5 !py-1.5 !text-xs" aria-label={`Отменить приглашение ${item.email}`} onClick={() => run(() => supabase.rpc("workspace_cancel_invite", { p_invite: item.id }), "Приглашение отменено")}><Icon name="close" size={14}/></button>}</td>
        </tr>)}
      </tbody></table></div>
      {members?.length === 1 && !invites.length && <div className="border-t border-border p-5"><EmptyState title="Вы пока один" description={isOwner ? "Пригласите коллег по почте: после регистрации или входа с этой почтой они попадут в команду с выбранной ролью." : "Владелец ещё никого не пригласил."}/></div>}
    </Panel>

    <PermissionMatrix highlight={role}/>

    <Panel className="mt-6 p-6">
      <h2 className="text-base font-semibold tracking-tight">Рабочие пространства</h2>
      <p className="mt-1 text-xs leading-6 text-muted">Данные разных пространств изолированы: участники одного не видят проекты, конкурентов и отчёты другого. Переключиться можно в боковом меню.</p>
      <ul className="mt-4 space-y-2 text-xs">{access.workspaces.map((item) => <li key={item.id} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-canvas px-4 py-3"><span><b>{item.name}</b> <span className="text-muted">· {roleLabels[item.role]}</span></span>{item.id === current.id ? <span className="badge">текущее</span> : <button className="btn btn-ghost !min-h-8 !py-1.5 !text-xs" onClick={() => access.switchWorkspace(item.id)}>Открыть</button>}</li>)}</ul>
      <div className="mt-4 flex flex-wrap gap-2">
        <button className="btn btn-secondary text-xs" onClick={() => { setSpaceOpen("create"); setSpaceName(""); setSpaceError(""); }}><Icon name="plus" size={15}/>Новое пространство</button>
        {isOwner && <button className="btn btn-secondary text-xs" onClick={() => { setSpaceOpen("rename"); setSpaceName(current.name); setSpaceError(""); }}><Icon name="edit" size={15}/>Переименовать</button>}
        {isOwner && <button className="btn btn-ghost text-xs text-danger" onClick={() => { setSpaceOpen("delete"); setSpaceName(""); setSpaceError(""); }}><Icon name="trash" size={15}/>Удалить пространство</button>}
      </div>
    </Panel>

    <Modal open={inviteOpen} onClose={() => setInviteOpen(false)} title="Пригласить участника" description="Письмо не отправляется: сообщите коллеге, чтобы он вошёл или зарегистрировался с этой почтой.">
      <form onSubmit={invite} className="space-y-5" noValidate>
        <div><label htmlFor="invite-email" className="field-label">Почта</label><input id="invite-email" type="email" className="input" value={email} onChange={(event) => { setEmail(event.target.value); setError(""); }} placeholder="colleague@company.com"/></div>
        <div><label htmlFor="invite-role" className="field-label">Роль</label><select id="invite-role" className="input" value={inviteRole} onChange={(event) => setInviteRole(event.target.value as WorkspaceRole)}>{invitableRoles.map((item) => <option key={item} value={item}>{roleLabels[item]}</option>)}</select></div>
        {error && <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger">{error}</p>}
        <div className="flex justify-end gap-2 border-t border-border pt-5"><button type="button" className="btn btn-secondary" onClick={() => setInviteOpen(false)}>Отмена</button><button type="submit" disabled={busy} className="btn btn-primary">Пригласить</button></div>
      </form>
    </Modal>

    <Modal open={spaceOpen !== null} onClose={() => setSpaceOpen(null)} title={spaceOpen === "create" ? "Новое пространство" : spaceOpen === "rename" ? "Переименовать пространство" : "Удалить пространство"} description={spaceOpen === "delete" ? `Будут удалены все данные «${current.name}» для всех участников. Введите название пространства, чтобы подтвердить.` : spaceOpen === "create" ? "Вы станете владельцем и сможете пригласить команду." : undefined}>
      <form onSubmit={submitSpace} className="space-y-5" noValidate>
        <div><label htmlFor="space-name" className="field-label">Название</label><input id="space-name" className="input" maxLength={80} value={spaceName} onChange={(event) => { setSpaceName(event.target.value); setSpaceError(""); }} placeholder={spaceOpen === "delete" ? current.name : "Например, Кофейня SLOW"}/></div>
        {spaceError && <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger">{spaceError}</p>}
        <div className="flex justify-end gap-2 border-t border-border pt-5"><button type="button" className="btn btn-secondary" onClick={() => setSpaceOpen(null)}>Отмена</button><button type="submit" className={`btn ${spaceOpen === "delete" ? "btn-secondary text-danger" : "btn-primary"}`}>{spaceOpen === "create" ? "Создать" : spaceOpen === "rename" ? "Сохранить" : "Удалить навсегда"}</button></div>
      </form>
    </Modal>
  </>;
}
