import { useEffect, useRef, useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

export function CountTick({
  token,
  className,
  children,
}: {
  token: string | number
  className?: string
  children: ReactNode
}) {
  const [on, setOn] = useState(false)
  const prev = useRef(token)

  useEffect(() => {
    if (Object.is(prev.current, token)) return
    prev.current = token
    setOn(true)
    const timer = window.setTimeout(() => setOn(false), 200)
    return () => window.clearTimeout(timer)
  }, [token])

  return <span className={cn(className, on && 'nag-count-tick')}>{children}</span>
}
