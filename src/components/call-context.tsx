"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { useAuth } from "./auth-context";
import { useWorkspaceAccess } from "./workspace-context";
import { Icon } from "./ui";
import { supabase, supabaseConfigured } from "@/lib/supabase";
import { CallMesh, createLevelMeter, type Envelope, type PeerState, type SignalTransport } from "@/lib/call/mesh";

/** Что участник сообщает о себе всем в пространстве (presence). */
export type PresenceInfo = { userId: string; name: string; avatarUrl: string | null; voiceChannelId: string | null; muted: boolean; deafened: boolean; video: boolean; screen: boolean; since: string };
type Devices = { mics: MediaDeviceInfo[]; cams: MediaDeviceInfo[]; micId: string; camId: string };

type CallState = {
  enabled: boolean;
  online: PresenceInfo[];
  typing: Record<string, string[]>;
  sendTyping: (channelId: string) => void;
  channelId: string | null;
  channelName: string;
  joining: boolean;
  error: string;
  participants: PresenceInfo[];
  peers: PeerState[];
  speaking: Set<string>;
  localStream: MediaStream | null;
  muted: boolean;
  deafened: boolean;
  camera: boolean;
  screen: boolean;
  devices: Devices;
  join: (channelId: string, name: string) => Promise<void>;
  leave: () => void;
  toggleMute: () => void;
  toggleDeafen: () => void;
  toggleCamera: () => Promise<void>;
  toggleScreen: () => Promise<void>;
  setMic: (deviceId: string) => Promise<void>;
  setCam: (deviceId: string) => Promise<void>;
};

const CallContext = createContext<CallState | null>(null);
const SPEAKING_THRESHOLD = 0.035;
const audioConstraints = (deviceId?: string): MediaTrackConstraints => ({ echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...(deviceId ? { deviceId: { exact: deviceId } } : {}) });
const videoConstraints = (deviceId?: string): MediaTrackConstraints => ({ width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24 }, ...(deviceId ? { deviceId: { exact: deviceId } } : {}) });

function mediaError(error: unknown, what: string) {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError") return `Браузер не дал доступ к ${what}. Разрешите его в настройках сайта (значок замка в адресной строке).`;
  if (name === "NotFoundError") return `Не найдено устройство: ${what}.`;
  if (name === "NotReadableError") return `${what[0].toUpperCase()}${what.slice(1)} занят другой программой.`;
  return `Не удалось включить ${what}.`;
}

export function CallProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { mode, current } = useWorkspaceAccess();
  const enabled = mode === "shared" && supabaseConfigured && Boolean(user);
  const workspaceId = current.id;
  const pathname = usePathname();

  const [online, setOnline] = useState<PresenceInfo[]>([]);
  const [typing, setTyping] = useState<Record<string, string[]>>({});
  const [channelId, setChannelId] = useState<string | null>(null);
  const [channelName, setChannelName] = useState("");
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState("");
  const [peers, setPeers] = useState<PeerState[]>([]);
  const [speaking, setSpeaking] = useState<Set<string>>(new Set());
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [muted, setMuted] = useState(false);
  const [deafened, setDeafened] = useState(false);
  const [camera, setCamera] = useState(false);
  const [screen, setScreen] = useState(false);
  const [devices, setDevices] = useState<Devices>({ mics: [], cams: [], micId: "", camId: "" });

  const presenceRef = useRef<RealtimeChannel | null>(null);
  const callChannelRef = useRef<RealtimeChannel | null>(null);
  const meshRef = useRef<CallMesh | null>(null);
  const micRef = useRef<MediaStreamTrack | null>(null);
  const camRef = useRef<MediaStreamTrack | null>(null);
  const screenRef = useRef<MediaStreamTrack | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const typingTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const lastTypingSent = useRef(0);
  const selfInfo = useRef<PresenceInfo | null>(null);

  /* ---------- Присутствие в пространстве: кто в сети и кто в каком голосовом канале ---------- */
  const track = useCallback(async (patch: Partial<PresenceInfo>) => {
    if (!selfInfo.current) return;
    selfInfo.current = { ...selfInfo.current, ...patch };
    await presenceRef.current?.track(selfInfo.current).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!enabled || !user) return;
    let active = true;
    selfInfo.current = { userId: user.id, name: user.name, avatarUrl: user.avatarUrl, voiceChannelId: null, muted: false, deafened: false, video: false, screen: false, since: new Date().toISOString() };
    const channel = supabase.channel(`ws:${workspaceId}:presence`, { config: { private: true, presence: { key: user.id }, broadcast: { self: false } } });
    channel.on("presence", { event: "sync" }, () => {
      const state = channel.presenceState<PresenceInfo>();
      const list = Object.values(state).map((entries) => entries.at(-1)).filter((entry): entry is PresenceInfo & { presence_ref: string } => Boolean(entry?.userId));
      if (active) setOnline(list);
    });
    channel.on("broadcast", { event: "typing" }, ({ payload }) => {
      const { userId, channelId: target } = payload as { userId: string; channelId: string };
      const key = `${target}:${userId}`;
      clearTimeout(typingTimers.current.get(key));
      setTyping((previous) => ({ ...previous, [target]: [...new Set([...(previous[target] ?? []), userId])] }));
      typingTimers.current.set(key, setTimeout(() => setTyping((previous) => ({ ...previous, [target]: (previous[target] ?? []).filter((id) => id !== userId) })), 4000));
    });
    void supabase.realtime.setAuth().then(() => channel.subscribe((status) => {
      if (status === "SUBSCRIBED" && selfInfo.current) void channel.track(selfInfo.current);
    }));
    presenceRef.current = channel;
    const timers = typingTimers.current;
    return () => {
      active = false;
      presenceRef.current = null;
      void supabase.removeChannel(channel);
      for (const timer of timers.values()) clearTimeout(timer);
    };
  }, [enabled, user, workspaceId]);

  const sendTyping = useCallback((target: string) => {
    if (!user || Date.now() - lastTypingSent.current < 2500) return;
    lastTypingSent.current = Date.now();
    void presenceRef.current?.send({ type: "broadcast", event: "typing", payload: { userId: user.id, channelId: target } });
  }, [user]);

  /* ---------- Звонок ---------- */
  const participants = useMemo(() => channelId ? online.filter((entry) => entry.voiceChannelId === channelId) : [], [online, channelId]);

  useEffect(() => { meshRef.current?.syncParticipants(participants.map((entry) => entry.userId)); }, [participants]);

  const refreshDevices = useCallback(async () => {
    const list = await navigator.mediaDevices?.enumerateDevices?.().catch(() => []) ?? [];
    setDevices((previous) => ({ ...previous, mics: list.filter((device) => device.kind === "audioinput"), cams: list.filter((device) => device.kind === "videoinput") }));
  }, []);

  const updateLocalPreview = useCallback(() => {
    const tracks = [screenRef.current ?? camRef.current].filter((item): item is MediaStreamTrack => Boolean(item));
    setLocalStream(tracks.length ? new MediaStream(tracks) : null);
  }, []);

  const stopTrack = (track: MediaStreamTrack | null) => track?.stop();

  const leave = useCallback(() => {
    meshRef.current?.close();
    meshRef.current = null;
    if (callChannelRef.current) void supabase.removeChannel(callChannelRef.current);
    callChannelRef.current = null;
    for (const ref of [micRef, camRef, screenRef]) { stopTrack(ref.current); ref.current = null; }
    void audioContextRef.current?.close().catch(() => undefined);
    audioContextRef.current = null;
    setChannelId(null); setChannelName(""); setPeers([]); setSpeaking(new Set()); setLocalStream(null);
    setCamera(false); setScreen(false); setMuted(false); setDeafened(false); setJoining(false);
    void track({ voiceChannelId: null, muted: false, deafened: false, video: false, screen: false });
  }, [track]);

  const join = useCallback(async (target: string, name: string) => {
    if (!enabled || !user) return;
    if (channelId === target) return;
    if (channelId) leave();
    setJoining(true); setError("");
    // AudioContext создаётся по нажатию — иначе браузер не даст ему звучать.
    audioContextRef.current = new AudioContext();
    let micTrack: MediaStreamTrack | null = null;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints(devices.micId || undefined) });
      micTrack = stream.getAudioTracks()[0] ?? null;
    } catch (cause) {
      setError(`${mediaError(cause, "микрофону")} Вы в звонке в режиме «только слушать».`);
    }
    micRef.current = micTrack;
    const channel = supabase.channel(`ws:${workspaceId}:call:${target}`, { config: { private: true, broadcast: { self: false } } });
    const handlers = new Set<(envelope: Envelope) => void>();
    const queue: Envelope[] = [];
    let ready = false;
    channel.on("broadcast", { event: "signal" }, ({ payload }) => { for (const handler of handlers) handler(payload as Envelope); });
    const transport: SignalTransport = {
      send: (envelope) => { if (ready) void channel.send({ type: "broadcast", event: "signal", payload: envelope }); else queue.push(envelope); },
      onSignal: (handler) => { handlers.add(handler); return () => handlers.delete(handler); },
    };
    const mesh = new CallMesh(user.id, transport, setPeers);
    await mesh.setAudioTrack(micTrack);
    meshRef.current = mesh;
    callChannelRef.current = channel;
    await supabase.realtime.setAuth();
    await new Promise<void>((resolve) => {
      const timeout = setTimeout(() => { setError("Не удалось подключиться к звонку. Проверьте интернет и попробуйте ещё раз."); resolve(); }, 10_000);
      channel.subscribe((status) => {
        if (status === "SUBSCRIBED") {
          clearTimeout(timeout);
          ready = true;
          for (const envelope of queue.splice(0)) void channel.send({ type: "broadcast", event: "signal", payload: envelope });
          resolve();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          clearTimeout(timeout);
          setError("Нет доступа к звонку этого пространства.");
          resolve();
        }
      });
    });
    setChannelId(target); setChannelName(name); setMuted(!micTrack); setJoining(false);
    await track({ voiceChannelId: target, muted: !micTrack, video: false, screen: false, deafened: false });
    void refreshDevices();
  }, [enabled, user, channelId, leave, devices.micId, workspaceId, track, refreshDevices]);

  // Выход из звонка при смене пространства или выходе из аккаунта.
  useEffect(() => () => { meshRef.current?.close(); }, [workspaceId, user?.id]);
  useEffect(() => {
    const onUnload = () => meshRef.current?.close();
    window.addEventListener("pagehide", onUnload);
    return () => window.removeEventListener("pagehide", onUnload);
  }, []);

  const toggleMute = useCallback(() => {
    const mic = micRef.current;
    if (!mic) { setError("Микрофон недоступен."); return; }
    const next = !muted;
    mic.enabled = !next;
    setMuted(next);
    void track({ muted: next });
  }, [muted, track]);

  const toggleDeafen = useCallback(() => {
    const next = !deafened;
    setDeafened(next);
    if (next && micRef.current) { micRef.current.enabled = false; setMuted(true); }
    if (!next && micRef.current) { micRef.current.enabled = true; setMuted(false); }
    void track({ deafened: next, muted: next || !micRef.current });
  }, [deafened, track]);

  const toggleCamera = useCallback(async () => {
    if (camera) {
      stopTrack(camRef.current); camRef.current = null;
      setCamera(false);
      if (!screenRef.current) await meshRef.current?.setVideoTrack(null);
      updateLocalPreview();
      await track({ video: false });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: videoConstraints(devices.camId || undefined) });
      camRef.current = stream.getVideoTracks()[0];
      setCamera(true);
      if (!screenRef.current) await meshRef.current?.setVideoTrack(camRef.current);
      updateLocalPreview();
      await track({ video: true });
      void refreshDevices();
    } catch (cause) { setError(mediaError(cause, "камере")); }
  }, [camera, devices.camId, updateLocalPreview, track, refreshDevices]);

  const stopScreen = useCallback(async () => {
    stopTrack(screenRef.current); screenRef.current = null;
    setScreen(false);
    await meshRef.current?.setVideoTrack(camRef.current);
    updateLocalPreview();
    await track({ screen: false, video: Boolean(camRef.current) });
  }, [updateLocalPreview, track]);

  const toggleScreen = useCallback(async () => {
    if (screen) { await stopScreen(); return; }
    if (!navigator.mediaDevices?.getDisplayMedia) { setError("Этот браузер не умеет показывать экран. Подойдёт Chrome, Edge или Firefox на компьютере."); return; }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 15 } }, audio: false });
      const track0 = stream.getVideoTracks()[0];
      track0.contentHint = "detail";
      track0.onended = () => { void stopScreen(); };
      screenRef.current = track0;
      setScreen(true);
      await meshRef.current?.setVideoTrack(track0);
      updateLocalPreview();
      await track({ screen: true });
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "NotAllowedError") return; // пользователь закрыл окно выбора
      setError("Не удалось начать демонстрацию экрана.");
    }
  }, [screen, stopScreen, updateLocalPreview, track]);

  const setMic = useCallback(async (deviceId: string) => {
    setDevices((previous) => ({ ...previous, micId: deviceId }));
    if (!channelId) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints(deviceId || undefined) });
      const next = stream.getAudioTracks()[0];
      next.enabled = !muted;
      stopTrack(micRef.current);
      micRef.current = next;
      await meshRef.current?.setAudioTrack(next);
    } catch (cause) { setError(mediaError(cause, "микрофону")); }
  }, [channelId, muted]);

  const setCam = useCallback(async (deviceId: string) => {
    setDevices((previous) => ({ ...previous, camId: deviceId }));
    if (!camera) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: videoConstraints(deviceId || undefined) });
      stopTrack(camRef.current);
      camRef.current = stream.getVideoTracks()[0];
      if (!screenRef.current) await meshRef.current?.setVideoTrack(camRef.current);
      updateLocalPreview();
    } catch (cause) { setError(mediaError(cause, "камере")); }
  }, [camera, updateLocalPreview]);

  /* ---------- Кто говорит ---------- */
  const audioElements = useRef(new Map<string, HTMLAudioElement>());
  useEffect(() => {
    const context = audioContextRef.current;
    if (!context || !channelId || !user) return;
    const meters: { id: string; meter: NonNullable<ReturnType<typeof createLevelMeter>> }[] = [];
    if (micRef.current) { const meter = createLevelMeter(context, new MediaStream([micRef.current])); if (meter) meters.push({ id: user.id, meter }); }
    for (const peer of peers) { const meter = createLevelMeter(context, peer.stream); if (meter) meters.push({ id: peer.id, meter }); }
    const timer = setInterval(() => {
      const next = new Set(meters.filter(({ id, meter }) => meter.level() > SPEAKING_THRESHOLD && !(id === user.id && muted)).map(({ id }) => id));
      setSpeaking((previous) => previous.size === next.size && [...next].every((id) => previous.has(id)) ? previous : next);
    }, 200);
    return () => { clearInterval(timer); meters.forEach(({ meter }) => meter.stop()); };
  }, [peers, channelId, user, muted]);

  const value: CallState = {
    enabled, online, typing, sendTyping, channelId, channelName, joining, error, participants, peers, speaking, localStream,
    muted, deafened, camera, screen, devices, join, leave, toggleMute, toggleDeafen, toggleCamera, toggleScreen, setMic, setCam,
  };

  return <CallContext.Provider value={value}>
    {children}
    {/* Звук собеседников играет здесь, поэтому звонок не прерывается при переходе между страницами. */}
    <div aria-hidden="true" className="hidden">{peers.map((peer) => <audio key={peer.id} autoPlay muted={deafened} ref={(element) => {
      if (!element) { audioElements.current.delete(peer.id); return; }
      audioElements.current.set(peer.id, element);
      if (element.srcObject !== peer.stream) { element.srcObject = peer.stream; void element.play().catch(() => undefined); }
    }}/>)}</div>
    {channelId && !pathname.startsWith("/chat") && <MiniCallBar/>}
  </CallContext.Provider>;
}

export function useCall() {
  const value = useContext(CallContext);
  if (!value) throw new Error("useCall must be used inside CallProvider");
  return value;
}

/** Мини-панель звонка на других страницах сайта. */
function MiniCallBar() {
  const call = useCall();
  return <div role="region" aria-label="Текущий звонок" className="call-surface fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-2xl px-4 py-2.5 shadow-2xl">
    <span className="flex h-2.5 w-2.5 rounded-full bg-[#5fd38d] shadow-[0_0_0_4px_rgba(95,211,141,.18)]"/>
    <Link href="/chat/" className="min-w-0 text-xs"><span className="block font-semibold text-white">{call.channelName}</span><span className="block text-white/60">{call.participants.length} в звонке{call.screen ? " · вы показываете экран" : ""}</span></Link>
    <button className={`call-btn ${call.muted ? "call-btn-off" : ""}`} onClick={call.toggleMute} aria-pressed={call.muted} aria-label={call.muted ? "Включить микрофон" : "Выключить микрофон"}><Icon name={call.muted ? "mic-off" : "mic"} size={16}/></button>
    <button className="call-btn call-btn-danger" onClick={call.leave} aria-label="Выйти из звонка"><Icon name="phone-off" size={16}/></button>
  </div>;
}
