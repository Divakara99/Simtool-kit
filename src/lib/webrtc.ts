/**
 * WebRTC configuration.
 * STUN: public Google servers (always on).
 * TURN: optional, from VITE_TURN_* env vars — required for strict
 * mobile-carrier NAT traversal (symmetric NAT / relay fallback).
 */
const STUN_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

function turnServers(): RTCIceServer[] {
  const url = (import.meta.env.VITE_TURN_URL as string | undefined)?.trim();
  if (!url) return [];
  const username = (import.meta.env.VITE_TURN_USERNAME as string | undefined) ?? '';
  const credential = (import.meta.env.VITE_TURN_CREDENTIAL as string | undefined) ?? '';
  return [{ urls: url, username, credential }];
}

export function rtcConfiguration(): RTCConfiguration {
  return {
    iceServers: [...STUN_SERVERS, ...turnServers()],
    iceCandidatePoolSize: 4,
  };
}

export const SIGNALING_EVENTS = {
  incomingCall: 'incoming-call',
  callAccepted: 'call-accepted',
  callRejected: 'call-rejected',
  endCall: 'end-call',
  offer: 'offer',
  answer: 'answer',
  iceCandidate: 'ice-candidate',
} as const;

export function signalingChannelName(userId: string): string {
  return `call-signaling:${userId}`;
}

/** Ringtone for incoming calls (WebAudio — no asset files needed). */
export class Ringtone {
  private ctx: AudioContext | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private nodes: AudioNode[] = [];

  start(kind: 'ringback' | 'ringtone'): void {
    this.stop();
    const Ctor: typeof AudioContext =
      window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    this.ctx = new Ctor();
    // Autoplay policy: resume on the next user gesture if suspended.
    if (this.ctx.state === 'suspended') {
      const resume = () => {
        void this.ctx?.resume().catch(() => undefined);
        window.removeEventListener('pointerdown', resume);
        window.removeEventListener('keydown', resume);
      };
      window.addEventListener('pointerdown', resume);
      window.addEventListener('keydown', resume);
    }
    const playBurst = () => {
      if (!this.ctx) return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const gain = ctx.createGain();
      gain.gain.value = 0.0001;
      gain.connect(ctx.destination);
      // Classic dual-tone: 440Hz + 480Hz (ringback) or 800+1000 (ringtone)
      const freqs = kind === 'ringback' ? [440, 480] : [800, 1000];
      const dur = kind === 'ringback' ? 0.4 : 0.35;
      freqs.forEach((f) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = f;
        osc.connect(gain);
        osc.start(now);
        osc.stop(now + dur);
        this.nodes.push(osc);
      });
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.12, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      this.nodes.push(gain);
    };
    playBurst();
    const period = kind === 'ringback' ? 4500 : 3000;
    this.timer = setInterval(playBurst, period);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.nodes.forEach((n) => {
      try {
        (n as OscillatorNode).stop?.();
      } catch {
        /* already stopped */
      }
      try {
        n.disconnect();
      } catch {
        /* ignore */
      }
    });
    this.nodes = [];
    if (this.ctx) {
      const ctx = this.ctx;
      this.ctx = null;
      void ctx.close().catch(() => undefined);
    }
  }
}
