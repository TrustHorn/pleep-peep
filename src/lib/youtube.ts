export type Track = { id: string; title: string; channel: string; thumb: string };

/** Ключ вшивается в статическую сборку, поэтому его нужно ограничить по адресу сайта в Google Cloud. */
export const YOUTUBE_KEY = process.env.NEXT_PUBLIC_YOUTUBE_API_KEY ?? "";

/* ---------- IFrame Player API: минимальные типы ---------- */

export interface YTPlayer {
  loadVideoById(videoId: string): void;
  cueVideoById(videoId: string): void;
  playVideo(): void;
  pauseVideo(): void;
  stopVideo(): void;
  setVolume(volume: number): void;
  destroy(): void;
}

export type YTPlayerOptions = {
  width: string;
  height: string;
  playerVars?: Record<string, number | string>;
  events: {
    onReady?: () => void;
    onStateChange?: (event: { data: number }) => void;
    onError?: (event: { data: number }) => void;
  };
};

declare global {
  interface Window {
    YT?: { Player: new (element: HTMLElement, options: YTPlayerOptions) => YTPlayer };
    onYouTubeIframeAPIReady?: () => void;
  }
}

/** Коды состояний плеера из документации IFrame API. */
export const PlayerState = { ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3 } as const;

let apiPromise: Promise<void> | null = null;

/** Подключает скрипт YouTube IFrame API один раз на всё приложение. */
export function loadYouTubeApi(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve();
  apiPromise ??= new Promise<void>((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      resolve();
    };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = () => {
      apiPromise = null;
      reject(new Error("Не удалось загрузить плеер YouTube. Проверьте интернет или блокировщик рекламы."));
    };
    document.head.appendChild(script);
  });
  return apiPromise;
}

/* ---------- YouTube Data API v3 ---------- */

const ERROR_MESSAGES: Record<string, string> = {
  quotaExceeded: "Дневная квота YouTube закончилась. Попробуйте завтра или вставьте ссылку на плейлист (она почти ничего не стоит).",
  keyInvalid: "Ключ YouTube не подходит. Проверьте NEXT_PUBLIC_YOUTUBE_API_KEY.",
  badRequest: "Ключ YouTube не подходит или запрос неверный. Проверьте NEXT_PUBLIC_YOUTUBE_API_KEY.",
  ipRefererBlocked: "Ключ запрещён для этого адреса сайта. Добавьте адрес в ограничения ключа (HTTP referrers).",
  forbidden: "YouTube отказал в доступе. Проверьте, что включён YouTube Data API v3 и ключ не ограничен другим сервисом.",
  playlistNotFound: "Плейлист не найден. Он закрытый или это автоплейлист «Микс», такие загрузить нельзя.",
  notFound: "Плейлист не найден. Он закрытый или это автоплейлист «Микс», такие загрузить нельзя.",
};

export class YouTubeError extends Error {}

async function callApi(path: string, params: Record<string, string>): Promise<unknown> {
  const url = new URL(`https://www.googleapis.com/youtube/v3/${path}`);
  Object.entries({ ...params, key: YOUTUBE_KEY }).forEach(([name, value]) => url.searchParams.set(name, value));
  let response: Response;
  try {
    response = await fetch(url);
  } catch {
    throw new YouTubeError("Нет связи с YouTube. Проверьте интернет.");
  }
  if (!response.ok) {
    let reason = "";
    try {
      const body = (await response.json()) as { error?: { errors?: { reason?: string }[] } };
      reason = body.error?.errors?.[0]?.reason ?? "";
    } catch {
      /* тело ответа не JSON */
    }
    throw new YouTubeError(ERROR_MESSAGES[reason] ?? `YouTube вернул ошибку ${response.status}.`);
  }
  return response.json();
}

/** Названия в ответе API приходят с HTML-сущностями (&amp;, &#39;). */
function decodeEntities(text: string): string {
  const area = document.createElement("textarea");
  area.innerHTML = text;
  return area.value;
}

type Thumbnails = { default?: { url: string }; medium?: { url: string } };

const searchCache = new Map<string, Track[]>();

/** Один поиск стоит 100 единиц квоты из 10 000 в сутки, поэтому повторные запросы берём из кэша. */
export async function searchTracks(query: string): Promise<Track[]> {
  const normalized = query.trim().toLowerCase();
  const cached = searchCache.get(normalized);
  if (cached) return cached;
  const data = (await callApi("search", {
    part: "snippet",
    type: "video",
    videoCategoryId: "10",
    videoEmbeddable: "true",
    videoSyndicated: "true",
    maxResults: "15",
    q: query.trim(),
  })) as { items?: { id: { videoId: string }; snippet: { title: string; channelTitle: string; thumbnails?: Thumbnails } }[] };
  const tracks = (data.items ?? []).map((item) => ({
    id: item.id.videoId,
    title: decodeEntities(item.snippet.title),
    channel: decodeEntities(item.snippet.channelTitle),
    thumb: item.snippet.thumbnails?.default?.url ?? "",
  }));
  searchCache.set(normalized, tracks);
  return tracks;
}

/** Принимает ссылку с параметром list=… или сам идентификатор плейлиста. */
export function parsePlaylistId(input: string): string | null {
  const text = input.trim();
  if (/^(PL|UU|OL|FL)[\w-]{10,}$/.test(text)) return text;
  try {
    return new URL(text).searchParams.get("list");
  } catch {
    return null;
  }
}

const MAX_PLAYLIST_TRACKS = 200;

/** Загрузка плейлиста стоит 1 единицу квоты за страницу из 50 треков. */
export async function loadPlaylist(listId: string): Promise<Track[]> {
  const tracks: Track[] = [];
  let pageToken = "";
  do {
    const params: Record<string, string> = { part: "snippet", maxResults: "50", playlistId: listId };
    if (pageToken) params.pageToken = pageToken;
    const data = (await callApi("playlistItems", params)) as {
      nextPageToken?: string;
      items?: { snippet: { title: string; videoOwnerChannelTitle?: string; resourceId?: { videoId?: string }; thumbnails?: Thumbnails } }[];
    };
    for (const { snippet } of data.items ?? []) {
      const id = snippet.resourceId?.videoId;
      if (!id || snippet.title === "Private video" || snippet.title === "Deleted video") continue;
      tracks.push({
        id,
        title: decodeEntities(snippet.title),
        channel: decodeEntities((snippet.videoOwnerChannelTitle ?? "").replace(/ - Topic$/, "")),
        thumb: snippet.thumbnails?.default?.url ?? "",
      });
    }
    pageToken = data.nextPageToken ?? "";
  } while (pageToken && tracks.length < MAX_PLAYLIST_TRACKS);
  return tracks.slice(0, MAX_PLAYLIST_TRACKS);
}
