import { useState } from 'react';
import { Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { useAuthStore } from '../../store/useAuthStore';
import { FauxStatusBar } from '../simtoolkit/SimIcon';

/**
 * One-time Email & Password login / signup (Supabase Auth).
 * Session persists on the device (persistSession: true) — after panic-locks
 * only the secret trigger is needed to re-enter.
 */
export function AuthScreen() {
  const signIn = useAuthStore((s) => s.signIn);
  const signUp = useAuthStore((s) => s.signUp);
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [gender, setGender] = useState<'male' | 'female' | ''>('');
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setNotice(null);
    if (!email.trim() || !password) {
      setError('Email and password are required.');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'login') {
        const err = await signIn(email, password);
        if (err) setError(err);
      } else {
        if (username.trim().length < 3) {
          setError('Pick a username (3+ characters: a-z, 0-9, _).');
          return;
        }
        if (gender !== 'male' && gender !== 'female') {
          setError('Please choose Male or Female — it powers the F / M search.');
          return;
        }
        const err = await signUp(email, password, username, displayName, gender);
        if (err) setError(err);
        else setNotice('Account created — welcome.');
      }
    } finally {
      setBusy(false);
    }
  };

  const inputCls =
    'w-full rounded-lg border border-[#d0d7de] bg-white px-3 py-2.5 text-[15px] outline-none focus:border-chat-accent';

  return (
    <div className="flex h-full w-full flex-col bg-[#f0f2f5] text-[#111b21]">
      <FauxStatusBar />
      <div className="flex items-center gap-2 border-b border-[#e9edef] bg-white px-4 py-3">
        <ShieldCheck size={20} className="text-chat-accent" />
        <span className="text-[16px] font-medium">Secure sign in</span>
      </div>

      <div className="flex flex-1 flex-col overflow-y-auto px-6 pt-8">
        <div className="mx-auto mb-6 grid h-16 w-16 place-items-center rounded-2xl bg-chat-panel text-white">
          <Lock size={30} />
        </div>
        <h1 className="text-center text-[21px] font-semibold">
          {mode === 'login' ? 'Welcome back' : 'Create your account'}
        </h1>
        <p className="mt-1 text-center text-[13px] text-[#667781]">
          {mode === 'login'
            ? 'Sign in once — this device stays signed in.'
            : 'Your email stays private — never shown to other users.'}
        </p>

        <form onSubmit={submit} className="mt-6 flex flex-col gap-3">
          {mode === 'signup' && (
            <>
              <input
                className={inputCls}
                placeholder="Username (public, e.g. alex_92)"
                value={username}
                autoCapitalize="none"
                autoComplete="username"
                onChange={(e) => setUsername(e.target.value)}
              />
              <input
                className={inputCls}
                placeholder="Display name (optional)"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
              />
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setGender('male')}
                  className={
                    gender === 'male'
                      ? 'rounded-lg border-2 border-chat-accent bg-[#e7f8f3] py-2.5 text-[15px] font-medium text-[#00695c]'
                      : 'rounded-lg border border-[#d0d7de] bg-white py-2.5 text-[15px] text-[#667781]'
                  }
                >
                  Male
                </button>
                <button
                  type="button"
                  onClick={() => setGender('female')}
                  className={
                    gender === 'female'
                      ? 'rounded-lg border-2 border-chat-accent bg-[#e7f8f3] py-2.5 text-[15px] font-medium text-[#00695c]'
                      : 'rounded-lg border border-[#d0d7de] bg-white py-2.5 text-[15px] text-[#667781]'
                  }
                >
                  Female
                </button>
              </div>
            </>
          )}
          <input
            className={inputCls}
            type="email"
            inputMode="email"
            placeholder="Email address"
            value={email}
            autoComplete="email"
            onChange={(e) => setEmail(e.target.value)}
          />
          <div className="relative">
            <input
              className={inputCls + ' pr-11'}
              type={showPw ? 'text' : 'password'}
              placeholder="Password"
              value={password}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              onClick={() => setShowPw((v) => !v)}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-[#667781] active:bg-black/5"
              aria-label={showPw ? 'Hide password' : 'Show password'}
            >
              {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>

          {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-600" role="alert">
              {error}
            </p>
          )}
          {notice && (
            <p className="rounded-lg bg-emerald-50 px-3 py-2 text-[13px] text-emerald-700">{notice}</p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="mt-1 rounded-full bg-chat-panel px-4 py-3 text-[15px] font-medium text-white active:opacity-90 disabled:opacity-60"
          >
            {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <button
          type="button"
          onClick={() => {
            setMode(mode === 'login' ? 'signup' : 'login');
            setError(null);
          }}
          className="mt-5 mb-8 text-center text-[14px] text-chat-panel"
        >
          {mode === 'login' ? "Don't have an account? Sign up" : 'Already have an account? Sign in'}
        </button>
      </div>
    </div>
  );
}
