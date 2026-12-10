// Чат команды: типы и чистые функции (группировка сообщений, эмодзи, ссылки, реакции).

export type ChatChannel = { id: string; workspace_id: string; name: string; kind: "text" | "voice"; position: number; created_at: string };
export type ChatMessage = { id: string; channel_id: string; workspace_id: string; author_id: string; body: string; reply_to: string | null; edited_at: string | null; created_at: string };
export type ChatReaction = { message_id: string; workspace_id: string; user_id: string; emoji: string };
export type ChatProfile = { user_id: string; name: string; email: string; avatar_url: string | null; role: string; status_text: string | null };

export const MAX_MESSAGE = 4000;
const GROUP_GAP_MS = 5 * 60_000;

/** Подряд идущие сообщения одного автора (с паузой меньше 5 минут) показываются одной группой. */
export function groupMessages(messages: ChatMessage[]) {
  const groups: { authorId: string; startedAt: string; items: ChatMessage[] }[] = [];
  for (const message of messages) {
    const last = groups.at(-1);
    const lastItem = last?.items.at(-1);
    if (last && lastItem && last.authorId === message.author_id && !message.reply_to
      && Date.parse(message.created_at) - Date.parse(lastItem.created_at) < GROUP_GAP_MS
      && sameDay(message.created_at, lastItem.created_at)) last.items.push(message);
    else groups.push({ authorId: message.author_id, startedAt: message.created_at, items: [message] });
  }
  return groups;
}

export const sameDay = (a: string, b: string) => new Date(a).toDateString() === new Date(b).toDateString();

export function dayLabel(iso: string, now = new Date()) {
  const date = new Date(iso);
  const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === now.toDateString()) return "Сегодня";
  if (date.toDateString() === yesterday.toDateString()) return "Вчера";
  return date.toLocaleDateString("ru-RU", { day: "numeric", month: "long", ...(date.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) });
}

export const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });

/** Реакции сообщения: эмодзи → кто поставил. Порядок — по первому появлению. */
export function aggregateReactions(reactions: ChatReaction[], messageId: string) {
  const map = new Map<string, string[]>();
  for (const reaction of reactions) {
    if (reaction.message_id !== messageId) continue;
    map.set(reaction.emoji, [...(map.get(reaction.emoji) ?? []), reaction.user_id]);
  }
  return [...map.entries()].map(([emoji, users]) => ({ emoji, users, count: users.length }));
}

/* ---------- Текст сообщения: ссылки, эмодзи, упоминания ---------- */
export type Segment = { type: "text"; value: string } | { type: "link"; value: string } | { type: "emoji"; value: string } | { type: "mention"; value: string };

const EMOJI = /(\p{Extended_Pictographic}(?:️|\p{Emoji_Modifier})?(?:‍\p{Extended_Pictographic}(?:️|\p{Emoji_Modifier})?)*|[\u{1F1E6}-\u{1F1FF}]{2})/u;
const TOKEN = new RegExp(`(https?:\\/\\/[^\\s<]+[^\\s<.,:;"')\\]!?])|(@[\\p{L}\\p{N}._-]{2,40})|${EMOJI.source}`, "gu");

/** Разбивает текст на куски для безопасного вывода (без HTML). */
export function parseMessage(text: string): Segment[] {
  const segments: Segment[] = [];
  let last = 0;
  for (const match of text.matchAll(TOKEN)) {
    const index = match.index ?? 0;
    if (index > last) segments.push({ type: "text", value: text.slice(last, index) });
    if (match[1]) segments.push({ type: "link", value: match[1] });
    else if (match[2]) segments.push({ type: "mention", value: match[2] });
    else segments.push({ type: "emoji", value: match[0] });
    last = index + match[0].length;
  }
  if (last < text.length) segments.push({ type: "text", value: text.slice(last) });
  return segments;
}

/** Сообщение только из 1–3 эмодзи показывается крупно, как в мессенджерах. */
export function isEmojiOnly(text: string) {
  const segments = parseMessage(text.trim()).filter((segment) => !(segment.type === "text" && !segment.value.trim()));
  return segments.length > 0 && segments.length <= 3 && segments.every((segment) => segment.type === "emoji");
}

/** Код картинки Twemoji для эмодзи: «👍🏽» → «1f44d-1f3fd». */
export function emojiCode(emoji: string) {
  const points = [...emoji].map((char) => char.codePointAt(0)!.toString(16));
  return (emoji.includes("‍") ? points : points.filter((point) => point !== "fe0f")).join("-");
}
export const emojiUrl = (emoji: string) => `https://cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/svg/${emojiCode(emoji)}.svg`;

export const quickReactions = ["👍", "❤️", "😂", "🔥", "🎉", "👀"];
export const emojiGroups: { name: string; icon: string; items: string[] }[] = [
  { name: "Смайлы", icon: "😀", items: ["😀", "😃", "😄", "😁", "😆", "😅", "🤣", "😂", "🙂", "😉", "😊", "😇", "🥰", "😍", "🤩", "😘", "😋", "😜", "🤪", "🤗", "🤔", "🤨", "😐", "😶", "🙄", "😏", "😴", "😎", "🤓", "🧐", "😕", "😟", "😮", "😲", "🥺", "😢", "😭", "😤", "😡", "🤯", "😳", "🥳", "😱", "🫠", "🤫", "🤭", "🫡", "🥲"] },
  { name: "Жесты", icon: "👍", items: ["👍", "👎", "👌", "🤌", "✌️", "🤞", "🤙", "👏", "🙌", "👐", "🙏", "🤝", "💪", "👋", "✍️", "🫶", "👀", "🧠", "🫵", "☝️", "👉", "👈", "🖐️", "✋"] },
  { name: "Символы", icon: "❤️", items: ["❤️", "🧡", "💛", "💚", "💙", "💜", "🖤", "🤍", "💔", "💯", "🔥", "✨", "⭐", "🌟", "💥", "💫", "✅", "❌", "❗", "❓", "⚡", "💡", "📌", "🎯"] },
  { name: "Работа", icon: "💼", items: ["🎬", "🎥", "📹", "📸", "🎤", "🎧", "📈", "📉", "📊", "📝", "📅", "⏰", "💼", "💻", "📱", "☕", "🍵", "🍰", "🎉", "🎊", "🚀", "🏆", "🥇", "📣"] },
];

/** Короткие коды, которые сами превращаются в эмодзи при отправке. */
const shortcodes: Record<string, string> = { ":)": "🙂", ":-)": "🙂", ":D": "😄", ";)": "😉", ":(": "😕", "<3": "❤️", ":fire:": "🔥", ":ok:": "👌", ":+1:": "👍" };
export function applyShortcodes(text: string) {
  return text.replace(/(^|\s)(:\)|:-\)|:D|;\)|:\(|<3|:fire:|:ok:|:\+1:)(?=\s|$)/g, (_, space: string, code: string) => `${space}${shortcodes[code]}`);
}

export const initials = (name: string) => name.trim().split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase() || "?";

/** Стабильный цвет аватара по id пользователя. */
const avatarColors = ["#ef7956", "#6f9c6b", "#5b8fb9", "#b07cc6", "#d9a441", "#4fa3a5", "#c46a8a", "#7d8ad1"];
export function avatarColor(id: string) {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return avatarColors[hash % avatarColors.length];
}
