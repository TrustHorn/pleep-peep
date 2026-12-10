// Импорт публикаций из CSV: выгрузки TikTok Studio, Instagram (Meta Business Suite) или своей таблицы.
// Названия колонок распознаются на русском и английском, разделитель — запятая, точка с запятой или табуляция.

import { normalizeHandle, normalizeTags, platformFromUrl, isPlatform, type Platform } from "./data";

export type PostDraft = {
  line: number;
  account: string;
  platform: Platform | null;
  url: string;
  title: string;
  date: string;
  views: number | null;
  likes: number;
  comments: number;
  shares: number;
  saves: number | null;
  duration: number | null;
  tags: string[];
  topic: string;
};
export type ImportResult = { rows: PostDraft[]; errors: { line: number; message: string }[]; columns: string[] };

const aliases: Record<string, string[]> = {
  account: ["account", "аккаунт", "username", "автор", "handle", "профиль"],
  platform: ["platform", "платформа", "соцсеть"],
  url: ["url", "link", "ссылка", "permalink", "video link", "post link"],
  title: ["title", "название", "описание", "caption", "description", "подпись", "video title"],
  date: ["date", "дата", "publish time", "published", "date posted", "дата публикации", "время публикации", "post time"],
  views: ["views", "просмотры", "video views", "plays", "воспроизведения", "просмотров"],
  likes: ["likes", "лайки", "нравится", "отметки нравится", "лайков"],
  comments: ["comments", "комментарии", "комментариев"],
  shares: ["shares", "репосты", "поделились", "репостов"],
  saves: ["saves", "сохранения", "сохранили", "favorites", "сохранений"],
  duration: ["duration", "длительность", "длина", "duration (sec)", "секунд"],
  tags: ["hashtags", "хештеги", "хэштеги", "tags", "теги"],
  topic: ["topic", "тема", "рубрика", "категория"],
};

const headerKey = (value: string) => value.trim().toLowerCase().replace(/^﻿/, "").replace(/\s+/g, " ");
function columnFor(header: string) {
  const key = headerKey(header);
  return Object.entries(aliases).find(([, names]) => names.includes(key))?.[0] ?? null;
}

/** Разбор CSV с кавычками и переносами строк внутри полей. */
export function parseCsv(text: string): string[][] {
  const source = text.replace(/^﻿/, "");
  const firstLine = source.split(/\r?\n/, 1)[0] ?? "";
  const delimiter = [";", "\t", ","].map((item) => [item, firstLine.split(item).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === "\"" && source[index + 1] === "\"") { field += "\""; index += 1; }
      else if (char === "\"") quoted = false;
      else field += char;
    } else if (char === "\"" && field === "") quoted = true;
    else if (char === delimiter) { row.push(field); field = ""; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[index + 1] === "\n") index += 1;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += char;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows.filter((item) => item.some((cell) => cell.trim() !== ""));
}

/** «12 345», «1,2K», «3.4 тыс», «1,5 млн», «—» → число или null. */
export function parseCount(value: string | undefined): number | null {
  if (value === undefined) return null;
  const raw = value.trim().toLowerCase().replace(/ /g, " ");
  if (!raw || raw === "-" || raw === "—" || raw === "н/д" || raw === "n/a") return null;
  const match = raw.match(/^([\d\s.,]+)\s*(k|к|тыс\.?|m|м|млн\.?)?$/);
  if (!match) return null;
  let digits = match[1].replace(/\s/g, "");
  if (match[2]) digits = digits.replace(",", ".");
  else if (/^\d{1,3}([.,]\d{3})+$/.test(digits)) digits = digits.replace(/[.,]/g, "");
  else digits = digits.replace(",", ".");
  const number = Number(digits);
  if (!Number.isFinite(number) || number < 0) return null;
  const multiplier = !match[2] ? 1 : /^(k|к|тыс)/.test(match[2]) ? 1_000 : 1_000_000;
  return Math.round(number * multiplier);
}

/** «2026-11-03», «03.11.2026», «2026-11-03 18:40», «11/03/2026» → «2026-11-03» или null. */
export function parseDate(value: string | undefined): string | null {
  const raw = (value ?? "").trim();
  let match = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  let iso: string | null = null;
  if (match) iso = `${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}`;
  match = raw.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  if (!iso && match) iso = `${match[3]}-${match[2].padStart(2, "0")}-${match[1].padStart(2, "0")}`;
  match = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (!iso && match) iso = `${match[3]}-${match[1].padStart(2, "0")}-${match[2].padStart(2, "0")}`;
  if (!iso) return null;
  const parsed = new Date(`${iso}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === iso ? iso : null;
}

/** «0:24», «24», «1:05», «24 с» → секунды. */
export function parseDuration(value: string | undefined): number | null {
  const raw = (value ?? "").trim().replace(/\s*(с|сек|s|sec)\.?$/i, "");
  if (!raw) return null;
  const parts = raw.split(":").map(Number);
  if (parts.some((part) => !Number.isFinite(part) || part < 0)) return null;
  const seconds = parts.reduce((total, part) => total * 60 + part, 0);
  return seconds > 0 && seconds < 36_000 ? Math.round(seconds) : null;
}

export const MAX_IMPORT_ROWS = 2000;

/** Превращает CSV в черновики публикаций с понятными ошибками по строкам. */
export function importPosts(text: string): ImportResult {
  const table = parseCsv(text);
  if (table.length < 2) return { rows: [], errors: [{ line: 1, message: "В файле нет строк с данными: нужна строка заголовков и хотя бы одна публикация." }], columns: [] };
  const header = table[0].map(columnFor);
  const columns = header.filter((item): item is string => item !== null);
  const errors: ImportResult["errors"] = [];
  if (!columns.includes("date")) errors.push({ line: 1, message: "Не найдена колонка с датой (date / дата)." });
  if (!columns.includes("likes")) errors.push({ line: 1, message: "Не найдена колонка с лайками (likes / лайки)." });
  if (errors.length) return { rows: [], errors, columns };
  const rows: PostDraft[] = [];
  table.slice(1, MAX_IMPORT_ROWS + 1).forEach((cells, index) => {
    const line = index + 2;
    const get = (key: string) => { const at = header.indexOf(key); return at === -1 ? undefined : cells[at]; };
    const date = parseDate(get("date"));
    if (!date) { errors.push({ line, message: `Не распознана дата «${get("date") ?? ""}». Подходит 2026-11-03 или 03.11.2026.` }); return; }
    const likes = parseCount(get("likes"));
    if (likes === null) { errors.push({ line, message: "Нет числа лайков." }); return; }
    const url = (get("url") ?? "").trim();
    const platformCell = (get("platform") ?? "").trim();
    const platform = isPlatform(platformCell) ? platformCell : /tiktok/i.test(platformCell) ? "TikTok" : /insta/i.test(platformCell) ? "Instagram" : platformFromUrl(url);
    const accountFromUrl = url.match(/tiktok\.com\/@([^/?#]+)/i)?.[1] ?? "";
    rows.push({
      line,
      account: normalizeHandle(get("account") ?? accountFromUrl),
      platform,
      url,
      title: (get("title") ?? "").trim().slice(0, 200) || "Без названия",
      date,
      views: parseCount(get("views")),
      likes,
      comments: parseCount(get("comments")) ?? 0,
      shares: parseCount(get("shares")) ?? 0,
      saves: parseCount(get("saves")),
      duration: parseDuration(get("duration")),
      tags: normalizeTags(get("tags") ?? ""),
      topic: (get("topic") ?? "").trim().slice(0, 80),
    });
  });
  if (table.length - 1 > MAX_IMPORT_ROWS) errors.push({ line: MAX_IMPORT_ROWS + 2, message: `Загружены первые ${MAX_IMPORT_ROWS} строк, остальные пропущены.` });
  return { rows, errors, columns };
}

/** Комментарии, вставленные текстом: по одному на строку, «автор: текст» или просто текст. */
export function parseCommentLines(text: string): { author: string; text: string }[] {
  return text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).slice(0, 1000).map((line) => {
    const match = line.match(/^@?([\p{L}\p{N}._-]{2,40})\s*[:—–-]\s+(.+)$/u);
    return match ? { author: match[1], text: match[2].slice(0, 2000) } : { author: "", text: line.slice(0, 2000) };
  });
}

/** Шаблон CSV для загрузки. */
export const csvTemplate = "account;platform;url;title;date;views;likes;comments;shares;saves;duration;hashtags;topic\n" +
  "brand.account;TikTok;https://www.tiktok.com/@brand.account/video/123;Название ролика;2026-11-03;12500;980;45;30;;0:24;#тег1 #тег2;Тема\n";
