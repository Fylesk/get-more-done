import { useEffect, useState } from 'react'
import type { FlashNote } from '@shared/types'
import { cn } from '@/lib/utils'

export function FlashBar({ flash }: { flash?: FlashNote }) {
  const [shown, setShown] = useState<FlashNote | null>(null)
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    if (!flash) return
    const age = Date.now() - new Date(flash.at).getTime()
    if (Number.isNaN(age) || age > 3000 || age < -5000) return
    setLeaving(false)
    setShown(flash)
    const hold = window.setTimeout(() => setLeaving(true), 1800)
    const hide = window.setTimeout(() => {
      setShown((current) => (current?.at === flash.at ? null : current))
    }, 2000)
    return () => {
      window.clearTimeout(hold)
      window.clearTimeout(hide)
    }
  }, [flash])

  if (!shown) return null

  return (
    <div
      className={cn(
        'no-drag w-full border-b border-paper/15 bg-ink px-3 py-1.5',
        leaving ? 'opacity-0 transition-opacity duration-200' : 'nag-flash-enter',
      )}
    >
      <p className="text-sm leading-snug text-paper">{shown.text}</p>
    </div>
  )
}
