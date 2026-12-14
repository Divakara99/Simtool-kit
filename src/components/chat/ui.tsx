import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';
import type { Chat, Profile } from '../../types';
import { initials, cx } from '../../lib/utils';
import { useMediaUrl } from '../../hooks/useMediaUrl';

const PALETTE = ['#607d8b', '#5c6bc0', '#00897b', '#ef6c00', '#8d6e63', '#3949ab', '#c2185b', '#455a64'];

export function avatarColor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

export function Avatar({
  profile,
  chat,
  size = 48,
  showOnline = false,
  online = false,
  className = '',
}: {
  profile?: Profile | null;
  chat?: Chat | null;
  size?: number;
  showOnline?: boolean;
  online?: boolean;
  className?: string;
}) {
  const name = profile?.display_name || profile?.username || chat?.name || 'Unknown';
  const url = useMediaUrl(profile?.avatar_url ?? chat?.avatar_url ?? null);
  const bg = avatarColor(profile?.id ?? chat?.id ?? name);
  return (
    <div className={cx('relative shrink-0', className)} style={{ width: size, height: size }}>
      {url ? (
        <img
          src={url}
          alt=""
          className="h-full w-full rounded-full object-cover"
          style={{ background: bg }}
        />
      ) : (
        <div
          className="grid h-full w-full place-items-center rounded-full font-medium text-white"
          style={{ background: bg, fontSize: size * 0.38 }}
        >
          {initials(name)}
        </div>
      )}
      {showOnline && (
        <span
          className={cx(
            'absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white',
            online ? 'bg-[#25d366]' : 'bg-[#9aa5b1]',
          )}
        />
      )}
    </div>
  );
}

/** Mobile-style bottom sheet used for menus, pickers and action lists. */
export function BottomSheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-black/45" onClick={onClose} />
      <div className="relative max-h-[75vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl">
        {title && (
          <div className="sticky top-0 flex items-center justify-between border-b border-[#e9edef] bg-white px-4 py-3">
            <span className="text-[16px] font-medium text-[#111b21]">{title}</span>
            <button type="button" onClick={onClose} className="rounded-full p-1.5 text-[#54656f] active:bg-black/5" aria-label="Close">
              <X size={18} />
            </button>
          </div>
        )}
        <div className="py-1">{children}</div>
      </div>
    </div>
  );
}

export function SheetItem({
  icon,
  label,
  danger,
  onClick,
  active,
}: {
  icon?: ReactNode;
  label: string;
  danger?: boolean;
  onClick: () => void;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        'flex min-h-[50px] w-full items-center gap-4 px-4 text-left text-[15px] active:bg-black/5',
        danger ? 'text-red-600' : active ? 'text-chat-accent' : 'text-[#111b21]',
      )}
    >
      {icon && <span className="grid w-6 place-items-center">{icon}</span>}
      <span className="flex-1">{label}</span>
      {active && <span className="text-chat-accent">✓</span>}
    </button>
  );
}

/** Simple centered modal (dialogs, pickers with forms). */
export function CenterModal({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[80] grid place-items-center p-4" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-black/45" onClick={onClose} />
      <div className="relative w-full max-w-sm rounded-2xl bg-white p-4 shadow-2xl">
        {title && <div className="mb-3 text-[16px] font-medium text-[#111b21]">{title}</div>}
        {children}
      </div>
    </div>
  );
}
