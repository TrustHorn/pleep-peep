"use client";

import Link from "next/link";
import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useAuth, useUserState } from "@/components/auth-context";
import { Icon, PageHeading, Panel } from "@/components/ui";
import { demoProjects } from "@/lib/demo-data";
import { initialAccounts } from "@/components/competitor-context";
import { demoMembers, type Member } from "@/lib/demo-data";

export default function ProfilePage() {
  const { user, updateProfile, updateAvatar } = useAuth();
  const [projects] = useUserState("projects", demoProjects);
  const [competitors] = useUserState("competitors", initialAccounts);
  const [, setMembers] = useUserState<Member[]>("team", demoMembers);
  const [draft, setDraft] = useState<Partial<{ name: string; email: string; language: string }>>({});
  const profile = { name: draft.name ?? user?.name ?? "", email: draft.email ?? user?.email ?? "", language: draft.language ?? user?.language ?? "ru" };
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const initials = (user?.name ?? "?").trim().split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase();

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const result = await updateProfile(profile);
      setMembers((members) => members.map((member) => member.role === "Владелец" ? { ...member, name: profile.name.trim(), email: result.emailPending ? user.email : profile.email.trim().toLowerCase() } : member));
      setDraft({});
      setNotice(result.emailPending ? "Имя сохранено. Подтвердите новый адрес по ссылке из письма." : "Изменения профиля сохранены.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось сохранить профиль.");
    } finally { setSaving(false); }
  }

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploading(true); setError(""); setNotice("");
    try { await updateAvatar(file); setNotice("Аватар обновлён."); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Не удалось загрузить аватар."); }
    finally { setUploading(false); }
  }

  if (!user) return <Panel className="p-8"><h1 className="text-xl font-semibold">Войдите в аккаунт</h1><p className="mt-2 text-sm text-muted">Профиль и данные рабочего пространства доступны после входа.</p><Link href="/login" className="btn btn-primary mt-5">Войти</Link></Panel>;

  return <>
    <PageHeading eyebrow="АККАУНТ" title="Мой профиль" description="Личные данные и обзор вашего рабочего пространства."/>
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(300px,.8fr)]">
      <Panel className="p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-5 border-b border-border pb-6">
          <button type="button" onClick={() => fileInput.current?.click()} disabled={uploading} aria-label="Изменить аватар" className="group relative flex h-20 w-20 items-center justify-center overflow-hidden rounded-full bg-soft text-lg font-semibold text-ink ring-4 ring-canvas">
            {user.avatarUrl ? <img src={user.avatarUrl} alt="Аватар профиля" className="h-full w-full object-cover"/> : initials}
            <span className="absolute inset-x-0 bottom-0 bg-black/55 py-1 text-center text-[9px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100">Изменить</span>
          </button>
          <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" onChange={upload}/>
          <div><h2 className="text-lg font-semibold">{user.name}</h2><p className="mt-1 text-xs text-muted">{user.email}</p><p className="mt-2 text-[10px] text-muted">{uploading ? "Загружаем аватар…" : "Нажмите на фото, чтобы выбрать аватар · до 5 МБ"}</p></div>
        </div>
        <form onSubmit={save} className="mt-6 space-y-4" noValidate>
          <div><label htmlFor="profile-name" className="field-label">Имя</label><input id="profile-name" className="input" autoComplete="name" value={profile.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })}/></div>
          <div><label htmlFor="profile-email" className="field-label">Электронная почта</label><input id="profile-email" className="input" type="email" autoComplete="email" value={profile.email} onChange={(event) => setDraft({ ...draft, email: event.target.value })}/><p className="mt-1.5 text-[10px] text-muted">При смене адреса подтвердите его по письму от Supabase.</p></div>
          <div><label htmlFor="profile-language" className="field-label">Язык интерфейса</label><select id="profile-language" className="input" value={profile.language} onChange={(event) => setDraft({ ...draft, language: event.target.value })}><option value="ru">Русский</option><option value="en" disabled>English (скоро)</option></select></div>
          {error && <p role="alert" className="rounded-xl bg-[#fff0eb] px-3 py-2 text-xs text-[#ad503b]">{error}</p>}
          {notice && <p role="status" className="rounded-xl bg-soft px-3 py-2 text-xs text-ink">{notice}</p>}
          <button type="submit" disabled={saving} className="btn btn-primary">{saving ? "Сохраняем…" : "Сохранить профиль"}</button>
        </form>
      </Panel>

      <div className="space-y-5">
        <Panel className="p-6"><p className="section-kicker">РАБОЧЕЕ ПРОСТРАНСТВО</p><h2 className="mt-2 text-base font-semibold">Ваши данные</h2>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-canvas p-4"><p className="text-2xl font-semibold">{projects.length}</p><p className="mt-1 text-[11px] text-muted">проектов</p></div>
            <div className="rounded-2xl bg-canvas p-4"><p className="text-2xl font-semibold">{competitors.length}</p><p className="mt-1 text-[11px] text-muted">конкурентов</p></div>
          </div>
          <p className="mt-5 text-xs leading-6 text-muted">Ваши проекты, календарь, заметки, настройки, избранное и черновики привязаны к аккаунту и доступны после входа на любом устройстве.</p>
        </Panel>
        <Panel className="p-6"><p className="section-kicker">АККАУНТ</p><dl className="mt-4 space-y-3 text-xs"><div className="flex justify-between gap-3"><dt className="text-muted">Создан</dt><dd>{new Date(user.createdAt).toLocaleDateString("ru-RU", { year: "numeric", month: "long", day: "numeric" })}</dd></div><div className="flex justify-between gap-3"><dt className="text-muted">ID аккаунта</dt><dd className="max-w-[180px] truncate font-mono text-[10px]" title={user.id}>{user.id}</dd></div></dl><Link href="/settings" className="mt-5 inline-flex items-center gap-2 text-xs font-semibold text-accent">Настройки рабочего пространства<Icon name="arrow-up-right" size={14}/></Link></Panel>
      </div>
    </div>
  </>;
}
