"use client";

import Link from "next/link";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useAuth } from "@/components/auth-context";
import { useWorkspace } from "@/components/app-shell";
import { useCall } from "@/components/call-context";
import { useWorkspaceAccess } from "@/components/workspace-context";
import { Avatar, Emoji, EmojiPicker, Icon, MessageText, TypingLine, VideoView, roleName } from "@/components/chat-parts";
import { Modal, PageHeading } from "@/components/ui";
import { supabase } from "@/lib/supabase";
import { aggregateReactions, applyShortcodes, dayLabel, groupMessages, MAX_MESSAGE, quickReactions, sameDay, timeLabel, type ChatChannel, type ChatMessage, type ChatProfile, type ChatReaction } from "@/lib/chat";

const PAGE = 60;

export default function ChatPage() {
  const { mode, setupError } = useWorkspaceAccess();
  const call = useCall();
  if (mode !== "shared" || !call.enabled) return <div className="p-5 sm:p-8">
    <PageHeading eyebrow="КОМАНДА НА СВЯЗИ" title="Созвоны и чат" description="Текстовые каналы, голос, видео и демонстрация экрана для вашей команды."/>
    <p role="alert" className="rounded-2xl border border-warning/30 bg-warning-soft p-4 text-xs leading-6 text-warning">{setupError || "Чат работает в командном пространстве: войдите в аккаунт. Если вы уже вошли — база данных ещё не готова, обратитесь к администратору."}</p>
  </div>;
  return <ChatApp/>;
}

function ChatApp() {
  const { user } = useAuth();
  const { toast } = useWorkspace();
  const access = useWorkspaceAccess();
  const call = useCall();
  const workspaceId = access.current.id;
  const [channels, setChannels] = useState<ChatChannel[]>([]);
  const [profiles, setProfiles] = useState<ChatProfile[]>([]);
  const [activeId, setActiveId] = useState<string>("");
  const [messages, setMessages] = useState<Record<string, ChatMessage[]>>({});
  const [reactions, setReactions] = useState<ChatReaction[]>([]);
  const [hasMore, setHasMore] = useState<Record<string, boolean>>({});
  const [unread, setUnread] = useState<Record<string, number>>({});
  const [loadError, setLoadError] = useState("");
  const [profileOpen, setProfileOpen] = useState<ChatProfile | null>(null);
  const [newChannel, setNewChannel] = useState<"text" | "voice" | null>(null);
  const [membersOpen, setMembersOpen] = useState(true);
  const activeRef = useRef(activeId);
  useEffect(() => { activeRef.current = activeId; }, [activeId]);

  const profileOf = useCallback((id: string) => profiles.find((item) => item.user_id === id) ?? null, [profiles]);
  const onlineIds = useMemo(() => new Set(call.online.map((entry) => entry.userId)), [call.online]);
  const active = channels.find((channel) => channel.id === activeId) ?? null;
  const canManage = access.role === "owner" || access.role === "smm";

  /* ---------- Загрузка ---------- */
  useEffect(() => {
    let alive = true;
    Promise.all([
      supabase.rpc("chat_ensure_channels", { p_workspace: workspaceId }),
      supabase.rpc("chat_member_profiles", { p_workspace: workspaceId }),
    ]).then(([channelResult, profileResult]) => {
      if (!alive) return;
      if (channelResult.error) { setLoadError(channelResult.error.message); return; }
      const list = (channelResult.data ?? []) as ChatChannel[];
      setChannels(list);
      setProfiles((profileResult.data ?? []) as ChatProfile[]);
      setActiveId((current) => current || list.find((channel) => channel.kind === "text")?.id || "");
    });
    return () => { alive = false; };
  }, [workspaceId]);

  const loadMessages = useCallback(async (channelId: string, before?: string) => {
    let query = supabase.from("chat_messages").select("*").eq("channel_id", channelId).order("created_at", { ascending: false }).limit(PAGE);
    if (before) query = query.lt("created_at", before);
    const { data, error } = await query;
    if (error) { toast(error.message); return; }
    const page = ((data ?? []) as ChatMessage[]).reverse();
    setMessages((previous) => ({ ...previous, [channelId]: before ? [...page, ...(previous[channelId] ?? [])] : page }));
    setHasMore((previous) => ({ ...previous, [channelId]: page.length === PAGE }));
    if (page.length) {
      const { data: reactionRows } = await supabase.from("chat_reactions").select("message_id, workspace_id, user_id, emoji").in("message_id", page.map((message) => message.id));
      setReactions((previous) => [...previous.filter((reaction) => !page.some((message) => message.id === reaction.message_id)), ...((reactionRows ?? []) as ChatReaction[])]);
    }
  }, [toast]);

  useEffect(() => {
    if (!active || active.kind !== "text" || messages[active.id]) return;
    // Загружаем историю канала при первом открытии (setState — после ответа сервера).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadMessages(active.id);
  }, [active, messages, loadMessages]);

  /* ---------- Обновления в реальном времени ---------- */
  useEffect(() => {
    const channel = supabase.channel(`db-chat-${workspaceId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_messages", filter: `workspace_id=eq.${workspaceId}` }, (payload) => {
        if (payload.eventType === "INSERT") {
          const message = payload.new as ChatMessage;
          setMessages((previous) => previous[message.channel_id] && !previous[message.channel_id].some((item) => item.id === message.id) ? { ...previous, [message.channel_id]: [...previous[message.channel_id], message] } : previous);
          if (message.channel_id !== activeRef.current && message.author_id !== user?.id) setUnread((previous) => ({ ...previous, [message.channel_id]: (previous[message.channel_id] ?? 0) + 1 }));
        } else if (payload.eventType === "UPDATE") {
          const message = payload.new as ChatMessage;
          setMessages((previous) => previous[message.channel_id] ? { ...previous, [message.channel_id]: previous[message.channel_id].map((item) => item.id === message.id ? message : item) } : previous);
        } else if (payload.eventType === "DELETE") {
          const old = payload.old as Partial<ChatMessage>;
          setMessages((previous) => Object.fromEntries(Object.entries(previous).map(([key, list]) => [key, list.filter((item) => item.id !== old.id)])));
        }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_reactions", filter: `workspace_id=eq.${workspaceId}` }, (payload) => {
        if (payload.eventType === "INSERT") { const reaction = payload.new as ChatReaction; setReactions((previous) => previous.some((item) => item.message_id === reaction.message_id && item.user_id === reaction.user_id && item.emoji === reaction.emoji) ? previous : [...previous, reaction]); }
        if (payload.eventType === "DELETE") { const old = payload.old as ChatReaction; setReactions((previous) => previous.filter((item) => !(item.message_id === old.message_id && item.user_id === old.user_id && item.emoji === old.emoji))); }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_channels", filter: `workspace_id=eq.${workspaceId}` }, () => {
        void supabase.rpc("chat_ensure_channels", { p_workspace: workspaceId }).then(({ data }) => { if (data) setChannels(data as ChatChannel[]); });
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [workspaceId, user?.id]);

  function open(channel: ChatChannel) {
    setActiveId(channel.id);
    setUnread((previous) => ({ ...previous, [channel.id]: 0 }));
  }

  async function createChannel(name: string, kind: "text" | "voice") {
    const clean = name.trim().replace(/\s+/g, kind === "text" ? "-" : " ").toLowerCase().slice(0, 40);
    if (!clean) return;
    const { data, error } = await supabase.from("chat_channels").insert({ workspace_id: workspaceId, name: kind === "text" ? clean : name.trim().slice(0, 40), kind, position: channels.filter((item) => item.kind === kind).length }).select().single();
    if (error) { toast(error.code === "23505" ? "Канал с таким названием уже есть" : error.message); return; }
    setChannels((previous) => [...previous, data as ChatChannel]);
    setActiveId((data as ChatChannel).id);
    setNewChannel(null);
  }

  async function deleteChannel(channel: ChatChannel) {
    const { error } = await supabase.from("chat_channels").delete().eq("id", channel.id);
    if (error) { toast(error.message); return; }
    if (call.channelId === channel.id) call.leave();
    setChannels((previous) => previous.filter((item) => item.id !== channel.id));
    setActiveId(channels.find((item) => item.kind === "text" && item.id !== channel.id)?.id ?? "");
  }

  const textChannels = channels.filter((channel) => channel.kind === "text");
  const voiceChannels = channels.filter((channel) => channel.kind === "voice");
  const me = user ? profileOf(user.id) ?? { user_id: user.id, name: user.name, email: user.email, avatar_url: user.avatarUrl, role: access.role, status_text: null } : null;

  return <div>
    {loadError && <p role="alert" className="m-5 rounded-xl bg-danger-soft px-4 py-3 text-xs text-danger">{loadError}</p>}
    <div className="grid h-[calc(100dvh-68px)] min-h-[560px] grid-cols-1 md:grid-cols-[250px_minmax(0,1fr)] xl:grid-cols-[250px_minmax(0,1fr)_auto]">
      {/* Каналы */}
      <aside className="hidden min-h-0 flex-col border-r border-border bg-surface md:flex" aria-label="Каналы">
        <div className="border-b border-border px-4 py-4"><p className="truncate text-sm font-semibold">{access.current.name}</p><p className="mt-0.5 text-xs text-muted">{call.online.length} в сети</p></div>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-2.5 py-4 scrollbar-soft">
          <ChannelGroup title="Текстовые каналы" onAdd={canManage ? () => setNewChannel("text") : undefined}>
            {textChannels.map((channel) => <ChannelRow key={channel.id} channel={channel} active={channel.id === activeId} unread={unread[channel.id] ?? 0} onOpen={() => open(channel)} onDelete={access.role === "owner" && textChannels.length > 1 ? () => deleteChannel(channel) : undefined}/>)}
          </ChannelGroup>
          <ChannelGroup title="Голосовые каналы" onAdd={canManage ? () => setNewChannel("voice") : undefined}>
            {voiceChannels.map((channel) => { const inside = call.online.filter((entry) => entry.voiceChannelId === channel.id); return <div key={channel.id}>
              <ChannelRow channel={channel} active={channel.id === activeId} unread={0} onOpen={() => open(channel)} onDelete={access.role === "owner" && voiceChannels.length > 1 ? () => deleteChannel(channel) : undefined} live={inside.length > 0}/>
              {inside.length > 0 && <ul className="mt-1 mb-1 space-y-1 pl-7">{inside.map((entry) => <li key={entry.userId} className="flex items-center gap-2 text-xs text-muted"><Avatar profile={profileOf(entry.userId) ?? { user_id: entry.userId, name: entry.name, avatar_url: entry.avatarUrl }} size={22} speaking={call.speaking.has(entry.userId)}/><span className="truncate">{entry.name}</span>{entry.screen && <Icon name="screen" size={12} className="text-accent"/>}{entry.video && !entry.screen && <Icon name="camera" size={12}/>}{entry.muted && <Icon name="mic-off" size={12}/>}</li>)}</ul>}
            </div>; })}
          </ChannelGroup>
        </div>
        {me && <UserPanel me={me} onOpenProfile={() => setProfileOpen(me)} onStatusSaved={(status) => setProfiles((previous) => previous.map((item) => item.user_id === me.user_id ? { ...item, status_text: status } : item))}/>}
      </aside>

      {/* Центр */}
      <section className="flex min-h-0 min-w-0 flex-col bg-canvas">
        <div className="flex items-center gap-3 border-b border-border bg-surface px-4 py-3">
          <select aria-label="Канал" className="input !w-auto !py-1.5 !text-xs md:hidden" value={activeId} onChange={(event) => { const channel = channels.find((item) => item.id === event.target.value); if (channel) open(channel); }}>{channels.map((channel) => <option key={channel.id} value={channel.id}>{channel.kind === "text" ? "# " : "🔊 "}{channel.name}</option>)}</select>
          {active && <span className="hidden items-center gap-2 text-sm font-semibold md:flex"><Icon name={active.kind === "text" ? "hashtag" : "volume"} size={17} className="text-muted"/>{active.name}</span>}
          <span className="ml-auto"/>
          <button className={`btn btn-ghost !min-h-8 !px-2.5 !py-1 text-xs ${membersOpen ? "text-ink" : ""}`} aria-pressed={membersOpen} onClick={() => setMembersOpen(!membersOpen)}><Icon name="users" size={15}/><span className="hidden sm:inline">Участники</span></button>
        </div>
        {!active ? <div className="flex flex-1 items-center justify-center text-xs text-muted">Загружаем каналы…</div>
          : active.kind === "text" ? <TextChannel key={active.id} channel={active} messages={messages[active.id]} hasMore={hasMore[active.id] ?? false} reactions={reactions} profileOf={profileOf} onLoadMore={() => { const first = messages[active.id]?.[0]; if (first) void loadMessages(active.id, first.created_at); }} onOpenProfile={setProfileOpen} setMessages={setMessages} setReactions={setReactions}/>
          : <VoiceStage channel={active} profileOf={profileOf}/>}
      </section>

      {/* Участники */}
      {membersOpen && <aside className="hidden min-h-0 w-[230px] flex-col border-l border-border bg-surface xl:flex" aria-label="Участники">
        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4 scrollbar-soft">
          {[{ title: "В сети", list: profiles.filter((item) => onlineIds.has(item.user_id)) }, { title: "Не в сети", list: profiles.filter((item) => !onlineIds.has(item.user_id)) }].map((group) => group.list.length > 0 && <div key={group.title} className="mb-5">
            <p className="mb-2 px-2 text-[11px] font-semibold tracking-wide text-muted uppercase">{group.title} — {group.list.length}</p>
            <ul className="space-y-0.5">{group.list.map((profile) => { const presence = call.online.find((entry) => entry.userId === profile.user_id); return <li key={profile.user_id}><button onClick={() => setProfileOpen(profile)} className={`flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left hover:bg-soft ${onlineIds.has(profile.user_id) ? "" : "opacity-55"}`}>
              <Avatar profile={profile} size={32} online={onlineIds.has(profile.user_id)} speaking={call.speaking.has(profile.user_id)}/>
              <span className="min-w-0"><span className="block truncate text-xs font-semibold">{profile.name}</span><span className="block truncate text-[11px] text-muted">{presence?.voiceChannelId ? "🔊 в звонке" : profile.status_text || roleName(profile.role)}</span></span>
            </button></li>; })}</ul>
          </div>)}
        </div>
      </aside>}
    </div>

    <ProfileCard profile={profileOpen} online={profileOpen ? onlineIds.has(profileOpen.user_id) : false} self={profileOpen?.user_id === user?.id} onClose={() => setProfileOpen(null)}/>
    <NewChannelModal kind={newChannel} onClose={() => setNewChannel(null)} onCreate={createChannel}/>
  </div>;
}

function ChannelGroup({ title, onAdd, children }: { title: string; onAdd?: () => void; children: React.ReactNode }) {
  return <div><div className="mb-1 flex items-center justify-between px-2"><p className="text-[11px] font-semibold tracking-wide text-muted uppercase">{title}</p>{onAdd && <button onClick={onAdd} className="rounded p-0.5 text-muted hover:text-ink" aria-label={`Создать: ${title.toLowerCase()}`}><Icon name="plus" size={14}/></button>}</div><div className="space-y-0.5">{children}</div></div>;
}

function ChannelRow({ channel, active, unread, onOpen, onDelete, live }: { channel: ChatChannel; active: boolean; unread: number; onOpen: () => void; onDelete?: () => void; live?: boolean }) {
  const [confirm, setConfirm] = useState(false);
  return <div className={`group flex items-center gap-1 rounded-xl ${active ? "bg-soft text-ink" : "text-muted hover:bg-soft/60 hover:text-ink"}`}>
    <button onClick={onOpen} aria-current={active ? "page" : undefined} className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-1.5 text-left text-[13px]">
      <Icon name={channel.kind === "text" ? "hashtag" : "volume"} size={15} className={live ? "text-[#4fbf7a]" : ""}/>
      <span className={`truncate ${unread ? "font-semibold text-ink" : ""}`}>{channel.name}</span>
      {unread > 0 && <span className="ml-auto rounded-full bg-accent px-1.5 text-[10px] font-bold text-white">{unread > 99 ? "99+" : unread}</span>}
    </button>
    {onDelete && (confirm ? <button className="mr-1 rounded px-1.5 text-[11px] font-semibold text-danger" onClick={() => { setConfirm(false); onDelete(); }} onBlur={() => setConfirm(false)}>Удалить?</button> : <button className="mr-1 hidden rounded p-1 text-muted hover:text-danger group-hover:block" aria-label={`Удалить канал ${channel.name}`} onClick={() => setConfirm(true)}><Icon name="trash" size={12}/></button>)}
  </div>;
}

function UserPanel({ me, onOpenProfile, onStatusSaved }: { me: ChatProfile; onOpenProfile: () => void; onStatusSaved: (status: string | null) => void }) {
  const call = useCall();
  const { toast } = useWorkspace();
  const [editing, setEditing] = useState(false);
  const [status, setStatus] = useState(me.status_text ?? "");
  async function saveStatus(event: FormEvent) {
    event.preventDefault();
    const value = status.trim().slice(0, 80) || null;
    const { error } = await supabase.from("profiles").update({ status_text: value }).eq("id", me.user_id);
    if (error) { toast(error.message); return; }
    onStatusSaved(value); setEditing(false); toast("Статус обновлён");
  }
  return <div className="border-t border-border bg-canvas/60 p-2.5">
    {call.channelId && <div className="mb-2 rounded-xl bg-success-soft px-3 py-2 text-xs"><p className="font-semibold text-positive">В звонке · {call.channelName}</p><p className="text-muted">{call.participants.length} участн. {call.screen ? "· вы показываете экран" : ""}</p></div>}
    <div className="flex items-center gap-2">
      <button onClick={onOpenProfile} className="flex min-w-0 flex-1 items-center gap-2 rounded-xl p-1 text-left hover:bg-soft"><Avatar profile={me} size={32} online speaking={call.speaking.has(me.user_id)}/><span className="min-w-0"><span className="block truncate text-xs font-semibold">{me.name}</span><span className="block truncate text-[11px] text-muted">{me.status_text || "в сети"}</span></span></button>
      <button className={`rounded-lg p-1.5 ${call.muted && call.channelId ? "text-danger" : "text-muted hover:text-ink"}`} onClick={call.toggleMute} disabled={!call.channelId} aria-label={call.muted ? "Включить микрофон" : "Выключить микрофон"} title={call.channelId ? "" : "Микрофон работает в звонке"}><Icon name={call.muted && call.channelId ? "mic-off" : "mic"} size={16}/></button>
      <button className={`rounded-lg p-1.5 ${call.deafened ? "text-danger" : "text-muted hover:text-ink"}`} onClick={call.toggleDeafen} disabled={!call.channelId} aria-label={call.deafened ? "Включить звук" : "Выключить звук"}><Icon name={call.deafened ? "headphones-off" : "headphones"} size={16}/></button>
    </div>
    {editing ? <form onSubmit={saveStatus} className="mt-2 flex gap-1.5"><input autoFocus maxLength={80} className="input !py-1.5 !text-xs" value={status} onChange={(event) => setStatus(event.target.value)} placeholder="Например, снимаю до 15:00"/><button className="btn btn-primary !min-h-8 !px-2.5 !py-1 text-xs">OK</button></form>
      : <button onClick={() => setEditing(true)} className="mt-1.5 w-full rounded-lg px-1 py-1 text-left text-[11px] text-muted hover:text-ink"><Icon name="smile" size={12} className="mr-1 inline"/>{me.status_text ? "Изменить статус" : "Установить статус"}</button>}
  </div>;
}

/* ---------- Текстовый канал ---------- */
function TextChannel({ channel, messages, hasMore, reactions, profileOf, onLoadMore, onOpenProfile, setMessages, setReactions }: {
  channel: ChatChannel; messages: ChatMessage[] | undefined; hasMore: boolean; reactions: ChatReaction[];
  profileOf: (id: string) => ChatProfile | null; onLoadMore: () => void; onOpenProfile: (profile: ChatProfile) => void;
  setMessages: React.Dispatch<React.SetStateAction<Record<string, ChatMessage[]>>>; setReactions: React.Dispatch<React.SetStateAction<ChatReaction[]>>;
}) {
  const { user } = useAuth();
  const { toast } = useWorkspace();
  const access = useWorkspaceAccess();
  const call = useCall();
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null);
  const [picker, setPicker] = useState<"composer" | string | null>(null);
  const [sending, setSending] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const stick = useRef(true);
  const groups = useMemo(() => groupMessages(messages ?? []), [messages]);
  const typingNames = (call.typing[channel.id] ?? []).filter((id) => id !== user?.id).map((id) => profileOf(id)?.name ?? "Кто-то");

  useEffect(() => {
    const list = listRef.current;
    if (list && stick.current) list.scrollTop = list.scrollHeight;
  }, [messages]);

  useEffect(() => { inputRef.current?.focus(); }, [channel.id]);

  async function send(event?: FormEvent) {
    event?.preventDefault();
    const body = applyShortcodes(text.trim());
    if (!body || sending) return;
    if (body.length > MAX_MESSAGE) { toast(`Сообщение длиннее ${MAX_MESSAGE} символов`); return; }
    setSending(true);
    const { data, error } = await supabase.from("chat_messages").insert({ channel_id: channel.id, workspace_id: channel.workspace_id, author_id: user?.id, body, reply_to: replyTo?.id ?? null }).select().single();
    setSending(false);
    if (error) { toast(error.message); return; }
    stick.current = true;
    setMessages((previous) => ({ ...previous, [channel.id]: [...(previous[channel.id] ?? []).filter((item) => item.id !== (data as ChatMessage).id), data as ChatMessage] }));
    setText(""); setReplyTo(null);
    if (inputRef.current) inputRef.current.style.height = "";
  }

  async function saveEdit() {
    if (!editing) return;
    const body = editing.body.trim();
    if (!body) return;
    const { error } = await supabase.from("chat_messages").update({ body }).eq("id", editing.id);
    if (error) { toast(error.message); return; }
    setMessages((previous) => ({ ...previous, [channel.id]: (previous[channel.id] ?? []).map((item) => item.id === editing.id ? { ...item, body, edited_at: new Date().toISOString() } : item) }));
    setEditing(null);
  }

  async function remove(message: ChatMessage) {
    const { error } = await supabase.from("chat_messages").delete().eq("id", message.id);
    if (error) { toast(error.message); return; }
    setMessages((previous) => ({ ...previous, [channel.id]: (previous[channel.id] ?? []).filter((item) => item.id !== message.id) }));
  }

  async function react(message: ChatMessage, emoji: string) {
    if (!user) return;
    const mine = reactions.some((item) => item.message_id === message.id && item.user_id === user.id && item.emoji === emoji);
    if (mine) {
      setReactions((previous) => previous.filter((item) => !(item.message_id === message.id && item.user_id === user.id && item.emoji === emoji)));
      const { error } = await supabase.from("chat_reactions").delete().match({ message_id: message.id, user_id: user.id, emoji });
      if (error) toast(error.message);
    } else {
      setReactions((previous) => [...previous, { message_id: message.id, workspace_id: message.workspace_id, user_id: user.id, emoji }]);
      const { error } = await supabase.from("chat_reactions").insert({ message_id: message.id, workspace_id: message.workspace_id, user_id: user.id, emoji });
      if (error && error.code !== "23505") toast(error.message);
    }
    setPicker(null);
  }

  function onKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(); }
    if (event.key === "Escape") { setReplyTo(null); }
    if (event.key === "ArrowUp" && !text) {
      const last = [...(messages ?? [])].reverse().find((item) => item.author_id === user?.id);
      if (last) { event.preventDefault(); setEditing({ id: last.id, body: last.body }); }
    }
  }

  const byId = (id: string | null) => id ? messages?.find((item) => item.id === id) ?? null : null;

  return <>
    <div ref={listRef} onScroll={(event) => { const el = event.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }} className="min-h-0 flex-1 overflow-y-auto px-2 py-4 scrollbar-soft sm:px-4">
      {messages === undefined ? <p className="py-10 text-center text-xs text-muted" role="status">Загружаем сообщения…</p> : <>
        {hasMore ? <div className="mb-3 text-center"><button className="btn btn-ghost text-xs" onClick={() => { stick.current = false; onLoadMore(); }}>Показать более ранние</button></div>
          : <div className="mb-6 px-3"><span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-soft text-muted"><Icon name="hashtag" size={28}/></span><h2 className="mt-3 text-xl font-semibold tracking-tight">Добро пожаловать в #{channel.name}</h2><p className="mt-1 text-xs text-muted">Это начало канала. Сообщения видят только участники пространства «{access.current.name}».</p></div>}
        {groups.map((group, index) => {
          const author = profileOf(group.authorId);
          const showDay = index === 0 || !sameDay(groups[index - 1].startedAt, group.startedAt);
          return <Fragment key={group.items[0].id}>
            {showDay && <div className="my-4 flex items-center gap-3 px-3 text-[11px] font-semibold text-muted"><span className="h-px flex-1 bg-border"/>{dayLabel(group.startedAt)}<span className="h-px flex-1 bg-border"/></div>}
            {group.items.map((message, itemIndex) => {
              const first = itemIndex === 0;
              const mine = message.author_id === user?.id;
              const canDelete = mine || access.role === "owner";
              const reply = byId(message.reply_to);
              const list = aggregateReactions(reactions, message.id);
              return <div key={message.id} className={`chat-msg group relative flex gap-3 rounded-xl px-3 ${first ? "mt-3 pt-1.5" : ""} py-0.5`}>
                <div className="w-10 shrink-0">{first ? <button onClick={() => author && onOpenProfile(author)} aria-label={`Профиль ${author?.name ?? ""}`}><Avatar profile={author ?? { user_id: group.authorId, name: "?", avatar_url: null }} size={40}/></button> : <span className="hidden pt-1 text-[10px] text-muted group-hover:block">{timeLabel(message.created_at)}</span>}</div>
                <div className="min-w-0 flex-1">
                  {reply && <p className="mb-0.5 flex items-center gap-1.5 truncate text-[11px] text-muted"><Icon name="reply" size={12}/><b className="font-semibold">{profileOf(reply.author_id)?.name ?? "?"}</b><span className="truncate">{reply.body}</span></p>}
                  {first && <p className="flex items-baseline gap-2"><button onClick={() => author && onOpenProfile(author)} className="text-[13px] font-semibold hover:underline">{author?.name ?? "Бывший участник"}</button>{author && author.role === "owner" && <span className="rounded bg-accent/15 px-1 text-[10px] font-bold text-accent">ВЛАДЕЛЕЦ</span>}<span className="text-[11px] text-muted">{dayLabel(message.created_at) === "Сегодня" ? "" : `${dayLabel(message.created_at)}, `}{timeLabel(message.created_at)}</span></p>}
                  {editing?.id === message.id ? <div className="mt-1"><textarea autoFocus className="input min-h-[60px] !text-[13px]" value={editing.body} maxLength={MAX_MESSAGE} onChange={(event) => setEditing({ ...editing, body: event.target.value })} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void saveEdit(); } if (event.key === "Escape") setEditing(null); }}/><p className="mt-1 text-[11px] text-muted">Enter — сохранить · Esc — отмена</p></div>
                    : <div className="text-[13.5px] leading-6"><MessageText text={message.body}/>{message.edited_at && <span className="ml-1 text-[10px] text-muted">(изменено)</span>}</div>}
                  {list.length > 0 && <div className="mt-1 flex flex-wrap gap-1">{list.map((item) => { const minePick = item.users.includes(user?.id ?? ""); return <button key={item.emoji} onClick={() => react(message, item.emoji)} title={item.users.map((id) => profileOf(id)?.name ?? "?").join(", ")} className={`flex items-center gap-1 rounded-lg border px-1.5 py-0.5 text-xs ${minePick ? "border-accent/60 bg-accent/10" : "border-border bg-surface hover:border-[#b9c1b4]"}`}><Emoji value={item.emoji}/><span className="font-semibold">{item.count}</span></button>; })}</div>}
                </div>
                <div className="chat-actions absolute -top-3 right-3 flex items-center gap-0.5 rounded-xl border border-border bg-surface p-0.5 shadow-md">
                  {quickReactions.slice(0, 3).map((emoji) => <button key={emoji} className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-soft" onClick={() => react(message, emoji)} aria-label={`Реакция ${emoji}`}><Emoji value={emoji}/></button>)}
                  <button className="flex h-7 w-7 items-center justify-center rounded-lg text-muted hover:bg-soft hover:text-ink" onClick={() => setPicker(picker === message.id ? null : message.id)} aria-label="Другая реакция"><Icon name="smile" size={15}/></button>
                  <button className="flex h-7 w-7 items-center justify-center rounded-lg text-muted hover:bg-soft hover:text-ink" onClick={() => { setReplyTo(message); inputRef.current?.focus(); }} aria-label="Ответить"><Icon name="reply" size={15}/></button>
                  {mine && <button className="flex h-7 w-7 items-center justify-center rounded-lg text-muted hover:bg-soft hover:text-ink" onClick={() => setEditing({ id: message.id, body: message.body })} aria-label="Изменить"><Icon name="edit" size={14}/></button>}
                  {canDelete && <button className="flex h-7 w-7 items-center justify-center rounded-lg text-muted hover:bg-soft hover:text-danger" onClick={() => remove(message)} aria-label="Удалить"><Icon name="trash" size={14}/></button>}
                </div>
                {picker === message.id && <div className="absolute top-6 right-3 z-30"><EmojiPicker onPick={(emoji) => react(message, emoji)} onClose={() => setPicker(null)}/></div>}
              </div>;
            })}
          </Fragment>;
        })}
      </>}
    </div>
    <form onSubmit={send} className="relative border-t border-border bg-surface px-3 pt-2 pb-3 sm:px-4">
      <TypingLine names={typingNames}/>
      {replyTo && <div className="mb-2 flex items-center gap-2 rounded-xl bg-soft px-3 py-2 text-xs"><Icon name="reply" size={13} className="text-muted"/><span className="text-muted">Ответ</span><b>{profileOf(replyTo.author_id)?.name}</b><span className="truncate text-muted">{replyTo.body}</span><button type="button" className="ml-auto text-muted hover:text-ink" onClick={() => setReplyTo(null)} aria-label="Отменить ответ"><Icon name="close" size={13}/></button></div>}
      <div className="flex items-end gap-2 rounded-2xl border border-border bg-canvas px-2 py-1.5 focus-within:border-[#b9c1b4]">
        <button type="button" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-soft hover:text-ink" onClick={() => setPicker(picker === "composer" ? null : "composer")} aria-label="Эмодзи"><Icon name="smile" size={19}/></button>
        <label className="sr-only" htmlFor="chat-input">Сообщение</label>
        <textarea id="chat-input" ref={inputRef} rows={1} maxLength={MAX_MESSAGE} value={text} placeholder={`Написать в #${channel.name}`} className="max-h-40 min-h-9 flex-1 resize-none bg-transparent py-2 text-[13.5px] outline-none placeholder:text-muted"
          onChange={(event) => { setText(event.target.value); call.sendTyping(channel.id); const el = event.currentTarget; el.style.height = "auto"; el.style.height = `${Math.min(160, el.scrollHeight)}px`; }} onKeyDown={onKey}/>
        <button type="submit" disabled={!text.trim() || sending} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent text-white transition-opacity disabled:opacity-35" aria-label="Отправить"><Icon name="send" size={16}/></button>
      </div>
      <p className="mt-1.5 hidden px-1 text-[10px] text-muted sm:block">Enter — отправить · Shift+Enter — новая строка · ↑ — изменить последнее · :) и &lt;3 превращаются в эмодзи</p>
      {picker === "composer" && <div className="absolute bottom-full left-3 mb-2"><EmojiPicker onPick={(emoji) => { setText((value) => value + emoji); inputRef.current?.focus(); }} onClose={() => setPicker(null)}/></div>}
    </form>
  </>;
}

/* ---------- Голосовой канал ---------- */
function VoiceStage({ channel, profileOf }: { channel: ChatChannel; profileOf: (id: string) => ChatProfile | null }) {
  const { user } = useAuth();
  const call = useCall();
  const [settings, setSettings] = useState(false);
  const [focus, setFocus] = useState<string | null>(null);
  const inside = call.channelId === channel.id;
  const waiting = call.online.filter((entry) => entry.voiceChannelId === channel.id);

  if (!inside) return <div className="flex flex-1 flex-col items-center justify-center gap-5 p-6 text-center" style={{ background: "radial-gradient(80% 60% at 50% 0%, color-mix(in srgb, var(--color-accent) 10%, transparent), transparent)" }}>
    <span className="flex h-16 w-16 items-center justify-center rounded-3xl bg-soft text-accent"><Icon name="volume" size={30}/></span>
    <div><h2 className="text-xl font-semibold tracking-tight">{channel.name}</h2><p className="mt-1 text-xs text-muted">{waiting.length ? `Сейчас в звонке: ${waiting.map((entry) => entry.name).join(", ")}` : "Пока никого. Начните звонок — команда увидит вас в списке каналов."}</p></div>
    {waiting.length > 0 && <div className="flex -space-x-2">{waiting.slice(0, 6).map((entry) => <Avatar key={entry.userId} profile={profileOf(entry.userId) ?? { user_id: entry.userId, name: entry.name, avatar_url: entry.avatarUrl }} size={40} className="ring-2 ring-canvas"/>)}</div>}
    <button className="btn btn-primary !px-6" disabled={call.joining} onClick={() => call.join(channel.id, channel.name)}><Icon name="phone" size={16}/>{call.joining ? "Подключаемся…" : call.channelId ? "Перейти в этот звонок" : "Присоединиться"}</button>
    <p className="max-w-sm text-[11px] leading-5 text-muted">Браузер спросит доступ к микрофону. Камеру и демонстрацию экрана можно включить уже в звонке.</p>
    {call.error && <p role="alert" className="max-w-md rounded-xl bg-danger-soft px-4 py-2 text-xs text-danger">{call.error}</p>}
  </div>;

  const tiles = call.participants.map((entry) => {
    const self = entry.userId === user?.id;
    const peer = call.peers.find((item) => item.id === entry.userId);
    const stream = self ? call.localStream : peer?.stream ?? null;
    const showVideo = Boolean(stream && (entry.video || entry.screen) && stream.getVideoTracks().length);
    return { entry, self, stream, showVideo, state: self ? "connected" : peer?.state ?? "new", screen: entry.screen };
  });
  const focused = tiles.find((tile) => tile.entry.userId === focus) ?? tiles.find((tile) => tile.screen && tile.showVideo) ?? null;
  const rest = focused ? tiles.filter((tile) => tile !== focused) : tiles;
  const columns = rest.length <= 1 ? "grid-cols-1" : rest.length <= 4 ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-2 lg:grid-cols-3";

  const tile = (item: (typeof tiles)[number], big = false) => <div key={item.entry.userId} className={`call-tile ${big ? "min-h-[260px] flex-1" : "aspect-video"}`} data-speaking={call.speaking.has(item.entry.userId) ? "true" : "false"} onDoubleClick={() => setFocus(focus === item.entry.userId ? null : item.entry.userId)}>
    {item.showVideo && item.stream ? <VideoView stream={item.stream} mirrored={item.self && !item.screen} className={item.screen ? "!object-contain bg-black" : ""}/>
      : <div className="flex h-full w-full items-center justify-center"><Avatar profile={profileOf(item.entry.userId) ?? { user_id: item.entry.userId, name: item.entry.name, avatar_url: item.entry.avatarUrl }} size={big ? 96 : 72} speaking={call.speaking.has(item.entry.userId)}/></div>}
    <div className="absolute bottom-2.5 left-2.5 flex items-center gap-1.5 rounded-lg bg-black/55 px-2 py-1 text-[11px] font-medium text-white backdrop-blur">{item.entry.muted && <Icon name="mic-off" size={12} className="text-[#ff9a7a]"/>}{item.entry.screen && <Icon name="screen" size={12}/>}{item.entry.name}{item.self && " (вы)"}</div>
    {!item.self && item.state !== "connected" && <div className="absolute top-2.5 left-2.5 rounded-lg bg-black/55 px-2 py-1 text-[11px] text-white/80">{item.state === "failed" ? "Нет соединения — сеть блокирует звонок" : "Соединяем…"}</div>}
    <button className="absolute top-2.5 right-2.5 rounded-lg bg-black/45 p-1.5 text-white/80 opacity-0 transition-opacity hover:text-white [div:hover>&]:opacity-100" onClick={(event) => { const host = event.currentTarget.parentElement; if (document.fullscreenElement) void document.exitFullscreen(); else void host?.requestFullscreen?.(); }} aria-label="Во весь экран"><Icon name="maximize" size={14}/></button>
  </div>;

  return <div className="flex min-h-0 flex-1 flex-col bg-[#12150f] p-3 sm:p-4">
    {call.error && <p role="alert" className="mb-3 rounded-xl bg-[#3a1f19] px-4 py-2 text-xs text-[#ffb4a1]">{call.error}</p>}
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
      {focused && tile(focused, true)}
      <div className={`grid gap-3 ${focused ? "grid-cols-3 sm:grid-cols-4 lg:grid-cols-6" : columns}`}>{rest.map((item) => tile(item))}</div>
    </div>
    <div className="call-surface mx-auto mt-3 flex flex-wrap items-center justify-center gap-2 rounded-2xl px-3 py-2.5">
      <button className={`call-btn call-btn-lg ${call.muted ? "call-btn-off" : ""}`} onClick={call.toggleMute} aria-pressed={call.muted} title={call.muted ? "Включить микрофон" : "Выключить микрофон"} aria-label={call.muted ? "Включить микрофон" : "Выключить микрофон"}><Icon name={call.muted ? "mic-off" : "mic"} size={19}/></button>
      <button className={`call-btn call-btn-lg ${call.deafened ? "call-btn-off" : ""}`} onClick={call.toggleDeafen} aria-pressed={call.deafened} title={call.deafened ? "Включить звук" : "Выключить звук"} aria-label={call.deafened ? "Включить звук" : "Выключить звук"}><Icon name={call.deafened ? "headphones-off" : "headphones"} size={19}/></button>
      <button className={`call-btn call-btn-lg ${call.camera ? "call-btn-on" : ""}`} onClick={() => void call.toggleCamera()} aria-pressed={call.camera} title={call.camera ? "Выключить камеру" : "Включить камеру"} aria-label={call.camera ? "Выключить камеру" : "Включить камеру"}><Icon name={call.camera ? "camera" : "camera-off"} size={19}/></button>
      <button className={`call-btn call-btn-lg ${call.screen ? "call-btn-on" : ""}`} onClick={() => void call.toggleScreen()} aria-pressed={call.screen} title={call.screen ? "Остановить показ" : "Показать экран"} aria-label={call.screen ? "Остановить демонстрацию экрана" : "Показать экран"}><Icon name="screen" size={19}/></button>
      <button className="call-btn call-btn-lg" onClick={() => setSettings(true)} title="Устройства" aria-label="Настройки устройств"><Icon name="settings" size={19}/></button>
      <span className="mx-1 h-7 w-px bg-white/10"/>
      <button className="call-btn call-btn-lg call-btn-danger" onClick={call.leave} title="Выйти" aria-label="Выйти из звонка"><Icon name="phone-off" size={19}/></button>
    </div>
    <Modal open={settings} onClose={() => setSettings(false)} title="Устройства" description="Выберите микрофон и камеру для звонка.">
      <div className="space-y-4">
        <label className="block"><span className="field-label">Микрофон</span><select className="input" value={call.devices.micId} onChange={(event) => void call.setMic(event.target.value)}><option value="">По умолчанию</option>{call.devices.mics.map((device, index) => <option key={device.deviceId || index} value={device.deviceId}>{device.label || `Микрофон ${index + 1}`}</option>)}</select></label>
        <label className="block"><span className="field-label">Камера</span><select className="input" value={call.devices.camId} onChange={(event) => void call.setCam(event.target.value)}><option value="">По умолчанию</option>{call.devices.cams.map((device, index) => <option key={device.deviceId || index} value={device.deviceId}>{device.label || `Камера ${index + 1}`}</option>)}</select></label>
        <p className="text-xs leading-5 text-muted">Звонок идёт напрямую между участниками. Если у кого-то висит «Соединяем…», попробуйте другую сеть (например, мобильный интернет): строгие сети иногда блокируют такие соединения.</p>
        <div className="flex justify-end"><button className="btn btn-primary" onClick={() => setSettings(false)}>Готово</button></div>
      </div>
    </Modal>
  </div>;
}

function ProfileCard({ profile, online, self, onClose }: { profile: ChatProfile | null; online: boolean; self: boolean; onClose: () => void }) {
  const call = useCall();
  const presence = profile ? call.online.find((entry) => entry.userId === profile.user_id) : null;
  return <Modal open={profile !== null} onClose={onClose} title={profile?.name ?? "Профиль"}>
    {profile && <div className="-mt-2">
      <div className="flex items-center gap-4"><Avatar profile={profile} size={72} online={online}/><div className="min-w-0"><p className="truncate text-lg font-semibold">{profile.name}</p><p className="text-xs text-muted">{roleName(profile.role)}</p>{profile.status_text && <p className="mt-1 text-xs">{profile.status_text}</p>}</div></div>
      <dl className="mt-5 divide-y divide-border rounded-xl border border-border text-xs">
        <div className="flex justify-between gap-3 px-4 py-3"><dt className="text-muted">Сейчас</dt><dd>{presence?.voiceChannelId ? "в звонке" : online ? "в сети" : "не в сети"}</dd></div>
        <div className="flex justify-between gap-3 px-4 py-3"><dt className="text-muted">Почта</dt><dd className="truncate">{profile.email}</dd></div>
      </dl>
      <Link href={self ? "/profile/" : `/u/?id=${profile.user_id}`} onClick={onClose} className="btn btn-secondary mt-4 w-full">{self ? "Мой профиль и настройки" : "Открыть профиль"}</Link>
    </div>}
  </Modal>;
}

function NewChannelModal({ kind, onClose, onCreate }: { kind: "text" | "voice" | null; onClose: () => void; onCreate: (name: string, kind: "text" | "voice") => void }) {
  const [name, setName] = useState("");
  return <Modal open={kind !== null} onClose={onClose} title={kind === "voice" ? "Новый голосовой канал" : "Новый текстовый канал"} description={kind === "voice" ? "Например, «Планёрка» или «Монтаж»." : "Например, «сценарии» или «референсы»."}>
    <form onSubmit={(event) => { event.preventDefault(); if (kind && name.trim()) { onCreate(name, kind); setName(""); } }} className="space-y-4">
      <input autoFocus className="input" maxLength={40} value={name} onChange={(event) => setName(event.target.value)} placeholder="Название"/>
      <div className="flex justify-end gap-2"><button type="button" className="btn btn-secondary" onClick={onClose}>Отмена</button><button className="btn btn-primary" disabled={!name.trim()}>Создать</button></div>
    </form>
  </Modal>;
}
