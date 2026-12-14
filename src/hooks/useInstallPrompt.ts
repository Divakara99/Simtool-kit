import { useCallback, useEffect, useState } from 'react';

interface DeferredInstallPrompt extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: DeferredInstallPrompt | null = null;

/**
 * Captures the browser's `beforeinstallprompt` (Chrome/Edge Android) so the
 * app can show its own "Install app" UI instead of relying on the native
 * mini-infobar. Returns `canPrompt` + an explicit `promptInstall()` action.
 */
export function useInstallPrompt() {
  const [canPrompt, setCanPrompt] = useState(false);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault(); // we render our own banner / Settings row instead
      deferred = e as DeferredInstallPrompt;
      setCanPrompt(true);
    };
    const onInstalled = () => {
      deferred = null;
      setCanPrompt(false);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    if (deferred) setCanPrompt(true);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const promptInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    if (!deferred) return 'unavailable';
    const d = deferred;
    deferred = null;
    setCanPrompt(false);
    try {
      d.prompt();
      const { outcome } = await d.userChoice;
      return outcome;
    } catch {
      return 'dismissed';
    }
  }, []);

  return { canPrompt, promptInstall };
}
