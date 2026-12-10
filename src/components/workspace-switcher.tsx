"use client";

import Link from "next/link";
import { Icon } from "./ui";
import { useWorkspaceAccess } from "./workspace-context";

/** Карточка текущего рабочего пространства: название, роль и переключение между пространствами. */
export function WorkspaceSwitcher({ niche, className = "" }: { niche: string; className?: string }) {
  const { mode, workspaces, current, roleLabel, switchWorkspace } = useWorkspaceAccess();
  const shared = mode === "shared";
  return <div className={`rounded-xl border border-border bg-canvas p-3 ${className}`}>
    <div className="flex items-center gap-2.5">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#ece6d7] text-[#73654d]"><Icon name={shared ? "users" : "coffee"} size={20}/></span>
      <div className="min-w-0">
        <p className="truncate text-xs font-semibold" title={current.name}>{current.name}</p>
        <p className="mt-1 truncate text-xs text-muted">{shared ? `${roleLabel}${niche ? ` · ${niche}` : ""}` : niche || "Личные данные"}</p>
      </div>
      <span className={`ml-auto h-1.5 w-1.5 shrink-0 rounded-full ${shared ? "bg-positive" : "bg-accent"}`} title={shared ? "Командное пространство в Supabase" : "Данные хранятся в этом браузере"}/>
    </div>
    {shared && workspaces.length > 1 && <label className="mt-3 block">
      <span className="sr-only">Рабочее пространство</span>
      <select className="input !py-2 !text-xs" value={current.id} onChange={(event) => switchWorkspace(event.target.value)}>
        {workspaces.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>}
    {shared && <Link href="/team/" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline">Команда и пространства<Icon name="arrow-right" size={12}/></Link>}
  </div>;
}
