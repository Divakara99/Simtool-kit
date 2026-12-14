import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, X, Image as ImageIcon, Send } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { uploadMedia, signUrlAsync } from '../../lib/storage';
import { useAuthStore } from '../../store/useAuthStore';
import { useChatStore } from '../../store/useChatStore';
import { Avatar } from './ui';
import { cx, formatListTimestamp } from '../../lib/utils';
import { useAppStore } from '../../store/useAppStore';
import type { Profile, StatusRow } from '../../types';

/** Status / Updates tab — 24h stories (text + photo). */
export function StatusScreen() {
  const me = useAuthStore((s) => s.session?.user.id);
  const myProfile = useAuthStore((s) => s.profile);
  const profiles = useChatStore((s) => s.profiles);
  const [statuses, setstatuses] = useState<StatusRow[]>([]);
  const [viewerIdx, setViewerIdx] = useState<number | null>(null);
  const [adding, setAdding] = useState<'text' | 'image'>('text');
  const [composerOpen, setComposerOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = async () => {
    const { data } = await supabase
      .from('statuses')
      .select('*')
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false })
      .limit(200);
    setstatuses((data ?? []) as StatusRow[]);
  };

  useEffect(() => {
    void load();
    const ch = supabase.channel('statuses-live');
    ch.on('postgres_changes', { event: '*', schema: 'public', table: 'statuses' }, () => void load());
    ch.subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, []);

  const mine = useMemo(() => statuses.filter((s) => s.user_id === me), [statuses, me]);
  const others = useMemo(() => statuses.filter((s) => s.user_id !== me), [statuses, me]);

  const grouped = useMemo(() => {
    const map = new Map<string, StatusRow[]>();
    others.forEach((s) => {
      const arr = map.get(s.user_id) ?? [];
      arr.push(s);
      map.set(s.user_id, arr);
    });
    // newest first per user, order users by newest status
    return Array.from(map.entries())
      .map(([uid, arr]) => ({
        uid,
        items: arr.sort((a, b) => a.created_at.localeCompare(b.created_at)),
      }))
      .sort(
        (a, b) =>
          (b.items[b.items.length - 1]?.created_at ?? '').localeCompare(
            a.items[a.items.length - 1]?.created_at ?? '',
          ),
      );
  }, [others]);

  const postStatus = async () => {
    if (!me) return;
    setBusy(true);
    try {
      if (adding === 'text') {
        if (!text.trim()) return;
        await supabase.from('statuses').insert({ user_id: me, type: 'text', content: text.trim() });
        setText('');
      } else {
        const file = fileRef.current?.files?.[0];
        if (!file) return;
        const path = await uploadMedia(`status/${me}`, file, { ext: (file.name.split('.').pop() || 'jpg').slice(0, 8) });
        await supabase.from('statuses').insert({ user_id: me, type: 'image', content: '', media_url: path });
      }
      setComposerOpen(false);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const deleteMine = async (id: string) => {
    await supabase.from('statuses').delete().eq('id', id);
    await load();
  };

  return (
    <div className="flex-1 overflow-y-auto bg-white">
      {/* my status */}
      <div className="flex items-center gap-3 px-4 py-3">
        <button type="button" className="relative" onClick={() => setComposerOpen(true)}>
          <Avatar profile={myProfile} size={52} />
          <span className="absolute -bottom-0.5 -right-0.5 grid h-5 w-5 place-items-center rounded-full border-2 border-white bg-chat-accent text-white">
            <Plus size={12} />
          </span>
        </button>
        <div className="flex-1">
          <div className="text-[16px] text-[#111b21]">My status</div>
          <div className="text-[13px] text-[#667781]">
            {mine.length > 0 ? `${mine.length} update${mine.length > 1 ? 's' : ''}` : 'Tap to add status'}
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setAdding('image');
            setComposerOpen(true);
            useAppStore.getState().suppressBlurFor(10 * 60 * 1000);
            setTimeout(() => fileRef.current?.click(), 50);
          }}
          className="grid h-10 w-10 place-items-center rounded-full border border-[#e9edef] text-chat-accent active:bg-black/5"
          aria-label="Add photo status"
        >
          <ImageIcon size={18} />
        </button>
      </div>

      {mine.length > 0 && (
        <div className="border-t border-[#f0f2f5] pt-2">
          <div className="px-4 pb-1 text-[13px] font-medium text-[#00a884]">My recent</div>
          {mine.map((s) => (
            <div key={s.id} className="flex items-center gap-3 px-4 py-2">
              <span
                className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-[13px] font-medium text-white"
                style={{ background: '#00a884' }}
              >
                {s.type === 'text' ? (s.content.slice(0, 2).toUpperCase() || 'S') : '📷'}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] text-[#111b21]">
                  {s.type === 'text' ? s.content : 'Photo status'}
                </div>
                <div className="text-[12.5px] text-[#667781]">{formatListTimestamp(s.created_at)}</div>
              </div>
              <button
                type="button"
                onClick={() => void deleteMine(s.id)}
                className="grid h-8 w-8 place-items-center rounded-full text-[#667781] active:bg-black/5"
                aria-label="Delete status"
              >
                <X size={16} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* recent updates */}
      <div className="mt-2 border-t border-[#f0f2f5] pt-3">
        <div className="px-4 pb-1 text-[13px] font-medium text-[#00a884]">Recent updates</div>
        {grouped.length === 0 && (
          <p className="px-4 py-6 text-center text-[13.5px] text-[#667781]">
            No recent updates from your contacts.
          </p>
        )}
        {grouped.map((g, idx) => {
          const p = profiles[g.uid];
          const viewed = g.items.every((s) => false);
          return (
            <button
              key={g.uid}
              type="button"
              onClick={() => setViewerIdx(idx)}
              className="flex w-full items-center gap-3 px-4 py-2.5 text-left active:bg-black/5"
            >
              <span
                className={cx(
                  'rounded-full p-[2.5px]',
                  viewed ? 'bg-[#dfe5e7]' : 'bg-[#00a884]',
                )}
              >
                <span className="block rounded-full bg-white p-[2px]">
                  <Avatar profile={p ?? null} size={46} />
                </span>
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[16px] text-[#111b21]">
                  {p?.display_name || p?.username || 'Contact'}
                </div>
                <div className="text-[13px] text-[#667781]">
                  {formatListTimestamp(g.items[g.items.length - 1].created_at)}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* composer */}
      {composerOpen && (
        <div className="fixed inset-0 z-[85] flex flex-col bg-black/95 p-4">
          <button
            type="button"
            onClick={() => setComposerOpen(false)}
            className="absolute right-3 top-3 z-10 grid h-10 w-10 place-items-center rounded-full bg-white/15 text-white"
            aria-label="Close"
          >
            <X size={20} />
          </button>
          <div className="flex flex-1 flex-col items-center justify-center gap-4">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setAdding('text')}
                className={cx(
                  'rounded-full px-4 py-1.5 text-[13px]',
                  adding === 'text' ? 'bg-white text-black' : 'bg-white/15 text-white',
                )}
              >
                Text
              </button>
              <button
                type="button"
                onClick={() => {
                  setAdding('image');
                  useAppStore.getState().suppressBlurFor(10 * 60 * 1000);
                  fileRef.current?.click();
                }}
                className={cx(
                  'rounded-full px-4 py-1.5 text-[13px]',
                  adding === 'image' ? 'bg-white text-black' : 'bg-white/15 text-white',
                )}
              >
                Photo
              </button>
            </div>
            {adding === 'text' ? (
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Type a status…"
                className="h-40 w-full max-w-md resize-none rounded-xl bg-white/10 p-4 text-center text-[19px] text-white outline-none placeholder:text-white/40"
              />
            ) : (
              <div className="text-[14px] text-white/70">
                {fileRef.current?.files?.[0]?.name ?? 'Photo will be picked from your device'}
              </div>
            )}
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void postStatus()}
            className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-chat-accent text-white disabled:opacity-60"
            aria-label="Post status"
          >
            <Send size={22} />
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={() => {
              useAppStore.getState().clearBlurSuppression();
              setAdding('image');
            }}
          />
        </div>
      )}

      {/* viewer */}
      {viewerIdx !== null && grouped[viewerIdx] && (
        <StatusViewer
          items={grouped[viewerIdx].items}
          profile={profiles[grouped[viewerIdx].uid] ?? null}
          onDone={() => setViewerIdx(null)}
        />
      )}
    </div>
  );
}

function StatusViewer({
  items,
  profile,
  onDone,
}: {
  items: StatusRow[];
  profile: Profile | null;
  onDone: () => void;
}) {
  const [idx, setIdx] = useState(0);
  const [url, setUrl] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const me = useAuthStore((s) => s.session?.user.id);
  const item = items[idx];

  useEffect(() => {
    let alive = true;
    if (!item) return;
    setUrl(null);
    setProgress(0);
    if (item.type === 'image' && item.media_url) {
      void signUrlAsync(item.media_url).then((u) => alive && setUrl(u));
    }
    // mark viewed
    if (me) {
      void supabase
        .from('status_views')
        .upsert({ status_id: item.id, viewer_id: me }, { onConflict: 'status_id,viewer_id' })
        .then(() => undefined);
    }
    const started = Date.now();
    const t = setInterval(() => {
      const pct = (Date.now() - started) / 5000;
      setProgress(pct);
      if (pct >= 1) {
        clearInterval(t);
        if (idx + 1 < items.length) setIdx(idx + 1);
        else onDone();
      }
    }, 100);
    return () => {
      alive = false;
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, item]);

  if (!item) return null;

  return (
    <div className="fixed inset-0 z-[90] flex flex-col bg-black">
      <div className="flex gap-1 px-2 pt-2">
        {items.map((_, i) => (
          <span key={i} className="h-0.5 flex-1 overflow-hidden rounded bg-white/30">
            <span
              className="block h-full bg-white"
              style={{ width: i < idx ? '100%' : i === idx ? `${Math.min(100, progress * 100)}%` : '0%' }}
            />
          </span>
        ))}
      </div>
      <div className="flex items-center gap-2.5 px-3 py-2 text-white">
        <Avatar profile={profile} size={36} />
        <div className="flex-1">
          <div className="text-[15px] font-medium">{profile?.display_name || profile?.username}</div>
          <div className="text-[12px] text-white/70">{formatListTimestamp(item.created_at)}</div>
        </div>
        <button type="button" onClick={onDone} className="grid h-9 w-9 place-items-center rounded-full bg-white/15" aria-label="Close">
          <X size={18} />
        </button>
      </div>
      <div className="flex flex-1 items-center justify-center px-4">
        {item.type === 'image' && url ? (
          <img src={url} alt="" className="max-h-full max-w-full object-contain" />
        ) : (
          <p className="max-w-lg whitespace-pre-wrap text-center text-[24px] font-medium text-white">
            {item.content}
          </p>
        )}
      </div>
    </div>
  );
}
