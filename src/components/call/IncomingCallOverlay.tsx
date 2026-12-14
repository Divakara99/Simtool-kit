import { Phone, PhoneOff, Video } from 'lucide-react';
import { useCallStore } from '../../store/useCallStore';
import { Avatar } from '../chat/ui';

/** Full-screen incoming call ringing modal. */
export function IncomingCallOverlay() {
  const phase = useCallStore((s) => s.phase);
  const peerProfile = useCallStore((s) => s.peerProfile);
  const type = useCallStore((s) => s.type);
  const accept = useCallStore((s) => s.acceptCall);
  const reject = useCallStore((s) => s.rejectCall);

  if (phase !== 'incoming') return null;

  const name = peerProfile?.display_name || peerProfile?.username || 'Unknown';

  return (
    <div className="fixed inset-0 z-[95] flex flex-col items-center justify-between bg-gradient-to-b from-[#0b3d36] via-[#082a25] to-black px-6 py-10 text-white">
      <div className="flex flex-col items-center gap-3 pt-10">
        <Avatar profile={peerProfile} size={128} />
        <h2 className="text-[26px] font-medium">{name}</h2>
        <p className="text-[15px] text-white/75">@{peerProfile?.username ?? ''}</p>
        <div className="mt-2 flex items-center gap-2 text-[17px] text-white/90">
          {type === 'video' ? <Video size={20} /> : <Phone size={18} />}
          <span>Incoming {type === 'video' ? 'video' : 'voice'} call…</span>
        </div>
        <div className="mt-1 flex gap-1">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className="h-2 w-2 animate-ping rounded-full bg-white/70"
              style={{ animationDelay: `${i * 0.25}s` }}
            />
          ))}
        </div>
      </div>

      <div className="flex w-full max-w-xs items-end justify-between pb-6">
        <button
          type="button"
          onClick={() => void reject()}
          className="flex flex-col items-center gap-2"
          aria-label="Decline"
        >
          <span className="grid h-16 w-16 place-items-center rounded-full bg-red-600 shadow-lg active:scale-95">
            <PhoneOff size={28} />
          </span>
          <span className="text-[13px] text-white/85">Decline</span>
        </button>
        <button
          type="button"
          onClick={() => void accept()}
          className="flex flex-col items-center gap-2"
          aria-label="Accept"
        >
          <span className="grid h-16 w-16 place-items-center rounded-full bg-[#25d366] shadow-lg active:scale-95">
            <Phone size={28} />
          </span>
          <span className="text-[13px] text-white/85">Accept</span>
        </button>
      </div>
    </div>
  );
}
