import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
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
        'no-drag mx-3 mt-2 flex items-center gap-2 rounded-lg bg-paper px-3 py-1.5 text-ink',
        leaving ? 'opacity-0 transition-opacity duration-200' : 'nag-flash-enter',
      )}
    >
      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-signal text-ink">
        <Check size={12} strokeWidth={3} aria-hidden />
      </span>
      <p className="text-sm font-medium leading-snug">{shown.text}</p>
    </div>
  )
}
