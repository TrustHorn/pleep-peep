"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "./ui";
import { avatarColor, emojiGroups, emojiUrl, initials, isEmojiOnly, parseMessage, type ChatProfile } from "@/lib/chat";
import { roleLabels, isWorkspaceRole } from "@/lib/permissions";

/** Эмодзи картинкой Twemoji — одинаково красиво на любой системе; если картинка не загрузилась, остаётся символ. */
export function Emoji({ value, className = "emoji-img" }: { value: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <span className={className} role="img" aria-label={value}>{value}</span>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={emojiUrl(value)} alt={value} className={className} draggable={false} loading="lazy" onError={() => setFailed(true)}/>;
}

/** Текст сообщения: ссылки кликабельны, эмодзи картинками, упоминания подсвечены. HTML не вставляется. */
export function MessageText({ text }: { text: string }) {
  const big = isEmojiOnly(text);
  return <span className={`whitespace-pre-wrap break-words ${big ? "emoji-big" : ""}`}>{parseMessage(text).map((segment, index) => {
    if (segment.type === "link") return <a key={index} href={segment.value} target="_blank" rel="noreferrer noopener" className="text-accent underline decoration-accent/40 underline-offset-2 hover:decoration-accent">{segment.value}</a>;
    if (segment.type === "emoji") return <Emoji key={index} value={segment.value}/>;
    if (segment.type === "mention") return <span key={index} className="rounded bg-accent/15 px-1 font-medium text-accent">{segment.value}</span>;
    return <span key={index}>{segment.value}</span>;
  })}</span>;
}

export function Avatar({ profile, size = 36, speaking, online, className = "" }: { profile: Pick<ChatProfile, "user_id" | "name" | "avatar_url"> | null; size?: number; speaking?: boolean; online?: boolean; className?: string }) {
  const id = profile?.user_id ?? "?";
  return <span className={`speak-ring relative inline-flex shrink-0 rounded-full ${className}`} data-speaking={speaking ? "true" : "false"} style={{ height: size, width: size }}>
    <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-full font-semibold text-white" style={{ background: avatarColor(id), fontSize: Math.max(10, size * 0.36) }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {profile?.avatar_url ? <img src={profile.avatar_url} alt="" className="h-full w-full object-cover"/> : initials(profile?.name ?? "?")}
    </span>
    {online !== undefined && <span className="absolute -right-0.5 -bottom-0.5 rounded-full border-surface" style={{ height: Math.max(10, size * 0.3), width: Math.max(10, size * 0.3), background: online ? "#4fbf7a" : "#8b9286", borderWidth: Math.max(2, Math.round(size * 0.04)), borderStyle: "solid" }} aria-label={online ? "в сети" : "не в сети"}/>}
  </span>;
}

export const roleName = (role: string) => isWorkspaceRole(role) ? roleLabels[role] : role;

/** Палитра эмодзи: свои группы и картинки, без системного окна. */
export function EmojiPicker({ onPick, onClose }: { onPick: (emoji: string) => void; onClose: () => void }) {
  const [group, setGroup] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDown = (event: MouseEvent) => { if (ref.current && !ref.current.contains(event.target as Node)) onClose(); };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [onClose]);
  return <div ref={ref} role="dialog" aria-label="Эмодзи" className="z-30 w-[300px] overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl">
    <div className="flex gap-1 border-b border-border p-2">{emojiGroups.map((item, index) => <button key={item.name} type="button" title={item.name} aria-pressed={group === index} onClick={() => setGroup(index)} className={`flex h-8 w-9 items-center justify-center rounded-lg ${group === index ? "bg-soft" : "hover:bg-soft/60"}`}><Emoji value={item.icon}/></button>)}</div>
    <p className="px-3 pt-2 text-[11px] font-semibold tracking-wide text-muted uppercase">{emojiGroups[group].name}</p>
    <div className="grid max-h-56 grid-cols-8 gap-0.5 overflow-y-auto p-2 scrollbar-soft">{emojiGroups[group].items.map((emoji) => <button key={emoji} type="button" onClick={() => onPick(emoji)} className="flex h-8 w-8 items-center justify-center rounded-lg text-lg transition-transform hover:scale-110 hover:bg-soft" aria-label={emoji}><Emoji value={emoji}/></button>)}</div>
  </div>;
}

/** Видео участника без стандартных элементов управления браузера. */
export function VideoView({ stream, mirrored, muted = true, className = "" }: { stream: MediaStream; mirrored?: boolean; muted?: boolean; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (video.srcObject !== stream) video.srcObject = stream;
    void video.play().catch(() => undefined);
  }, [stream]);
  return <video ref={ref} autoPlay playsInline muted={muted} disablePictureInPicture controls={false} className={`h-full w-full object-cover ${mirrored ? "-scale-x-100" : ""} ${className}`}/>;
}

export function TypingLine({ names }: { names: string[] }) {
  if (!names.length) return <div className="h-5"/>;
  const label = names.length === 1 ? `${names[0]} печатает` : names.length === 2 ? `${names[0]} и ${names[1]} печатают` : "Несколько человек печатают";
  return <div className="flex h-5 items-center gap-1.5 px-1 text-[11px] text-muted" role="status"><span className="flex gap-0.5">{[0, 1, 2].map((dot) => <span key={dot} className="typing-dot h-1 w-1 rounded-full bg-muted"/>)}</span>{label}…</div>;
}

export { Icon };
