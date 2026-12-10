"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { AuthCard, Icon } from "@/components/ui";
import { useAuth } from "@/components/auth-context";

export default function LoginPage() {
  return <Suspense fallback={null}><LoginForm/></Suspense>;
}

/** Возвращает на страницу, с которой отправили на вход (только внутренние адреса). */
function safeNext(value: string | null) {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : "/dashboard/";
}

function LoginForm() {
  const next = safeNext(useSearchParams().get("next"));
  const router = useRouter();
  const { login, ready } = useAuth();
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { setError("Введите корректный адрес почты."); return; }
    if (password.length < 8) { setError("Пароль должен содержать не менее 8 символов."); return; }
    if (busy || !ready) return;
    setBusy(true);
    try { await login(email, password); router.replace(next); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Не удалось войти."); }
    finally { setBusy(false); }
  }

  return <AuthCard title="С возвращением" description="Войдите, чтобы продолжить работу над исследованием." footer={<>Нет аккаунта? <Link href="/register" className="font-semibold text-accent hover:underline">Зарегистрироваться</Link></>}>
    <form onSubmit={submit} className="space-y-5" noValidate>
      <div><label htmlFor="login-email" className="field-label">Почта</label><input id="login-email" type="email" autoComplete="email" className="input" placeholder="name@company.com" value={email} onChange={(event) => { setEmail(event.target.value); setError(""); }} required/></div>
      <div><label htmlFor="login-password" className="field-label">Пароль</label><input id="login-password" type="password" autoComplete="current-password" className="input" placeholder="Не менее 8 символов" value={password} onChange={(event) => { setPassword(event.target.value); setError(""); }} required/></div>
      {error && <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-xs leading-relaxed text-danger">{error}</p>}
      <button type="submit" disabled={busy || !ready} className="btn btn-primary w-full"><Icon name="lock" size={16}/>{busy ? "Входим…" : "Войти"}</button>
      <p className="text-center text-xs"><Link href="/reset-password/" className="text-muted hover:text-accent">Забыли пароль?</Link></p>
    </form>
  </AuthCard>;
}
