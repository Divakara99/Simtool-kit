import { useMemo, useState } from 'react';
import { Pin, VolumeX, Archive, Users } from 'lucide-react';
import { useChatStore, visibleMessages } from '../../store/useChatStore';
import { useAuthStore } from '../../store/useAuthStore';
import { Avatar } from './ui';
import { cx, formatListTimestamp } from '../../lib/utils';
import { MessageTicks } from './MessageTicks';
import type { ChatListItem, Message } from '../../types';

export function ChatList({ query, onOpen }: { query: string; onOpen: (chatId: string) => void }) {
  const items = useChatStore((s) => s.items);
  const receipts = useChatStore((s) => s.receipts);
  const unread = useChatStore((s) => s.unread);
  const typing = useChatStore((s) => s.typing);
  const online = useChatStore((s) => s.online);
  const hidden = useChatStore((s) => s.hidden);
  const [showArchived, setShowArchived] = useState(false);
  const me = useAuthStore((s) => s.session?.user.id);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((it) => {
      if (showArchived ? !it.member.archived : it.member.archived) return false;
      if (!q) return true;
      const name =
        it.chat.type === 'group'
          ? it.chat.name ?? ''
          : `${it.other?.display_name ?? ''} ${it.other?.username ?? ''}`;
      const last = it.lastMessage?.content ?? '';
      return name.toLowerCase().includes(q) || last.toLowerCase().includes(q);
    });
  }, [items, query, showArchived]);

  const archivedCount = items.filter((i) => i.member.archived).length;
  const activeTyping = (chatId: string) => Object.keys(typing[chatId] ?? {}).length > 0;

  if (items.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 px-8 text-center">
        <Users size={44} className="text-[#8696a0]" />
        <p className="text-[15px] font-medium text-[#3b4a54]">No chats yet</p>
        <p className="text-[13px] text-[#667781]">
          Tap the <strong>New chat</strong> button and search someone by their username to start
          messaging.
        </p>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto bg-white">
      {archivedCount > 0 && !showArchived && (
        <button
          type="button"
          onClick={() => setShowArchived(true)}
          className="flex min-h-[48px] w-full items-center gap-3 px-4 text-[15px] text-[#111b21] active:bg-black/5"
        >
          <Archive size={18} className="text-chat-accent" />
          Archived
          <span className="ml-auto text-[13px] text-chat-accent">{archivedCount}</span>
        </button>
      )}
      {showArchived && (
        <button
          type="button"
          onClick={() => setShowArchived(false)}
          className="flex min-h-[44px] w-full items-center gap-2 px-4 text-[14px] text-chat-accent active:bg-black/5"
        >
          ← Back to chats
        </button>
      )}

      {filtered.length === 0 && (
        <p className="px-4 py-8 text-center text-[14px] text-[#667781]">No chats found.</p>
      )}

      {filtered.map((it) => (
        <ChatRow
          key={it.chat.id}
          it={it}
          unread={unread[it.chat.id] ?? 0}
          typingNow={activeTyping(it.chat.id)}
          online={Boolean(it.other && online[it.other.id])}
          mine={me}
          hiddenIds={new Set(hidden[it.chat.id] ?? [])}
          receipts={receipts}
          onClick={() => onOpen(it.chat.id)}
        />
      ))}
      <div className="h-4" />
    </div>
  );
}

function ChatRow({
  it,
  unread,
  typingNow,
  online,
  mine,
  hiddenIds,
  receipts,
  onClick,
}: {
  it: ChatListItem;
  unread: number;
  typingNow: boolean;
  online: boolean;
  mine?: string;
  hiddenIds: Set<string>;
  receipts: Record<string, Record<string, 'delivered' | 'read'>>;
  onClick: () => void;
}) {
  const last = it.lastMessage && !hiddenIds.has(it.lastMessage.id) ? it.lastMessage : null;
  const preview = buildPreview(last, mine, receipts);
  const time = it.chat.last_message_at ?? it.chat.created_at;
  const name =
    it.chat.type === 'group'
      ? it.chat.name ?? 'Group'
      : it.other?.display_name || it.other?.username || 'Unknown';

  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 px-3 py-2.5 text-left active:bg-black/5"
    >
      <Avatar
        profile={it.chat.type === 'direct' ? it.other : null}
        chat={it.chat.type === 'group' ? it.chat : null}
        size={48}
        showOnline={it.chat.type === 'direct'}
        online={online}
      />
      <div className="min-w-0 flex-1 border-b border-[#f0f2f5] pb-2.5">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-[16px] text-[#111b21]">{name}</span>
          {it.member.pinned && <Pin size={13} className="shrink-0 text-[#8696a0]" />}
          {it.member.muted && <VolumeX size={13} className="shrink-0 text-[#8696a0]" />}
          <span className="ml-auto shrink-0 text-[12px] text-[#667781]">
            {formatListTimestamp(time)}
          </span>
        </div>
        <div className="mt-0.5 flex items-center gap-1.5">
          <span className="flex min-w-0 flex-1 items-center gap-1 truncate text-[13.5px] text-[#667781]">
            {typingNow ? (
              <span className="text-chat-accent">typing…</span>
            ) : preview.mine && last ? (
              <MessageTicks status={preview.status} className="shrink-0" />
            ) : null}
            <span className="truncate">{preview.text}</span>
          </span>
          {unread > 0 && (
            <span
              className={cx(
                'grid h-[19px] min-w-[19px] place-items-center rounded-full px-1.5 text-[11px] font-medium text-white',
                it.member.muted ? 'bg-[#8696a0]' : 'bg-[#25d366]',
              )}
            >
              {unread > 99 ? '99+' : unread}
            </span>
          )}
        </div>
      </div>
    </button>
  );
}

function buildPreview(
  m: Message | null,
  mine: string | undefined,
  receipts: Record<string, Record<string, 'delivered' | 'read'>>,
): { text: string; mine: boolean; status: 'sent' | 'delivered' | 'read' } {
  if (!m) return { text: 'Tap to start messaging', mine: false, status: 'sent' };
  if (m.deleted_for_everyone) return { text: 'This message was deleted', mine: m.sender_id === mine, status: 'sent' };
  let body = m.content;
  if (m.type === 'image') body = '📷 Photo';
  else if (m.type === 'video') body = '🎬 Video';
  else if (m.type === 'document') body = `📄 ${(m.media_meta?.name as string) ?? 'Document'}`;
  else if (m.type === 'voice') body = '🎤 Voice note';
  const isMine = m.sender_id === mine;
  let status: 'sent' | 'delivered' | 'read' = 'sent';
  if (isMine) {
    const r = receipts[m.id] ?? {};
    const vals = Object.values(r);
    if (vals.includes('read')) status = 'read';
    else if (vals.includes('delivered')) status = 'delivered';
  }
  return { text: body, mine: isMine, status };
}
