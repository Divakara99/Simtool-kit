import { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  SwitchCamera,
  Volume2,
  VolumeX,
  PhoneOff,
  ChevronDown,
} from 'lucide-react';
import { useCallStore } from '../../store/useCallStore';
import { Avatar } from '../chat/ui';
import { cx, formatDuration } from '../../lib/utils';

/**
 * Active call UI:
 *  • video: full-screen remote feed + draggable muted local PiP
 *  • voice: clean audio screen with <audio autoplay>
 * plus timer, mute, camera toggle, flip, speaker and end-call.
 */
export function ActiveCallScreen() {
  const phase = useCallStore((s) => s.phase);
  const type = useCallStore((s) => s.type);
  const peerProfile = useCallStore((s) => s.peerProfile);
  const duration = useCallStore((s) => s.duration);
  const micEnabled = useCallStore((s) => s.micEnabled);
  const camEnabled = useCallStore((s) => s.camEnabled);
  const frontCamera = useCallStore((s) => s.frontCamera);
  const speakerOn = useCallStore((s) => s.speakerOn);
  const localStream = useCallStore((s) => s.localStream);
  const remoteStream = useCallStore((s) => s.remoteStream);
  const toggleMic = useCallStore((s) => s.toggleMic);
  const toggleCam = useCallStore((s) => s.toggleCam);
  const flipCamera = useCallStore((s) => s.flipCamera);
  const toggleSpeaker = useCallStore((s) => s.toggleSpeaker);
  const endCall = useCallStore((s) => s.endCall);

  const remoteRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const localRef = useRef<HTMLVideoElement>(null);

  // draggable local preview position (declared before any early return)
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const dragRef = useRef<{ startX: number; startY: number; baseX: number; baseY: number } | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  // attach remote stream
  useEffect(() => {
    const el = remoteRef.current ?? audioRef.current;
    if (el && remoteStream) {
      el.srcObject = remoteStream;
      void el.play().catch(() => undefined);
    }
  }, [remoteStream, phase, type]);

  // attach local stream
  useEffect(() => {
    const el = localRef.current;
    if (el && localStream) {
      el.srcObject = localStream;
      void el.play().catch(() => undefined);
    }
  }, [localStream, phase, type]);

  // speaker routing (best-effort via setSinkId)
  useEffect(() => {
    type Sinkable = HTMLMediaElement & { setSinkId?: (id: string) => Promise<void> };
    const el: Sinkable | null = remoteRef.current ?? audioRef.current;
    if (!el || typeof el.setSinkId !== 'function') return;
    let alive = true;
    void (async () => {
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const outs = devices.filter((d) => d.kind === 'audiooutput' && d.deviceId);
        if (outs.length < 2 || !alive) return;
        const target = speakerOn
          ? outs.find((d) => /speaker|loud|headset|headphone/i.test(d.label)) ?? outs.find((d) => d.deviceId === 'default') ?? outs[0]
          : outs.find((d) => /receiver|earpiece|ear/i.test(d.label)) ?? outs.find((d) => d.deviceId === 'default') ?? outs[0];
        if (target?.deviceId) await el.setSinkId(target.deviceId);
      } catch {
        /* unsupported */
      }
    })();
    return () => {
      alive = false;
    };
  }, [speakerOn, phase, type]);

  if (phase !== 'connected' && phase !== 'connecting' && phase !== 'outgoing') return null;

  const name = peerProfile?.display_name || peerProfile?.username || 'Unknown';
  const status =
    phase === 'connected'
      ? formatDuration(duration)
      : phase === 'connecting'
        ? 'Connecting…'
        : 'Ringing…';

  const onPointerDown = (e: React.PointerEvent) => {
    const el = boxRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      baseX: rect.left,
      baseY: rect.top,
    };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    setPos({ x: d.baseX + dx, y: d.baseY + dy });
  };
  const onPointerUp = () => {
    dragRef.current = null;
  };

  const localStyle: React.CSSProperties = pos
    ? { left: pos.x, top: pos.y, right: 'auto', bottom: 'auto' }
    : {};

  return (
    <div className="fixed inset-0 z-[92] flex flex-col bg-black text-white">
      {/* ---- video call ---- */}
      {type === 'video' ? (
        <div className="relative flex-1 overflow-hidden">
          <video
            ref={remoteRef}
            autoPlay
            playsInline
            className="h-full w-full object-cover"
          />
          {(phase !== 'connected' || !remoteStream) && (
            <div className="absolute inset-0 grid place-items-center bg-gradient-to-b from-[#0b3d36] to-black">
              <div className="flex flex-col items-center gap-3">
                <Avatar profile={peerProfile} size={110} />
                <div className="text-[19px] font-medium">{name}</div>
                <div className="text-[15px] text-white/70">{status}</div>
              </div>
            </div>
          )}

          {/* local PiP (muted, draggable) */}
          <div
            ref={boxRef}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            className="absolute right-4 top-16 h-40 w-28 touch-none overflow-hidden rounded-xl border border-white/30 bg-[#111] shadow-xl"
            style={localStyle}
          >
            <video
              ref={localRef}
              autoPlay
              playsInline
              muted
              className={cx('h-full w-full object-cover', !camEnabled && 'opacity-0')}
              style={{ transform: frontCamera ? 'scaleX(-1)' : 'none' }}
            />
            {!camEnabled && (
              <div className="absolute inset-0 grid place-items-center bg-[#222]">
                <VideoOff size={26} className="text-white/70" />
              </div>
            )}
          </div>
        </div>
      ) : (
        /* ---- voice call ---- */
        <div className="flex flex-1 flex-col items-center justify-center gap-4 bg-gradient-to-b from-[#0b3d36] to-black px-6">
          <Avatar profile={peerProfile} size={140} />
          <div className="text-[24px] font-medium">{name}</div>
          <div className="text-[16px] tabular-nums text-white/80">{status}</div>
          <audio ref={audioRef} autoPlay />
          {!micEnabled && (
            <div className="mt-2 flex items-center gap-2 rounded-full bg-white/10 px-4 py-1.5 text-[13px] text-white/80">
              <MicOff size={14} /> Microphone muted
            </div>
          )}
        </div>
      )}

      {/* ---- top bar ---- */}
      <div className="absolute left-0 right-0 top-0 flex items-center gap-3 bg-gradient-to-b from-black/70 to-transparent px-4 pb-8 pt-10">
        <div className="min-w-0 flex-1">
          <div className="truncate text-[18px] font-medium">{name}</div>
          <div className="flex items-center gap-2 text-[13.5px] text-white/75">
            <span className="tabular-nums">{status}</span>
            {type === 'video' && <span>· Video call</span>}
          </div>
        </div>
        <button
          type="button"
          onClick={() => void endCall('hangup')}
          className="grid h-10 w-10 place-items-center rounded-full bg-white/15 active:bg-white/25"
          aria-label="Minimize"
        >
          <ChevronDown size={20} />
        </button>
      </div>

      {/* ---- controls ---- */}
      <div className="relative z-10 flex items-center justify-center gap-4 bg-black/85 px-4 py-7 pb-[calc(1.75rem+env(safe-area-inset-bottom))]">
        <CallToggle active={micEnabled} onClick={toggleMic} label="Mute">
          {micEnabled ? <Mic size={24} /> : <MicOff size={24} />}
        </CallToggle>

        {type === 'video' && (
          <>
            <CallToggle active={camEnabled} onClick={toggleCam} label="Camera">
              {camEnabled ? <Video size={24} /> : <VideoOff size={24} />}
            </CallToggle>
            <CallToggle active onClick={() => void flipCamera()} label="Flip camera">
              <SwitchCamera size={24} />
            </CallToggle>
          </>
        )}

        <CallToggle active={speakerOn} onClick={toggleSpeaker} label="Speaker">
          {speakerOn ? <Volume2 size={24} /> : <VolumeX size={24} />}
        </CallToggle>

        <button
          type="button"
          onClick={() => void endCall('hangup')}
          className="grid h-16 w-16 place-items-center rounded-full bg-red-600 shadow-lg active:scale-95"
          aria-label="End call"
        >
          <PhoneOff size={27} />
        </button>
      </div>
    </div>
  );
}

function CallToggle({
  active,
  onClick,
  label,
  children,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      className={cx(
        'grid h-14 w-14 place-items-center rounded-full transition-colors active:scale-95',
        active ? 'bg-white text-black' : 'bg-white/20 text-white',
      )}
    >
      {children}
    </button>
  );
}
