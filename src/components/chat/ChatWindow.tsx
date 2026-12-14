import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Phone, Video, MoreVertical } from 'lucide-react';
import { useAuthStore } from '../../store/useAuthStore';
import { useChatStore } from '../../store/useChatStore';
import { useCallStore } from '../../store/useCallStore';
import { uploadMedia } from '../../lib/storage';
import { Avatar, BottomSheet, CenterModal, SheetItem } from './ui';
import { Composer } from './Composer';
import { MessageBubble } from './MessageBubble';
import { cx, formatDayLabel, formatLastSeen, formatTime } from '../../lib/utils';
import type { Message, MessageType, Profile } from '../../types';

export function ChatWindow() {
  const chatId = useChatStore((s) => s.activeChatId)!;
  const items = useChatStore((s) => s.items);
  const profiles = useChatStore((s) => s.profiles);
  const online = useChatStore((s) => s.online);
  const typingMap = useChatStore((s) => s.typing);
  const receipts = useChatStore((s) => s.receipts);
  const blockedIds = useChatStore((s) => s.blockedIds);
  const me = useAuthStore((s) => s.session?.user.id);

  const item = items.find((i) => i.chat.id === chatId);

  const [reply, setReply] = useState<Message | null>(null);
  const [editing, setEditing] = useState<Message | null>(null);
  const [actionMsg, setActionMsg] = useState<Message | null>(null);
  const [forwardMsg, setForwardMsg] = useState<Message | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const [starredOpen, setStarredOpen] = useState(false);
  const [flashId, setFlashId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const storeMessages = useChatStore((s) => s.messages[chatId]);
  const storeHidden = useChatStore((s) => s.hidden[chatId]);

  const msgs = useMemo(() => {
    const hidden = new Set(storeHidden ?? []);
    return (storeMessages ?? []).filter((m) => !hidden.has(m.id));
  }, [storeMessages, storeHidden]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'auto' });
  }, [msgs.length, chatId]);

  const scrollTo = useCallback((id: string) => {
    setFlashId(id);
    setTimeout(() => {
      const el = document.querySelector(`[data-message-id="${id}"]`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => setFlashId(null), 1400);
    }, 40);
  }, []);

  // ---------- derived ----------
  const title =
    item?.chat.type === 'group'
      ? (item.chat.name ?? 'Group')
      : (item?.other?.display_name || item?.other?.username || 'Unknown');
  const other: Profile | null = item?.other ?? null;
  const iBlocked = other ? blockedIds.includes(other.id) : false;

  const typingIds = Object.keys(typingMap[chatId] ?? {});
  const statusLine = useMemo(() => {
    if (typingIds.length > 0) {
      if (item?.chat.type === 'group') {
        const names = typingIds.map((id) => profiles[id]?.username ?? 'someone');
        return `${names.join(', ')} ${names.length > 1 ? 'are' : 'is'} typing…`;
      }
      return 'typing…';
    }
    if (item?.chat.type === 'group') return `${(item.members?.length ?? 0) + 1} participants`;
    if (!other) return '';
    return formatLastSeen(other.last_seen, Boolean(online[other.id]));
  }, [typingIds, item, profiles, other, online]);

  const nameOf = useCallback(
    (id: string) =>
      id === me
        ? 'You'
        : profiles[id]?.display_name || profiles[id]?.username || item?.members?.find((m) => m.id === id)?.username || 'Unknown',
    [profiles, me, item],
  );

  const tickStatus = useCallback(
    (m: Message): 'sent' | 'delivered' | 'read' => {
      const r = receipts[m.id] ?? {};
      const vals = Object.values(r);
      if (vals.includes('read')) return 'read';
      if (vals.includes('delivered')) return 'delivered';
      return 'sent';
    },
    [receipts],
  );

  const replyById = useCallback(
    (id: string | null) => (id ? msgs.find((m) => m.id === id) ?? null : null),
    [msgs],
  );

  // All hooks are above this point.
  if (!item) {
    return (
      <div className="absolute inset-0 z-30 grid place-items-center bg-chat-bg">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-chat-accent border-t-transparent" />
      </div>
    );
  }

  // ---------- actions ----------
  const sendText = async (text: string) => {
    const store = useChatStore.getState();
    if (editing) {
      await store.editMessage(editing, text);
      setEditing(null);
      return;
    }
    await store.sendMessage(chatId, { content: text, type: 'text', reply_to: reply?.id ?? null });
    setReply(null);
    useChatStore.getState().sendTyping(chatId);
  };

  const sendFiles = async (files: File[]) => {
    for (const file of files) {
      let type: MessageType = 'document';
      if (file.type.startsWith('image/')) type = 'image';
      else if (file.type.startsWith('video/')) type = 'video';
      const ext = (file.name.split('.').pop() || 'bin').slice(0, 8);
      try {
        const path = await uploadMedia(chatId, file, { ext });
        const meta: Record<string, unknown> = { name: file.name, size: file.size, mime: file.type };
        if (type === 'image') {
          const dims = await imageSize(file).catch(() => null);
          if (dims) {
            meta.width = dims.w;
            meta.height = dims.h;
          }
        }
        await useChatStore.getState().sendMessage(chatId, { type, media_url: path, media_meta: meta, reply_to: reply?.id ?? null });
        setReply(null);
      } catch (e) {
        console.error('[SIM] upload failed', e);
        alert('Upload failed — check your connection.');
      }
    }
  };

  const sendVoice = async (blob: Blob, duration: number) => {
    try {
      const path = await uploadMedia(chatId, blob, { ext: 'webm' });
      await useChatStore.getState().sendMessage(chatId, {
        type: 'voice',
        media_url: path,
        media_meta: { duration, mime: blob.type, size: blob.size },
      });
    } catch (e) {
      console.error('[SIM] voice upload failed', e);
    }
  };

  const startCall = (type: 'audio' | 'video') => {
    if (!other) return;
    void useCallStore.getState().startCall(other.id, type, other);
  };

  const exportChat = () => {
    const header = `Chat export — ${title}\nExported ${new Date().toLocaleString()}\n${'='.repeat(40)}\n`;
    const body = msgs
      .map((m) => {
        const when = new Date(m.created_at).toLocaleString();
        const content = m.deleted_for_everyone ? '[deleted]' : m.type === 'text' ? m.content : `[${m.type}] ${m.content || m.media_url || ''}`;
        return `[${when}] ${nameOf(m.sender_id)}: ${content}`;
      })
      .join('\n');
    const blob = new Blob([header + body], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${title.replace(/[^\w\- ]+/g, '')}-export.txt`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const starred = msgs.filter((m) => m.starred_by.includes(me ?? ''));
  const replyPreview = reply
    ? { content: reply.type === 'text' ? reply.content : `[${reply.type}]`, sender: nameOf(reply.sender_id) }
    : null;

  return (
    <div className="absolute inset-0 z-30 flex flex-col bg-chat-bg">
      {/* ---- header ---- */}
      <div className="flex h-14 shrink-0 items-center gap-2 bg-chat-panel px-1.5 text-white shadow">
        <button
          type="button"
          onClick={() => useChatStore.getState().closeChat()}
          className="grid h-10 w-10 place-items-center rounded-full active:bg-white/10"
          aria-label="Back"
        >
          <ArrowLeft size={22} />
        </button>
        <button type="button" className="flex min-w-0 flex-1 items-center gap-2.5 text-left" onClick={() => setContactOpen(true)}>
          <Avatar profile={other} chat={item?.chat ?? null} size={38} showOnline={item?.chat.type === 'direct'} online={!!(other && online[other.id])} />
          <span className="min-w-0">
            <span className="block truncate text-[16px] leading-tight">{title}</span>
            <span className={cx('block truncate text-[12.5px]', typingIds.length ? 'text-[#8ee6c5]' : 'text-white/75')}>
              {statusLine}
            </span>
          </span>
        </button>
        {item?.chat.type === 'direct' && other && (
          <>
            <button
              type="button"
              onClick={() => startCall('video')}
              className="grid h-10 w-10 place-items-center rounded-full active:bg-white/10"
              aria-label="Video call"
            >
              <Video size={21} />
            </button>
            <button
              type="button"
              onClick={() => startCall('audio')}
              className="grid h-10 w-10 place-items-center rounded-full active:bg-white/10"
              aria-label="Voice call"
            >
              <Phone size={19} />
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          className="grid h-10 w-10 place-items-center rounded-full active:bg-white/10"
          aria-label="Menu"
        >
          <MoreVertical size={21} />
        </button>
      </div>

      {/* ---- messages ---- */}
      <div ref={scrollRef} className="relative flex-1 overflow-y-auto py-2" style={{ background: '#efeae2' }}>
        <div className="mx-auto mb-2 max-w-md rounded bg-[#ffeecd] px-3 py-1 text-center text-[12px] text-[#54656f]">
          🔒 Messages are end-of-session private — stored with strict row-level security.
        </div>
        {msgs.map((m, i) => {
          const prev = msgs[i - 1];
          const showDate = !prev || formatDayLabel(prev.created_at) !== formatDayLabel(m.created_at);
          const mine = m.sender_id === me;
          const senderName =
            !mine && item?.chat.type === 'group' ? nameOf(m.sender_id) : '';
          return (
            <div key={m.id}>
              {showDate && (
                <div className="my-2 flex justify-center">
                  <span className="rounded bg-white px-3 py-1 text-[11.5px] uppercase text-[#54656f] shadow-sm">
                    {formatDayLabel(m.created_at)}
                  </span>
                </div>
              )}
              <div className={cx('mb-1', flashId === m.id && 'rounded-lg bg-[#fff3c4] ring-2 ring-amber-300')}>
                <MessageBubble
                  message={m}
                  mine={mine}
                  senderName={senderName}
                  senderProfile={profiles[m.sender_id]}
                  status={tickStatus(m)}
                  replyTo={replyById(m.reply_to)}
                  onOpenActions={setActionMsg}
                  onJumpReply={(target) => scrollTo(target.id)}
                  nameFor={nameOf}
                />
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} className="h-2" />
      </div>

      {/* ---- composer ---- */}
      <Composer
        onSendText={sendText}
        onSendFiles={sendFiles}
        onSendVoice={sendVoice}
        onTyping={() => useChatStore.getState().sendTyping(chatId)}
        replyTo={replyPreview}
        onCancelReply={() => setReply(null)}
        editing={editing ? { id: editing.id, content: editing.content } : null}
        onCancelEdit={() => setEditing(null)}
        disabledReason={iBlocked ? 'You blocked this contact. Unblock to send messages.' : null}
      />

      {/* ---- chat menu ---- */}
      <BottomSheet open={menuOpen} onClose={() => setMenuOpen(false)} title={title}>
        <SheetItem
          label="Contact info"
          onClick={() => {
            setMenuOpen(false);
            setContactOpen(true);
          }}
        />
        <SheetItem
          label={item?.member.muted ? 'Unmute notifications' : 'Mute notifications'}
          onClick={() => {
            void useChatStore.getState().updateMemberControls(chatId, { muted: !item?.member.muted });
            setMenuOpen(false);
          }}
        />
        <SheetItem
          label={item?.member.pinned ? 'Unpin chat' : 'Pin chat'}
          onClick={() => {
            void useChatStore.getState().updateMemberControls(chatId, { pinned: !item?.member.pinned });
            setMenuOpen(false);
          }}
        />
        <SheetItem
          label={item?.member.archived ? 'Unarchive chat' : 'Archive chat'}
          onClick={() => {
            void useChatStore.getState().updateMemberControls(chatId, { archived: !item?.member.archived });
            setMenuOpen(false);
            useChatStore.getState().closeChat();
          }}
        />
        <SheetItem
          label={`Starred messages (${starred.length})`}
          onClick={() => {
            setMenuOpen(false);
            setStarredOpen(true);
          }}
        />
        <SheetItem
          label="Export chat"
          onClick={() => {
            setMenuOpen(false);
            exportChat();
          }}
        />
        <SheetItem
          label="Clear chat"
          danger
          onClick={() => {
            setMenuOpen(false);
            if (confirm('Clear this chat for you? This cannot be undone.')) {
              void useChatStore.getState().clearChat(chatId);
            }
          }}
        />
        {other && (
          <SheetItem
            label={iBlocked ? 'Unblock contact' : 'Block contact'}
            danger={!iBlocked}
            onClick={() => {
              setMenuOpen(false);
              if (iBlocked) void useChatStore.getState().unblockUser(other.id);
              else if (confirm(`Block ${other.username}? They won't be able to message you.`)) {
                void useChatStore.getState().blockUser(other.id);
              }
            }}
          />
        )}
      </BottomSheet>

      {/* ---- message actions ---- */}
      <BottomSheet open={!!actionMsg} onClose={() => setActionMsg(null)} title="Message">
        <SheetItem
          label="Reply"
          onClick={() => {
            setReply(actionMsg!);
            setActionMsg(null);
          }}
        />
        <SheetItem
          label="Copy"
          onClick={() => {
            if (actionMsg) void navigator.clipboard?.writeText(actionMsg.content);
            setActionMsg(null);
          }}
        />
        <SheetItem
          label="Forward"
          onClick={() => {
            setForwardMsg(actionMsg);
            setActionMsg(null);
          }}
        />
        <SheetItem
          label={actionMsg?.starred_by.includes(me ?? '') ? 'Remove star' : 'Star message'}
          onClick={() => {
            if (actionMsg) void useChatStore.getState().toggleStar(actionMsg);
            setActionMsg(null);
          }}
        />
        {actionMsg && actionMsg.sender_id === me && actionMsg.type === 'text' && !actionMsg.deleted_for_everyone && (
          <SheetItem
            label="Edit"
            onClick={() => {
              setEditing(actionMsg);
              setActionMsg(null);
            }}
          />
        )}
        <SheetItem
          label="Delete for me"
          danger
          onClick={() => {
            if (actionMsg) void useChatStore.getState().deleteMessage(actionMsg, 'me');
            setActionMsg(null);
          }}
        />
        {actionMsg && actionMsg.sender_id === me && !actionMsg.deleted_for_everyone && (
          <SheetItem
            label="Delete for everyone"
            danger
            onClick={() => {
              if (actionMsg && confirm('Delete this message for everyone?')) {
                void useChatStore.getState().deleteMessage(actionMsg, 'everyone');
              }
              setActionMsg(null);
            }}
          />
        )}
      </BottomSheet>

      {/* ---- forward picker ---- */}
      <BottomSheet open={!!forwardMsg} onClose={() => setForwardMsg(null)} title="Forward to">
        {items.map((it) => {
          const name =
            it.chat.type === 'group'
              ? (it.chat.name ?? 'Group')
              : (it.other?.display_name || it.other?.username || 'Unknown');
          return (
            <SheetItem
              key={it.chat.id}
              label={name}
              onClick={() => {
                if (forwardMsg) void useChatStore.getState().forwardMessage(forwardMsg, it.chat.id);
                setForwardMsg(null);
              }}
            />
          );
        })}
      </BottomSheet>

      {/* ---- contact info ---- */}
      <ContactSheet
        open={contactOpen}
        onClose={() => setContactOpen(false)}
        profile={other}
        chatTitle={title}
        isGroup={item?.chat.type === 'group'}
        members={item?.members ?? []}
        online={!!(other && online[other.id])}
        blocked={iBlocked}
        onToggleBlock={() => {
          if (!other) return;
          if (iBlocked) void useChatStore.getState().unblockUser(other.id);
          else void useChatStore.getState().blockUser(other.id);
        }}
      />

      {/* ---- starred ---- */}
      <BottomSheet open={starredOpen} onClose={() => setStarredOpen(false)} title="Starred messages">
        {starred.length === 0 && <p className="px-4 py-6 text-center text-[14px] text-[#667781]">No starred messages.</p>}
        {starred.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => {
              setStarredOpen(false);
              scrollTo(m.id);
            }}
            className="flex w-full flex-col gap-0.5 border-b border-[#f0f2f5] px-4 py-3 text-left active:bg-black/5"
          >
            <span className="text-[12px] text-[#00a884]">{nameOf(m.sender_id)} · {formatTime(m.created_at)}</span>
            <span className="truncate text-[14px] text-[#111b21]">
              {m.deleted_for_everyone ? 'Deleted message' : m.type === 'text' ? m.content : `[${m.type}]`}
            </span>
          </button>
        ))}
      </BottomSheet>

    </div>
  );
}

function ContactSheet({
  open,
  onClose,
  profile,
  chatTitle,
  isGroup,
  members,
  online,
  blocked,
  onToggleBlock,
}: {
  open: boolean;
  onClose: () => void;
  profile: Profile | null;
  chatTitle: string;
  isGroup: boolean;
  members: Profile[];
  online: boolean;
  blocked: boolean;
  onToggleBlock: () => void;
}) {
  return (
    <CenterModal open={open} onClose={onClose}>
      <div className="flex flex-col items-center gap-1 pb-3">
        <Avatar profile={profile} size={96} />
        <div className="mt-2 text-[19px] font-medium text-[#111b21]">
          {isGroup ? chatTitle : profile?.display_name || profile?.username}
        </div>
        <div className="text-[14px] text-[#667781]">
          {isGroup ? `${members.length + 1} participants` : `@${profile?.username ?? ''}`}
        </div>
        {!isGroup && profile && (
          <div className="text-[13px] text-[#667781]">{formatLastSeen(profile.last_seen, online)}</div>
        )}
      </div>
      {profile && (
        <div className="rounded-lg bg-[#f0f2f5] px-3 py-2">
          <div className="text-[12px] text-[#00a884]">About</div>
          <div className="text-[14px] text-[#111b21]">{profile.about || 'Hey there! I am using SIM Toolkit.'}</div>
        </div>
      )}
      {isGroup && (
        <div className="mt-2 max-h-40 overflow-y-auto rounded-lg bg-[#f0f2f5] px-3 py-2">
          {members.map((m) => (
            <div key={m.id} className="flex items-center gap-2 py-1.5 text-[14px] text-[#111b21]">
              <Avatar profile={m} size={28} />
              <span className="truncate">{m.display_name || m.username}</span>
            </div>
          ))}
        </div>
      )}
      {profile && (
        <button
          type="button"
          onClick={onToggleBlock}
          className="mt-3 w-full rounded-lg border border-red-200 py-2.5 text-[15px] text-red-600 active:bg-red-50"
        >
          {blocked ? 'Unblock contact' : 'Block contact'}
        </button>
      )}
      <button type="button" onClick={onClose} className="mt-2 w-full py-2 text-[15px] text-chat-panel">
        Close
      </button>
    </CenterModal>
  );
}

function imageSize(file: File): Promise<{ w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({ w: img.naturalWidth, h: img.naturalHeight });
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('bad image'));
    };
    img.src = url;
  });
}
