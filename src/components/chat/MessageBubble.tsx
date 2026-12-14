import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  FileText,
  CornerUpLeft,
  Star,
  Lock,
} from 'lucide-react';
import type { Message } from '../../types';
import { cx, formatDuration, formatFileSize, formatTime } from '../../lib/utils';
import { useMediaUrl } from '../../hooks/useMediaUrl';
import { MessageTicks } from './MessageTicks';

export type TicksStatus = 'sent' | 'delivered' | 'read';

const LONG_PRESS_MS = 480;

export function MessageBubble({
  message,
  mine,
  myId,
  status,
  isReplyTarget,
  selected,
  replyTo,
  onLongPress,
  onTap,
  onJumpReply,
  hidden,
}: {
  message: Message;
  mine: boolean;
  myId?: string;
  status: TicksStatus;
  isReplyTarget?: boolean;
  selected?: boolean;
  replyTo?: Message | null;
  /** press & hold → enter selection mode */
  onLongPress: (m: Message) => void;
  /** tap → toggle selection while in selection mode (no-op otherwise) */
  onTap: (m: Message) => void;
  onJumpReply?: (m: Message) => void;
  hidden?: boolean;
}) {
  // ---- press & hold to select (scroll cancels; click after hold suppressed) ----
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pressStart = useRef<{ x: number; y: number } | null>(null);
  const suppressClickRef = useRef(false);

  const clearPress = () => {
    if (pressTimer.current) {
      clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
    pressStart.current = null;
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    clearPress();
    pressStart.current = { x: e.clientX, y: e.clientY };
    pressTimer.current = setTimeout(() => {
      pressTimer.current = null;
      suppressClickRef.current = true;
      if (navigator.vibrate) navigator.vibrate(15);
      onLongPress(message);
    }, LONG_PRESS_MS);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const s = pressStart.current;
    if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 12) clearPress();
  };

  const handleClick = () => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    onTap(message);
  };

  if (hidden) return null;
  const deleted = message.deleted_for_everyone;

  return (
    <div
      className={cx('group flex w-full px-2', mine ? 'justify-end' : 'justify-start')}
      data-message-id={message.id}
    >
      <div
        className={cx(
          'relative max-w-[82%] cursor-pointer select-none rounded-lg px-2.5 py-1.5 shadow-[0_1px_0.5px_rgba(112,104,96,0.13)]',
          mine ? 'bg-chat-out' : 'bg-chat-in',
          selected ? 'ring-2 ring-[#00a884] brightness-[0.97]' : isReplyTarget && 'ring-2 ring-chat-accent/70',
        )}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={clearPress}
        onPointerCancel={clearPress}
        onPointerLeave={clearPress}
        onClick={handleClick}
        onContextMenu={(e) => {
          e.preventDefault();
          suppressClickRef.current = true;
          onLongPress(message);
        }}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onLongPress(message);
        }}
      >
        {/* reply quote */}
        {replyTo && !deleted && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onJumpReply?.(replyTo);
            }}
            className={cx(
              'mb-1 flex w-full flex-col gap-0.5 rounded border-l-4 px-2 py-1 text-left',
              mine ? 'border-chat-accent bg-[#cdeacb]' : 'border-chat-accent bg-[#f0f2f5]',
            )}
          >
            <span className="text-[12px] font-medium text-[#00a884]">
              {replyTo.sender_id === myId ? 'You' : 'Contact'}
            </span>
            <span className="line-clamp-2 text-[12.5px] text-[#667781]">
              {previewOf(replyTo)}
            </span>
          </button>
        )}

        {message.forwarded_from && !deleted && (
          <div className="mb-0.5 flex items-center gap-1 text-[12px] italic text-[#667781]">
            <CornerUpLeft size={12} /> Forwarded
          </div>
        )}

        {deleted ? (
          <span className="flex items-center gap-1.5 py-0.5 text-[14.5px] italic text-[#667781]">
            <Lock size={13} /> This message was deleted
          </span>
        ) : (
          <MessageContent message={message} />
        )}

        {/* meta */}
        <div className="mt-0.5 flex items-center justify-end gap-1 text-[11px] text-[#667781]">
          {message.edited_at && <span>edited</span>}
          {message.starred_by.length > 0 && <Star size={11} className="fill-amber-400 text-amber-400" />}
          <span className="tabular-nums">{formatTime(message.created_at)}</span>
          {mine && !deleted && <MessageTicks status={status} />}
        </div>
      </div>
    </div>
  );
}

function previewOf(m: Message): string {
  if (m.deleted_for_everyone) return 'Deleted message';
  if (m.type === 'image') return '📷 Photo';
  if (m.type === 'video') return '🎬 Video';
  if (m.type === 'voice') return '🎤 Voice note';
  if (m.type === 'document') return `📄 ${(m.media_meta?.name as string) ?? 'Document'}`;
  return m.content;
}

function MessageContent({ message }: { message: Message }) {
  if (message.type === 'image') return <ImageBody message={message} />;
  if (message.type === 'video') return <VideoBody message={message} />;
  if (message.type === 'document') return <DocumentBody message={message} />;
  if (message.type === 'voice') return <VoiceBody message={message} />;
  return (
    <p className="whitespace-pre-wrap break-words text-[15px] leading-[1.35] text-[#111b21]">
      {linkify(message.content)}
    </p>
  );
}

function linkify(text: string) {
  const parts = text.split(/(https?:\/\/[^\s]+)/g);
  return parts.map((p, i) =>
    /^https?:\/\//.test(p) ? (
      <a key={i} href={p} target="_blank" rel="noreferrer noopener" className="text-[#027eb5] underline">
        {p}
      </a>
    ) : (
      <span key={i}>{p}</span>
    ),
  );
}

function ImageBody({ message }: { message: Message }) {
  const url = useMediaUrl(message.media_url);
  const w = (message.media_meta?.width as number) || 280;
  const h = (message.media_meta?.height as number) || 280;
  const ratio = Math.min(1.4, Math.max(0.5, h / w));
  const [viewer, setViewer] = useState(false);

  if (!url) return <div className="h-40 w-56 animate-pulse rounded bg-black/10" />;
  return (
    <>
      <img
        src={url}
        alt={(message.media_meta?.name as string) || 'Photo'}
        loading="lazy"
        onClick={(e) => {
          e.stopPropagation();
          setViewer(true);
        }}
        className="max-h-72 w-56 cursor-pointer rounded object-cover"
        style={{ aspectRatio: `${1 / ratio}` }}
      />
      {viewer && (
        <div
          className="fixed inset-0 z-[90] grid place-items-center bg-black/95 p-4"
          onClick={(e) => {
            e.stopPropagation();
            setViewer(false);
          }}
        >
          <img src={url} alt="" className="max-h-full max-w-full object-contain" />
          <button
            type="button"
            className="absolute right-4 top-4 rounded-full bg-white/15 px-3 py-1.5 text-white"
            onClick={() => setViewer(false)}
          >
            ✕
          </button>
        </div>
      )}
    </>
  );
}

function VideoBody({ message }: { message: Message }) {
  const url = useMediaUrl(message.media_url);
  if (!url) return <div className="h-40 w-56 animate-pulse rounded bg-black/10" />;
  return (
    <video
      src={url}
      controls
      playsInline
      preload="metadata"
      onClick={(e) => e.stopPropagation()}
      className="max-h-72 w-56 rounded bg-black"
    />
  );
}

function DocumentBody({ message }: { message: Message }) {
  const url = useMediaUrl(message.media_url);
  const name = (message.media_meta?.name as string) ?? 'Document';
  const size = (message.media_meta?.size as number) ?? 0;
  return (
    <a
      href={url ?? undefined}
      target="_blank"
      rel="noreferrer noopener"
      onClick={(e) => e.stopPropagation()}
      className="flex w-56 items-center gap-2 rounded bg-[#f0f2f5] p-2"
    >
      <span className="grid h-9 w-9 place-items-center rounded-full bg-[#0f6c9e] text-white">
        <FileText size={18} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] text-[#111b21]">{name}</span>
        <span className="block text-[12px] text-[#667781]">{formatFileSize(size)}</span>
      </span>
    </a>
  );
}

function VoiceBody({ message }: { message: Message }) {
  const url = useMediaUrl(message.media_url);
  const duration = (message.media_meta?.duration as number) ?? 0;
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    const onTime = () => setProgress(el.duration ? el.currentTime / el.duration : 0);
    const onEnd = () => {
      setPlaying(false);
      setProgress(0);
    };
    el.addEventListener('timeupdate', onTime);
    el.addEventListener('ended', onEnd);
    return () => {
      el.removeEventListener('timeupdate', onTime);
      el.removeEventListener('ended', onEnd);
    };
  }, []);

  return (
    <div className="flex w-52 items-center gap-2" onClick={(e) => e.stopPropagation()}>
      <audio ref={audioRef} src={url ?? undefined} preload="metadata" />
      <button
        type="button"
        onClick={() => {
          const el = audioRef.current;
          if (!el) return;
          if (playing) {
            el.pause();
            setPlaying(false);
          } else {
            void el.play().then(() => setPlaying(true)).catch(() => undefined);
          }
        }}
        className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-chat-accent text-white"
        aria-label={playing ? 'Pause' : 'Play'}
      >
        {playing ? <Pause size={17} /> : <Play size={17} className="ml-0.5" />}
      </button>
      <div className="flex-1">
        <div className="flex h-6 items-center gap-[2px]">
          {Array.from({ length: 26 }).map((_, i) => (
            <span
              key={i}
              className={cx(
                'w-[3px] rounded-full',
                i / 26 <= progress ? 'bg-chat-accent' : 'bg-[#c4c9cd]',
              )}
              style={{ height: `${25 + ((i * 37) % 60)}%` }}
            />
          ))}
        </div>
        <div className="text-[11px] text-[#667781]">{formatDuration(duration)}</div>
      </div>
      {url === null && <Star size={12} className="text-[#667781]" />}
    </div>
  );
}
