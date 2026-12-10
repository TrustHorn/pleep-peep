"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth-context";
import { finishSpotifyLogin, useSpotify } from "@/components/spotify-player";

/** Сюда Spotify возвращает после входа (Redirect URI). Меняем код на токен и возвращаемся на прежнюю страницу. */
export default function SpotifyCallbackPage() {
  const { user } = useAuth();
  const router = useRouter();
  const { setOpen, reloadToken } = useSpotify();
  const [error, setError] = useState("");
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    let active = true;
    finishSpotifyLogin(userId, window.location.search)
      .then((returnTo) => { if (!active) return; reloadToken(); setOpen(true); router.replace(returnTo.startsWith("/spotify") ? "/dashboard/" : returnTo); })
      .catch((cause: Error) => { if (active) setError(cause.message); });
    return () => { active = false; };
  }, [userId, router, setOpen, reloadToken]);
  return <div className="mx-auto max-w-md py-20 text-center">
    {error ? <><h1 className="text-xl font-semibold">Spotify не подключился</h1><p role="alert" className="mt-3 text-sm leading-6 text-muted">{error}</p><Link href="/dashboard/" className="btn btn-primary mt-6">Вернуться</Link></>
      : <p role="status" className="text-sm text-muted">Подключаем Spotify…</p>}
  </div>;
}
