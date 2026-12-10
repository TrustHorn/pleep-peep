"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useWorkspace } from "@/components/app-shell";
import { PageHeading, Panel } from "@/components/ui";
import { useWorkspaceAccess, useWorkspaceState } from "@/components/workspace-context";
import { deniedReason, roleLabels } from "@/lib/permissions";
import { DEFAULT_SETTINGS, type WorkspaceSettings } from "@/lib/workspace-settings";


export default function SettingsPage() {
  const { toast } = useWorkspace();
  const access = useWorkspaceAccess();
  const [saved, setSaved] = useWorkspaceState<WorkspaceSettings>("workspace-settings", DEFAULT_SETTINGS);
  const [name, setName] = useState(access.current.name);
  const [niche, setNiche] = useState(saved.niche ?? "");
  const [busy, setBusy] = useState(false);
  const canEdit = access.can("editSettings");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (name.trim().length < 2) { toast("Название — не менее 2 символов"); return; }
    setBusy(true);
    try {
      if (access.mode === "shared" && name.trim() !== access.current.name) await access.renameWorkspace(name);
      setSaved({ ...DEFAULT_SETTINGS, ...saved, niche: niche.trim().slice(0, 80) });
      toast("Настройки пространства сохранены");
    } catch (cause) { toast(cause instanceof Error ? cause.message : "Не удалось сохранить"); }
    finally { setBusy(false); }
  }

  return <>
    <PageHeading eyebrow="ВАШЕ ПРОСТРАНСТВО" title="Настройки" description="Параметры рабочего пространства. Менять их может владелец."/>
    <div className="grid gap-5 xl:grid-cols-2">
      <Panel className="p-6"><p className="section-kicker">ПРОФИЛЬ</p><h2 className="mt-2 text-base font-semibold tracking-tight">Личные данные</h2><p className="mt-1 text-xs text-muted">Имя, почта, язык и аватар — в профиле.</p><Link href="/profile/" className="btn btn-secondary mt-4 text-xs">Открыть профиль</Link></Panel>
      <Panel className="p-6"><p className="section-kicker">ПРОСТРАНСТВО</p><h2 className="mt-2 text-base font-semibold tracking-tight">«{access.current.name}»</h2><p className="mt-1 text-xs text-muted">Ваша роль: {roleLabels[access.role]}</p>
        <form onSubmit={save} className="mt-5 space-y-4">
          <div><label htmlFor="set-name" className="field-label">Название пространства</label><input id="set-name" className="input" maxLength={80} value={name} disabled={!canEdit} onChange={(event) => setName(event.target.value)}/></div>
          <div><label htmlFor="set-niche" className="field-label">Ниша</label><input id="set-niche" className="input" maxLength={80} placeholder="Например, кофейня в Алматы" value={niche} disabled={!canEdit} onChange={(event) => setNiche(event.target.value)}/><p className="mt-1.5 text-xs text-muted">Показывается в боковом меню и помогает AI точнее предлагать идеи.</p></div>
          <button type="submit" className="btn btn-primary" disabled={!canEdit || busy} title={deniedReason(access.role, "editSettings")}>{busy ? "Сохраняем…" : "Сохранить"}</button>
        </form>
      </Panel>
      <Panel className="p-6 xl:col-span-2"><h2 className="text-base font-semibold tracking-tight">Команда и данные</h2><p className="mt-2 text-xs leading-6 text-muted">Участники, роли, приглашения и удаление пространства — на странице <Link href="/team/" className="font-semibold text-accent">«Команда»</Link>. Журнал действий хранится в базе и доступен всем участникам. Условия хранения данных — в <Link href="/terms/" className="font-semibold text-accent">политике конфиденциальности</Link>.</p></Panel>
    </div>
  </>;
}
