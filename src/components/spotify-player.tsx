"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { useAuth } from "./auth-context";
import { Icon } from "./ui";
import {
  authorizeUrl, codeChallenge, formatTime, needsRefresh, playlistTracks, randomString, redirectUri, SEARCH_PAGE, SPOTIFY_CLIENT_ID,
  spotifyErrorMessage, toPlaylist, toTrack, tokenFromResponse, type SpotifyPlaylist, type SpotifyToken, type SpotifyTrack,
} from "@/lib/spotify";

/* ---------- Минимальные типы Web Playback SDK ---------- */
type SdkTrack = { uri: string; name: string; duration_ms: number; artists: { name: string }[]; album: { name: string; images: { url: string; width?: number }[] } };
type SdkState = { paused: boolean; position: number; duration: number; track_window: { current_track: SdkTrack | null } };
type SdkPlayer = {
  connect(): Promise<boolean>; disconnect(): void; activateElement?(): Promise<void>;
  addListener(event: string, callback: (payload: never) => void): void;
  togglePlay(): Promise<void>; nextTrack(): Promise<void>; previousTrack(): Promise<void>; seek(ms: number): Promise<void>; setVolume(value: number): Promise<void>;
  getCurrentState(): Promise<SdkState | null>;
};
declare global {
  interface Window { onSpotifyWebPlaybackSDKReady?: () => void; Spotify?: { Player: new (options: { name: string; getOAuthToken: (callback: (token: string) => void) => void; volume: number }) => SdkPlayer } }
}

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const API = "https://api.spotify.com/v1";
const tokenKey = (userId: string) => `pleep-peep:spotify:${userId}`;
const PENDING_KEY = "pleep-peep:spotify-pending";

function readToken(userId: string): SpotifyToken | null {
  try { const raw = localStorage.getItem(tokenKey(userId)); return raw ? JSON.parse(raw) as SpotifyToken : null; } catch { return null; }
}
function writeToken(userId: string, token: SpotifyToken | null) {
  try { if (token) localStorage.setItem(tokenKey(userId), JSON.stringify(token)); else localStorage.removeItem(tokenKey(userId)); } catch { /* хранилище недоступно: вход продержится до перезагрузки */ }
}

async function requestToken(params: Record<string, string>) {
  const response = await fetch("https://accounts.spotify.com/api/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: SPOTIFY_CLIENT_ID, ...params }) });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error_description || body.error || `Spotify: ${response.status}`);
  return body as { access_token: string; refresh_token?: string; expires_in: number; scope?: string };
}

/** Начать вход: запоминаем verifier и страницу, куда вернуться, и уходим на Spotify. */
export async function startSpotifyLogin(returnTo: string) {
  const verifier = randomString(64);
  const state = randomString(16);
  sessionStorage.setItem(PENDING_KEY, JSON.stringify({ verifier, state, returnTo }));
  window.location.assign(authorizeUrl({ clientId: SPOTIFY_CLIENT_ID, redirectUri: redirectUri(window.location.origin, BASE), challenge: await codeChallenge(verifier), state }));
}

const usedCodes = new Set<string>();
/** Вызывается на странице /spotify после возврата: меняет код на токен. Возвращает адрес, куда вернуться. */
export async function finishSpotifyLogin(userId: string, search: string): Promise<string> {
  const params = new URLSearchParams(search);
  const error = params.get("error");
  if (error) throw new Error(error === "access_denied" ? "Вы отменили вход в Spotify." : `Spotify: ${error}`);
  const code = params.get("code");
  const pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? "null") as { verifier: string; state: string; returnTo: string } | null;
  if (!code || !pending) throw new Error("Не найден запрос на вход. Нажмите «Подключить Spotify» ещё раз.");
  if (params.get("state") !== pending.state) throw new Error("Ответ Spotify не совпал с запросом. Попробуйте ещё раз.");
  if (usedCodes.has(code)) return pending.returnTo;
  usedCodes.add(code);
  const body = await requestToken({ grant_type: "authorization_code", code, redirect_uri: redirectUri(window.location.origin, BASE), code_verifier: pending.verifier });
  writeToken(userId, tokenFromResponse(body, null));
  sessionStorage.removeItem(PENDING_KEY);
  return pending.returnTo;
}

type NowPlaying = { track: SpotifyTrack; paused: boolean; position: number; duration: number; at: number };
type SpotifyContextValue = {
  connected: boolean; ready: boolean; error: string; open: boolean; setOpen: (open: boolean) => void;
  connect: () => void; disconnect: () => void; reloadToken: () => void;
};
const SpotifyContext = createContext<SpotifyContextValue>({ connected: false, ready: false, error: "", open: false, setOpen: () => {}, connect: () => {}, disconnect: () => {}, reloadToken: () => {} });
export const useSpotify = () => useContext(SpotifyContext);

export function SpotifyProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id ?? "";
  const [token, setToken] = useState<SpotifyToken | null>(null);
  const [loadedFor, setLoadedFor] = useState("");
  if (userId && loadedFor !== userId && typeof window !== "undefined") { setLoadedFor(userId); setToken(readToken(userId)); }
  const tokenRef = useRef<SpotifyToken | null>(null);
  useEffect(() => { tokenRef.current = token; }, [token]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [deviceId, setDeviceId] = useState("");
  const [now, setNow] = useState<NowPlaying | null>(null);
  const [volume, setVolumeState] = useState(60);
  const playerRef = useRef<SdkPlayer | null>(null);

  const freshToken = useCallback(async (): Promise<string> => {
    // Дочерние компоненты могут обратиться раньше, чем эффект обновит ref, поэтому читаем и из хранилища.
    const current = tokenRef.current ?? (userId ? readToken(userId) : null);
    if (!current) throw new Error("Spotify не подключён.");
    tokenRef.current = current;
    if (!needsRefresh(current)) return current.access_token;
    try {
      const next = tokenFromResponse(await requestToken({ grant_type: "refresh_token", refresh_token: current.refresh_token }), current);
      tokenRef.current = next; writeToken(userId, next); setToken(next);
      return next.access_token;
    } catch {
      writeToken(userId, null); setToken(null);
      throw new Error("Вход в Spotify истёк. Подключите Spotify заново.");
    }
  }, [userId]);

  const api = useCallback(async <T,>(path: string, init: RequestInit = {}): Promise<T> => {
    const access = await freshToken();
    const response = await fetch(`${API}${path}`, { ...init, headers: { Authorization: `Bearer ${access}`, ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers } });
    if (response.status === 204) return undefined as T;
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(spotifyErrorMessage(response.status, body?.error?.message ?? ""));
    return body as T;
  }, [freshToken]);

  const connect = useCallback(() => { void startSpotifyLogin(`${window.location.pathname.replace(BASE, "") || "/"}${window.location.search}`).catch(() => setError("Не удалось открыть вход в Spotify.")); }, []);
  const disconnect = useCallback(() => {
    playerRef.current?.disconnect(); playerRef.current = null;
    writeToken(userId, null); setToken(null); setDeviceId(""); setNow(null); setError("");
  }, [userId]);

  // Плеер в браузере: подключаем Web Playback SDK, когда есть вход и панель хотя бы раз открыли.
  const [wanted, setWanted] = useState(false);
  if (open && !wanted) setWanted(true);
  const connected = token !== null;
  useEffect(() => {
    if (!connected || !wanted) return;
    let cancelled = false;
    const create = () => {
      if (cancelled || !window.Spotify || playerRef.current) return;
      const player = new window.Spotify.Player({ name: "pleep·peep", volume: 0.6, getOAuthToken: (callback) => { void freshToken().then(callback, (cause: Error) => setError(cause.message)); } });
      player.addListener("ready", ((payload: { device_id: string }) => { setDeviceId(payload.device_id); setError(""); }) as (payload: never) => void);
      player.addListener("not_ready", (() => setDeviceId("")) as (payload: never) => void);
      player.addListener("account_error", (() => setError("Для проигрывания на сайте нужен Spotify Premium. Поиск и плейлисты работают и без него.")) as (payload: never) => void);
      player.addListener("authentication_error", ((payload: { message: string }) => setError(payload.message.includes("scope") ? "Подключите Spotify заново: нужны новые разрешения." : "Spotify не принял вход. Подключите Spotify заново.")) as (payload: never) => void);
      player.addListener("initialization_error", (() => setError("Этот браузер не поддерживает плеер Spotify. Откройте сайт в Chrome, Edge, Firefox или Safari на компьютере.")) as (payload: never) => void);
      player.addListener("playback_error", (() => setError("Spotify не смог проиграть этот трек.")) as (payload: never) => void);
      player.addListener("player_state_changed", ((state: SdkState | null) => {
        const current = state?.track_window.current_track;
        if (!state || !current) { setNow(null); return; }
        const track = toTrack({ uri: current.uri, name: current.name, duration_ms: current.duration_ms, artists: current.artists, album: current.album, id: current.uri, type: "track" });
        if (track) setNow({ track, paused: state.paused, position: state.position, duration: state.duration, at: Date.now() });
      }) as (payload: never) => void);
      void player.connect();
      playerRef.current = player;
    };
    if (window.Spotify) create();
    else {
      window.onSpotifyWebPlaybackSDKReady = create;
      if (!document.querySelector("script[data-spotify-sdk]")) {
        const script = document.createElement("script");
        script.src = "https://sdk.scdn.co/spotify-player.js"; script.async = true; script.dataset.spotifySdk = "true";
        script.onerror = () => setError("Не удалось загрузить плеер Spotify. Проверьте интернет или блокировщик рекламы.");
        document.body.appendChild(script);
      }
    }
    return () => { cancelled = true; };
  }, [connected, wanted, freshToken]);

  useEffect(() => () => { playerRef.current?.disconnect(); playerRef.current = null; }, []);

  const play = useCallback(async (body: { uris?: string[]; context_uri?: string; offset?: { position: number } }) => {
    setError("");
    try {
      await playerRef.current?.activateElement?.();
      if (!deviceId) throw new Error("Плеер на сайте ещё подключается. Подождите пару секунд.");
      await api(`/me/player/play?device_id=${encodeURIComponent(deviceId)}`, { method: "PUT", body: JSON.stringify(body) });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Не удалось включить трек."); }
  }, [api, deviceId]);

  const control = useCallback((action: "toggle" | "next" | "prev") => {
    const player = playerRef.current;
    if (!player) return;
    void player.activateElement?.();
    void (action === "toggle" ? player.togglePlay() : action === "next" ? player.nextTrack() : player.previousTrack());
  }, []);
  const seek = useCallback((ms: number) => { void playerRef.current?.seek(ms); setNow((value) => value ? { ...value, position: ms, at: Date.now() } : value); }, []);
  const setVolume = useCallback((value: number) => { setVolumeState(value); void playerRef.current?.setVolume(value / 100); }, []);

  const reloadToken = useCallback(() => { if (userId) setToken(readToken(userId)); }, [userId]);
  const value = useMemo(() => ({ connected, ready: deviceId !== "", error, open, setOpen, connect, disconnect, reloadToken }), [connected, deviceId, error, open, connect, disconnect, reloadToken]);
  return <SpotifyContext.Provider value={value}>
    {children}
    {userId && (open || now) && <SpotifyPanel open={open} setOpen={setOpen} connected={connected} ready={deviceId !== ""} error={error} setError={setError} now={now}
      api={api} play={play} control={control} seek={seek} volume={volume} setVolume={setVolume} connect={connect} disconnect={disconnect}/>}
  </SpotifyContext.Provider>;
}

/* ---------- Панель плеера ---------- */
type PanelProps = {
  open: boolean; setOpen: (open: boolean) => void; connected: boolean; ready: boolean; error: string; setError: (error: string) => void; now: NowPlaying | null;
  api: <T>(path: string, init?: RequestInit) => Promise<T>; play: (body: { uris?: string[]; context_uri?: string; offset?: { position: number } }) => Promise<void>;
  control: (action: "toggle" | "next" | "prev") => void; seek: (ms: number) => void; volume: number; setVolume: (value: number) => void; connect: () => void; disconnect: () => void;
};
type Tab = "search" | "playlists";

function Cover({ src, size = 44, rounded = "rounded-lg", className = "" }: { src: string | null; size?: number; rounded?: string; className?: string }) {
  return <span className={`flex shrink-0 items-center justify-center overflow-hidden bg-soft text-muted ${rounded} ${className}`} style={{ width: size, height: size }}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {src ? <img src={src} alt="" className="h-full w-full object-cover"/> : <Icon name="music" size={Math.round(size * 0.42)}/>}
  </span>;
}

/** Тонкая дорожка с заливкой: перемотка и громкость. */
function Slider({ value, max, onChange, label, className = "" }: { value: number; max: number; onChange: (value: number) => void; label: string; className?: string }) {
  const percent = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return <input type="range" min={0} max={Math.max(1, max)} value={value} onChange={(event) => onChange(Number(event.target.value))} aria-label={label} className={`sp-range ${className}`} style={{ "--p": `${percent}%` } as CSSProperties}/>;
}

/** Три полоски «сейчас играет». */
const Equalizer = ({ paused }: { paused: boolean }) => <span className={`sp-eq ${paused ? "is-paused" : ""}`} aria-hidden="true"><span/><span/><span/></span>;

function SpotifyPanel(props: PanelProps) {
  const { open, setOpen, connected, ready, error, now } = props;
  const [clock, setClock] = useState(0);
  useEffect(() => {
    if (!now || now.paused) return;
    const timer = setInterval(() => setClock(Date.now()), 500);
    return () => clearInterval(timer);
  }, [now]);
  const position = now ? Math.min(now.duration, now.paused ? now.position : now.position + Math.max(0, clock - now.at)) : 0;
  const art = now?.track.imageLarge ?? now?.track.image ?? null;

  const playButton = (size: number) => now && <button onClick={() => props.control("toggle")} aria-label={now.paused ? "Играть" : "Пауза"}
    className="flex shrink-0 items-center justify-center rounded-full bg-ink text-canvas shadow-lg transition-transform hover:scale-105 active:scale-95" style={{ width: size, height: size }}><Icon name={now.paused ? "play" : "pause"} size={Math.round(size * 0.42)}/></button>;

  /* Свёрнуто: аккуратная карточка с обложкой и тонкой полоской прогресса. */
  if (!open) return <section aria-label="Spotify" className="sp-panel fixed right-4 bottom-4 z-40 w-[min(340px,calc(100vw-32px))] overflow-hidden rounded-2xl border border-border bg-surface/95 shadow-2xl backdrop-blur-xl">
    {now ? <>
      <div className="flex items-center gap-3 p-2.5 pr-3">
        <button onClick={() => setOpen(true)} aria-label="Развернуть Spotify" className="relative"><Cover src={now.track.image} size={46} rounded="rounded-xl"/></button>
        <button onClick={() => setOpen(true)} className="min-w-0 flex-1 text-left"><span className="block truncate text-[13px] font-semibold">{now.track.name}</span><span className="block truncate text-xs text-muted">{now.track.artists}</span></button>
        {playButton(36)}
        <button onClick={() => props.control("next")} aria-label="Следующий трек" className="rounded-full p-1.5 text-muted hover:text-ink"><Icon name="skip-forward" size={17}/></button>
      </div>
      <div className="h-[3px] bg-ink/10"><div className="h-full transition-[width] duration-500" style={{ width: `${now.duration ? (position / now.duration) * 100 : 0}%`, background: "#1ed760" }}/></div>
    </> : <button onClick={() => setOpen(true)} className="flex w-full items-center gap-3 p-3 text-left"><SpotifyMark/><span className="text-[13px] font-semibold">Spotify</span><span className="ml-auto text-xs text-muted">Открыть</span></button>}
  </section>;

  return <section aria-label="Spotify" className="sp-panel fixed right-4 bottom-4 z-40 flex max-h-[min(680px,calc(100dvh-96px))] w-[min(390px,calc(100vw-32px))] flex-col overflow-hidden rounded-[26px] border border-border bg-surface shadow-[0_30px_80px_-20px_rgba(0,0,0,.55)]">
    {/* Подсветка цветом обложки — главная деталь панели. */}
    {art && <div className="pointer-events-none absolute inset-x-0 top-0 h-[300px] overflow-hidden" aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={art} alt="" className="h-full w-full scale-150 object-cover opacity-55 blur-3xl saturate-150"/>
      <div className="absolute inset-0 bg-gradient-to-b from-transparent via-surface/40 to-surface"/>
    </div>}
    <header className="relative flex shrink-0 items-center gap-2.5 px-5 pt-4 pb-1">
      <SpotifyMark/>
      <span className="text-[13px] font-semibold">Spotify</span>
      {connected && <span className="flex items-center gap-1.5 text-[11px] text-muted"><span className={`h-1.5 w-1.5 rounded-full ${ready ? "" : "animate-pulse bg-muted"}`} style={ready ? { background: "#1ed760" } : undefined}/>{ready ? "на этом сайте" : "подключаем…"}</span>}
      <button onClick={() => setOpen(false)} aria-label="Свернуть Spotify, музыка продолжит играть" className="ml-auto rounded-full p-1.5 text-muted hover:bg-ink/10 hover:text-ink"><Icon name="chevron-down" size={18}/></button>
    </header>

    {now && <div className="relative shrink-0 px-5 pt-3 pb-4">
      <div className="flex items-center gap-4">
        <Cover src={art} size={84} rounded="rounded-2xl" className="shadow-[0_12px_30px_-8px_rgba(0,0,0,.6)]"/>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[17px] leading-tight font-semibold tracking-tight">{now.track.name}</p>
          <p className="mt-1 truncate text-[13px] text-muted">{now.track.artists}</p>
          {now.track.url && <a href={now.track.url} target="_blank" rel="noreferrer noopener" className="mt-1.5 inline-block text-[11px] text-muted underline-offset-2 hover:text-ink hover:underline">Открыть в Spotify</a>}
        </div>
      </div>
      <div className="mt-4">
        <Slider value={position} max={now.duration} onChange={props.seek} label="Перемотка" className="w-full"/>
        <div className="mt-1 flex justify-between text-[11px] text-muted tabular-nums"><span>{formatTime(position)}</span><span>−{formatTime(now.duration - position)}</span></div>
      </div>
      <div className="mt-1 grid grid-cols-[1fr_auto_1fr] items-center">
        <label className="flex items-center gap-2 text-muted"><Icon name="volume" size={15}/><span className="sr-only">Громкость</span><Slider value={props.volume} max={100} onChange={props.setVolume} label="Громкость" className="w-[72px]"/></label>
        <div className="flex items-center gap-3">
          <button onClick={() => props.control("prev")} aria-label="Предыдущий трек" className="rounded-full p-2 text-ink/80 hover:text-ink"><Icon name="skip-back" size={20}/></button>
          {playButton(50)}
          <button onClick={() => props.control("next")} aria-label="Следующий трек" className="rounded-full p-2 text-ink/80 hover:text-ink"><Icon name="skip-forward" size={20}/></button>
        </div>
        <span/>
      </div>
    </div>}

    {error && <p role="alert" className="relative mx-5 mb-3 shrink-0 rounded-xl bg-warning-soft px-3 py-2 text-xs leading-5 text-warning">{error}</p>}
    {connected ? <Library {...props}/> : <div className="relative px-6 pt-4 pb-7 text-center">
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl text-black shadow-lg" style={{ background: "#1ed760" }}><Icon name="music" size={26}/></span>
      <h2 className="mt-4 text-[17px] font-semibold tracking-tight">Музыка для работы</h2>
      <p className="mx-auto mt-2 max-w-[280px] text-[13px] leading-6 text-muted">Ищите треки, включайте свои плейлисты и собирайте плейлист команды. Музыка не прерывается при переходе между страницами.</p>
      <button onClick={props.connect} className="mt-5 w-full rounded-full py-3 text-[14px] font-semibold text-black transition-transform hover:scale-[1.02] active:scale-[.98]" style={{ background: "#1ed760" }}>Подключить Spotify</button>
      <p className="mt-3 text-[11px] leading-5 text-muted">Нужен Spotify Premium. Ваш аккаунт должен быть добавлен в приложение pleep·peep.</p>
    </div>}
  </section>;
}

function SpotifyMark() {
  return <span className="flex h-6 w-6 items-center justify-center rounded-full text-black" style={{ background: "#1ed760" }} aria-hidden="true"><Icon name="music" size={13}/></span>;
}

function Library({ api, play, setError, disconnect, now }: PanelProps) {
  const [tab, setTab] = useState<Tab>("search");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ query: string; tracks: SpotifyTrack[]; offset: number; total: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [me, setMe] = useState<{ id: string; name: string } | null>(null);
  const [playlists, setPlaylists] = useState<SpotifyPlaylist[] | null>(null);
  const [openList, setOpenList] = useState<{ playlist: SpotifyPlaylist; tracks: SpotifyTrack[] | null } | null>(null);
  const [adding, setAdding] = useState<SpotifyTrack | null>(null);
  const [newName, setNewName] = useState("");

  const loadPlaylists = useCallback(async () => {
    try {
      const [profile, list] = await Promise.all([
        api<{ id: string; display_name?: string }>("/me"),
        api<{ items: Parameters<typeof toPlaylist>[0][] }>("/me/playlists?limit=50"),
      ]);
      setMe({ id: profile.id, name: profile.display_name ?? profile.id });
      setPlaylists(list.items.map(toPlaylist).filter((item): item is SpotifyPlaylist => item !== null));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Не удалось загрузить плейлисты."); setPlaylists([]); }
  }, [api, setError]);
  // Загрузка идёт асинхронно: setState вызывается после ответа Spotify, а не в теле эффекта.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void loadPlaylists(); }, [loadPlaylists]);

  async function search(event: FormEvent | null, offset = 0) {
    event?.preventDefault();
    const text = (event ? query : results?.query ?? query).trim();
    if (!text) return;
    setBusy(true); setError("");
    try {
      const body = await api<{ tracks: { items: Parameters<typeof toTrack>[0][]; total: number } }>(`/search?type=track&limit=${SEARCH_PAGE}&offset=${offset}&q=${encodeURIComponent(text)}`);
      const tracks = body.tracks.items.map(toTrack).filter((track): track is SpotifyTrack => track !== null);
      setResults((previous) => ({ query: text, offset, total: body.tracks.total, tracks: offset && previous?.query === text ? [...previous.tracks, ...tracks] : tracks }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Поиск не удался."); }
    finally { setBusy(false); }
  }

  async function openPlaylist(playlist: SpotifyPlaylist) {
    setOpenList({ playlist, tracks: null });
    try {
      const body = await api<{ items: { item?: Parameters<typeof toTrack>[0]; track?: Parameters<typeof toTrack>[0] }[] }>(`/playlists/${playlist.id}/items?limit=50`);
      setOpenList({ playlist, tracks: playlistTracks(body) });
    } catch (cause) {
      setOpenList({ playlist, tracks: [] });
      setError(cause instanceof Error ? (cause.message.includes("не разрешил") ? "Spotify показывает треки только ваших собственных плейлистов. Этот можно включить целиком." : cause.message) : "Не удалось открыть плейлист.");
    }
  }

  async function addTo(playlist: SpotifyPlaylist | null, track: SpotifyTrack) {
    setError("");
    try {
      let target = playlist;
      if (!target) {
        const name = newName.trim() || "pleep·peep — музыка команды";
        const created = await api<Parameters<typeof toPlaylist>[0]>("/me/playlists", { method: "POST", body: JSON.stringify({ name, public: false, description: "Создан на сайте pleep·peep" }) });
        target = toPlaylist(created);
        if (!target) throw new Error("Spotify не создал плейлист.");
        setPlaylists((list) => [target as SpotifyPlaylist, ...(list ?? [])]);
      }
      await api(`/playlists/${target.id}/items`, { method: "POST", body: JSON.stringify({ uris: [track.uri] }) });
      setPlaylists((list) => list?.map((item) => item.id === target!.id ? { ...item, total: (item.total ?? 0) + 1 } : item) ?? list);
      if (openList?.playlist.id === target.id) setOpenList({ playlist: target, tracks: [...(openList.tracks ?? []), track] });
      setAdding(null); setNewName("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Не удалось добавить трек."); }
  }

  const own = (playlists ?? []).filter((item) => !me || item.ownerId === me.id);
  const row = (track: SpotifyTrack, index: number, list: SpotifyTrack[], context?: SpotifyPlaylist) => {
    const playing = now?.track.uri === track.uri;
    return <li key={`${track.uri}-${index}`} className={`group flex items-center gap-3 rounded-xl px-2.5 py-2 transition-colors hover:bg-ink/[.06] ${playing ? "bg-ink/[.06]" : ""}`}>
      <button onClick={() => void play(context ? { context_uri: context.uri, offset: { position: index } } : { uris: list.map((item) => item.uri), offset: { position: index } })} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-label={`Включить ${track.name} — ${track.artists}`}>
        <span className="relative"><Cover src={track.image} size={42} rounded="rounded-lg"/>
          <span className={`absolute inset-0 items-center justify-center rounded-lg bg-black/50 text-white ${playing ? "flex" : "hidden group-hover:flex"}`}>{playing ? <Equalizer paused={now?.paused ?? true}/> : <Icon name="play" size={15}/>}</span></span>
        <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] font-medium" style={playing ? { color: "#1ed760" } : undefined}>{track.name}</span><span className="block truncate text-xs text-muted">{track.artists}</span></span>
      </button>
      <span className="text-[11px] text-muted tabular-nums group-hover:hidden">{formatTime(track.durationMs)}</span>
      <button onClick={() => setAdding(track)} aria-label={`Добавить «${track.name}» в плейлист`} title="Добавить в плейлист" className="hidden h-7 w-7 items-center justify-center rounded-full border border-border text-muted group-hover:flex hover:border-ink/40 hover:text-ink focus-visible:flex"><Icon name="plus" size={14}/></button>
    </li>;
  };

  return <div className="relative flex min-h-0 flex-1 flex-col border-t border-border/70">
    <div className="flex shrink-0 items-center gap-3 px-5 pt-3.5">
      <div className="flex rounded-full bg-ink/[.07] p-1" role="tablist">
        {([["search", "Поиск"], ["playlists", "Плейлисты"]] as const).map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} onClick={() => { setTab(id); setOpenList(null); }} className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${tab === id ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}>{label}</button>)}
      </div>
      <button onClick={disconnect} className="ml-auto text-[11px] text-muted hover:text-danger">Отключить</button>
    </div>
    <div className="scrollbar-soft min-h-0 flex-1 overflow-y-auto px-2.5 pt-3 pb-3">
      {tab === "search" && <>
        <form onSubmit={(event) => void search(event)} className="relative mx-2.5 mb-2"><Icon name="search" size={16} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted"/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Что послушаем?" aria-label="Поиск в Spotify" className="w-full rounded-full border border-transparent bg-ink/[.07] py-2.5 pr-4 pl-10 text-[13px] outline-none placeholder:text-muted focus:border-ink/20 focus:bg-transparent"/></form>
        {results ? (results.tracks.length ? <>
          <ul>{results.tracks.map((track, index) => row(track, index, results.tracks))}</ul>
          {results.tracks.length < results.total && <button onClick={() => void search(null, results.offset + SEARCH_PAGE)} disabled={busy} className="mx-auto mt-2 flex rounded-full border border-border px-4 py-1.5 text-xs font-semibold text-muted hover:border-ink/40 hover:text-ink">{busy ? "Ищем…" : "Показать ещё"}</button>}
        </> : <p className="px-3 py-8 text-center text-xs text-muted">Ничего не нашли по запросу «{results.query}».</p>)
          : <p className="px-6 py-10 text-center text-xs leading-5 text-muted">{busy ? "Ищем…" : "Найдите песню и нажмите на неё — она заиграет здесь. Наведите на трек и нажмите «+», чтобы добавить в плейлист."}</p>}
      </>}
      {tab === "playlists" && (openList ? <>
        <div className="mx-2 mb-3 flex items-center gap-3">
          <button onClick={() => setOpenList(null)} aria-label="Назад к плейлистам" className="rounded-lg p-1.5 text-muted hover:bg-soft hover:text-ink"><Icon name="arrow-left" size={16}/></button>
          <Cover src={openList.playlist.image} size={44}/>
          <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{openList.playlist.name}</span><span className="text-xs text-muted">{openList.playlist.total ?? "?"} треков</span></span>
          <button onClick={() => void play({ context_uri: openList.playlist.uri })} className="flex h-9 w-9 items-center justify-center rounded-full text-black" style={{ background: "#1ed760" }} aria-label="Включить плейлист"><Icon name="play" size={16}/></button>
        </div>
        {openList.tracks === null ? <p className="py-6 text-center text-xs text-muted">Загружаем…</p> : openList.tracks.length ? <ul>{openList.tracks.map((track, index) => row(track, index, openList.tracks ?? [], openList.playlist))}</ul> : <p className="py-6 text-center text-xs text-muted">Треков нет. Найдите песню во вкладке «Поиск» и нажмите «+».</p>}
      </> : playlists === null ? <p className="py-8 text-center text-xs text-muted">Загружаем плейлисты…</p>
        : <ul>{playlists.length === 0 && <li className="px-3 py-6 text-center text-xs text-muted">Плейлистов пока нет. Добавьте трек через «+» — плейлист создастся.</li>}
          {playlists.map((playlist) => <li key={playlist.id}><button onClick={() => void openPlaylist(playlist)} className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-ink/[.06]">
            <Cover src={playlist.image} size={48} rounded="rounded-xl"/><span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{playlist.name}</span><span className="text-xs text-muted">{me && playlist.ownerId === me.id ? "Ваш" : "Подписка"}{playlist.total !== null ? ` · ${playlist.total} треков` : ""}</span></span>
            <Icon name="chevron-right" size={15} className="text-muted"/></button></li>)}</ul>)}
    </div>
    {adding && <div className="shrink-0 border-t border-border bg-surface px-5 py-4 shadow-[0_-12px_30px_-18px_rgba(0,0,0,.5)]">
      <div className="flex items-center justify-between gap-2"><p className="min-w-0 truncate text-xs"><span className="text-muted">Добавить </span><b>{adding.name}</b></p><button onClick={() => setAdding(null)} aria-label="Отмена" className="rounded-lg p-1 text-muted hover:text-ink"><Icon name="close" size={15}/></button></div>
      <div className="scrollbar-soft mt-2 max-h-32 space-y-1 overflow-y-auto">{own.map((playlist) => <button key={playlist.id} onClick={() => void addTo(playlist, adding)} className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-ink/[.06]"><Cover src={playlist.image} size={30} rounded="rounded-md"/>{playlist.name}</button>)}</div>
      <form onSubmit={(event) => { event.preventDefault(); void addTo(null, adding); }} className="mt-2 flex gap-2"><input value={newName} onChange={(event) => setNewName(event.target.value)} placeholder="Новый плейлист" aria-label="Название нового плейлиста" className="input !py-1.5 !text-xs"/><button className="btn btn-primary !min-h-8 !px-3 !text-xs">Создать</button></form>
    </div>}
  </div>;
}
