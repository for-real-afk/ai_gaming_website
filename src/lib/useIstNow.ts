'use client';
import { useEffect, useState } from 'react';
import { istNowWith, type IstNow } from './event';

/**
 * Current IST date/time, refreshed on an interval. null until mounted (avoids hydration mismatch), unless the server
 * passes `initial` (then server HTML and the first client render agree, and the content paints before hydration).
 * Preview override: ?t=21:40 and/or ?date=2026-12-08 (or ?d=) in the URL.
 */
export function useIstNow(intervalMs = 30_000, initial: IstNow | null = null): IstNow | null {
  const [now, setNow] = useState<IstNow | null>(initial);
  useEffect(() => {
    const update = () => setNow(istNowWith(new URLSearchParams(window.location.search)));
    update();
    const id = setInterval(update, intervalMs);
    const onVisible = () => {
      if (document.visibilityState === 'visible') update();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', update);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', update);
    };
  }, [intervalMs]);
  return now;
}
