import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Search, Users, Check } from 'lucide-react';
import { useChatStore } from '../../store/useChatStore';
import { useAuthStore } from '../../store/useAuthStore';
import { supabase } from '../../lib/supabase';
import { sanitizeSearchTerm, cx } from '../../lib/utils';
import { Avatar } from './ui';
import type { Profile } from '../../types';

/**
 * New chat / new group screen.
 * User search is strictly by unique username — emails are never queried
 * and never leave the profiles table.
 */
export function NewChatScreen({
  onClose,
  onChatOpened,
}: {
  onClose: () => void;
  onChatOpened: (chatId: string) => void;
}) {
  const [tab, setTab] = useState<'chats' | 'group'>('chats');
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Profile[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [shortQuery, setShortQuery] = useState(false);
  const [selfMatched, setSelfMatched] = useState<string | null>(null);
  const [selected, setSelected] = useState<Profile[]>([]);
  const [groupName, setGroupName] = useState('');
  const [busy, setBusy] = useState(false);
  const me = useAuthStore((s) => s.session?.user.id);
  const upsertProfile = useChatStore((s) => s.upsertProfile);

  useEffect(() => {
    const term = sanitizeSearchTerm(q.trim());
    if (!term) {
      setResults([]);
      setSelfMatched(null);
      setSearchError(false);
      setShortQuery(false);
      return;
    }

    // Two-person search rules:
    //   "F" → female accounts, "M" → male accounts (single letter shortcuts)
    //   anything else → must be at least 3 characters (name / username)
    const lower = term.toLowerCase();
    const isGenderShortcut = term.length === 1 && (lower === 'f' || lower === 'm');
    const isNameSearch = term.length >= 3;
    if (!isGenderShortcut && !isNameSearch) {
      setResults([]);
      setSelfMatched(null);
      setSearchError(false);
      setShortQuery(true);
      setSearching(false);
      return;
    }
    setShortQuery(false);
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        let query = supabase.from('profiles').select('*').limit(25);
        if (isGenderShortcut) {
          query = query.eq('gender', lower === 'f' ? 'female' : 'male');
        } else {
          query = query.or(`username.ilike.*${term}*,display_name.ilike.*${term}*`);
        }
        const { data, error } = await query;
        if (error) throw error;
        const raw = (data ?? []) as Profile[];
        const self = me ? raw.find((p) => p.id === me) : undefined;
        setSelfMatched(self?.username ?? null);
        setResults(raw.filter((p) => p.id !== me));
        setSearchError(false);
        raw.forEach((p) => upsertProfile(p));
      } catch {
        setResults([]);
        setSelfMatched(null);
        setSearchError(true);
      } finally {
        setSearching(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [q, me, upsertProfile]);

  const openDirect = async (p: Profile) => {
    setBusy(true);
    try {
      const chatId = await useChatStore.getState().createDirectChat(p.id);
      if (chatId) onChatOpened(chatId);
    } finally {
      setBusy(false);
    }
  };

  const toggleSelect = (p: Profile) => {
    setSelected((s) => (s.some((x) => x.id === p.id) ? s.filter((x) => x.id !== p.id) : [...s, p]));
  };

  const createGroup = async () => {
    if (!groupName.trim() || selected.length === 0) return;
    setBusy(true);
    try {
      const chatId = await useChatStore.getState().createGroupChat(groupName.trim(), selected.map((p) => p.id));
      if (chatId) onChatOpened(chatId);
    } finally {
      setBusy(false);
    }
  };

  const canCreateGroup = useMemo(
    () => groupName.trim().length > 0 && selected.length > 0 && !busy,
    [groupName, selected, busy],
  );

  return (
    <div className="absolute inset-0 z-40 flex flex-col bg-white">
      <div className="flex h-14 shrink-0 items-center gap-2 border-b border-[#e9edef] bg-white px-1.5">
        <button
          type="button"
          onClick={onClose}
          className="grid h-10 w-10 place-items-center rounded-full text-[#54656f] active:bg-black/5"
          aria-label="Back"
        >
          <ArrowLeft size={22} />
        </button>
        <div className="flex-1">
          <div className="text-[16px] font-medium text-[#111b21]">
            {tab === 'chats' ? 'New chat' : 'New group'}
          </div>
          <div className="flex gap-3 text-[12.5px]">
            <button
              type="button"
              onClick={() => setTab('chats')}
              className={cx(tab === 'chats' ? 'text-chat-accent' : 'text-[#8696a0]')}
            >
              Message
            </button>
            <button
              type="button"
              onClick={() => setTab('group')}
              className={cx(tab === 'group' ? 'text-chat-accent' : 'text-[#8696a0]')}
            >
              Group
            </button>
          </div>
        </div>
      </div>

      <div className="border-b border-[#e9edef] px-3 py-2">
        <div className="flex items-center gap-2 rounded-lg bg-[#f0f2f5] px-3 py-2">
          <Search size={18} className="text-[#667781]" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by username…"
            autoCapitalize="none"
            className="flex-1 bg-transparent text-[15px] outline-none placeholder:text-[#8696a0]"
          />
        </div>
        <p className="mt-1.5 px-1 text-[11.5px] text-[#8696a0]">
          Type <strong>F</strong> for female accounts, <strong>M</strong> for male accounts,
          or a name of at least 3 characters — never by email.
        </p>
      </div>

      {tab === 'group' && selected.length > 0 && (
        <div className="flex flex-wrap gap-2 border-b border-[#e9edef] px-3 py-2">
          {selected.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => toggleSelect(p)}
              className="flex items-center gap-1.5 rounded-full bg-[#e7f8f3] px-2 py-1 text-[13px] text-[#00695c]"
            >
              {p.username} ✕
            </button>
          ))}
        </div>
      )}

      <div className="flex-1 overflow-y-auto">
        {searching && <p className="px-4 py-3 text-[13px] text-[#8696a0]">Searching…</p>}
        {!q && tab === 'chats' && (
          <p className="px-4 py-6 text-center text-[13.5px] text-[#667781]">
            Type a username to find people.
          </p>
        )}
        {!q && tab === 'group' && (
          <p className="px-4 py-6 text-center text-[13.5px] text-[#667781]">
            Search and select contacts to add to the group.
          </p>
        )}
        {q && !searching && searchError && (
          <p className="px-4 py-6 text-center text-[13.5px] text-red-500">
            Search failed — check your connection and try again.
          </p>
        )}
        {q && !searching && !searchError && shortQuery && (
          <p className="px-6 py-6 text-center text-[13.5px] text-[#667781]">
            Type at least <strong>3 characters</strong> to search by name — or use{' '}
            <strong>F</strong> / <strong>M</strong>.
          </p>
        )}
        {q && !searching && !searchError && !shortQuery && results.length === 0 && selfMatched && (
          <div className="px-6 py-6 text-center text-[13.5px] text-[#667781]">
            <p>
              <strong>@{selfMatched}</strong> is your own account — you can&apos;t message
              yourself.
            </p>
            <p className="mt-1">Search for a different username to start a chat.</p>
          </div>
        )}
        {q && !searching && !searchError && !shortQuery && results.length === 0 && !selfMatched && (
          <div className="px-6 py-6 text-center text-[13.5px] text-[#667781]">
            <p>No users found.</p>
            <p className="mt-1">Usernames are unique — check the spelling.</p>
          </div>
        )}
        {results.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => (tab === 'chats' ? void openDirect(p) : toggleSelect(p))}
            disabled={busy}
            className="flex w-full items-center gap-3 px-4 py-2.5 text-left active:bg-black/5"
          >
            <Avatar profile={p} size={44} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[16px] text-[#111b21]">
                {p.display_name || p.username}
              </span>
              <span className="block truncate text-[13px] text-[#667781]">@{p.username}</span>
            </span>
            {tab === 'group' && selected.some((x) => x.id === p.id) && (
              <span className="grid h-6 w-6 place-items-center rounded-full bg-chat-accent text-white">
                <Check size={14} />
              </span>
            )}
          </button>
        ))}
      </div>

      {tab === 'group' && (
        <div className="shrink-0 border-t border-[#e9edef] bg-white px-3 py-3 pb-[env(safe-area-inset-bottom)]">
          <div className="mb-2 flex items-center gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-full bg-[#dfe5e7] text-[#54656f]">
              <Users size={22} />
            </span>
            <input
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="Group name"
              className="flex-1 rounded-lg border border-[#e9edef] px-3 py-2.5 text-[15px] outline-none focus:border-chat-accent"
            />
          </div>
          <button
            type="button"
            disabled={!canCreateGroup}
            onClick={() => void createGroup()}
            className="w-full rounded-full bg-chat-panel py-3 text-[15px] font-medium text-white disabled:opacity-50"
          >
            Create group ({selected.length + 1} members)
          </button>
        </div>
      )}
    </div>
  );
}
