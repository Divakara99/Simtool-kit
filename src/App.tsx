import { useEffect, useState } from 'react';
import { SimToolkitApp } from './components/simtoolkit/SimToolkitApp';
import { SecretApp } from './components/chat/SecretApp';
import { useAppStore } from './store/useAppStore';
import { useAutoLock } from './hooks/useAutoLock';

export default function App() {
  const unlocked = useAppStore((s) => s.unlocked);
  const [mounted, setMounted] = useState(false);

  // Strict auto-lock & panic close (skips during active calls)
  useAutoLock(unlocked);

  // small delay so the unlock transition animates
  useEffect(() => {
    if (unlocked) {
      const t = requestAnimationFrame(() => setMounted(true));
      return () => cancelAnimationFrame(t);
    }
    setMounted(false);
  }, [unlocked]);

  return (
    <div className="app-frame relative mx-auto flex h-[100dvh] w-full max-w-[480px] flex-col overflow-hidden bg-stk-bg shadow-2xl">
      {!unlocked ? (
        <SimToolkitApp />
      ) : (
        <div className={`h-full w-full ${mounted ? 'stk-fade-in' : 'opacity-0'}`}>
          <SecretApp />
        </div>
      )}
    </div>
  );
}
