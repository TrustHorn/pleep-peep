// Звонок «каждый с каждым» (mesh) на WebRTC. Сигналы (offer/answer/ICE) идут через транспорт —
// в приложении это приватный канал Supabase Realtime, в тестах — BroadcastChannel.
//
// Чтобы не было встречных предложений, соединение всегда начинает участник с бо́льшим id.
// У каждого соединения ровно два трансивера: звук и видео. Камера и демонстрация экрана
// меняются через replaceTrack — без повторного согласования.

export type Signal =
  | { type: "offer"; sdp: string }
  | { type: "answer"; sdp: string }
  | { type: "ice"; candidate: RTCIceCandidateInit }
  | { type: "restart" }
  | { type: "bye" };

export type Envelope = { from: string; to: string; signal: Signal };

export interface SignalTransport {
  send(envelope: Envelope): void;
  onSignal(handler: (envelope: Envelope) => void): () => void;
}

export type PeerState = { id: string; stream: MediaStream; state: RTCPeerConnectionState };

export const DEFAULT_ICE: RTCIceServer[] = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302", "stun:global.stun.twilio.com:3478"] }];

type Peer = { pc: RTCPeerConnection; stream: MediaStream; initiator: boolean; pending: RTCIceCandidateInit[]; restarted: boolean };

/** Кто начинает соединение: участник с бо́льшим id. */
export const shouldInitiate = (selfId: string, remoteId: string) => selfId > remoteId;

export class CallMesh {
  private peers = new Map<string, Peer>();
  private audioTrack: MediaStreamTrack | null = null;
  private videoTrack: MediaStreamTrack | null = null;
  private unsubscribe: () => void;
  private closed = false;
  readonly selfId: string;
  private transport: SignalTransport;
  private onChange: (peers: PeerState[]) => void;
  private iceServers: RTCIceServer[];

  constructor(selfId: string, transport: SignalTransport, onChange: (peers: PeerState[]) => void, iceServers: RTCIceServer[] = DEFAULT_ICE) {
    this.selfId = selfId;
    this.transport = transport;
    this.onChange = onChange;
    this.iceServers = iceServers;
    this.unsubscribe = transport.onSignal((envelope) => {
      if (envelope.to !== this.selfId || envelope.from === this.selfId || this.closed) return;
      void this.handle(envelope.from, envelope.signal).catch((error) => console.warn("[call] signal", error));
    });
  }

  /** Текущий список собеседников. */
  snapshot(): PeerState[] {
    return [...this.peers.entries()].map(([id, peer]) => ({ id, stream: peer.stream, state: peer.pc.connectionState }));
  }

  private emit() { if (!this.closed) this.onChange(this.snapshot()); }

  /** Список участников звонка изменился (из presence): подключаемся к новым, закрываем ушедших. */
  syncParticipants(ids: string[]) {
    const remote = new Set(ids.filter((id) => id !== this.selfId));
    for (const id of [...this.peers.keys()]) if (!remote.has(id)) this.drop(id);
    for (const id of remote) if (!this.peers.has(id) && shouldInitiate(this.selfId, id)) void this.call(id).catch((error) => console.warn("[call] offer", error));
    this.emit();
  }

  private create(id: string, initiator: boolean): Peer {
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    const peer: Peer = { pc, stream: new MediaStream(), initiator, pending: [], restarted: false };
    pc.onicecandidate = (event) => { if (event.candidate) this.transport.send({ from: this.selfId, to: id, signal: { type: "ice", candidate: event.candidate.toJSON() } }); };
    pc.ontrack = (event) => {
      if (!peer.stream.getTracks().includes(event.track)) peer.stream.addTrack(event.track);
      event.track.onunmute = () => this.emit();
      this.emit();
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed" && !peer.restarted) {
        peer.restarted = true;
        if (peer.initiator) void this.offer(id, peer, true);
        else this.transport.send({ from: this.selfId, to: id, signal: { type: "restart" } });
      }
      this.emit();
    };
    this.peers.set(id, peer);
    return peer;
  }

  private async call(id: string) {
    const peer = this.create(id, true);
    const audio = peer.pc.addTransceiver("audio", { direction: "sendrecv" });
    const video = peer.pc.addTransceiver("video", { direction: "sendrecv" });
    await audio.sender.replaceTrack(this.audioTrack);
    await video.sender.replaceTrack(this.videoTrack);
    await this.offer(id, peer, false);
  }

  private async offer(id: string, peer: Peer, iceRestart: boolean) {
    const offer = await peer.pc.createOffer({ iceRestart });
    await peer.pc.setLocalDescription(offer);
    this.transport.send({ from: this.selfId, to: id, signal: { type: "offer", sdp: offer.sdp ?? "" } });
  }

  private async handle(from: string, signal: Signal) {
    let peer = this.peers.get(from);
    if (signal.type === "bye") { this.drop(from); this.emit(); return; }
    if (signal.type === "restart") { if (peer?.initiator) await this.offer(from, peer, true); else if (!peer && shouldInitiate(this.selfId, from)) await this.call(from); return; }
    if (signal.type === "offer") {
      if (!peer) peer = this.create(from, false);
      await peer.pc.setRemoteDescription({ type: "offer", sdp: signal.sdp });
      for (const transceiver of peer.pc.getTransceivers()) {
        const kind = transceiver.receiver.track.kind;
        transceiver.direction = "sendrecv";
        await transceiver.sender.replaceTrack(kind === "audio" ? this.audioTrack : this.videoTrack);
      }
      await this.flush(peer);
      const answer = await peer.pc.createAnswer();
      await peer.pc.setLocalDescription(answer);
      this.transport.send({ from: this.selfId, to: from, signal: { type: "answer", sdp: answer.sdp ?? "" } });
      this.emit();
      return;
    }
    if (!peer) return;
    if (signal.type === "answer") {
      if (peer.pc.signalingState !== "have-local-offer") return;
      await peer.pc.setRemoteDescription({ type: "answer", sdp: signal.sdp });
      await this.flush(peer);
      return;
    }
    if (signal.type === "ice") {
      if (peer.pc.remoteDescription) await peer.pc.addIceCandidate(signal.candidate).catch(() => undefined);
      else peer.pending.push(signal.candidate);
    }
  }

  private async flush(peer: Peer) {
    const queued = peer.pending.splice(0);
    for (const candidate of queued) await peer.pc.addIceCandidate(candidate).catch(() => undefined);
  }

  /** Меняет отправляемый звук (другой микрофон или выключение — null). */
  async setAudioTrack(track: MediaStreamTrack | null) {
    this.audioTrack = track;
    await Promise.all([...this.peers.values()].map((peer) => this.senderFor(peer, "audio")?.replaceTrack(track)));
  }

  /** Меняет отправляемое видео: камера, экран или ничего. */
  async setVideoTrack(track: MediaStreamTrack | null) {
    this.videoTrack = track;
    await Promise.all([...this.peers.values()].map((peer) => this.senderFor(peer, "video")?.replaceTrack(track)));
  }

  private senderFor(peer: Peer, kind: "audio" | "video") {
    return peer.pc.getTransceivers().find((transceiver) => transceiver.receiver.track.kind === kind)?.sender;
  }

  private drop(id: string) {
    const peer = this.peers.get(id);
    if (!peer) return;
    peer.pc.onicecandidate = null; peer.pc.ontrack = null; peer.pc.onconnectionstatechange = null;
    peer.pc.close();
    this.peers.delete(id);
  }

  /** Выход из звонка: прощаемся со всеми и закрываем соединения. */
  close() {
    if (this.closed) return;
    for (const id of this.peers.keys()) this.transport.send({ from: this.selfId, to: id, signal: { type: "bye" } });
    for (const id of [...this.peers.keys()]) this.drop(id);
    this.closed = true;
    this.unsubscribe();
  }
}

/** Уровень громкости потока 0..1 — для подсветки говорящего. */
export function createLevelMeter(context: AudioContext, stream: MediaStream) {
  if (!stream.getAudioTracks().length) return null;
  const source = context.createMediaStreamSource(stream);
  const analyser = context.createAnalyser();
  analyser.fftSize = 512;
  source.connect(analyser);
  const data = new Uint8Array(analyser.fftSize);
  return {
    level() {
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (const value of data) { const centered = (value - 128) / 128; sum += centered * centered; }
      return Math.sqrt(sum / data.length);
    },
    stop() { source.disconnect(); },
  };
}
