"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useAuth } from "@/components/auth-context";
import { useWorkspace } from "@/components/app-shell";
import { Icon, Modal, Panel } from "@/components/ui";
import { ProfileBody, ProfileHeader } from "@/components/profile-view";
import { authErrorMessage, supabase } from "@/lib/supabase";
import { downloadText } from "@/lib/data";
import { accentPresets, bannerPresets, cleanSocials, isHex, socialLabels, socialUrl, timezones, type ProfileView, type Socials } from "@/lib/profile";

type Tab = "profile" | "account" | "privacy";
type Draft = { name: string; bio: string; city: string; timezone: string; status: string; accent: string; bannerColor: string; socials: Socials };

export default function ProfilePage() {
  return <Suspense fallback={<p role="status" className="py-16 text-center text-xs text-muted">Загружаем профиль…</p>}><Profile/></Suspense>;
}

function Profile() {
  const { user } = useAuth();
  const [view, setView] = useState<ProfileView | null>(null);
  const [loadError, setLoadError] = useState("");
  // Ссылка из меню аккаунта ведёт сразу на нужную вкладку: /profile/?tab=account.
  const wanted = useSearchParams().get("tab");
  const linkedTab: Tab = wanted === "account" || wanted === "privacy" ? wanted : "profile";
  const [tab, setTab] = useState<Tab>(linkedTab);
  const [seenLink, setSeenLink] = useState(linkedTab);
  if (seenLink !== linkedTab) { setSeenLink(linkedTab); setTab(linkedTab); }
  const [editing, setEditing] = useState(false);
  const userId = user?.id;

  const load = useCallback(async () => {
    if (!userId) return;
    const { data, error } = await supabase.rpc("profile_view", { p_user: userId });
    if (error) setLoadError(error.message); else { setView(data as ProfileView); setLoadError(""); }
  }, [userId]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);

  if (!user) return null;
  return <>
    <div className="mb-5 flex flex-wrap gap-1 rounded-2xl bg-surface p-1 ring-1 ring-border sm:w-fit" role="tablist" aria-label="Разделы профиля">
      {([["profile", "Профиль", "user"], ["account", "Аккаунт и безопасность", "lock"], ["privacy", "Приватность", "shield"]] as const).map(([id, label, icon]) => <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold ${tab === id ? "bg-ink text-white" : "text-muted hover:text-ink"}`}><Icon name={icon} size={15}/>{label}</button>)}
    </div>
    {loadError && <p role="alert" className="mb-4 rounded-xl bg-warning-soft px-4 py-3 text-xs text-warning">Расширенный профиль недоступен: {loadError}</p>}
    {tab === "profile" && (view ? <>
      <ProfileHeader profile={view} online><button className="btn btn-primary" onClick={() => setEditing(true)}><Icon name="edit" size={15}/>Редактировать профиль</button><Link href={`/u/?id=${view.id}`} className="btn btn-secondary">Как видят коллеги</Link></ProfileHeader>
      <ProfileBody profile={view} online self/>
      {editing && <ProfileEditor view={view} onClose={() => setEditing(false)} onSaved={load}/>}
    </> : !loadError && <p role="status" className="py-16 text-center text-xs text-muted">Загружаем профиль…</p>)}
    {tab === "account" && <AccountSettings/>}
    {tab === "privacy" && <PrivacySettings view={view} onSaved={load}/>}
  </>;
}

/* ---------- Редактор профиля ---------- */
function ProfileEditor({ view, onClose, onSaved }: { view: ProfileView; onClose: () => void; onSaved: () => Promise<void> }) {
  const { user, updateProfile, updateAvatar } = useAuth();
  const { toast } = useWorkspace();
  const [draft, setDraft] = useState<Draft>({ name: view.name, bio: view.bio ?? "", city: view.city ?? "", timezone: view.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone, status: view.status_text ?? "", accent: view.accent_color ?? accentPresets[0], bannerColor: view.banner_color ?? bannerPresets[0], socials: view.socials ?? {} });
  const [bannerUrl, setBannerUrl] = useState(view.banner_url);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"" | "save" | "avatar" | "banner">("");
  const avatarInput = useRef<HTMLInputElement>(null);
  const bannerInput = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<Draft>) => { setDraft((value) => ({ ...value, ...patch })); setError(""); };
  const zones = timezones();

  async function uploadAvatar(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; event.target.value = "";
    if (!file) return;
    setBusy("avatar");
    try { await updateAvatar(file); await onSaved(); toast("Аватар обновлён"); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Не удалось загрузить аватар."); }
    finally { setBusy(""); }
  }

  async function uploadBanner(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; event.target.value = "";
    if (!file || !user) return;
    if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type)) { setError("Баннер: JPEG, PNG, WebP или GIF."); return; }
    if (file.size > 5 * 1024 * 1024) { setError("Баннер не больше 5 МБ."); return; }
    setBusy("banner");
    const extension = file.type.split("/")[1].replace("jpeg", "jpg");
    const path = `${user.id}/banner.${extension}`;
    const bucket = supabase.storage.from("profile-banners");
    const { error: uploadError } = await bucket.upload(path, file, { upsert: true, contentType: file.type, cacheControl: "3600" });
    if (uploadError) { setBusy(""); setError(authErrorMessage(uploadError)); return; }
    const { data: existing } = await bucket.list(user.id);
    const stale = (existing ?? []).map((item) => `${user.id}/${item.name}`).filter((name) => name !== path);
    if (stale.length) await bucket.remove(stale);
    const url = `${bucket.getPublicUrl(path).data.publicUrl}?v=${Date.now()}`;
    const { error: saveError } = await supabase.from("profiles").update({ banner_url: url }).eq("id", user.id);
    setBusy("");
    if (saveError) { setError(saveError.message); return; }
    setBannerUrl(url); await onSaved(); toast("Баннер обновлён");
  }

  async function removeBanner() {
    if (!user) return;
    const { error: saveError } = await supabase.from("profiles").update({ banner_url: null }).eq("id", user.id);
    if (saveError) { setError(saveError.message); return; }
    const { data: existing } = await supabase.storage.from("profile-banners").list(user.id);
    if (existing?.length) await supabase.storage.from("profile-banners").remove(existing.map((item) => `${user.id}/${item.name}`));
    setBannerUrl(null); await onSaved();
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    if (draft.name.trim().length < 2) { setError("Имя — не менее 2 символов."); return; }
    if (draft.bio.length > 300) { setError("«О себе» — не длиннее 300 символов."); return; }
    if (!isHex(draft.accent) || !isHex(draft.bannerColor)) { setError("Цвет — в формате #rrggbb."); return; }
    const bad = (Object.keys(socialLabels) as (keyof Socials)[]).find((key) => draft.socials[key]?.trim() && !socialUrl(key, draft.socials[key]));
    if (bad) { setError(`${socialLabels[bad]}: укажите ник или ссылку на профиль.`); return; }
    setBusy("save");
    try {
      if (draft.name.trim() !== user.name) await updateProfile({ name: draft.name, email: user.email, language: user.language });
      const { error: saveError } = await supabase.from("profiles").update({
        bio: draft.bio.trim() || null, city: draft.city.trim() || null, timezone: draft.timezone || null, status_text: draft.status.trim().slice(0, 80) || null,
        accent_color: draft.accent, banner_color: draft.bannerColor, socials: cleanSocials(draft.socials),
      }).eq("id", user.id);
      if (saveError) throw new Error(saveError.message);
      await onSaved();
      toast("Профиль сохранён");
      onClose();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Не удалось сохранить."); }
    finally { setBusy(""); }
  }

  const preview = { ...view, name: draft.name || view.name, status_text: draft.status || null, accent_color: draft.accent, banner_color: draft.bannerColor, banner_url: bannerUrl };
  return <Modal open onClose={onClose} title="Редактировать профиль" description="Профиль видят только коллеги по вашим рабочим пространствам.">
    <form onSubmit={save} className="space-y-5" noValidate>
      <div className="pointer-events-none origin-top scale-[.92]"><ProfileHeader profile={preview}/></div>
      <div className="flex flex-wrap gap-2">
        <input ref={avatarInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" onChange={uploadAvatar}/>
        <input ref={bannerInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" onChange={uploadBanner}/>
        <button type="button" className="btn btn-secondary text-xs" disabled={busy !== ""} onClick={() => avatarInput.current?.click()}><Icon name="user" size={15}/>{busy === "avatar" ? "Загружаем…" : "Сменить аватар"}</button>
        <button type="button" className="btn btn-secondary text-xs" disabled={busy !== ""} onClick={() => bannerInput.current?.click()}><Icon name="file" size={15}/>{busy === "banner" ? "Загружаем…" : "Загрузить баннер"}</button>
        {bannerUrl && <button type="button" className="btn btn-ghost text-xs" onClick={removeBanner}>Убрать картинку баннера</button>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className="field-label" htmlFor="pe-name">Имя</label><input id="pe-name" className="input" maxLength={60} value={draft.name} onChange={(event) => set({ name: event.target.value })}/></div>
        <div><label className="field-label" htmlFor="pe-status">Статус</label><input id="pe-status" className="input" maxLength={80} placeholder="Например, монтирую до 15:00" value={draft.status} onChange={(event) => set({ status: event.target.value })}/></div>
      </div>
      <div><label className="field-label" htmlFor="pe-bio">О себе <span className="font-normal text-muted">· {draft.bio.length}/300</span></label><textarea id="pe-bio" className="input min-h-24" maxLength={300} placeholder="Чем занимаетесь в команде, какие форматы любите снимать" value={draft.bio} onChange={(event) => set({ bio: event.target.value })}/></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className="field-label" htmlFor="pe-city">Город</label><input id="pe-city" className="input" maxLength={60} value={draft.city} onChange={(event) => set({ city: event.target.value })}/></div>
        <div><label className="field-label" htmlFor="pe-tz">Часовой пояс</label><select id="pe-tz" className="input" value={draft.timezone} onChange={(event) => set({ timezone: event.target.value })}>{zones.map((zone) => <option key={zone} value={zone}>{zone.replace(/_/g, " ")}</option>)}</select></div>
      </div>
      <fieldset><legend className="field-label">Цвет акцента</legend><div className="flex flex-wrap items-center gap-2">{accentPresets.map((color) => <button key={color} type="button" aria-label={`Цвет ${color}`} aria-pressed={draft.accent === color} onClick={() => set({ accent: color })} className={`h-8 w-8 rounded-full ring-offset-2 ring-offset-surface ${draft.accent === color ? "ring-2 ring-ink" : ""}`} style={{ background: color }}/>)}<input type="color" aria-label="Свой цвет акцента" value={draft.accent} onChange={(event) => set({ accent: event.target.value })} className="h-8 w-10 cursor-pointer rounded-lg border border-border bg-transparent"/></div></fieldset>
      <fieldset><legend className="field-label">Цвет баннера <span className="font-normal text-muted">· если нет картинки</span></legend><div className="flex flex-wrap items-center gap-2">{bannerPresets.map((color) => <button key={color} type="button" aria-label={`Баннер ${color}`} aria-pressed={draft.bannerColor === color} onClick={() => set({ bannerColor: color })} className={`h-8 w-12 rounded-lg ring-offset-2 ring-offset-surface ${draft.bannerColor === color ? "ring-2 ring-ink" : ""}`} style={{ background: color }}/>)}<input type="color" aria-label="Свой цвет баннера" value={draft.bannerColor} onChange={(event) => set({ bannerColor: event.target.value })} className="h-8 w-10 cursor-pointer rounded-lg border border-border bg-transparent"/></div></fieldset>
      <fieldset><legend className="field-label">Ссылки</legend><div className="grid gap-3 sm:grid-cols-2">{(Object.keys(socialLabels) as (keyof Socials)[]).map((key) => <label key={key} className="block"><span className="mb-1 block text-xs text-muted">{socialLabels[key]}</span><input className="input" placeholder={key === "website" ? "example.com" : "@ник"} value={draft.socials[key] ?? ""} onChange={(event) => set({ socials: { ...draft.socials, [key]: event.target.value } })}/></label>)}</div></fieldset>
      {error && <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger">{error}</p>}
      <div className="flex justify-end gap-2 border-t border-border pt-4"><button type="button" className="btn btn-secondary" onClick={onClose}>Отмена</button><button type="submit" disabled={busy !== ""} className="btn btn-primary">{busy === "save" ? "Сохраняем…" : "Сохранить"}</button></div>
    </form>
  </Modal>;
}

/* ---------- Аккаунт и безопасность ---------- */
function AccountSettings() {
  const router = useRouter();
  const { user, updateProfile, logout } = useAuth();
  const { toast } = useWorkspace();
  const [email, setEmail] = useState(user?.email ?? "");
  const [passwords, setPasswords] = useState({ current: "", next: "", repeat: "" });
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string; area: string } | null>(null);
  const [busy, setBusy] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  if (!user) return null;
  const note = (area: string) => message?.area === area ? <p role={message.kind === "error" ? "alert" : "status"} className={`rounded-xl px-3 py-2 text-xs ${message.kind === "error" ? "bg-danger-soft text-danger" : "bg-success-soft text-positive"}`}>{message.text}</p> : null;

  async function changeEmail(event: FormEvent) {
    event.preventDefault(); if (!user) return;
    setBusy("email");
    try { const result = await updateProfile({ name: user.name, email, language: user.language }); setMessage({ kind: "ok", area: "email", text: result.emailPending ? `Письмо со ссылкой отправлено на ${email.trim()}. До подтверждения действует старая почта.` : "Почта не изменилась." }); }
    catch (cause) { setMessage({ kind: "error", area: "email", text: cause instanceof Error ? cause.message : "Не удалось сменить почту." }); }
    finally { setBusy(""); }
  }

  async function changePassword(event: FormEvent) {
    event.preventDefault(); if (!user) return;
    if (passwords.next.length < 8) { setMessage({ kind: "error", area: "password", text: "Новый пароль — не менее 8 символов." }); return; }
    if (passwords.next !== passwords.repeat) { setMessage({ kind: "error", area: "password", text: "Пароли не совпадают." }); return; }
    setBusy("password");
    const { error: checkError } = await supabase.auth.signInWithPassword({ email: user.email, password: passwords.current });
    if (checkError) { setBusy(""); setMessage({ kind: "error", area: "password", text: "Текущий пароль неверный." }); return; }
    const { error } = await supabase.auth.updateUser({ password: passwords.next });
    setBusy("");
    if (error) { setMessage({ kind: "error", area: "password", text: authErrorMessage(error) }); return; }
    setPasswords({ current: "", next: "", repeat: "" });
    setMessage({ kind: "ok", area: "password", text: "Пароль изменён." });
  }

  async function signOutEverywhere() {
    setBusy("global");
    const { error } = await supabase.auth.signOut({ scope: "global" });
    setBusy("");
    if (error) { toast(authErrorMessage(error)); return; }
    router.replace("/login/");
  }

  async function exportData() {
    if (!user) return;
    setBusy("export");
    const [profile, settings, messages, tickets] = await Promise.all([
      supabase.rpc("profile_view", { p_user: user.id }),
      supabase.from("user_data").select("key, value, updated_at").eq("user_id", user.id),
      supabase.from("chat_messages").select("body, created_at, edited_at, channel_id").eq("author_id", user.id).order("created_at"),
      supabase.from("support_tickets").select("subject, topic, message, status, created_at").eq("author_id", user.id),
    ]);
    setBusy("");
    downloadText(`pleep-peep-мои-данные-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ exported_at: new Date().toISOString(), account: { id: user.id, email: user.email, created_at: user.createdAt }, profile: profile.data, personal_settings: settings.data ?? [], chat_messages: messages.data ?? [], support_tickets: tickets.data ?? [] }, null, 2), "application/json");
    toast("Данные скачаны");
  }

  async function deleteAccount() {
    setBusy("delete");
    const { data, error } = await supabase.functions.invoke("account", { body: { action: "delete", confirm } });
    if (error || !data?.ok) {
      const context = (error as { context?: Response } | null)?.context;
      const text = context && typeof context.json === "function" ? await context.json().then((body: { error?: string }) => body.error).catch(() => null) : null;
      setBusy(""); setMessage({ kind: "error", area: "delete", text: text ?? error?.message ?? "Не удалось удалить аккаунт." }); return;
    }
    await logout().catch(() => undefined);
    router.replace("/");
  }

  return <div className="grid gap-5 xl:grid-cols-2">
    <Panel className="p-6"><h2 className="text-base font-semibold">Почта</h2><p className="mt-1 text-xs text-muted">Новый адрес нужно подтвердить по ссылке из письма.</p>
      <form onSubmit={changeEmail} className="mt-4 space-y-3"><input type="email" className="input" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)}/>{note("email")}<button className="btn btn-primary" disabled={busy !== "" || email.trim().toLowerCase() === user.email.toLowerCase()}>{busy === "email" ? "Отправляем…" : "Сменить почту"}</button></form>
    </Panel>
    <Panel className="p-6"><h2 className="text-base font-semibold">Пароль</h2><p className="mt-1 text-xs text-muted">Для смены нужен текущий пароль. Забыли? <Link href="/reset-password/" className="font-semibold text-accent">Восстановить по почте</Link></p>
      <form onSubmit={changePassword} className="mt-4 space-y-3">
        <input type="password" className="input" autoComplete="current-password" placeholder="Текущий пароль" value={passwords.current} onChange={(event) => setPasswords({ ...passwords, current: event.target.value })}/>
        <div className="grid gap-3 sm:grid-cols-2"><input type="password" className="input" autoComplete="new-password" placeholder="Новый пароль" value={passwords.next} onChange={(event) => setPasswords({ ...passwords, next: event.target.value })}/><input type="password" className="input" autoComplete="new-password" placeholder="Повторите" value={passwords.repeat} onChange={(event) => setPasswords({ ...passwords, repeat: event.target.value })}/></div>
        {note("password")}<button className="btn btn-primary" disabled={busy !== "" || !passwords.current}>{busy === "password" ? "Меняем…" : "Сменить пароль"}</button>
      </form>
    </Panel>
    <Panel className="p-6"><h2 className="text-base font-semibold">Сеансы</h2><p className="mt-1 text-xs leading-5 text-muted">Если вы входили с чужого компьютера, выйдите со всех устройств — понадобится войти заново.</p><button className="btn btn-secondary mt-4" disabled={busy !== ""} onClick={signOutEverywhere}><Icon name="lock" size={15}/>{busy === "global" ? "Выходим…" : "Выйти на всех устройствах"}</button></Panel>
    <Panel className="p-6"><h2 className="text-base font-semibold">Мои данные</h2><p className="mt-1 text-xs leading-5 text-muted">Профиль, личные настройки, ваши сообщения в чате и обращения в поддержку — одним файлом JSON.</p><button className="btn btn-secondary mt-4" disabled={busy !== ""} onClick={exportData}><Icon name="download" size={15}/>{busy === "export" ? "Собираем…" : "Скачать мои данные"}</button></Panel>
    <Panel className="p-6 xl:col-span-2"><h2 className="text-base font-semibold text-danger">Удаление аккаунта</h2><p className="mt-1 text-xs leading-5 text-muted">Удалятся профиль, личные настройки, ваши сообщения и пространства, где вы единственный участник. Если вы владелец команды с участниками — сначала удалите пространство или участников на странице «Команда».</p>{note("delete")}<button className="btn btn-secondary mt-4 text-danger" onClick={() => { setDeleteOpen(true); setConfirm(""); }}><Icon name="trash" size={15}/>Удалить аккаунт</button></Panel>
    <Modal open={deleteOpen} onClose={() => setDeleteOpen(false)} title="Удалить аккаунт навсегда?" description={`Это нельзя отменить. Введите свою почту ${user.email}, чтобы подтвердить.`}>
      <div className="space-y-4"><input className="input" value={confirm} onChange={(event) => setConfirm(event.target.value)} placeholder={user.email}/>{note("delete")}<div className="flex justify-end gap-2"><button className="btn btn-secondary" onClick={() => setDeleteOpen(false)}>Отмена</button><button className="btn btn-primary" disabled={busy !== "" || confirm.trim().toLowerCase() !== user.email.toLowerCase()} onClick={deleteAccount}>{busy === "delete" ? "Удаляем…" : "Удалить навсегда"}</button></div></div>
    </Modal>
  </div>;
}

/* ---------- Приватность ---------- */
function PrivacySettings({ view, onSaved }: { view: ProfileView | null; onSaved: () => Promise<void> }) {
  const { user } = useAuth();
  const { toast } = useWorkspace();
  const [showLastSeen, setShowLastSeen] = useState(true);
  useEffect(() => {
    if (!user) return;
    void supabase.from("profiles").select("show_last_seen").eq("id", user.id).maybeSingle().then(({ data }) => { if (data) setShowLastSeen(data.show_last_seen !== false); });
  }, [user, view]);
  async function toggle(next: boolean) {
    if (!user) return;
    setShowLastSeen(next);
    const { error } = await supabase.from("profiles").update({ show_last_seen: next }).eq("id", user.id);
    if (error) { setShowLastSeen(!next); toast(error.message); return; }
    await onSaved(); toast(next ? "Коллеги видят, когда вы были в сети" : "Время в сети скрыто");
  }
  return <div className="grid gap-5 xl:grid-cols-2">
    <Panel className="p-6"><h2 className="text-base font-semibold">Кто видит мой профиль</h2><p className="mt-2 text-xs leading-6 text-muted">Только коллеги — люди, с которыми у вас есть общее рабочее пространство. Они видят имя, аватар, баннер, «о себе», ссылки, общие команды и ваши действия в этих командах. Действия в других командах им не видны. Посторонние не видят ничего — это проверяет база данных.</p></Panel>
    <Panel className="p-6"><h2 className="text-base font-semibold">«Был(а) в сети»</h2><p className="mt-2 text-xs leading-6 text-muted">Отметка «в сети сейчас» в чате видна всегда, пока вы на сайте. Время последнего визита можно скрыть.</p>
      <label className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-canvas px-4 py-3 text-sm"><span>Показывать, когда я был(а) в сети</span><input type="checkbox" className="h-5 w-5 accent-[#ef7956]" checked={showLastSeen} onChange={(event) => void toggle(event.target.checked)}/></label>
    </Panel>
    <Panel className="p-6 xl:col-span-2"><h2 className="text-base font-semibold">Что хранится</h2><p className="mt-2 text-xs leading-6 text-muted">Подробно — в <Link href="/terms/" className="font-semibold text-accent">условиях и политике конфиденциальности</Link>. Скачать всё о себе можно во вкладке «Аккаунт и безопасность».</p></Panel>
  </div>;
}
