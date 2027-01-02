import { useEffect } from 'react'

/** Keeps a phone's screen on while `active`, where the browser allows it. */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return
    let released = false
    let lock: WakeLockSentinel | undefined
    navigator.wakeLock
      .request('screen')
      .then((sentinel) => {
        lock = sentinel
        if (released) void sentinel.release()
      })
      .catch(() => {
        // Refused, for example on low battery. The reading goes on without it.
      })
    return () => {
      released = true
      void lock?.release()
    }
  }, [active])
}
