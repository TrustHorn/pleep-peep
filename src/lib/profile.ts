// Профили: типы и чистые функции (подписи «был(а) в сети», местное время, ссылки на соцсети, проверка полей).

export type Socials = { instagram?: string; tiktok?: string; telegram?: string; website?: string };
export type ProfileView = {
  id: string; name: string; email: string; avatar_url: string | null; banner_url: string | null; banner_color: string | null; accent_color: string | null;
  bio: string | null; city: string | null; timezone: string | null; socials: Socials; status_text: string | null; created_at: string | null;
  last_seen_at: string | null; last_seen_hidden: boolean;
  workspaces: { id: string; name: string; role: string }[];
  activity: { title: string; action: string; created_at: string; workspace: string }[];
  stats: { messages: number; actions: number };
};
export type Colleague = { user_id: string; name: string; avatar_url: string | null; accent_color: string | null; status_text: string | null; city: string | null; last_seen_at: string | null; workspaces: string[] };

export const ONLINE_WINDOW_MS = 2 * 60_000;
export const accentPresets = ["#ef7956", "#e0a039", "#6f9c6b", "#4fa3a5", "#5b8fb9", "#7d8ad1", "#b07cc6", "#c46a8a"];
export const bannerPresets = ["#2b3a2a", "#3b2a24", "#24323b", "#33284a", "#4a2f22", "#1f3d38", "#43402a", "#2d2d33"];
export const isHex = (value: string) => /^#[0-9a-fA-F]{6}$/.test(value);

/** «в сети», «был(а) в сети 5 минут назад», «вчера в 18:40», «давно». */
export function lastSeenLabel(iso: string | null, options: { online?: boolean; hidden?: boolean; now?: Date } = {}) {
  if (options.online) return "в сети";
  if (options.hidden) return "время в сети скрыто";
  if (!iso) return "ещё не заходил(а)";
  const now = options.now ?? new Date();
  const date = new Date(iso);
  const diff = now.getTime() - date.getTime();
  if (diff < ONLINE_WINDOW_MS) return "в сети";
  const minutes = Math.round(diff / 60_000);
  if (minutes < 60) return `был(а) ${minutes} ${plural(minutes, "минуту", "минуты", "минут")} назад`;
  const hours = Math.round(minutes / 60);
  if (hours < 12 && date.toDateString() === now.toDateString()) return `был(а) ${hours} ${plural(hours, "час", "часа", "часов")} назад`;
  const time = date.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === now.toDateString()) return `был(а) сегодня в ${time}`;
  if (date.toDateString() === yesterday.toDateString()) return `был(а) вчера в ${time}`;
  if (diff < 30 * 86_400_000) return `был(а) ${date.toLocaleDateString("ru-RU", { day: "numeric", month: "long" })}`;
  return "был(а) давно";
}

export function plural(count: number, one: string, few: string, many: string) {
  const mod10 = count % 10, mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

/** Местное время человека: «14:05 (+3 ч к вам)». */
export function localTime(timezone: string | null, now = new Date()) {
  if (!timezone) return null;
  try {
    const time = now.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", timeZone: timezone });
    const offset = (tz: string | undefined) => { const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "shortOffset" }).formatToParts(now).find((part) => part.type === "timeZoneName")?.value ?? "GMT"; const match = parts.match(/GMT([+-]\d+)(?::(\d+))?/); return match ? Number(match[1]) + Math.sign(Number(match[1])) * Number(match[2] ?? 0) / 60 : 0; };
    const delta = offset(timezone) - offset(undefined);
    return delta === 0 ? `${time}, как у вас` : `${time} (${delta > 0 ? "+" : ""}${delta} ч к вам)`;
  } catch { return null; }
}

export function timezones(): string[] {
  try { return (Intl as unknown as { supportedValuesOf(key: string): string[] }).supportedValuesOf("timeZone"); }
  catch { return ["Asia/Almaty", "Asia/Aqtobe", "Europe/Moscow", "Europe/Istanbul", "Asia/Tashkent", "Asia/Bishkek", "Europe/London", "UTC"]; }
}

/** Ник или ссылка → безопасная ссылка на профиль в соцсети. */
export function socialUrl(kind: keyof Socials, value: string | undefined): string | null {
  const raw = (value ?? "").trim();
  if (!raw) return null;
  if (kind === "website") {
    const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    try { const url = new URL(withScheme); return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null; } catch { return null; }
  }
  const handle = raw.replace(/^(https?:\/\/)?(www\.)?(instagram\.com|tiktok\.com\/@?|t\.me)\/?/i, "").replace(/^@/, "").replace(/[/?#].*$/, "");
  if (!/^[A-Za-z0-9._]{2,40}$/.test(handle)) return null;
  return kind === "instagram" ? `https://www.instagram.com/${handle}/` : kind === "tiktok" ? `https://www.tiktok.com/@${handle}` : `https://t.me/${handle}`;
}

export function cleanSocials(input: Socials): Socials {
  const result: Socials = {};
  for (const key of ["instagram", "tiktok", "telegram", "website"] as const) {
    const value = (input[key] ?? "").trim();
    if (value && socialUrl(key, value)) result[key] = value.slice(0, 120);
  }
  return result;
}

export const socialLabels: Record<keyof Socials, string> = { instagram: "Instagram", tiktok: "TikTok", telegram: "Telegram", website: "Сайт" };
