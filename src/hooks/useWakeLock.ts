import { useEffect } from 'react'

/** Keeps a phone's screen on while `active`, where the browser allows it. */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return
    let ended = false
    let lock: WakeLockSentinel | undefined
    const request = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const sentinel = await navigator.wakeLock.request('screen')
        // Two requests can overlap, and only the newest lock is kept.
        void lock?.release()
        lock = sentinel
        if (ended) void sentinel.release()
      } catch {
        // Refused, for example on low battery. The reading goes on without it.
      }
    }
    void request()
    // Browsers let go of the lock when the page is hidden, so it is asked for again on return.
    document.addEventListener('visibilitychange', request)
    return () => {
      ended = true
      document.removeEventListener('visibilitychange', request)
      void lock?.release()
    }
  }, [active])
}
