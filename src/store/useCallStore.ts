import { create } from 'zustand';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import {
  Ringtone,
  SIGNALING_EVENTS,
  rtcConfiguration,
  signalingChannelName,
} from '../lib/webrtc';
import type { CallLog, CallType, Profile } from '../types';

export type CallPhase = 'idle' | 'outgoing' | 'incoming' | 'connecting' | 'connected';

interface SignalingPayload {
  callId: string;
  from: string;
  to: string;
  type?: CallType;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
  reason?: string;
}

interface CallState {
  phase: CallPhase;
  callId: string | null;
  peerId: string | null;
  peerProfile: Profile | null;
  type: CallType;
  micEnabled: boolean;
  camEnabled: boolean;
  frontCamera: boolean;
  speakerOn: boolean;
  startedAt: number | null;
  duration: number;
  error: string | null;
  logs: CallLog[];
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;

  init: (uid: string) => Promise<void>;
  handleAppLock: () => void;
  loadLogs: () => Promise<void>;
  applyLog: (row: CallLog) => void;
  startCall: (peerId: string, type: CallType, peerProfile?: Profile | null) => Promise<void>;
  acceptCall: () => Promise<void>;
  rejectCall: () => Promise<void>;
  endCall: (reason?: 'hangup' | 'failed') => Promise<void>;
  toggleMic: () => void;
  toggleCam: () => void;
  flipCamera: () => Promise<void>;
  toggleSpeaker: () => void;
  clearError: () => void;
}

let signaling: RealtimeChannel | null = null;
let pc: RTCPeerConnection | null = null;
let localStream: MediaStream | null = null;
let pendingIce: RTCIceCandidateInit[] = [];
let pendingOffer: RTCSessionDescriptionInit | null = null;
let ringTimeout: ReturnType<typeof setTimeout> | null = null;
let tickInterval: ReturnType<typeof setInterval> | null = null;
let isCaller = false;
let currentUid = '';

const ringtone = new Ringtone();

function clearTimers() {
  if (ringTimeout) {
    clearTimeout(ringTimeout);
    ringTimeout = null;
  }
  if (tickInterval) {
    clearInterval(tickInterval);
    tickInterval = null;
  }
}

function teardownMedia() {
  if (pc) {
    try {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      void pc.close();
    } catch {
      /* ignore */
    }
    pc = null;
  }
  if (localStream) {
    localStream.getTracks().forEach((t) => t.stop());
    localStream = null;
  }
  pendingIce = [];
  pendingOffer = null;
  isCaller = false;
  ringtone.stop();
  clearTimers();
}

async function send(to: string, event: string, payload: SignalingPayload) {
  if (!signaling) return;
  try {
    await signaling.send({ type: 'broadcast', event, payload });
  } catch (e) {
    console.warn('[SIM] signaling send failed', e);
  }
}

/** Only the caller persists call logs (both parties can read the row via RLS). */
async function writeLog(status: CallLog['status'], duration: number) {
  const st = useCallStore.getState();
  if (!isCaller || !st.peerId) return;
  const { data: auth } = await supabase.auth.getSession();
  const myId = auth.session?.user.id;
  if (!myId) return;
  const { error } = await supabase.from('call_logs').insert({
    caller_id: myId,
    callee_id: st.peerId,
    type: st.type,
    direction: 'outgoing',
    status,
    duration: Math.round(duration),
    started_at: st.startedAt ? new Date(st.startedAt).toISOString() : new Date().toISOString(),
    ended_at: new Date().toISOString(),
  });
  if (error) console.error('[SIM] call_logs insert', error);
}

function startTicker(startedAt: number) {
  if (tickInterval) clearInterval(tickInterval);
  tickInterval = setInterval(() => {
    const st = useCallStore.getState();
    if (st.phase !== 'connected' || !st.startedAt) return;
    useCallStore.setState({ duration: Math.floor((Date.now() - startedAt) / 1000) });
  }, 1000);
}

async function fetchProfile(id: string): Promise<Profile | null> {
  const { data } = await supabase.from('profiles').select('*').eq('id', id).maybeSingle();
  return (data as Profile | null) ?? null;
}

function createPeerConnection(peerId: string): RTCPeerConnection {
  const connection = new RTCPeerConnection(rtcConfiguration());

  connection.onicecandidate = (e) => {
    if (!e.candidate) return;
    const st = useCallStore.getState();
    void send(peerId, SIGNALING_EVENTS.iceCandidate, {
      callId: st.callId ?? '',
      from: currentUid,
      to: peerId,
      candidate: e.candidate.toJSON(),
    });
  };

  connection.ontrack = (e) => {
    const stream = e.streams[0] ?? new MediaStream([e.track]);
    useCallStore.setState({ remoteStream: stream });
  };

  connection.onconnectionstatechange = () => {
    const state = connection.connectionState;
    if (state === 'connected') {
      const st = useCallStore.getState();
      if (st.phase === 'connecting' || st.phase === 'outgoing') {
        const at = st.startedAt ?? Date.now();
        useCallStore.setState({ phase: 'connected', startedAt: at, duration: 0 });
        startTicker(at);
      }
    } else if (state === 'failed') {
      void useCallStore.getState().endCall('failed');
    }
  };

  return connection;
}

export const useCallStore = create<CallState>((set, get) => ({
  phase: 'idle',
  callId: null,
  peerId: null,
  peerProfile: null,
  type: 'audio',
  micEnabled: true,
  camEnabled: true,
  frontCamera: true,
  speakerOn: true,
  startedAt: null,
  duration: 0,
  error: null,
  logs: [],
  localStream: null,
  remoteStream: null,

  // -------------------------------------------------------------------------
  init: async (uid) => {
    currentUid = uid;
    if (signaling) return;

    const ch = supabase.channel(signalingChannelName(uid), {
      config: { broadcast: { self: false } },
    });

    // 1) ringing invite
    ch.on('broadcast', { event: SIGNALING_EVENTS.incomingCall }, async ({ payload }) => {
      const p = payload as SignalingPayload;
      if (!p || p.to !== uid || p.from === uid) return;
      const st = get();
      if (st.phase !== 'idle') {
        void send(p.from, SIGNALING_EVENTS.callRejected, { callId: p.callId, from: uid, to: p.from });
        return;
      }
      pendingIce = [];
      pendingOffer = null;
      isCaller = false;
      const peerProfile = await fetchProfile(p.from);
      set({
        phase: 'incoming',
        callId: p.callId,
        peerId: p.from,
        peerProfile,
        type: p.type === 'video' ? 'video' : 'audio',
        error: null,
        duration: 0,
        startedAt: null,
      });
      ringtone.start('ringtone');
      if (ringTimeout) clearTimeout(ringTimeout);
      ringTimeout = setTimeout(() => {
        if (get().phase === 'incoming') void get().rejectCall();
      }, 45_000);
    });

    // 2) SDP offer
    ch.on('broadcast', { event: SIGNALING_EVENTS.offer }, ({ payload }) => {
      const p = payload as SignalingPayload;
      if (!p || p.to !== uid || !p.sdp) return;
      if (get().callId !== p.callId) return;
      pendingOffer = p.sdp;
      if (get().phase === 'connecting') void drainPendingOffer();
    });

    // 3) SDP answer
    ch.on('broadcast', { event: SIGNALING_EVENTS.answer }, async ({ payload }) => {
      const p = payload as SignalingPayload;
      if (!p || p.to !== uid || !p.sdp || !pc) return;
      if (get().callId !== p.callId) return;
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(p.sdp));
        await flushPendingIce();
      } catch (e) {
        console.error('[SIM] setRemote(answer)', e);
      }
    });

    // 4) callee accepted (ringback stops)
    ch.on('broadcast', { event: SIGNALING_EVENTS.callAccepted }, ({ payload }) => {
      const p = payload as SignalingPayload;
      if (!p || p.to !== uid || get().callId !== p.callId) return;
      ringtone.stop();
      const st = get();
      if (st.phase === 'outgoing' || st.phase === 'connecting') {
        const at = st.startedAt ?? Date.now();
        set({ phase: 'connected', startedAt: at, duration: 0 });
        startTicker(at);
      }
    });

    // 5) callee rejected / busy
    ch.on('broadcast', { event: SIGNALING_EVENTS.callRejected }, async ({ payload }) => {
      const p = payload as SignalingPayload;
      if (!p || p.to !== uid || get().callId !== p.callId) return;
      ringtone.stop();
      if (isCaller) await writeLog('declined', 0);
      teardownMedia();
      set({
        phase: 'idle',
        callId: null,
        peerId: null,
        peerProfile: null,
        localStream: null,
        remoteStream: null,
        startedAt: null,
        duration: 0,
      });
    });

    // 6) either side ended the call
    ch.on('broadcast', { event: SIGNALING_EVENTS.endCall }, async ({ payload }) => {
      const p = payload as SignalingPayload;
      if (!p || p.to !== uid || get().callId !== p.callId) return;
      ringtone.stop();
      const st = get();
      const duration = st.startedAt ? (Date.now() - st.startedAt) / 1000 : 0;
      const wasConnected = st.phase === 'connected';
      if (isCaller) await writeLog(wasConnected ? 'completed' : 'failed', wasConnected ? duration : 0);
      teardownMedia();
      set({
        phase: 'idle',
        callId: null,
        peerId: null,
        peerProfile: null,
        localStream: null,
        remoteStream: null,
        startedAt: null,
        duration: 0,
      });
    });

    // 7) trickle ICE
    ch.on('broadcast', { event: SIGNALING_EVENTS.iceCandidate }, async ({ payload }) => {
      const p = payload as SignalingPayload;
      if (!p || p.to !== uid || !p.candidate) return;
      if (get().callId && get().callId !== p.callId) return;
      if (pc && pc.remoteDescription) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(p.candidate));
        } catch (e) {
          console.warn('[SIM] addIceCandidate', e);
        }
      } else {
        pendingIce.push(p.candidate);
      }
    });

    await ch.subscribe();
    signaling = ch;
    void get().loadLogs();
  },

  // -------------------------------------------------------------------------
  handleAppLock: () => {
    if (get().phase !== 'idle') return;
    if (signaling) {
      void supabase.removeChannel(signaling);
      signaling = null;
    }
    teardownMedia();
    set({ localStream: null, remoteStream: null, callId: null, peerId: null, peerProfile: null });
  },

  // -------------------------------------------------------------------------
  loadLogs: async () => {
    const { data: auth } = await supabase.auth.getSession();
    const myId = auth.session?.user.id;
    if (!myId) return;
    const { data } = await supabase
      .from('call_logs')
      .select('*')
      .or(`caller_id.eq.${myId},callee_id.eq.${myId}`)
      .order('started_at', { ascending: false })
      .limit(200);
    set({ logs: (data ?? []) as CallLog[] });
  },

  applyLog: (row) => {
    set((s) => {
      const idx = s.logs.findIndex((l) => l.id === row.id);
      if (idx === -1) return { logs: [row, ...s.logs].slice(0, 300) };
      const next = [...s.logs];
      next[idx] = row;
      return { logs: next };
    });
  },

  // -------------------------------------------------------------------------
  startCall: async (peerId, type, peerProfile) => {
    if (get().phase !== 'idle' || !signaling) return;
    const callId = crypto.randomUUID();
    isCaller = true;
    pendingIce = [];
    pendingOffer = null;
    const resolvedPeer = peerProfile ?? (await fetchProfile(peerId));
    set({
      phase: 'outgoing',
      callId,
      peerId,
      peerProfile: resolvedPeer,
      type,
      error: null,
      micEnabled: true,
      camEnabled: type === 'video',
      duration: 0,
      startedAt: null,
      remoteStream: null,
    });

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: type === 'video' ? { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } } : false,
      });
      localStream = stream;
      set({ localStream: stream, camEnabled: type === 'video' });

      pc = createPeerConnection(peerId);
      stream.getTracks().forEach((t) => pc!.addTrack(t, stream));

      ringtone.start('ringback');

      await send(peerId, SIGNALING_EVENTS.incomingCall, { callId, from: currentUid, to: peerId, type });
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await send(peerId, SIGNALING_EVENTS.offer, { callId, from: currentUid, to: peerId, sdp: offer });

      if (ringTimeout) clearTimeout(ringTimeout);
      ringTimeout = setTimeout(() => {
        if (get().phase === 'outgoing') void get().endCall('failed');
      }, 45_000);
    } catch (e) {
      console.error('[SIM] startCall', e);
      const msg =
        e instanceof DOMException && e.name === 'NotAllowedError'
          ? 'Microphone/camera permission denied.'
          : e instanceof DOMException && e.name === 'NotFoundError'
            ? 'No microphone/camera found on this device.'
            : 'Could not access camera/microphone.';
      ringtone.stop();
      teardownMedia();
      set({
        phase: 'idle',
        callId: null,
        peerId: null,
        localStream: null,
        remoteStream: null,
        error: msg,
      });
    }
  },

  // -------------------------------------------------------------------------
  acceptCall: async () => {
    const st = get();
    if (st.phase !== 'incoming' || !st.callId || !st.peerId) return;
    if (ringTimeout) clearTimeout(ringTimeout);
    ringtone.stop();
    const peerId = st.peerId;
    const callId = st.callId;
    isCaller = false;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: st.type === 'video' ? { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } } : false,
      });
      localStream = stream;
      pc = createPeerConnection(peerId);
      stream.getTracks().forEach((t) => pc!.addTrack(t, stream));
      set({ phase: 'connecting', localStream: stream });

      await drainPendingOffer();
      if (!pc) throw new Error('peer connection lost');
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await send(peerId, SIGNALING_EVENTS.answer, { callId, from: currentUid, to: peerId, sdp: answer });
      await send(peerId, SIGNALING_EVENTS.callAccepted, { callId, from: currentUid, to: peerId });

      const at = Date.now();
      set({ phase: 'connected', startedAt: at, duration: 0 });
      startTicker(at);
    } catch (e) {
      console.error('[SIM] acceptCall', e);
      const msg =
        e instanceof DOMException && e.name === 'NotAllowedError'
          ? 'Microphone/camera permission denied.'
          : 'Could not access camera/microphone.';
      await send(peerId, SIGNALING_EVENTS.callRejected, { callId, from: currentUid, to: peerId });
      teardownMedia();
      set({
        phase: 'idle',
        callId: null,
        peerId: null,
        peerProfile: null,
        localStream: null,
        remoteStream: null,
        error: msg,
      });
    }
  },

  // -------------------------------------------------------------------------
  rejectCall: async () => {
    const st = get();
    if (st.phase !== 'incoming') return;
    ringtone.stop();
    if (st.peerId && st.callId) {
      await send(st.peerId, SIGNALING_EVENTS.callRejected, {
        callId: st.callId,
        from: currentUid,
        to: st.peerId,
      });
    }
    teardownMedia();
    set({
      phase: 'idle',
      callId: null,
      peerId: null,
      peerProfile: null,
      localStream: null,
      remoteStream: null,
      startedAt: null,
      duration: 0,
    });
  },

  // -------------------------------------------------------------------------
  endCall: async (reason = 'hangup') => {
    const st = get();
    if (st.phase === 'idle') return;
    ringtone.stop();
    const duration = st.startedAt ? (Date.now() - st.startedAt) / 1000 : 0;
    const wasConnected = st.phase === 'connected';

    if (st.peerId && st.callId) {
      await send(st.peerId, SIGNALING_EVENTS.endCall, {
        callId: st.callId,
        from: currentUid,
        to: st.peerId,
        reason,
      });
    }

    if (isCaller) {
      if (st.phase === 'outgoing') await writeLog(reason === 'failed' ? 'missed' : 'failed', 0);
      else if (wasConnected) await writeLog('completed', duration);
    }

    teardownMedia();
    set({
      phase: 'idle',
      callId: null,
      peerId: null,
      peerProfile: null,
      localStream: null,
      remoteStream: null,
      startedAt: null,
      duration: 0,
      micEnabled: true,
      camEnabled: true,
      frontCamera: true,
    });
  },

  // -------------------------------------------------------------------------
  toggleMic: () => {
    const track = localStream?.getAudioTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    set({ micEnabled: track.enabled });
  },

  toggleCam: () => {
    const track = localStream?.getVideoTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    set({ camEnabled: track.enabled });
  },

  flipCamera: async () => {
    const st = get();
    if (st.type !== 'video' || !pc) return;
    const nextFacing = st.frontCamera ? 'environment' : 'user';
    try {
      const fresh = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: nextFacing, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      const newTrack = fresh.getVideoTracks()[0];
      const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) await sender.replaceTrack(newTrack);
      const old = localStream?.getVideoTracks()[0];
      old?.stop();
      if (localStream && old) {
        localStream.removeTrack(old);
        localStream.addTrack(newTrack);
      }
      newTrack.enabled = st.camEnabled;
      const next = localStream ? new MediaStream(localStream.getTracks()) : null;
      localStream = next;
      set({ frontCamera: !st.frontCamera, localStream: next });
    } catch (e) {
      console.warn('[SIM] flipCamera', e);
    }
  },

  toggleSpeaker: () => set({ speakerOn: !get().speakerOn }),

  clearError: () => set({ error: null }),
}));

async function drainPendingOffer() {
  if (!pc || !pendingOffer) return;
  try {
    await pc.setRemoteDescription(new RTCSessionDescription(pendingOffer));
    pendingOffer = null;
    await flushPendingIce();
  } catch (e) {
    console.error('[SIM] setRemote(offer)', e);
  }
}

async function flushPendingIce() {
  if (!pc) return;
  const queued = pendingIce.splice(0, pendingIce.length);
  for (const c of queued) {
    try {
      await pc.addIceCandidate(new RTCIceCandidate(c));
    } catch (e) {
      console.warn('[SIM] flushPendingIce', e);
    }
  }
}
