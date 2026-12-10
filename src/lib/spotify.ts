// Spotify: вход по PKCE (без секрета), разбор ответов Web API с учётом изменений февраля 2026
// (playlist.tracks → items, item вместо track, поиск не больше 10 результатов за запрос).

export const SPOTIFY_CLIENT_ID = process.env.NEXT_PUBLIC_SPOTIFY_CLIENT_ID || "285d23a7c169420bb289391e23d1727b";
export const SPOTIFY_SCOPES = [
  "streaming", "user-read-private", "user-read-playback-state", "user-modify-playback-state",
  "playlist-read-private", "playlist-read-collaborative", "playlist-modify-private", "playlist-modify-public",
];
export const SEARCH_PAGE = 10;

export type SpotifyToken = { access_token: string; refresh_token: string; expires_at: number; scope: string };
export type SpotifyTrack = { id: string; uri: string; name: string; artists: string; album: string; image: string | null; imageLarge: string | null; durationMs: number; url: string | null };
export type SpotifyPlaylist = { id: string; uri: string; name: string; image: string | null; total: number | null; ownerId: string | null; url: string | null };

/** Адрес, на который Spotify вернёт после входа. Должен совпадать с Redirect URI в кабинете Spotify. */
export function redirectUri(origin: string, basePath: string) {
  return `${origin}${basePath.replace(/\/$/, "")}/spotify/`;
}

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~";
export function randomString(length: number, random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))) {
  return Array.from(random(length), (byte) => ALPHABET[byte % ALPHABET.length]).join("");
}

export function base64Url(bytes: ArrayBuffer | Uint8Array) {
  const array = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  for (const byte of array) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function codeChallenge(verifier: string) {
  return base64Url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
}

export function authorizeUrl(options: { clientId: string; redirectUri: string; challenge: string; state: string }) {
  const params = new URLSearchParams({
    client_id: options.clientId, response_type: "code", redirect_uri: options.redirectUri,
    code_challenge_method: "S256", code_challenge: options.challenge, state: options.state, scope: SPOTIFY_SCOPES.join(" "),
  });
  return `https://accounts.spotify.com/authorize?${params}`;
}

export function tokenFromResponse(body: { access_token: string; refresh_token?: string; expires_in: number; scope?: string }, previous: SpotifyToken | null, now = Date.now()): SpotifyToken {
  return { access_token: body.access_token, refresh_token: body.refresh_token ?? previous?.refresh_token ?? "", expires_at: now + body.expires_in * 1000, scope: body.scope ?? previous?.scope ?? "" };
}

export const needsRefresh = (token: SpotifyToken, now = Date.now()) => token.expires_at - now < 60_000;

type RawImage = { url: string; width?: number | null };
type RawTrack = { id?: string | null; uri?: string; name?: string; type?: string; is_local?: boolean; duration_ms?: number; artists?: { name: string }[]; album?: { name?: string; images?: RawImage[] }; external_urls?: { spotify?: string } };

/** Самая маленькая картинка не меньше 64 px — для списков. */
export function pickImage(images: RawImage[] | undefined | null, min = 64): string | null {
  if (!images?.length) return null;
  const sorted = [...images].sort((a, b) => (a.width ?? 0) - (b.width ?? 0));
  return (sorted.find((image) => (image.width ?? 0) >= min) ?? sorted[sorted.length - 1]).url;
}

export function toTrack(raw: RawTrack | null | undefined): SpotifyTrack | null {
  if (!raw || !raw.uri || !raw.name || raw.is_local || (raw.type && raw.type !== "track")) return null;
  return {
    id: raw.id ?? raw.uri, uri: raw.uri, name: raw.name, artists: (raw.artists ?? []).map((artist) => artist.name).join(", "),
    album: raw.album?.name ?? "", image: pickImage(raw.album?.images), imageLarge: pickImage(raw.album?.images, 300), durationMs: raw.duration_ms ?? 0, url: raw.external_urls?.spotify ?? null,
  };
}

/** Элементы плейлиста: новое поле item, старое track — на случай, если Spotify вернёт прежний формат. */
export function playlistTracks(body: { items?: { item?: RawTrack | null; track?: RawTrack | null }[] }): SpotifyTrack[] {
  return (body.items ?? []).map((entry) => toTrack(entry.item ?? entry.track)).filter((track): track is SpotifyTrack => track !== null);
}

type RawPlaylist = { id: string; uri: string; name: string; images?: RawImage[] | null; owner?: { id?: string }; items?: { total?: number }; tracks?: { total?: number }; external_urls?: { spotify?: string } };
export function toPlaylist(raw: RawPlaylist | null): SpotifyPlaylist | null {
  if (!raw?.id) return null;
  return { id: raw.id, uri: raw.uri, name: raw.name || "Без названия", image: pickImage(raw.images ?? undefined, 100), total: raw.items?.total ?? raw.tracks?.total ?? null, ownerId: raw.owner?.id ?? null, url: raw.external_urls?.spotify ?? null };
}

export function formatTime(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/** Понятное объяснение ошибки Spotify для человека, а не код. */
export function spotifyErrorMessage(status: number, message = ""): string {
  const text = message.toLowerCase();
  if (status === 401) return "Вход в Spotify истёк. Подключите Spotify заново.";
  if (status === 403 && (text.includes("registered") || text.includes("developer"))) return "Ваш аккаунт Spotify не добавлен в приложение. Владелец должен добавить вашу почту в Spotify Dashboard → User Management.";
  if (status === 403 && text.includes("premium")) return "Для проигрывания на сайте нужен Spotify Premium.";
  if (status === 403) return "Spotify не разрешил это действие. Возможно, плейлист чужой или аккаунт не добавлен в приложение.";
  if (status === 404) return "Плеер на сайте ещё не готов. Подождите пару секунд и попробуйте снова.";
  if (status === 429) return "Слишком много запросов к Spotify. Подождите минуту.";
  return message || "Spotify не ответил. Проверьте интернет и попробуйте снова.";
}
