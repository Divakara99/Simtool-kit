import { create } from 'zustand';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { CallLog, Chat, ChatListItem, ChatMember, Message, MessageReceipt, Profile } from '../types';
import { useCallStore } from './useCallStore';

const HIDDEN_KEY = 'stk_hidden_msgs';

function loadHidden(): Record<string, string[]> {
  try {
    return JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? '{}');
  } catch {
    return {};
  }
}
function saveHidden(h: Record<string, string[]>) {
  try {
    localStorage.setItem(HIDDEN_KEY, JSON.stringify(h));
  } catch {
    /* quota */
  }
}

interface ChatState {
  items: ChatListItem[];
  listLoaded: boolean;
  loading: boolean;
  messages: Record<string, Message[]>;
  loadedChats: Record<string, boolean>;
  receipts: Record<string, Record<string, 'delivered' | 'read'>>;
  typing: Record<string, Record<string, number>>;
  profiles: Record<string, Profile>;
  online: Record<string, boolean>;
  blockedIds: string[];
  hidden: Record<string, string[]>;
  unread: Record<string, number>;
  activeChatId: string | null;

  bootstrap: (uid: string) => Promise<void>;
  wipeForLock: () => void;
  loadChatList: () => Promise<void>;
  openChat: (chatId: string) => Promise<void>;
  closeChat: () => void;
  sendMessage: (
    chatId: string,
    input: { type?: Message['type']; content?: string; media_url?: string | null; media_meta?: Record<string, unknown>; reply_to?: string | null },
  ) => Promise<Message | null>;
  sendTyping: (chatId: string) => void;
  pruneTyping: () => void;
  markRead: (chatId: string) => Promise<void>;
  editMessage: (msg: Message, content: string) => Promise<void>;
  deleteMessage: (msg: Message, mode: 'me' | 'everyone') => Promise<void>;
  toggleStar: (msg: Message) => Promise<void>;
  forwardMessage: (msg: Message, targetChatId: string) => Promise<void>;
  updateMemberControls: (chatId: string, patch: Partial<Pick<ChatMember, 'muted' | 'pinned' | 'archived'>>) => Promise<void>;
  clearChat: (chatId: string) => Promise<void>;
  createDirectChat: (userId: string) => Promise<string | null>;
  createGroupChat: (name: string, members: string[]) => Promise<string | null>;
  refreshBlocks: () => Promise<void>;
  blockUser: (userId: string) => Promise<void>;
  unblockUser: (userId: string) => Promise<void>;
  upsertProfile: (p: Profile) => void;
}

// ---------------------------------------------------------------------------
// Module-level realtime plumbing
// ---------------------------------------------------------------------------
let myId: string | null = null;
let dbChannel: RealtimeChannel | null = null;
let presenceChannel: RealtimeChannel | null = null;
let typingChannel: RealtimeChannel | null = null;
let typingChannelId: string | null = null;
let typingInterval: ReturnType<typeof setInterval> | null = null;
let lastTypingSentAt = 0;
let reloadTimer: ReturnType<typeof setTimeout> | null = null;

export const useChatStore = create<ChatState>((set, get) => {
  const scheduleReload = () => {
    if (reloadTimer) clearTimeout(reloadTimer);
    reloadTimer = setTimeout(() => void get().loadChatList(), 400);
  };

  const upsertReceipt = (messageId: string, userId: string, status: 'delivered' | 'read') => {
    set((s) => ({
      receipts: {
        ...s.receipts,
        [messageId]: { ...(s.receipts[messageId] ?? {}), [userId]: status },
      },
    }));
  };

  const insertMessageLocal = (m: Message) => {
    set((s) => {
      let messages = s.messages;
      const list = s.messages[m.chat_id];
      if (list && !list.some((x) => x.id === m.id)) {
        const next = [...list, m];
        next.sort((a, b) => a.created_at.localeCompare(b.created_at));
        messages = { ...s.messages, [m.chat_id]: next };
      }
      const items = s.items.map((it) => {
        if (it.chat.id !== m.chat_id) return it;
        if (!it.lastMessage || it.lastMessage.created_at <= m.created_at) return { ...it, lastMessage: m };
        return it;
      });
      return { messages, items: sortItems(items) };
    });
  };

  const updateMessageLocal = (m: Message) => {
    set((s) => {
      const list = s.messages[m.chat_id];
      const messages = list
        ? { ...s.messages, [m.chat_id]: list.map((x) => (x.id === m.id ? m : x)) }
        : s.messages;
      const items = s.items.map((it) =>
        it.chat.id === m.chat_id && it.lastMessage?.id === m.id ? { ...it, lastMessage: m } : it,
      );
      return { messages, items };
    });
  };

  const removeMessageLocal = (m: Pick<Message, 'id' | 'chat_id'>) => {
    set((s) => {
      const list = s.messages[m.chat_id];
      const messages = list
        ? { ...s.messages, [m.chat_id]: list.filter((x) => x.id !== m.id) }
        : s.messages;
      const items = s.items.map((it) =>
        it.chat.id === m.chat_id && it.lastMessage?.id === m.id ? { ...it, lastMessage: null } : it,
      );
      return { messages, items };
    });
  };

  const handleCallLog = (row: CallLog) => useCallStore.getState().applyLog(row);

  return {
    items: [],
    listLoaded: false,
    loading: false,
    messages: {},
    loadedChats: {},
    receipts: {},
    typing: {},
    profiles: {},
    online: {},
    blockedIds: [],
    hidden: loadHidden(),
    unread: {},
    activeChatId: null,

    // -------------------------------------------------------------------------
    bootstrap: async (uid) => {
      myId = uid;
      if (dbChannel) return; // already live

      // Presence: online/last-seen via Supabase Presence
      presenceChannel = supabase.channel('online-presence', {
        config: { presence: { key: uid } },
      });
      presenceChannel
        .on('presence', { event: 'sync' }, () => {
          const state = presenceChannel?.presenceState<{ online_at: number }>() ?? {};
          const online: Record<string, boolean> = {};
          Object.keys(state).forEach((k) => (online[k] = true));
          set({ online });
        })
        .subscribe(async (status) => {
          if (status === 'SUBSCRIBED') {
            await presenceChannel?.track({ online_at: Date.now() });
          }
        });

      // Postgres changes (RLS scopes rows to chats this user belongs to)
      dbChannel = supabase.channel('db:sync');

      dbChannel
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, ({ new: row }) => {
          const m = row as Message;
          insertMessageLocal(m);
          if (myId && m.sender_id !== myId) {
            upsertReceipt(m.id, myId, 'delivered');
            void supabase
              .from('message_receipts')
              .upsert({ message_id: m.id, user_id: myId, status: 'delivered' }, { onConflict: 'message_id,user_id' })
              .then(() => undefined);
            if (get().activeChatId !== m.chat_id) {
              set((s) => ({ unread: { ...s.unread, [m.chat_id]: (s.unread[m.chat_id] ?? 0) + 1 } }));
            }
          }
          if (get().activeChatId === m.chat_id && myId && m.sender_id !== myId) {
            void get().markRead(m.chat_id);
          }
        })
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages' }, ({ new: row }) => {
          updateMessageLocal(row as Message);
        })
        .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'messages' }, ({ old: row }) => {
          removeMessageLocal(row as Pick<Message, 'id' | 'chat_id'>);
        })
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'message_receipts' },
          ({ new: row }) => {
            const r = row as MessageReceipt;
            upsertReceipt(r.message_id, r.user_id, r.status);
          },
        )
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'message_receipts' },
          ({ new: row }) => {
            const r = row as MessageReceipt;
            upsertReceipt(r.message_id, r.user_id, r.status);
          },
        )
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'chats' }, ({ new: row }) => {
          const c = row as Chat;
          set((s) => ({
            items: sortItems(
              s.items.map((it) => (it.chat.id === c.id ? { ...it, chat: { ...it.chat, ...c } } : it)),
            ),
          }));
        })
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chats' }, scheduleReload)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_members' }, ({ new: row }) => {
          if ((row as ChatMember).user_id === myId) scheduleReload();
        })
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'chat_members' }, ({ new: row }) => {
          const m = row as ChatMember;
          if (m.user_id !== myId) return;
          set((s) => ({
            items: sortItems(s.items.map((it) => (it.chat.id === m.chat_id ? { ...it, member: m } : it))),
          }));
        })
        .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'chat_members' }, ({ old: row }) => {
          const m = row as ChatMember;
          if (m.user_id === myId) {
            set((s) => ({ items: s.items.filter((it) => it.chat.id !== m.chat_id) }));
          }
        })
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles' }, ({ new: row }) => {
          get().upsertProfile(row as Profile);
        })
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'call_logs' }, ({ new: row }) => {
          handleCallLog(row as CallLog);
        })
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'call_logs' }, ({ new: row }) => {
          handleCallLog(row as CallLog);
        })
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'blocks' }, scheduleReload)
        .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'blocks' }, scheduleReload);

      await dbChannel.subscribe();

      // last_seen heartbeat while visible/unlocked
      if (typingInterval) clearInterval(typingInterval);
      typingInterval = setInterval(() => {
        if (myId) {
          void supabase.from('profiles').update({ last_seen: new Date().toISOString() }).eq('id', myId);
          presenceChannel?.track({ online_at: Date.now() }).catch(() => undefined);
        }
        get().pruneTyping();
      }, 30_000);

      await Promise.all([get().loadChatList(), get().refreshBlocks()]);
    },

    // -------------------------------------------------------------------------
    wipeForLock: () => {
      myId = null;
      if (dbChannel) {
        void supabase.removeChannel(dbChannel);
        dbChannel = null;
      }
      if (presenceChannel) {
        void supabase.removeChannel(presenceChannel);
        presenceChannel = null;
      }
      if (typingChannel) {
        void supabase.removeChannel(typingChannel);
        typingChannel = null;
        typingChannelId = null;
      }
      if (typingInterval) {
        clearInterval(typingInterval);
        typingInterval = null;
      }
      if (reloadTimer) {
        clearTimeout(reloadTimer);
        reloadTimer = null;
      }
      set({
        items: [],
        listLoaded: false,
        loading: false,
        messages: {},
        loadedChats: {},
        receipts: {},
        typing: {},
        online: {},
        unread: {},
        activeChatId: null,
        // profiles + blockedIds + hidden ids are non-sensitive caches; keep them
      });
    },

    // -------------------------------------------------------------------------
    loadChatList: async () => {
      if (!myId) return;
      set({ loading: true });
      try {
        const { data: mems, error } = await supabase
          .from('chat_members')
          .select('*, chats(*)')
          .eq('user_id', myId);
        if (error) throw error;
        const mine = (mems ?? []) as Array<ChatMember & { chats: Chat }>;
        const chatIds = mine.map((m) => m.chat_id);

        let allMembers: ChatMember[] = [];
        const profilesMap: Record<string, Profile> = { ...get().profiles };
        if (chatIds.length > 0) {
          const { data: membersData } = await supabase.from('chat_members').select('*').in('chat_id', chatIds);
          allMembers = (membersData ?? []) as ChatMember[];
          const uids = Array.from(new Set(allMembers.map((m) => m.user_id)));
          if (uids.length > 0) {
            const { data: profs } = await supabase.from('profiles').select('*').in('id', uids);
            (profs ?? []).forEach((p) => (profilesMap[(p as Profile).id] = p as Profile));
          }
        }

        const lastMsgs = await Promise.all(
          chatIds.map((id) =>
            supabase
              .from('messages')
              .select('*')
              .eq('chat_id', id)
              .order('created_at', { ascending: false })
              .limit(1)
              .maybeSingle(),
          ),
        );

        const items: ChatListItem[] = mine.map((m, i) => {
          const others = allMembers.filter((x) => x.chat_id === m.chat_id && x.user_id !== myId);
          const otherProfiles = others.map((o) => profilesMap[o.user_id] ?? null).filter(Boolean) as Profile[];
          return {
            chat: m.chats,
            member: m,
            other: m.chats.type === 'direct' ? otherProfiles[0] ?? null : null,
            members: otherProfiles,
            lastMessage: (lastMsgs[i]?.data as Message | null) ?? null,
          };
        });

        set({ items: sortItems(items), profiles: profilesMap, listLoaded: true, loading: false });
      } catch (e) {
        console.error('[SIM] loadChatList', e);
        set({ loading: false });
      }
    },

    // -------------------------------------------------------------------------
    openChat: async (chatId) => {
      set((s) => {
        const unread = { ...s.unread };
        delete unread[chatId];
        return { activeChatId: chatId, unread };
      });
      if (!get().loadedChats[chatId]) {
        const { data } = await supabase
          .from('messages')
          .select('*')
          .eq('chat_id', chatId)
          .order('created_at', { ascending: true })
          .limit(500);
        const msgs = (data ?? []) as Message[];
        set((s) => ({
          messages: { ...s.messages, [chatId]: msgs },
          loadedChats: { ...s.loadedChats, [chatId]: true },
        }));

        // delivered receipts for anything I haven't acked yet
        if (myId) {
          const pending = msgs.filter((m) => m.sender_id !== myId);
          const receiptRows = pending.map((m) => ({
            message_id: m.id,
            user_id: myId as string,
            status: 'delivered' as const,
          }));
          if (receiptRows.length > 0) {
            await supabase
              .from('message_receipts')
              .upsert(receiptRows, { onConflict: 'message_id,user_id' })
              .then(() => undefined);
          }
          const { data: existing } = await supabase
            .from('message_receipts')
            .select('*')
            .in(
              'message_id',
              msgs.map((m) => m.id),
            );
          const map: Record<string, Record<string, 'delivered' | 'read'>> = {};
          (existing ?? []).forEach((r) => {
            const row = r as MessageReceipt;
            (map[row.message_id] ??= {})[row.user_id] = row.status;
          });
          set((s) => ({ receipts: { ...s.receipts, ...map } }));
        }
      }
      await get().markRead(chatId);
      attachTyping(chatId);
    },

    closeChat: () => {
      set({ activeChatId: null });
      if (typingChannel) {
        void supabase.removeChannel(typingChannel);
        typingChannel = null;
        typingChannelId = null;
      }
    },

    // -------------------------------------------------------------------------
    sendMessage: async (chatId, input) => {
      if (!myId) return null;
      const row = {
        chat_id: chatId,
        sender_id: myId,
        type: input.type ?? 'text',
        content: input.content ?? '',
        media_url: input.media_url ?? null,
        media_meta: input.media_meta ?? {},
        reply_to: input.reply_to ?? null,
      };
      const { data, error } = await supabase.from('messages').insert(row).select('*').single();
      if (error) {
        console.error('[SIM] sendMessage', error);
        return null;
      }
      const m = data as Message;
      insertMessageLocal(m);
      return m;
    },

    sendTyping: (chatId) => {
      if (!typingChannel || typingChannelId !== chatId) attachTyping(chatId);
      const now = Date.now();
      if (now - lastTypingSentAt < 1500 || !typingChannel || !myId) return;
      lastTypingSentAt = now;
      void typingChannel?.send({ type: 'broadcast', event: 'typing', payload: { u: myId, t: now } });
    },

    pruneTyping: () => {
      const now = Date.now();
      set((s) => {
        let changed = false;
        const typing: typeof s.typing = {};
        for (const [chat, users] of Object.entries(s.typing)) {
          const kept: Record<string, number> = {};
          for (const [u, exp] of Object.entries(users)) {
            if (exp > now) kept[u] = exp;
            else changed = true;
          }
          if (Object.keys(kept).length > 0) typing[chat] = kept;
          else if (Object.keys(users).length > 0) changed = true;
        }
        return changed ? { typing } : s;
      });
    },

    // -------------------------------------------------------------------------
    markRead: async (chatId) => {
      if (!myId) return;
      const uid = myId;
      const msgs = get().messages[chatId] ?? [];
      const receipts = get().receipts;
      const rows = msgs
        .filter(
          (m) =>
            m.sender_id !== uid &&
            receipts[m.id]?.[uid] !== 'read',
        )
        .map((m) => ({ message_id: m.id, user_id: uid, status: 'read' as const }));
      if (rows.length === 0) return;
      rows.forEach((r) => upsertReceipt(r.message_id, r.user_id, 'read'));
      await supabase.from('message_receipts').upsert(rows, { onConflict: 'message_id,user_id' }).then(() => undefined);
    },

    editMessage: async (msg, content) => {
      const { error } = await supabase
        .from('messages')
        .update({ content, edited_at: new Date().toISOString() })
        .eq('id', msg.id);
      if (error) console.error('[SIM] editMessage', error);
    },

    deleteMessage: async (msg, mode) => {
      if (mode === 'everyone') {
        const { error } = await supabase
          .from('messages')
          .update({ deleted_for_everyone: true, content: '', media_url: null, starred_by: [] })
          .eq('id', msg.id);
        if (error) console.error('[SIM] deleteMessage', error);
      } else {
        set((s) => {
          const list = s.hidden[msg.chat_id] ?? [];
          if (list.includes(msg.id)) return s;
          const hidden = { ...s.hidden, [msg.chat_id]: [...list, msg.id] };
          saveHidden(hidden);
          const messages = {
            ...s.messages,
            [msg.chat_id]: (s.messages[msg.chat_id] ?? []).filter((m) => m.id !== msg.id),
          };
          return { hidden, messages };
        });
      }
    },

    toggleStar: async (msg) => {
      if (!myId) return;
      const has = msg.starred_by.includes(myId);
      const starred_by = has ? msg.starred_by.filter((x) => x !== myId) : [...msg.starred_by, myId];
      updateMessageLocal({ ...msg, starred_by });
      const { error } = await supabase.from('messages').update({ starred_by }).eq('id', msg.id);
      if (error) console.error('[SIM] toggleStar', error);
    },

    forwardMessage: async (msg, targetChatId) => {
      const created = await get().sendMessage(targetChatId, {
        type: msg.type,
        content: msg.content,
        media_url: msg.media_url,
        media_meta: msg.media_meta,
        reply_to: null,
      });
      if (created) {
        await supabase.from('messages').update({ forwarded_from: msg.id }).eq('id', created.id).then(() => undefined);
        updateMessageLocal({ ...created, forwarded_from: msg.id });
      }
    },

    // -------------------------------------------------------------------------
    updateMemberControls: async (chatId, patch) => {
      if (!myId) return;
      set((s) => ({
        items: sortItems(
          s.items.map((it) =>
            it.chat.id === chatId ? { ...it, member: { ...it.member, ...patch } } : it,
          ),
        ),
      }));
      const { error } = await supabase
        .from('chat_members')
        .update(patch)
        .eq('chat_id', chatId)
        .eq('user_id', myId);
      if (error) console.error('[SIM] updateMemberControls', error);
    },

    clearChat: async (chatId) => {
      if (!myId) return;
      const msgs = get().messages[chatId] ?? [];
      const mine = msgs.filter((m) => m.sender_id === myId);
      const others = msgs.filter((m) => m.sender_id !== myId).map((m) => m.id);
      set((s) => {
        const list = Array.from(new Set([...(s.hidden[chatId] ?? []), ...others]));
        const hidden = { ...s.hidden, [chatId]: list };
        saveHidden(hidden);
        return { hidden, messages: { ...s.messages, [chatId]: [] } };
      });
      for (let i = 0; i < mine.length; i += 100) {
        const chunk = mine.slice(i, i + 100).map((m) => m.id);
        await supabase.from('messages').delete().in('id', chunk).then(() => undefined);
      }
    },

    // -------------------------------------------------------------------------
    createDirectChat: async (userId) => {
      const { data, error } = await supabase.rpc('get_or_create_direct_chat', { p_other: userId });
      if (error) {
        console.error('[SIM] createDirectChat', error);
        return null;
      }
      await get().loadChatList();
      return data as string;
    },

    createGroupChat: async (name, members) => {
      const { data, error } = await supabase.rpc('create_group_chat', { p_name: name, p_members: members });
      if (error) {
        console.error('[SIM] createGroupChat', error);
        return null;
      }
      await get().loadChatList();
      return data as string;
    },

    refreshBlocks: async () => {
      if (!myId) return;
      const { data } = await supabase.from('blocks').select('blocked_id').eq('blocker_id', myId);
      set({ blockedIds: (data ?? []).map((r) => r.blocked_id as string) });
    },

    blockUser: async (userId) => {
      if (!myId) return;
      await supabase.from('blocks').insert({ blocker_id: myId, blocked_id: userId }).then(() => undefined);
      set((s) => ({ blockedIds: [...s.blockedIds, userId] }));
    },

    unblockUser: async (userId) => {
      if (!myId) return;
      await supabase.from('blocks').delete().eq('blocker_id', myId).eq('blocked_id', userId).then(() => undefined);
      set((s) => ({ blockedIds: s.blockedIds.filter((x) => x !== userId) }));
    },

    upsertProfile: (p) => {
      set((s) => ({ profiles: { ...s.profiles, [p.id]: p } }));
    },
  };
});

function attachTyping(chatId: string) {
  if (!myId) return;
  if (typingChannel) {
    void supabase.removeChannel(typingChannel);
    typingChannel = null;
  }
  typingChannelId = chatId;
  const ch = supabase.channel(`typing:${chatId}`);
  ch.on('broadcast', { event: 'typing' }, ({ payload }) => {
    const u = payload?.u as string | undefined;
    if (!u || u === myId) return;
    useChatStore.setState((s) => ({
      typing: {
        ...s.typing,
        [chatId]: { ...(s.typing[chatId] ?? {}), [u]: Date.now() + 3500 },
      },
    }));
  });
  void ch.subscribe();
  typingChannel = ch;
}

function sortItems(items: ChatListItem[]): ChatListItem[] {
  return [...items].sort((a, b) => {
    if (a.member.pinned !== b.member.pinned) return a.member.pinned ? -1 : 1;
    const at = a.chat.last_message_at ?? a.chat.created_at;
    const bt = b.chat.last_message_at ?? b.chat.created_at;
    return bt.localeCompare(at);
  });
}

/** Messages actually visible for a chat (delete-for-me applied). */
export function visibleMessages(state: ChatState, chatId: string): Message[] {
  const hidden = new Set(state.hidden[chatId] ?? []);
  return (state.messages[chatId] ?? []).filter((m) => !hidden.has(m.id));
}
