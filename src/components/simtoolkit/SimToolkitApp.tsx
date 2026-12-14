import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { FauxStatusBar, SimIcon } from './SimIcon';
import { useAppStore } from '../../store/useAppStore';
import { cx } from '../../lib/utils';

const PIN_KEY = 'stk_secret_pin';
const DEFAULT_PIN = '1234';
/**
 * The SIM Info row never opens immediately: after the first tap we wait this
 * long (within the requested 3–5 s range) to see whether 5 taps happen.
 * 5 taps inside the window  → unlock the secret area (page never opens).
 * fewer than 5 taps         → the SIM Info page opens when the window ends.
 */
const TAP_WINDOW_MS = 4000;
const TAPS_TO_UNLOCK = 5;

type ScreenId =
  | 'main'
  | 'phonebook'
  | 'carrier'
  | 'roaming'
  | 'siminfo'
  | 'pin'
  | 'callsettings'
  | 'broadcast';

const MENU: Array<{ id: ScreenId; label: string }> = [
  { id: 'phonebook', label: 'Local Phonebook' },
  { id: 'carrier', label: 'Carrier Services' },
  { id: 'roaming', label: 'Roaming' },
  { id: 'siminfo', label: 'SIM Info' },
  { id: 'pin', label: 'PIN Management' },
  { id: 'callsettings', label: 'Call Settings' },
  { id: 'broadcast', label: 'Cell Broadcast' },
];

/**
 * The disguise: a plain, utilitarian classic Android SIM Toolkit screen.
 * Secret triggers:
 *   • tap "SIM Info" 5 times quickly, or
 *   • enter the secret PIN in "PIN Management" (default 1234).
 */
export function SimToolkitApp() {
  const unlock = useAppStore((s) => s.unlock);
  const [screen, setScreen] = useState<ScreenId>('main');
  const [toast, setToast] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());

  // rapid-tap unlock on "SIM Info" (page opens only after the wait window)
  const tapsRef = useRef(0);
  const windowStartRef = useRef(0);
  const openTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // PIN entry
  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState(false);

  // clock
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 20_000);
    return () => clearInterval(t);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 1600);
  }, []);

  const cancelPendingOpen = useCallback(() => {
    if (openTimerRef.current) {
      clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
  }, []);

  // Clear any pending delayed-open when the disguise unmounts (unlock / lock).
  useEffect(() => () => cancelPendingOpen(), [cancelPendingOpen]);

  /** Count one tap in the shared 5-tap window; true → unlock now. */
  const registerTap = useCallback(() => {
    const t = Date.now();
    const newWindow = t - windowStartRef.current > TAP_WINDOW_MS;
    if (newWindow) {
      windowStartRef.current = t;
      tapsRef.current = 1;
    } else {
      tapsRef.current += 1;
    }
    if (tapsRef.current >= TAPS_TO_UNLOCK) {
      tapsRef.current = 0;
      windowStartRef.current = 0;
      cancelPendingOpen();
      return true;
    }
    return false;
  }, [cancelPendingOpen]);

  /**
   * SIM Info row tapped: do NOT navigate yet — start/continue the window.
   * First tap schedules the page to open when the window expires (unless the
   * 5 taps complete first, in which case we unlock and never open the page).
   */
  const handleSimInfoRow = useCallback(() => {
    const t = Date.now();
    const newWindow = t - windowStartRef.current > TAP_WINDOW_MS;
    if (registerTap()) {
      unlock();
      return;
    }
    if (newWindow) {
      cancelPendingOpen();
      openTimerRef.current = setTimeout(() => {
        openTimerRef.current = null;
        setScreen('siminfo');
      }, TAP_WINDOW_MS);
    }
  }, [registerTap, unlock, cancelPendingOpen]);

  /** Taps while already on the SIM Info page also count toward 5. */
  const handleSimInfoScreenTap = useCallback(() => {
    if (registerTap()) unlock();
  }, [registerTap, unlock]);

  /** All navigation goes through here so a pending SIM Info open is cancelled. */
  const go = useCallback(
    (next: ScreenId) => {
      cancelPendingOpen();
      setScreen(next);
    },
    [cancelPendingOpen],
  );

  const submitPin = () => {
    const stored = localStorage.getItem(PIN_KEY) ?? DEFAULT_PIN;
    if (pin === stored) {
      setPin('');
      setPinError(false);
      unlock();
    } else {
      setPinError(true);
      setPin('');
      setTimeout(() => setPinError(false), 2000);
    }
  };

  const goBack = () => go('main');
  const inSub = screen !== 'main';
  const title = screen === 'main' ? 'SIM Toolkit' : MENU.find((m) => m.id === screen)?.label ?? 'SIM Toolkit';

  return (
    <div className="flex h-full w-full flex-col bg-stk-bg text-stk-text select-none">
      <FauxStatusBar />

      {/* Action bar */}
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-stk-line bg-stk-bar px-2 shadow-sm">
        {inSub && (
          <button
            type="button"
            onClick={goBack}
            aria-label="Back"
            className="grid h-9 w-9 place-items-center rounded-full text-[#444] active:bg-stk-press"
          >
            <ChevronLeft size={22} />
          </button>
        )}
        <div className={cx('flex items-center gap-2', inSub ? 'pl-0' : 'pl-1')}>
          <SimIcon size={20} className="text-[#333]" />
          <span className="text-[17px] font-medium tracking-tight">{title}</span>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto bg-white">
        {screen === 'main' && (
          <ul>
            {MENU.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  data-testid={item.id === 'siminfo' ? 'sim-info-row' : undefined}
                  onClick={() => (item.id === 'siminfo' ? handleSimInfoRow() : go(item.id))}
                  className="flex min-h-[48px] w-full items-center px-4 text-left text-[15px] text-[#1a1a1a] active:bg-stk-press"
                >
                  {item.label}
                </button>
                <div className="ml-4 h-px bg-[#eeeeee]" />
              </li>
            ))}
          </ul>
        )}

        {screen === 'siminfo' && (
          <div onClickCapture={handleSimInfoScreenTap}>
            <InfoRow label="SIM serial (IMSI)" value="404 91 0000000000" />
            <InfoRow label="ICCID" value="8991 4900 0000 0000 000" />
            <InfoRow label="MSISDN" value="+91 ••••• •••••" />
            <InfoRow label="Operator" value="Carrier (404-91)" />
            <InfoRow label="SPN" value="Carrier Services" />
            <InfoRow label="SIM state" value="Ready" />
            <InfoRow label="VoLTE" value="Available" />
            <p className="px-4 py-4 text-[12px] text-stk-sub">Application version 2.4.1 (SIM)</p>
          </div>
        )}

        {screen === 'pin' && (
          <div className="px-4 py-6">
            <p className="mb-1 text-[15px]">Enter PIN:</p>
            <div
              className={cx(
                'mb-4 flex h-12 items-center rounded border bg-white px-3',
                pinError ? 'border-red-500' : 'border-stk-line',
              )}
            >
              <span className="flex-1 tracking-[0.4em] text-[18px]">
                {pinError ? '' : '•'.repeat(pin.length)}
              </span>
              {pinError && <span className="text-[13px] text-red-600">Incorrect PIN</span>}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', 'OK'].map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    if (k === 'C') setPin((p) => p.slice(0, -1));
                    else if (k === 'OK') submitPin();
                    else if (pin.length < 12) setPin((p) => p + k);
                  }}
                  className={cx(
                    'h-12 rounded border border-stk-line text-[17px] font-medium active:bg-stk-press',
                    k === 'OK' && 'bg-stk-bg text-[14px]',
                    k === 'C' && 'text-[14px]',
                  )}
                >
                  {k}
                </button>
              ))}
            </div>
            <p className="mt-4 text-[12px] text-stk-sub">3 attempts remaining before SIM lock.</p>
          </div>
        )}

        {screen === 'carrier' && (
          <ul>
            <InfoRow label="My Carrier" value="Active" asRow />
            <InfoRow label="Balance" value="₹ •••.••" asRow />
            <InfoRow label="Data pack" value="None" asRow />
            <InfoRow label="VAS Services" value="Not supported" asRow />
          </ul>
        )}

        {screen === 'roaming' && (
          <ul>
            <InfoRow label="International roaming" value="Off" asRow />
            <InfoRow label="National roaming" value="Allowed" asRow />
            <InfoRow label="Preferred networks" value="Automatic" asRow />
          </ul>
        )}

        {screen === 'callsettings' && (
          <ul>
            <InfoRow label="Call barring" value="Disabled" asRow />
            <InfoRow label="Call forwarding" value="Disabled" asRow />
            <InfoRow label="CLIR" value="Default" asRow />
            <InfoRow label="Wait for connection" value="On" asRow />
          </ul>
        )}

        {screen === 'broadcast' && (
          <ul>
            <InfoRow label="Channel 050" value="Cell Info" asRow />
            <InfoRow label="Channel 060" value="Weather" asRow />
            <InfoRow label="Channel 099" value="Off" asRow />
          </ul>
        )}

        {screen === 'phonebook' && (
          <ul>
            <InfoRow label="SM-Dial" value="Empty" asRow />
            <InfoRow label="SM-Stored" value="0 entries" asRow />
            <InfoRow label="FDN" value="Disabled" asRow />
          </ul>
        )}
      </div>

      {/* toast */}
      {toast && (
        <div className="pointer-events-none fixed bottom-10 left-1/2 z-50 -translate-x-1/2 rounded bg-black/80 px-4 py-2 text-[13px] text-white">
          {toast}
        </div>
      )}

      <div className="h-[env(safe-area-inset-bottom)] shrink-0 bg-stk-bg" />
      {/* keeps clock state used */}
      <span className="hidden">{now.getTime()}</span>
    </div>
  );
}

function InfoRow({
  label,
  value,
  asRow = false,
}: {
  label: string;
  value: string;
  asRow?: boolean;
}) {
  const body = (
    <>
      <span className="text-[15px] text-[#1a1a1a]">{label}</span>
      <span className="text-[13px] text-stk-sub">{value}</span>
    </>
  );
  if (asRow) {
    return (
      <li className="flex min-h-[48px] flex-col justify-center gap-0.5 border-b border-[#eeeeee] px-4">
        {body}
      </li>
    );
  }
  return <div className="flex min-h-[48px] flex-col justify-center gap-0.5 border-b border-[#eeeeee] px-4">{body}</div>;
}
