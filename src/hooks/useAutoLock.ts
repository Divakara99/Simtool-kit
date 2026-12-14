import { useEffect } from 'react';
import { useAppStore } from '../store/useAppStore';
import { useCallStore } from '../store/useCallStore';

/**
 * Home-screen guarantee & panic close.
 *
 * Whenever the user leaves and comes back — switches tabs, minimizes the
 * browser/app, switches to another app, or unloads the page — the secret
 * session locks immediately, the chat DOM is wiped, and the app reverts to
 * the **main SIM Toolkit home screen**.
 *
 * The browser **back button** is trapped while unlocked: instead of navigating
 * away from the app mid-work, it returns to the main SIM Toolkit home screen
 * (a further back press from the locked home screen leaves the page normally).
 *
 * Deliberately NO `window blur` lock: clicking around the surrounding page
 * (chat boxes, sidebars) while the preview still has focus must never yank
 * the user out of their working session — only actually leaving the page locks.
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

    const onFocus = () => {
      // File-picker / permission-dialog suppression bookkeeping.
      useAppStore.getState().clearBlurSuppression();
    };

    // --- back-button trap -------------------------------------------------
    // Push one guard entry so the first back press lands here (main screen)
    // instead of leaving the app. Only push if one isn't already on top,
    // so repeated lock/unlock cycles don't grow the history stack.
    const state = history.state;
    if (!(state && typeof state === 'object' && (state as { stkGuard?: boolean }).stkGuard)) {
      try {
        history.pushState(
          { ...(state && typeof state === 'object' ? state : {}), stkGuard: true },
          '',
        );
      } catch {
        /* history unavailable (e.g. sandboxed iframe) — ignore */
      }
    }
    const onPopState = () => {
      // Back pressed while unlocked → wipe chat and show the main home screen.
      lockNow();
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);
    window.addEventListener('popstate', onPopState);
    window.addEventListener('pagehide', lockNow);

    // Safety net: restored from bfcache → treat like returning to the app.
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) lockNow();
    };
    window.addEventListener('pageshow', onPageShow);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('pagehide', lockNow);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [enabled]);
}
