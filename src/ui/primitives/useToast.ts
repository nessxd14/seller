import { useCallback, useEffect, useRef, useState } from 'react'

/** Estado del aviso con auto-cierre. Devuelve [mensaje, notificar]. */
export function useToast(duration = 2600): [string | null, (message: string) => void] {
  const [message, setMessage] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const notify = useCallback((next: string) => {
    window.clearTimeout(timer.current)
    setMessage(next)
    timer.current = window.setTimeout(() => setMessage(null), duration)
  }, [duration])
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return [message, notify]
}
