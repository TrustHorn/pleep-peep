"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Icon } from "./ui";
import { useUserState } from "./auth-context";
import {
  PlayerState,
  YOUTUBE_KEY,
  YouTubeError,
  loadPlaylist,
  loadYouTubeApi,
  parsePlaylistId,
  searchTracks,
  type Track,
  type YTPlayer,
} from "@/lib/youtube";

type MusicState = { queue: Track[]; index: number; volume: number };

// Объект вынесен в константу, чтобы хранилище не пересоздавало его на каждый рендер.
const INITIAL: MusicState = { queue: [], index: -1, volume: 80 };
const MAX_SKIPS_IN_ROW = 5;

function TrackRow({ track, active, children }: { track: Track; active?: boolean; children: React.ReactNode }) {
  return (
    <li className={`flex items-center gap-2.5 rounded-xl p-1.5 ${active ? "bg-[#fae9e0]" : "hover:bg-soft"}`}>
      {track.thumb ? (
        // eslint-disable-next-line @next/next/no-img-element -- миниатюры с серверов YouTube, статическая сборка без оптимизатора
        <img src={track.thumb} alt="" width={40} height={40} loading="lazy" className="h-10 w-10 shrink-0 rounded-lg bg-soft object-cover" />
      ) : (
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-soft text-muted"><Icon name="music" size={16} /></span>
      )}
      {children}
    </li>
  );
}

export function MusicPlayer({ onClose, toast }: { onClose: () => void; toast: (message: string) => void }) {
  const [data, setData] = useUserState<MusicState>("music", INITIAL);
  const queue = Array.isArray(data.queue) ? data.queue : INITIAL.queue;
  const index = Number.isInteger(data.index) && data.index >= 0 && data.index < queue.length ? data.index : -1;
  const volume = typeof data.volume === "number" ? data.volume : INITIAL.volume;
  const current: Track | undefined = queue[index];

  const [tab, setTab] = useState<"search" | "queue">("search");
  const [query, setQuery] = useState("");
  const [link, setLink] = useState("");
  const [results, setResults] = useState<Track[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [playing, setPlaying] = useState(false);
  const [apiError, setApiError] = useState("");
  const [collapsed, setCollapsed] = useState(false);

  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const readyRef = useRef(false);
  const wantPlayRef = useRef(false);
  const skipsRef = useRef(0);
  const latest = useRef({ queue, index, volume });
  const actions = useRef({ onEnded: () => {}, onBroken: () => {} });

  const playIndex = useCallback((i: number, list?: Track[]) => {
    const tracks = list ?? latest.current.queue;
    const track = tracks[i];
    if (!track) return;
    latest.current = { ...latest.current, queue: tracks, index: i };
    setData((previous) => ({ ...previous, queue: tracks, index: i }));
    if (readyRef.current) playerRef.current?.loadVideoById(track.id);
    else wantPlayRef.current = true;
  }, [setData]);

  function playNext() {
    const { queue: tracks, index: i } = latest.current;
    if (i + 1 < tracks.length) playIndex(i + 1);
  }

  // Обработчики плеера живут дольше одного рендера, поэтому берут свежие функции из ref.
  useEffect(() => {
    latest.current = { queue, index, volume };
    actions.current = {
      onEnded: playNext,
      onBroken: () => {
        const broken = latest.current.queue[latest.current.index];
        skipsRef.current += 1;
        if (skipsRef.current >= MAX_SKIPS_IN_ROW) {
          toast("Несколько треков подряд нельзя воспроизвести во встроенном плеере. Остановился.");
          return;
        }
        toast(`«${broken?.title ?? "Трек"}» нельзя воспроизвести во встроенном плеере, пропускаю.`);
        playNext();
      },
    };
  });

  // Создаём плеер один раз и уничтожаем при закрытии панели (музыка при этом останавливается).
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const mount = document.createElement("div");
    host.appendChild(mount);
    let cancelled = false;
    let player: YTPlayer | null = null;

    loadYouTubeApi()
      .then(() => {
        if (cancelled || !window.YT) return;
        player = new window.YT.Player(mount, {
          width: "100%",
          height: "100%",
          playerVars: { playsinline: 1, rel: 0 },
          events: {
            onReady: () => {
              readyRef.current = true;
              player?.setVolume(latest.current.volume);
              const track = latest.current.queue[latest.current.index];
              if (!track) return;
              if (wantPlayRef.current) player?.loadVideoById(track.id);
              else player?.cueVideoById(track.id);
            },
            onStateChange: ({ data: state }) => {
              if (state === PlayerState.PLAYING) {
                skipsRef.current = 0;
                setPlaying(true);
              } else if (state === PlayerState.PAUSED || state === PlayerState.ENDED) {
                setPlaying(false);
                if (state === PlayerState.ENDED) actions.current.onEnded();
              }
            },
            onError: () => actions.current.onBroken(),
          },
        });
        playerRef.current = player;
      })
      .catch((reason: unknown) => setApiError(reason instanceof Error ? reason.message : "Плеер не загрузился."));

    return () => {
      cancelled = true;
      readyRef.current = false;
      playerRef.current = null;
      player?.destroy();
      mount.remove();
    };
  }, []);

  function togglePlay() {
    if (!current) {
      if (queue.length) playIndex(0);
      return;
    }
    if (playing) playerRef.current?.pauseVideo();
    else if (readyRef.current) playerRef.current?.playVideo();
    else wantPlayRef.current = true;
  }

  function changeVolume(value: number) {
    setData((previous) => ({ ...previous, volume: value }));
    playerRef.current?.setVolume(value);
  }

  async function run(task: () => Promise<void>) {
    setError("");
    setBusy(true);
    try {
      await task();
    } catch (reason) {
      setError(reason instanceof YouTubeError || reason instanceof Error ? reason.message : "Что-то пошло не так.");
    } finally {
      setBusy(false);
    }
  }

  function onSearch(event: FormEvent) {
    event.preventDefault();
    if (!query.trim()) return;
    void run(async () => {
      const found = await searchTracks(query);
      setResults(found);
      if (!found.length) setError("Ничего не нашли. Попробуйте другое название.");
    });
  }

  function onLoadPlaylist(event: FormEvent) {
    event.preventDefault();
    const id = parsePlaylistId(link);
    if (!id) {
      setError("В ссылке нет параметра list=… Откройте плейлист на YouTube и скопируйте адрес целиком.");
      return;
    }
    void run(async () => {
      const tracks = await loadPlaylist(id);
      if (!tracks.length) throw new YouTubeError("В плейлисте нет доступных треков.");
      playIndex(0, tracks);
      setLink("");
      setTab("queue");
      toast(`Плейлист загружен: ${tracks.length} треков.`);
    });
  }

  function addToQueue(track: Track) {
    if (queue.some((item) => item.id === track.id)) {
      toast("Этот трек уже в очереди.");
      return;
    }
    setData((previous) => ({ ...previous, queue: [...queue, track] }));
    toast("Добавлено в очередь.");
  }

  function playNow(track: Track) {
    const existing = queue.findIndex((item) => item.id === track.id);
    if (existing >= 0) return playIndex(existing);
    const at = index + 1;
    playIndex(at, [...queue.slice(0, at), track, ...queue.slice(at)]);
  }

  function removeAt(i: number) {
    const list = queue.filter((_, position) => position !== i);
    if (i < index) setData((previous) => ({ ...previous, queue: list, index: index - 1 }));
    else if (i > index) setData((previous) => ({ ...previous, queue: list }));
    else if (list.length === 0) clearQueue();
    else playIndex(Math.min(i, list.length - 1), list);
  }

  function clearQueue() {
    playerRef.current?.stopVideo();
    setPlaying(false);
    latest.current = { ...latest.current, queue: [], index: -1 };
    setData((previous) => ({ ...previous, queue: [], index: -1 }));
  }

  const noKey = !YOUTUBE_KEY;

  return (
    <section aria-label="Музыкальный плеер" className={`fixed bottom-4 left-4 z-40 flex max-h-[calc(100dvh-110px)] flex-col overflow-hidden rounded-[22px] border border-border bg-white shadow-2xl lg:left-[250px] ${collapsed ? "w-[200px]" : "right-4 sm:right-auto sm:w-[360px]"}`}>
      <div className="flex shrink-0 items-center justify-between px-4 py-2.5">
        <span className="flex items-center gap-2 text-sm font-semibold"><Icon name="music" size={18} className="text-accent" />{collapsed ? "" : "Музыка"}</span>
        <span className="flex items-center">
          <button onClick={() => setCollapsed((value) => !value)} aria-expanded={!collapsed} aria-label={collapsed ? "Развернуть плеер" : "Свернуть плеер, музыка продолжит играть"} className="rounded-lg p-1.5 text-muted hover:bg-soft hover:text-ink"><Icon name="chevron-down" size={16} className={collapsed ? "rotate-180" : ""} /></button>
          <button onClick={onClose} aria-label="Закрыть плеер, музыка остановится" className="rounded-lg p-1.5 text-muted hover:bg-soft hover:text-ink"><Icon name="close" size={16} /></button>
        </span>
      </div>

      <div className={`relative w-full shrink-0 bg-ink ${collapsed ? "aspect-square" : "aspect-video"}`}>
        <div ref={hostRef} className="absolute inset-0 [&_iframe]:h-full [&_iframe]:w-full" />
        {!current && !collapsed && <p className="pointer-events-none absolute inset-0 flex items-center justify-center px-8 text-center text-xs leading-5 text-white/70">{apiError || "Найдите трек или вставьте ссылку на плейлист YouTube"}</p>}
      </div>

      <div className={`shrink-0 ${collapsed ? "space-y-2 px-3 py-2.5" : "space-y-3 px-4 py-3"}`}>
        <div className={collapsed ? "" : "min-h-9"}>
          <p className="truncate text-[13px] font-semibold">{current?.title ?? "Ничего не играет"}</p>
          {!collapsed && <p className="mt-0.5 truncate text-[11px] text-muted">{current?.channel ?? "Видео остаётся на экране: так требуют правила YouTube"}</p>}
        </div>
        <div className={`flex items-center ${collapsed ? "justify-center gap-2" : "gap-3"}`}>
          <button onClick={() => playIndex(index - 1)} disabled={index <= 0} aria-label="Предыдущий трек" className="btn btn-ghost min-h-9 px-2.5"><Icon name="skip-back" size={18} /></button>
          <button onClick={togglePlay} disabled={!queue.length} aria-label={playing ? "Пауза" : "Играть"} className="btn btn-primary min-h-10 w-10 rounded-full p-0"><Icon name={playing ? "pause" : "play"} size={17} /></button>
          <button onClick={() => playIndex(index + 1)} disabled={index < 0 || index + 1 >= queue.length} aria-label="Следующий трек" className="btn btn-ghost min-h-9 px-2.5"><Icon name="skip-forward" size={18} /></button>
          {!collapsed && <label className="ml-auto flex items-center gap-2 text-muted"><Icon name="volume" size={17} /><span className="sr-only">Громкость</span>
            <input type="range" min={0} max={100} value={volume} onChange={(event) => changeVolume(Number(event.target.value))} className="w-20 accent-[#ef7956]" />
          </label>}
        </div>
      </div>

      {!collapsed && <div className="flex shrink-0 gap-1.5 border-t border-border px-4 pt-3">
        {(["search", "queue"] as const).map((name) => (
          <button key={name} onClick={() => setTab(name)} aria-pressed={tab === name} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${tab === name ? "bg-ink text-white" : "text-muted hover:bg-soft"}`}>
            {name === "search" ? "Поиск" : `Очередь (${queue.length})`}
          </button>
        ))}
      </div>}

      {!collapsed && <div className="scrollbar-soft min-h-0 flex-1 overflow-y-auto px-4 pt-3 pb-4">
        {error && <p role="alert" className="mb-3 rounded-xl border border-[#e0b59d] bg-[#fff0eb] p-3 text-xs leading-5 text-[#853f2e]">{error}</p>}

        {tab === "search" ? (
          <div className="space-y-3">
            {noKey && <p className="rounded-xl bg-canvas p-3 text-xs leading-5 text-muted">Поиск и плейлисты выключены: нет ключа. Добавьте <code className="font-semibold">NEXT_PUBLIC_YOUTUBE_API_KEY</code> в файл <code className="font-semibold">.env.local</code> и перезапустите <code className="font-semibold">pnpm dev</code>.</p>}
            <form onSubmit={onSearch} className="flex gap-2">
              <label className="sr-only" htmlFor="music-search">Исполнитель или трек</label>
              <input id="music-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Исполнитель или трек" disabled={noKey} className="input" />
              <button disabled={noKey || busy || !query.trim()} className="btn btn-secondary shrink-0 px-3.5"><Icon name="search" size={16} /><span className="sr-only">Найти</span></button>
            </form>
            <form onSubmit={onLoadPlaylist} className="flex gap-2">
              <label className="sr-only" htmlFor="music-playlist">Ссылка на плейлист YouTube</label>
              <input id="music-playlist" value={link} onChange={(event) => setLink(event.target.value)} placeholder="Ссылка на плейлист YouTube" disabled={noKey} className="input" />
              <button disabled={noKey || busy || !link.trim()} className="btn btn-secondary shrink-0 px-3.5">OK</button>
            </form>
            {busy && <p role="status" className="text-xs text-muted">Загружаем…</p>}
            {results.length > 0 && (
              <ul className="space-y-0.5">
                {results.map((track) => (
                  <TrackRow key={track.id} track={track} active={track.id === current?.id}>
                    <button onClick={() => playNow(track)} title={track.title} className="min-w-0 flex-1 text-left"><span className="block truncate text-xs font-medium">{track.title}</span><span className="block truncate text-[10px] text-muted">{track.channel}</span></button>
                    <button onClick={() => addToQueue(track)} aria-label={`Добавить в очередь: ${track.title}`} className="rounded-lg p-2 text-muted hover:bg-white hover:text-ink"><Icon name="plus" size={16} /></button>
                  </TrackRow>
                ))}
              </ul>
            )}
          </div>
        ) : queue.length === 0 ? (
          <p className="py-6 text-center text-xs leading-5 text-muted">Очередь пуста. Найдите трек во вкладке «Поиск» или загрузите плейлист.</p>
        ) : (
          <div className="space-y-2">
            <ul className="space-y-0.5">
              {queue.map((track, position) => (
                <TrackRow key={`${track.id}-${position}`} track={track} active={position === index}>
                  <button onClick={() => playIndex(position)} title={track.title} className="min-w-0 flex-1 text-left"><span className={`block truncate text-xs ${position === index ? "font-bold" : "font-medium"}`}>{position + 1}. {track.title}</span><span className="block truncate text-[10px] text-muted">{track.channel}</span></button>
                  <button onClick={() => removeAt(position)} aria-label={`Убрать из очереди: ${track.title}`} className="rounded-lg p-2 text-muted hover:bg-white hover:text-ink"><Icon name="close" size={14} /></button>
                </TrackRow>
              ))}
            </ul>
            <button onClick={clearQueue} className="btn btn-ghost w-full text-xs"><Icon name="trash" size={15} />Очистить очередь</button>
          </div>
        )}
      </div>}
    </section>
  );
}
