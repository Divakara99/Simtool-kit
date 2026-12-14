import { useEffect, useState } from 'react';
import { useAuthStore } from '../../store/useAuthStore';
import { useChatStore } from '../../store/useChatStore';
import { useCallStore } from '../../store/useCallStore';
import { AuthScreen } from '../auth/AuthScreen';
import { HomeScreen } from './HomeScreen';
import { ChatWindow } from './ChatWindow';
import { NewChatScreen } from './NewChatScreen';
import { SettingsScreen } from './SettingsScreen';
import { IncomingCallOverlay } from '../call/IncomingCallOverlay';
import { ActiveCallScreen } from '../call/ActiveCallScreen';

/**
 * The unlocked secret area: auth gate → realtime bootstrap → chat home.
 * Mounted only while `unlocked` — locking unmounts (and wipes) all of this.
 */
export function SecretApp() {
  const initialized = useAuthStore((s) => s.initialized);
  const session = useAuthStore((s) => s.session);
  const activeChatId = useChatStore((s) => s.activeChatId);
  const callError = useCallStore((s) => s.error);
  const [view, setView] = useState<'home' | 'newchat' | 'settings'>('home');
  const [toast, setToast] = useState<string | null>(null);
  const uid = session?.user.id;

  useEffect(() => {
    void useAuthStore.getState().init();
  }, []);

  useEffect(() => {
    if (!uid) return;
    void useChatStore.getState().bootstrap(uid);
    void useCallStore.getState().init(uid);
  }, [uid]);

  useEffect(() => {
    if (!callError) return;
    setToast(callError);
    useCallStore.getState().clearError();
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [callError]);

  if (!initialized) {
    return (
      <div className="grid h-full w-full place-items-center bg-white">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-chat-accent border-t-transparent" />
      </div>
    );
  }

  if (!session) return <AuthScreen />;

  return (
    <div className="relative h-full w-full overflow-hidden bg-white">
      <HomeScreen
        onOpenChat={(id) => void useChatStore.getState().openChat(id)}
        onNewChat={() => setView('newchat')}
        onSettings={() => setView('settings')}
      />

      {view === 'newchat' && (
        <NewChatScreen
          onClose={() => setView('home')}
          onChatOpened={(chatId) => {
            setView('home');
            void useChatStore.getState().openChat(chatId);
          }}
        />
      )}

      {view === 'settings' && <SettingsScreen onClose={() => setView('home')} />}

      {activeChatId && <ChatWindow />}

      <IncomingCallOverlay />
      <ActiveCallScreen />

      {toast && (
        <div className="pointer-events-none fixed bottom-24 left-1/2 z-[99] max-w-[85%] -translate-x-1/2 rounded-lg bg-red-600 px-4 py-2 text-center text-[13px] text-white shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
