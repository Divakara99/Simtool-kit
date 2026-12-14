import { create } from 'zustand';
import { useChatStore } from './useChatStore';
import { useCallStore } from './useCallStore';

/**
 * Disguise / stealth layer state.
 * `unlocked` gates the entire secret chat DOM — when it flips false the
 * chat components unmount and their DOM is wiped from view.
 */
interface AppState {
  unlocked: boolean;
  /** Timestamp until which blur-lock must be ignored (file pickers, etc.) */
  blurSuppressedUntil: number;
  unlock: () => void;
  lock: () => void;
  suppressBlurFor: (ms: number) => void;
  clearBlurSuppression: () => void;
  shouldSuppressBlur: () => boolean;
}

export const useAppStore = create<AppState>((set, get) => ({
  unlocked: false,
  blurSuppressedUntil: 0,

  unlock: () => set({ unlocked: true }),

  lock: () => {
    // Wipe sensitive runtime state along with the DOM.
    try {
      useChatStore.getState().wipeForLock();
      useCallStore.getState().handleAppLock();
    } catch {
      /* stores may not be initialised yet */
    }
    set({ unlocked: false });
  },

  suppressBlurFor: (ms) => set({ blurSuppressedUntil: Date.now() + ms }),
  clearBlurSuppression: () => set({ blurSuppressedUntil: 0 }),
  shouldSuppressBlur: () => Date.now() < get().blurSuppressedUntil,
}));
