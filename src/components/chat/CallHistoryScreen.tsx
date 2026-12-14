import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  ArrowDownLeft,
  PhoneMissed,
  Video,
  Phone,
  Trash2,
} from 'lucide-react';
import { useCallStore } from '../../store/useCallStore';
import { useChatStore } from '../../store/useChatStore';
import { useAuthStore } from '../../store/useAuthStore';
import { supabase } from '../../lib/supabase';
import { Avatar } from './ui';
import { cx, formatDuration, formatListTimestamp } from '../../lib/utils';
import type { CallLog, Profile } from '../../types';

/** Call History tab — driven by the `call_logs` table. */
export function CallHistoryScreen({ onCall }: { onCall: (peerId: string, type: 'audio' | 'video') => void }) {
  const logs = useCallStore((s) => s.logs);
  const profiles = useChatStore((s) => s.profiles);
  const me = useAuthStore((s) => s.session?.user.id);
  const [filter, setFilter] = useState<'all' | 'missed'>('all');

  const rows = useMemo(() => {
    return logs
      .filter((l) => (filter === 'missed' ? l.status === 'missed' : true))
      .map((l) => {
        const outgoing = l.caller_id === me;
        const peerId = outgoing ? l.callee_id : l.caller_id;
        return { log: l, outgoing, peerId };
      });
  }, [logs, filter, me]);

  const clearAll = async () => {
    if (!me) return;
    if (!confirm('Clear your entire call history?')) return;
    await supabase
      .from('call_logs')
      .delete()
      .or(`caller_id.eq.${me},callee_id.eq.${me}`)
      .then(() => undefined);
    await useCallStore.getState().loadLogs();
  };

  return (
    <div className="flex-1 overflow-y-auto bg-white">
      <div className="flex gap-2 px-4 py-2.5">
        <button
          type="button"
          onClick={() => setFilter('all')}
          className={cx(
            'rounded-full px-4 py-1.5 text-[13px]',
            filter === 'all' ? 'bg-[#e7f8f3] text-[#00695c]' : 'bg-[#f0f2f5] text-[#54656f]',
          )}
        >
          All
        </button>
        <button
          type="button"
          onClick={() => setFilter('missed')}
          className={cx(
            'rounded-full px-4 py-1.5 text-[13px]',
            filter === 'missed' ? 'bg-[#fdecea] text-[#c62828]' : 'bg-[#f0f2f5] text-[#54656f]',
          )}
        >
          Missed
        </button>
        <button
          type="button"
          onClick={() => void clearAll()}
          className="ml-auto flex items-center gap-1 rounded-full px-3 py-1.5 text-[13px] text-[#667781] active:bg-black/5"
        >
          <Trash2 size={14} /> Clear
        </button>
      </div>

      {rows.length === 0 && (
        <p className="px-4 py-10 text-center text-[14px] text-[#667781]">
          No calls yet. Open a chat to call someone.
        </p>
      )}

      {rows.map(({ log, outgoing, peerId }) => (
        <CallRow
          key={log.id}
          log={log}
          outgoing={outgoing}
          peerId={peerId}
          profile={profiles[peerId] ?? null}
          onCall={onCall}
        />
      ))}
      <div className="h-4" />
    </div>
  );
}

function CallRow({
  log,
  outgoing,
  peerId,
  profile,
  onCall,
}: {
  log: CallLog;
  outgoing: boolean;
  peerId: string;
  profile: Profile | null;
  onCall: (peerId: string, type: 'audio' | 'video') => void;
}) {
  const missed = log.status === 'missed';
  const declined = log.status === 'declined';
  const failed = log.status === 'failed';
  const statusLabel = missed
    ? 'Missed'
    : declined
      ? 'Declined'
      : failed
        ? 'Failed'
        : `${formatDuration(log.duration)}`;

  const Icon = missed ? PhoneMissed : outgoing ? ArrowUpRight : ArrowDownLeft;

  return (
    <div className="flex items-center gap-3 px-4 py-2.5">
      <Avatar profile={profile} size={46} />
      <div className="min-w-0 flex-1">
        <div className={cx('truncate text-[16px]', missed ? 'text-red-600' : 'text-[#111b21]')}>
          {profile?.display_name || profile?.username || 'Unknown'}
        </div>
        <div className="flex items-center gap-1.5 text-[13px] text-[#667781]">
          <Icon size={14} className={cx(missed ? 'text-red-500' : outgoing ? 'text-chat-accent' : 'text-[#667781]')} />
          <span>{outgoing ? 'Outgoing' : 'Incoming'}</span>
          <span>·</span>
          <span className={cx(missed && 'text-red-500')}>{statusLabel}</span>
          <span>·</span>
          <span>{formatListTimestamp(log.started_at)}</span>
        </div>
      </div>
      <button
        type="button"
        onClick={() => onCall(peerId, log.type === 'video' ? 'video' : 'audio')}
        className="grid h-10 w-10 place-items-center rounded-full text-chat-accent active:bg-black/5"
        aria-label={`Call ${profile?.username ?? ''}`}
      >
        {log.type === 'video' ? <Video size={21} /> : <Phone size={19} />}
      </button>
    </div>
  );
}
