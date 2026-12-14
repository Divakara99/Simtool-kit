import { useEffect, useRef, useState } from 'react';
import {
  Smile,
  Paperclip,
  Send,
  Mic,
  X,
  Camera,
  Image as ImageIcon,
  FileText,
  Video,
  StopCircle,
} from 'lucide-react';
import { cx } from '../../lib/utils';
import { BottomSheet } from './ui';
import { useAppStore } from '../../store/useAppStore';

const EMOJIS = [
  '😀','😁','😂','🤣','😊','😍','😘','😎','🤔','😐','😴','😭','😢','😡','🥳','🤯',
  '👍','👎','👌','✌️','🤞','🙏','💪','🤝','👋','🫶','❤️','🧡','💛','💚','💙','💜','🖤','💔',
  '🔥','✨','⭐','🎉','🎁','🎂','🌹','🍀','☀️','🌙','⚡','💧','🍕','🍔','☕','🍺',
  '✅','❌','⚠️','💬','📣','🎵','🎧','📸','🎬','📱','💻','⏰','💰','🚀','🌍','🏆',
];

export interface ComposerProps {
  onSendText: (text: string) => Promise<void>;
  onSendFiles: (files: File[]) => Promise<void>;
  onSendVoice: (blob: Blob, durationSec: number) => Promise<void>;
  onTyping: () => void;
  replyTo: { content: string; sender: string } | null;
  onCancelReply: () => void;
  editing: { id: string; content: string } | null;
  onCancelEdit: () => void;
  disabledReason?: string | null;
}

export function Composer({
  onSendText,
  onSendFiles,
  onSendVoice,
  onTyping,
  replyTo,
  onCancelReply,
  editing,
  onCancelEdit,
  disabledReason,
}: ComposerProps) {
  const [text, setText] = useState('');
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const imageRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLInputElement>(null);
  const docRef = useRef<HTMLInputElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recStreamRef = useRef<MediaStream | null>(null);
  const recTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recSecondsRef = useRef(0);
  const chunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    if (editing) {
      setText(editing.content);
      inputRef.current?.focus();
    }
  }, [editing]);

  const suppressBlur = () => useAppStore.getState().suppressBlurFor(10 * 60 * 1000);

  const submit = async () => {
    const value = editing ? text : text.trim();
    if (!value) return;
    setText('');
    await onSendText(value);
    if (editing) onCancelEdit();
    inputRef.current?.focus();
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    await onSendFiles(Array.from(files));
  };

  const startRecording = async () => {
    try {
      suppressBlur();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recStreamRef.current = stream;
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (e) => e.data.size > 0 && chunksRef.current.push(e.data);
      rec.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' });
        const dur = recSecondsRef.current;
        stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
        setRecSeconds(0);
        recSecondsRef.current = 0;
        if (blob.size > 300) void onSendVoice(blob, dur);
      };
      rec.start();
      recorderRef.current = rec;
      setRecording(true);
      setRecSeconds(0);
      recSecondsRef.current = 0;
      recTimerRef.current = setInterval(() => {
        recSecondsRef.current += 1;
        setRecSeconds(recSecondsRef.current);
      }, 1000);
    } catch {
      setRecording(false);
    }
  };

  const stopRecording = (cancel = false) => {
    if (recTimerRef.current) {
      clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    const rec = recorderRef.current;
    if (rec) {
      if (cancel) {
        rec.onstop = null;
        rec.stop();
        recStreamRef.current?.getTracks().forEach((t) => t.stop());
        setRecording(false);
        setRecSeconds(0);
        recSecondsRef.current = 0;
      } else if (rec.state !== 'inactive') {
        rec.stop();
      }
    }
    recorderRef.current = null;
  };

  useEffect(
    () => () => {
      if (recTimerRef.current) clearInterval(recTimerRef.current);
      recStreamRef.current?.getTracks().forEach((t) => t.stop());
    },
    [],
  );

  if (disabledReason) {
    return (
      <div className="border-t border-[#e9edef] bg-[#f0f2f5] px-4 py-3 text-center text-[13px] text-[#667781]">
        {disabledReason}
      </div>
    );
  }

  return (
    <div className="shrink-0">
      {(replyTo || editing) && (
        <div className="flex items-center gap-2 border-t border-[#e9edef] bg-[#f0f2f5] px-3 py-2">
          <div className="min-w-0 flex-1 border-l-4 border-chat-accent pl-2">
            <div className="text-[12.5px] font-medium text-[#00a884]">
              {editing ? 'Edit message' : `Reply to ${replyTo?.sender}`}
            </div>
            <div className="truncate text-[13px] text-[#667781]">
              {editing ? editing.content : replyTo?.content}
            </div>
          </div>
          <button
            type="button"
            onClick={() => (editing ? onCancelEdit() : onCancelReply())}
            className="rounded-full p-1.5 text-[#54656f] active:bg-black/5"
            aria-label="Cancel"
          >
            <X size={18} />
          </button>
        </div>
      )}

      {recording ? (
        <div className="flex items-center gap-3 border-t border-[#e9edef] bg-[#f0f2f5] px-3 py-2.5">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-500" />
          <span className="text-[14px] tabular-nums text-[#3b4a54]">
            {Math.floor(recSeconds / 60)}:{String(recSeconds % 60).padStart(2, '0')}
          </span>
          <span className="flex-1 text-[13px] text-[#667781]">Recording voice note…</span>
          <button
            type="button"
            onClick={() => stopRecording(true)}
            className="rounded-full px-3 py-1.5 text-[13px] text-red-600 active:bg-black/5"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => stopRecording(false)}
            className="grid h-11 w-11 place-items-center rounded-full bg-chat-accent text-white"
            aria-label="Send voice note"
          >
            <Send size={19} />
          </button>
        </div>
      ) : (
        <div className="flex items-end gap-1.5 border-t border-[#e9edef] bg-[#f0f2f5] px-2 py-1.5">
          <button
            type="button"
            onClick={() => setEmojiOpen((v) => !v)}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-[#54656f] active:bg-black/5"
            aria-label="Emoji"
          >
            <Smile size={23} />
          </button>
          <button
            type="button"
            onClick={() => setAttachOpen(true)}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-[#54656f] active:bg-black/5"
            aria-label="Attach"
          >
            <Paperclip size={22} />
          </button>

          <textarea
            ref={inputRef}
            rows={1}
            value={text}
            placeholder="Message"
            onChange={(e) => {
              setText(e.target.value);
              e.target.style.height = 'auto';
              e.target.style.height = Math.min(e.target.scrollHeight, 110) + 'px';
              onTyping();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void submit();
              }
            }}
            className="max-h-[110px] min-h-[40px] flex-1 resize-none rounded-2xl border border-[#e9edef] bg-white px-3.5 py-2.5 text-[15px] leading-[1.3] outline-none focus:border-chat-accent"
          />

          <button
            type="button"
            onClick={() => (text.trim() ? void submit() : void startRecording())}
            className={cx(
              'grid h-11 w-11 shrink-0 place-items-center rounded-full text-white',
              text.trim() ? 'bg-chat-accent' : 'bg-chat-accent',
            )}
            aria-label={text.trim() ? 'Send' : 'Record voice note'}
          >
            {text.trim() ? <Send size={20} /> : <Mic size={21} />}
          </button>
        </div>
      )}

      {/* hidden file inputs */}
      <input
        ref={imageRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          void handleFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={videoRef}
        type="file"
        accept="video/*"
        hidden
        onChange={(e) => {
          void handleFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={docRef}
        type="file"
        hidden
        onChange={(e) => {
          void handleFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <BottomSheet open={attachOpen} onClose={() => setAttachOpen(false)} title="Attach">
        <button
          type="button"
          className="flex min-h-[52px] w-full items-center gap-4 px-4 text-left text-[15px] active:bg-black/5"
          onClick={() => {
            suppressBlur();
            setAttachOpen(false);
            imageRef.current?.click();
          }}
        >
          <span className="grid h-9 w-9 place-items-center rounded-full bg-[#7f66ff] text-white">
            <ImageIcon size={18} />
          </span>
          Photos &amp; videos
        </button>
        <button
          type="button"
          className="flex min-h-[52px] w-full items-center gap-4 px-4 text-left text-[15px] active:bg-black/5"
          onClick={() => {
            suppressBlur();
            setAttachOpen(false);
            videoRef.current?.click();
          }}
        >
          <span className="grid h-9 w-9 place-items-center rounded-full bg-[#ff7043] text-white">
            <Video size={18} />
          </span>
          Camera video
        </button>
        <button
          type="button"
          className="flex min-h-[52px] w-full items-center gap-4 px-4 text-left text-[15px] active:bg-black/5"
          onClick={() => {
            suppressBlur();
            setAttachOpen(false);
            docRef.current?.click();
          }}
        >
          <span className="grid h-9 w-9 place-items-center rounded-full bg-[#0f6c9e] text-white">
            <FileText size={18} />
          </span>
          Document
        </button>
        <button
          type="button"
          className="flex min-h-[52px] w-full items-center gap-4 px-4 text-left text-[15px] active:bg-black/5"
          onClick={() => {
            setAttachOpen(false);
            void startRecording();
          }}
        >
          <span className="grid h-9 w-9 place-items-center rounded-full bg-[#e53935] text-white">
            <Mic size={18} />
          </span>
          Voice note
        </button>
      </BottomSheet>

      <BottomSheet open={emojiOpen} onClose={() => setEmojiOpen(false)} title="Emoji">
        <div className="grid grid-cols-8 gap-1 px-2 pb-3 pt-1">
          {EMOJIS.map((e) => (
            <button
              key={e}
              type="button"
              className="grid h-10 place-items-center rounded-lg text-[22px] active:bg-black/10"
              onClick={() => {
                setText((t) => t + e);
                inputRef.current?.focus();
                onTyping();
              }}
            >
              {e}
            </button>
          ))}
        </div>
      </BottomSheet>
      <StopCircle className="hidden" />
    </div>
  );
}
