import { useEffect, useMemo, useState } from 'react'
import type { Action, HostSnapshot } from '@shared/types'
import { evaluate, isMorningPending, nudgeView, ruleOptionsFromDebug } from '@shared/urgency'
import { playNudge } from '@/lib/sound'
import { PanelView } from '@/components/PanelView'
import { StripView } from '@/components/StripView'

export function App() {
  const [host, setHost] = useState<HostSnapshot | null>(null)
  const [bootError, setBootError] = useState('')
  const [now, setNow] = useState(() => new Date())
  const [showAssigned, setShowAssigned] = useState(false)

  useEffect(() => {
    let stop = () => {}
    window.nag
      .getSnapshot()
      .then((snapshot) => {
        setHost(snapshot)
        setBootError('')
      })
      .catch((error: unknown) => {
        setBootError(error instanceof Error ? error.message : 'Could not open the list.')
      })
    stop = window.nag.onSnapshot((snapshot) => {
      setHost(snapshot)
      setBootError('')
    })
    return () => stop()
  }, [])

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15_000)
    return () => clearInterval(timer)
  }, [])

  const rules = ruleOptionsFromDebug(!!host?.debug)
  const evaluation = useMemo(() => (host ? evaluate(host.state, now, rules) : null), [host, now, rules])
  const nudge = host ? nudgeView(host.state, now) : null
  const morning = host ? isMorningPending(host.state, now) : false

  useEffect(() => {
    if (!host) {
      document.body.dataset.mode = bootError ? 'error' : 'loading'
      document.body.dataset.ready = '0'
      return
    }
    document.body.dataset.ready = '1'
    if (!host.expanded) document.body.dataset.mode = 'strip'
    else if (nudge) document.body.dataset.mode = 'nudge'
    else document.body.dataset.mode = 'panel'
  }, [bootError, host, nudge])

  useEffect(() => {
    const choice = host?.state.theme ?? 'dark'
    const root = document.documentElement
    const apply = (dark: boolean) => {
      root.dataset.theme = dark ? 'dark' : 'light'
    }
    if (choice !== 'system') {
      apply(choice === 'dark')
      return
    }
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    apply(media.matches)
    const onChange = () => apply(media.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [host?.state.theme])

  useEffect(() => {
    if (!host || host.shakeNonce === 0) return
    if (nudge?.intensity !== 'shake') return
    playNudge()
  }, [host?.shakeNonce])

  async function act(action: Action) {
    const next = await window.nag.act(action)
    setHost(next)
  }

  if (!host) {
    return (
      <div className="flex h-full items-center bg-ink px-4 text-sm text-paper">
        {bootError ? `Couldn't open the list. ${bootError}` : 'Opening the list.'}
      </div>
    )
  }

  if (!host.expanded) {
    return (
      <StripView
        strip={evaluation!.strip}
        businessDays={host.state.businessDays !== false}
        onOpen={() => {
          setShowAssigned(false)
          void act({ type: 'set-expanded', expanded: true })
        }}
        onAct={(action) => void act(action)}
      />
    )
  }

  return (
    <PanelView
      host={host}
      now={now}
      nudge={nudge}
      morning={morning}
      showAssigned={showAssigned}
      onAct={(action) => void act(action)}
    />
  )
}
