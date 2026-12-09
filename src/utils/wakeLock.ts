import { useEffect, useRef } from 'react';

/**
 * Keeps the mobile/tablet screen awake using the Screen Wake Lock API
 * while any SSB timer is actively running. Automatically re-acquires on tab focus.
 */
export function useWakeLock(active: boolean): void {
  const sentinelRef = useRef<WakeLockSentinel | null>(null);

  useEffect(() => {
    let cancelled = false;

    const acquire = async () => {
      if (!active || cancelled) return;
      if (typeof navigator === 'undefined' || !('wakeLock' in navigator) || !navigator.wakeLock) {
        return;
      }
      try {
        if (sentinelRef.current && !sentinelRef.current.released) return;
        const lock = await navigator.wakeLock.request('screen');
        if (cancelled) {
          await lock.release().catch(() => {});
          return;
        }
        sentinelRef.current = lock;
      } catch {
        // Wake Lock may be rejected in low-power or unsupported browsers; fail silently
      }
    };

    const release = async () => {
      if (sentinelRef.current && !sentinelRef.current.released) {
        try {
          await sentinelRef.current.release();
        } catch {
          // Ignore release errors
        }
      }
      sentinelRef.current = null;
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && active) {
        acquire();
      }
    };

    if (active) {
      acquire();
      document.addEventListener('visibilitychange', handleVisibilityChange);
    } else {
      release();
    }

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      release();
    };
  }, [active]);
}
