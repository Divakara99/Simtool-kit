import { useEffect, useState } from 'react';
import { ArrowLeft, Camera, Check, LogOut, KeyRound, Download } from 'lucide-react';
import { useAuthStore } from '../../store/useAuthStore';
import { uploadMedia } from '../../lib/storage';
import { useAppStore } from '../../store/useAppStore';
import { useInstallPrompt } from '../../hooks/useInstallPrompt';
import { Avatar } from './ui';
import { cx } from '../../lib/utils';

const PIN_KEY = 'stk_secret_pin';

/**
 * Private settings — the ONLY place the owner can see their own email.
 * Other users can never see it (profiles table contains no email column).
 */
export function SettingsScreen({ onClose }: { onClose: () => void }) {
  const profile = useAuthStore((s) => s.profile);
  const session = useAuthStore((s) => s.session);
  const updateProfile = useAuthStore((s) => s.updateProfile);
  const signOut = useAuthStore((s) => s.signOut);

  const [displayName, setDisplayName] = useState(profile?.display_name ?? '');
  const [username, setUsername] = useState(profile?.username ?? '');
  const [about, setAbout] = useState(profile?.about ?? '');
  const [gender, setGender] = useState<'male' | 'female' | ''>(profile?.gender ?? '');
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [pinOpen, setPinOpen] = useState(false);
  const [newPin, setNewPin] = useState('');
  const [pinNotice, setPinNotice] = useState<string | null>(null);
  const { canPrompt, promptInstall } = useInstallPrompt();

  // sync form when profile finishes loading (or updates elsewhere)
  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.display_name ?? '');
    setUsername(profile.username ?? '');
    setAbout(profile.about ?? '');
    setGender(profile.gender ?? '');
  }, [profile]);

  const save = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const err = await updateProfile({
        display_name: displayName.trim(),
        username,
        about: about.trim(),
        gender: gender === 'male' || gender === 'female' ? gender : null,
      });
      setNotice(err ?? 'Profile updated.');
    } finally {
      setBusy(false);
    }
  };

  const pickAvatar = async (file: File) => {
    if (!profile) return;
    useAppStore.getState().suppressBlurFor(10 * 60 * 1000);
    try {
      const path = await uploadMedia(`avatars/${profile.id}`, file, {
        ext: (file.name.split('.').pop() || 'jpg').slice(0, 8),
      });
      const err = await updateProfile({ avatar_url: path });
      setNotice(err ?? 'Avatar updated.');
    } catch {
      setNotice('Avatar upload failed.');
    } finally {
      useAppStore.getState().clearBlurSuppression();
    }
  };

  const savePin = () => {
    if (!/^\d{4,8}$/.test(newPin)) {
      setPinNotice('PIN must be 4–8 digits.');
      return;
    }
    localStorage.setItem(PIN_KEY, newPin);
    setNewPin('');
    setPinNotice('Secret PIN updated.');
    setTimeout(() => setPinOpen(false), 900);
  };

  const email = session?.user.email ?? '';

  return (
    <div className="absolute inset-0 z-40 flex flex-col bg-[#f0f2f5]">
      <div className="flex h-14 shrink-0 items-center gap-2 bg-chat-panel px-1.5 text-white">
        <button
          type="button"
          onClick={onClose}
          className="grid h-10 w-10 place-items-center rounded-full active:bg-white/10"
          aria-label="Back"
        >
          <ArrowLeft size={22} />
        </button>
        <span className="text-[17px]">Settings</span>
      </div>

      <div className="flex-1 overflow-y-auto pb-8">
        {/* profile card */}
        <div className="flex flex-col items-center gap-2 bg-white px-4 py-6">
          <button
            type="button"
            className="relative"
            onClick={() => {
              const input = document.createElement('input');
              input.type = 'file';
              input.accept = 'image/*';
              input.onchange = () => input.files?.[0] && void pickAvatar(input.files[0]);
              input.click();
            }}
          >
            <Avatar profile={profile} size={96} />
            <span className="absolute bottom-0 right-0 grid h-8 w-8 place-items-center rounded-full border-2 border-white bg-chat-accent text-white">
              <Camera size={15} />
            </span>
          </button>
          <div className="text-[19px] font-medium text-[#111b21]">
            {profile?.display_name || profile?.username}
          </div>
          <div className="text-[14px] text-[#667781]">@{profile?.username}</div>
        </div>

        {/* account — private email */}
        <div className="mt-3 bg-white px-4 py-3">
          <div className="mb-2 text-[13px] font-medium text-chat-accent">Account (private)</div>
          <label className="mb-1 block text-[12.5px] text-[#667781]">Your email — never shared with anyone</label>
          <div className="mb-3 rounded-lg bg-[#f0f2f5] px-3 py-2.5 text-[15px] text-[#111b21]">
            {email || '—'}
          </div>
          <label className="mb-1 block text-[12.5px] text-[#667781]">Username (public — how people find you)</label>
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoCapitalize="none"
            className="mb-3 w-full rounded-lg border border-[#e9edef] px-3 py-2.5 text-[15px] outline-none focus:border-chat-accent"
          />
          <label className="mb-1 block text-[12.5px] text-[#667781]">Display name</label>
          <input
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="mb-3 w-full rounded-lg border border-[#e9edef] px-3 py-2.5 text-[15px] outline-none focus:border-chat-accent"
          />
          <label className="mb-1 block text-[12.5px] text-[#667781]">About</label>
          <textarea
            value={about}
            onChange={(e) => setAbout(e.target.value)}
            rows={2}
            className="mb-3 w-full resize-none rounded-lg border border-[#e9edef] px-3 py-2.5 text-[15px] outline-none focus:border-chat-accent"
          />
          <label className="mb-1 block text-[12.5px] text-[#667781]">
            Gender — powers the F / M search
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setGender('male')}
              className={
                gender === 'male'
                  ? 'rounded-lg border-2 border-chat-accent bg-[#e7f8f3] py-2.5 text-[15px] font-medium text-[#00695c]'
                  : 'rounded-lg border border-[#e9edef] bg-white py-2.5 text-[15px] text-[#667781]'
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
                  : 'rounded-lg border border-[#e9edef] bg-white py-2.5 text-[15px] text-[#667781]'
              }
            >
              Female
            </button>
          </div>
          {notice && <p className="mt-2 text-[13px] text-chat-accent">{notice}</p>}
          <button
            type="button"
            disabled={busy}
            onClick={() => void save()}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-chat-panel py-3 text-[15px] font-medium text-white disabled:opacity-60"
          >
            <Check size={18} /> Save profile
          </button>
        </div>

        {/* security */}
        <div className="mt-3 bg-white">
          {canPrompt && (
            <>
              <button
                type="button"
                onClick={() => void promptInstall()}
                className="flex min-h-[54px] w-full items-center gap-3 px-4 text-left active:bg-black/5"
              >
                <Download size={20} className="text-[#54656f]" />
                <span className="flex-1 text-[15px] text-[#111b21]">Install app</span>
                <span className="text-[13px] text-[#8696a0]">home screen</span>
              </button>
              <div className="ml-4 h-px bg-[#f0f2f5]" />
            </>
          )}
          <button
            type="button"
            onClick={() => {
              setPinOpen(true);
              setPinNotice(null);
            }}
            className="flex min-h-[54px] w-full items-center gap-3 px-4 text-left active:bg-black/5"
          >
            <KeyRound size={20} className="text-[#54656f]" />
            <span className="flex-1 text-[15px] text-[#111b21]">Change secret PIN</span>
            <span className="text-[13px] text-[#8696a0]">unlocks SIM Toolkit</span>
          </button>
          <div className="ml-4 h-px bg-[#f0f2f5]" />
          <button
            type="button"
            onClick={() => {
              if (confirm('Sign out on this device?')) void signOut();
            }}
            className="flex min-h-[54px] w-full items-center gap-3 px-4 text-left text-red-600 active:bg-black/5"
          >
            <LogOut size={20} />
            <span className="text-[15px]">Sign out</span>
          </button>
        </div>

        <p className="mt-4 px-4 text-center text-[11.5px] text-[#8696a0]">
          SIM Toolkit · secure messaging hidden inside a carrier utility
        </p>
      </div>

      {/* PIN modal */}
      {pinOpen && (
        <div className="fixed inset-0 z-[85] grid place-items-center p-4">
          <div className="absolute inset-0 bg-black/45" onClick={() => setPinOpen(false)} />
          <div className="relative w-full max-w-xs rounded-2xl bg-white p-4">
            <div className="mb-3 text-[16px] font-medium">New secret PIN</div>
            <input
              value={newPin}
              onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
              inputMode="numeric"
              placeholder="4–8 digits"
              className="mb-2 w-full rounded-lg border border-[#e9edef] px-3 py-2.5 text-[17px] tracking-[0.3em] outline-none focus:border-chat-accent"
            />
            {pinNotice && <p className="mb-2 text-[13px] text-chat-accent">{pinNotice}</p>}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPinOpen(false)}
                className={cx('flex-1 rounded-lg border border-[#e9edef] py-2.5 text-[15px]')}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={savePin}
                className="flex-1 rounded-lg bg-chat-panel py-2.5 text-[15px] text-white"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
