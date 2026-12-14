import { useEffect } from 'react';
import { useAppStore } from '../store/useAppStore';
import { useCallStore } from '../store/useCallStore';

/**
 * Auto-lock & panic close.
 *
 * Strict visibility listeners: the moment the user switches tabs, minimizes
 * the browser/app, switches to another app, or the page is hidden/unloaded —
 * the secret session locks immediately and the chat DOM is wiped, reverting
 * to the fake SIM Toolkit screen.
 *
 * Exception: during an active live audio/video call (ringing / connecting /
 * connected) the lock is skipped so a phone screen-lock during a call can't
 * kill the session.
 */
export function useAutoLock(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;

    const lockNow = () => {
      const call = useCallStore.getState();
      // Exception: active call — do not lock.
      if (call.phase !== 'idle') return;
      useAppStore.getState().lock();
    };

    const onVisibility = () => {
      if (document.hidden) lockNow();
    };

    const onBlur = () => {
      if (useAppStore.getState().shouldSuppressBlur()) return;
      lockNow();
    };

    const onFocus = () => {
      // File-picker / permission-dialog blur suppression ends when focus returns.
      useAppStore.getState().clearBlurSuppression();
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    window.addEventListener('pagehide', lockNow);

    // Safety net: some webviews only fire pageshow/online-style transitions.
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) lockNow();
    };
    window.addEventListener('pageshow', onPageShow);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('pagehide', lockNow);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [enabled]);
}
