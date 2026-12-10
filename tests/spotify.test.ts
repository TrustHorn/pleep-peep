import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { authorizeUrl, base64Url, formatTime, needsRefresh, pickImage, playlistTracks, randomString, redirectUri, spotifyErrorMessage, toPlaylist, toTrack, tokenFromResponse } from "../src/lib/spotify";

const raw = { id: "t1", uri: "spotify:track:t1", name: "Песня", type: "track", duration_ms: 185000, artists: [{ name: "A" }, { name: "B" }], album: { name: "Альбом", images: [{ url: "big", width: 640 }, { url: "small", width: 64 }, { url: "tiny", width: 32 }] }, external_urls: { spotify: "https://open.spotify.com/track/t1" } };

describe("Spotify: вход", () => {
  it("адрес возврата совпадает с Redirect URI в кабинете", () => {
    assert.equal(redirectUri("https://trusthorn.github.io", "/pleep-peep"), "https://trusthorn.github.io/pleep-peep/spotify/");
    assert.equal(redirectUri("http://localhost:3000", ""), "http://localhost:3000/spotify/");
  });
  it("PKCE: ссылка на вход без секрета, с S256 и нужными правами", () => {
    const url = new URL(authorizeUrl({ clientId: "id", redirectUri: "https://x/spotify/", challenge: "ch", state: "st" }));
    assert.equal(url.searchParams.get("code_challenge_method"), "S256");
    assert.equal(url.searchParams.get("response_type"), "code");
    assert.ok(url.searchParams.get("scope")?.split(" ").includes("streaming"));
    assert.equal(url.searchParams.get("client_secret"), null);
  });
  it("случайная строка и base64url без запрещённых символов", () => {
    assert.match(randomString(64), /^[A-Za-z0-9\-._~]{64}$/);
    assert.equal(base64Url(new Uint8Array([251, 255, 191])), "-_-_");
  });
  it("токен: обновление заранее и сохранение refresh_token", () => {
    const first = tokenFromResponse({ access_token: "a", refresh_token: "r", expires_in: 3600 }, null, 0);
    assert.equal(first.expires_at, 3_600_000);
    assert.equal(tokenFromResponse({ access_token: "b", expires_in: 3600 }, first, 0).refresh_token, "r");
    assert.ok(!needsRefresh(first, 0));
    assert.ok(needsRefresh(first, 3_560_000));
  });
});

describe("Spotify: ответы API (формат 2026)", () => {
  it("трек: исполнители, картинка, длительность", () => {
    const track = toTrack(raw);
    assert.equal(track?.artists, "A, B");
    assert.equal(track?.image, "small");
    assert.equal(formatTime(track?.durationMs ?? 0), "3:05");
  });
  it("плейлист: элементы в item, старый формат track тоже понимаем; эпизоды и локальные файлы пропускаем", () => {
    const tracks = playlistTracks({ items: [{ item: raw }, { track: { ...raw, uri: "spotify:track:t2" } }, { item: { ...raw, type: "episode" } }, { item: { ...raw, is_local: true } }, { item: null }] });
    assert.deepEqual(tracks.map((track) => track.uri), ["spotify:track:t1", "spotify:track:t2"]);
  });
  it("число треков из нового поля items и старого tracks", () => {
    assert.equal(toPlaylist({ id: "p", uri: "u", name: "n", items: { total: 4 } })?.total, 4);
    assert.equal(toPlaylist({ id: "p", uri: "u", name: "n", tracks: { total: 7 } })?.total, 7);
    assert.equal(pickImage([]), null);
  });
  it("ошибки объясняются по-человечески", () => {
    assert.match(spotifyErrorMessage(403, "User not registered in the Developer Dashboard"), /User Management/);
    assert.match(spotifyErrorMessage(403, "Player command failed: Premium required"), /Premium/);
    assert.match(spotifyErrorMessage(401), /заново/);
  });
});
