import { useState } from 'react';
import { MessageSquare, CircleDashed, Phone, Search, MoreVertical, X, PenSquare, Users, Download } from 'lucide-react';
import { ChatList } from './ChatList';
import { StatusScreen } from './StatusScreen';
import { CallHistoryScreen } from './CallHistoryScreen';
import { BottomSheet, SheetItem } from './ui';
import { cx } from '../../lib/utils';
import { useCallStore } from '../../store/useCallStore';
import { useChatStore } from '../../store/useChatStore';
import { useInstallPrompt } from '../../hooks/useInstallPrompt';

type Tab = 'chats' | 'status' | 'calls';

export function HomeScreen({
  onOpenChat,
  onNewChat,
  onSettings,
}: {
  onOpenChat: (chatId: string) => void;
  onNewChat: () => void;
  onSettings: () => void;
}) {
  const [tab, setTab] = useState<Tab>('chats');
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const { canPrompt, promptInstall } = useInstallPrompt();
  const [installDismissed, setInstallDismissed] = useState(
    () => localStorage.getItem('stk_install_dismissed') === '1',
  );

  const title = tab === 'chats' ? 'Chats' : tab === 'status' ? 'Status' : 'Calls';

  return (
    <div className="flex h-full flex-col bg-white">
      {/* header */}
      <div className="shrink-0 bg-chat-panel text-white">
        <div className="flex h-14 items-center gap-2 px-4">
          {searchOpen ? (
            <>
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search chats…"
                className="flex-1 rounded-full bg-white px-4 py-2 text-[15px] text-[#111b21] outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  setSearchOpen(false);
                  setQuery('');
                }}
                className="grid h-10 w-10 place-items-center rounded-full active:bg-white/10"
                aria-label="Close search"
              >
                <X size={20} />
              </button>
            </>
          ) : (
            <>
              <span className="flex-1 text-[19px] font-medium tracking-wide">{title}</span>
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="grid h-10 w-10 place-items-center rounded-full active:bg-white/10"
                aria-label="Search"
              >
                <Search size={21} />
              </button>
              <button
                type="button"
                onClick={() => setMenuOpen(true)}
                className="grid h-10 w-10 place-items-center rounded-full active:bg-white/10"
                aria-label="Menu"
              >
                <MoreVertical size={21} />
              </button>
            </>
          )}
        </div>
      </div>

      {/* PWA install banner — shows once when the browser offers install */}
      {canPrompt && !installDismissed && (
        <div className="flex shrink-0 items-center gap-2.5 border-b border-[#e9edef] bg-[#e7f8f3] px-4 py-2.5">
          <Download size={17} className="shrink-0 text-chat-accent" />
          <span className="flex-1 text-[13px] leading-snug text-[#111b21]">
            Install SIM Toolkit on your home screen
          </span>
          <button
            type="button"
            onClick={() => {
              void promptInstall().then(() => {
                setInstallDismissed(true);
                localStorage.setItem('stk_install_dismissed', '1');
              });
            }}
            className="shrink-0 rounded-full bg-chat-accent px-3.5 py-1.5 text-[12.5px] font-medium text-white active:scale-95"
          >
            Install
          </button>
          <button
            type="button"
            aria-label="Dismiss install banner"
            onClick={() => {
              setInstallDismissed(true);
              localStorage.setItem('stk_install_dismissed', '1');
            }}
            className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-[#667781] active:bg-black/5"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* tab content */}
      <div className="flex min-h-0 flex-1 flex-col">
        {tab === 'chats' && <ChatList query={searchOpen ? query : ''} onOpen={onOpenChat} />}
        {tab === 'status' && <StatusScreen />}
        {tab === 'calls' && (
          <CallHistoryScreen
            onCall={(peerId, type) => {
              const profile = useChatStore.getState().profiles[peerId] ?? null;
              void useCallStore.getState().startCall(peerId, type, profile);
            }}
          />
        )}
      </div>

      {/* floating new-chat button (chats tab) */}
      {tab === 'chats' && (
        <button
          type="button"
          onClick={onNewChat}
          className="absolute bottom-24 right-4 z-20 grid h-14 w-14 place-items-center rounded-2xl bg-chat-accent text-white shadow-lg active:scale-95"
          aria-label="New chat"
          style={{ borderRadius: 16 }}
        >
          <PenSquare size={23} />
        </button>
      )}

      {/* bottom tabs */}
      <nav className="flex shrink-0 border-t border-[#e9edef] bg-white pb-[env(safe-area-inset-bottom)]">
        <TabButton active={tab === 'chats'} label="Chats" icon={<MessageSquare size={21} />} onClick={() => setTab('chats')} />
        <TabButton active={tab === 'status'} label="Status" icon={<CircleDashed size={21} />} onClick={() => setTab('status')} />
        <TabButton active={tab === 'calls'} label="Calls" icon={<Phone size={21} />} onClick={() => setTab('calls')} />
      </nav>

      <BottomSheet open={menuOpen} onClose={() => setMenuOpen(false)} title="Menu">
        <SheetItem
          label="New chat"
          icon={<PenSquare size={18} />}
          onClick={() => {
            setMenuOpen(false);
            onNewChat();
          }}
        />
        <SheetItem
          label="New group"
          icon={<Users size={18} />}
          onClick={() => {
            setMenuOpen(false);
            onNewChat();
          }}
        />
        <SheetItem
          label="Settings"
          onClick={() => {
            setMenuOpen(false);
            onSettings();
          }}
        />
      </BottomSheet>
    </div>
  );
}

function TabButton({
  active,
  label,
  icon,
  onClick,
}: {
  active: boolean;
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        'flex flex-1 flex-col items-center gap-0.5 py-1.5 text-[11.5px]',
        active ? 'text-chat-accent' : 'text-[#667781]',
      )}
    >
      <span
        className={cx(
          'grid h-8 w-14 place-items-center rounded-full',
          active && 'bg-[#e7f8f3]',
        )}
      >
        {icon}
      </span>
      {label}
    </button>
  );
}
