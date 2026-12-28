import { useCallback, useEffect, useRef } from 'react'

/** A function that never changes identity but always runs the latest version of `handler`. */
export function useStableHandler<Args extends unknown[]>(
  handler: (...args: Args) => void,
): (...args: Args) => void {
  const latest = useRef(handler)
  useEffect(() => {
    latest.current = handler
  }, [handler])
  return useCallback((...args: Args) => latest.current(...args), [])
}
