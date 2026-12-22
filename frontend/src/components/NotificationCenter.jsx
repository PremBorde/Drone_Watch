import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, Bell, CheckCheck, ShieldAlert, X } from 'lucide-react'
import { formatIncidentTitle, formatIst, formatZone } from '../utils/format.js'
import { originBadge } from '../utils/notifications.js'

export function NotificationBell({ notifications, onOpenNotification, onMarkAllRead }) {
  const [open, setOpen] = useState(false)
  const [filter, setFilter] = useState('all') // all | unread | live | historical
  const wrapRef = useRef(null)

  const unread = notifications.filter((n) => !n.read)
  const hasUnreadCritical = unread.some((n) => n.severity === 'critical' && n.origin !== 'simulation')
  const hasUnreadHigh = unread.some((n) => n.severity === 'high' || n.origin === 'simulation')

  const filtered = notifications.filter((n) => {
    if (filter === 'unread') return !n.read
    if (filter === 'live') return n.origin === 'live_ingest' || n.origin === 'simulation'
    if (filter === 'historical') return n.origin === 'historical'
    return true
  })

  useEffect(() => {
    if (!open) return
    function onOutside(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false)
    }
    function onEsc(e) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onOutside)
    document.addEventListener('keydown', onEsc)
    return () => {
      document.removeEventListener('mousedown', onOutside)
      document.removeEventListener('keydown', onEsc)
    }
  }, [open])

  const badgeTone = hasUnreadCritical
    ? 'bg-red-600 text-white'
    : hasUnreadHigh
      ? 'bg-amber-600 text-white'
      : 'bg-[#1b4d3e] text-[#fafaf7]'

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Security notifications (${unread.length} unread)`}
        aria-expanded={open}
        title="Security alerts & notifications"
        className={`relative inline-flex h-7 w-7 items-center justify-center rounded-md border transition ${
          open
            ? 'border-[#1b4d3e] bg-[#e6f0ec] text-[#1b4d3e]'
            : 'border-[#dbd0bd] bg-white text-[#3a3c3d] hover:bg-[#ebe3d3]'
        }`}
      >
        <Bell className="h-3.5 w-3.5" />
        {unread.length > 0 && (
          <span
            className={`absolute -right-1.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[9.5px] font-bold leading-none shadow-xs ${badgeTone} ${
              hasUnreadCritical ? 'animate-pulse' : ''
            }`}
          >
            {unread.length > 9 ? '9+' : unread.length}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: 0.14 }}
            className="absolute right-0 top-9 z-50 w-[340px] overflow-hidden rounded-xl border border-[#dbd0bd] bg-[#fafaf7] shadow-xl sm:w-[380px]"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2 border-b border-[#ebe3d3] px-3.5 py-2.5">
              <div>
                <h3 className="text-[12.5px] font-semibold text-[#1a1d1e]">
                  Security Notifications
                </h3>
                <p className="text-[10px] text-[#6e685e]">
                  {unread.length} unread · real &amp; simulated alerts clearly tagged
                </p>
              </div>
              {unread.length > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="inline-flex items-center gap-1 rounded border border-[#dbd0bd] bg-white px-2 py-1 text-[10px] font-medium text-[#1b4d3e] hover:bg-[#ebe3d3]"
                >
                  <CheckCheck className="h-3 w-3" />
                  Mark all read
                </button>
              )}
            </div>

            {/* Filter tabs */}
            <div className="flex items-center gap-1 border-b border-[#ebe3d3] bg-[#f5f1e8]/70 px-3 py-1.5 text-[10.5px]">
              {[
                { id: 'all', label: `All (${notifications.length})` },
                { id: 'unread', label: `Unread (${unread.length})` },
                { id: 'live', label: 'New / Sim' },
                { id: 'historical', label: 'Historical' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`rounded px-2 py-0.5 font-medium transition ${
                    filter === tab.id
                      ? 'bg-[#1b4d3e] text-[#fafaf7]'
                      : 'text-[#575248] hover:bg-[#ebe3d3]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Feed body */}
            <ul className="max-h-[340px] divide-y divide-[#ebe3d3] overflow-y-auto">
              {filtered.length === 0 ? (
                <li className="px-4 py-8 text-center text-xs text-[#6e685e]">
                  No notifications in this view.
                </li>
              ) : (
                filtered.map((n) => {
                  const isCrit = n.severity === 'critical'
                  const badge = originBadge(n.origin)
                  return (
                    <li key={n.key}>
                      <button
                        type="button"
                        onClick={() => {
                          onOpenNotification(n)
                          setOpen(false)
                        }}
                        className={`flex w-full items-start gap-2.5 px-3.5 py-2.5 text-left transition hover:bg-[#f5f1e8] ${
                          n.read ? 'bg-[#fafaf7] opacity-80' : 'bg-white'
                        }`}
                      >
                        <span
                          className={`mt-1 h-2 w-2 shrink-0 rounded-full ${
                            n.origin === 'simulation'
                              ? 'bg-amber-500 ring-2 ring-amber-200'
                              : isCrit
                                ? 'bg-red-600 ring-2 ring-red-100'
                                : 'bg-amber-500 ring-2 ring-amber-100'
                          }`}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`text-[9.5px] font-bold uppercase tracking-wide ${
                                isCrit ? 'text-red-700' : 'text-amber-700'
                              }`}
                            >
                              {n.severity}
                            </span>
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold tracking-wide ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                            {!n.read && (
                              <span className="ml-auto text-[9px] font-semibold text-[#1b4d3e]">
                                UNREAD
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 truncate text-[12px] font-semibold text-[#1a1d1e]">
                            {formatIncidentTitle(n.alert)}
                          </p>
                          <p className="mt-0.5 truncate tabular-nums text-[10px] text-[#6e685e]">
                            {formatZone(n.alert.zone)} · {formatIst(n.alert.triggered_at)} IST ·{' '}
                            <code className="font-mono text-[#1b4d3e]">
                              {n.alert.triggered_frame_id}
                            </code>
                          </p>
                        </div>
                      </button>
                    </li>
                  )
                })
              )}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export function CriticalAlertBanner({ notification, onInspect, onDismiss }) {
  if (!notification) return null
  const { alert, origin } = notification
  const badge = originBadge(origin)

  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-red-300 bg-red-50 px-3.5 py-2.5 text-red-950 shadow-xs"
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-red-600 text-white">
          <ShieldAlert className="h-3.5 w-3.5" />
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wide text-red-700">
              Critical Alert
            </span>
            <span
              className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold tracking-wide ${badge.className}`}
            >
              {badge.label}
            </span>
          </div>
          <p className="text-[12.5px] font-semibold leading-snug text-red-950">
            {formatIncidentTitle(alert)} · {formatZone(alert.zone)}
          </p>
          <p className="tabular-nums text-[11px] text-red-800/90">
            Triggered at {formatIst(alert.triggered_at)} IST ({Math.round(alert.dwell_seconds)}s ≥{' '}
            {alert.threshold_seconds}s rule) · frame{' '}
            <code className="rounded bg-red-100 px-1 font-mono text-[10px] font-semibold">
              {alert.triggered_frame_id}
            </code>
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => onInspect(notification)}
          className="rounded-md bg-red-700 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-red-800"
        >
          Inspect incident &amp; frame
        </button>
        <button
          type="button"
          onClick={() => onDismiss(notification.key)}
          aria-label="Dismiss critical alert banner"
          className="rounded-md border border-red-200 bg-white/80 p-1.5 text-red-700 hover:bg-red-100"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
}

const AUTO_DISMISS_MS = 10000

function ToastItem({ toast: t, onInspect, onDismiss }) {
  const isSim = t.origin === 'simulation'
  const isCrit = t.severity === 'critical'
  const isSticky = isCrit && !isSim // Real CRITICAL alerts never auto-dismiss
  const [paused, setPaused] = useState(false)
  const [progress, setProgress] = useState(100)
  const remainingRef = useRef(AUTO_DISMISS_MS)
  const lastTickRef = useRef(0)

  useEffect(() => {
    if (isSticky || paused) return
    lastTickRef.current = Date.now()
    const id = setInterval(() => {
      const now = Date.now()
      remainingRef.current -= now - lastTickRef.current
      lastTickRef.current = now
      if (remainingRef.current <= 0) {
        clearInterval(id)
        onDismiss(t.toastId)
        return
      }
      setProgress((remainingRef.current / AUTO_DISMISS_MS) * 100)
    }, 100)
    return () => clearInterval(id)
  }, [isSticky, paused, onDismiss, t.toastId])

  const badge = originBadge(t.origin)
  const borderClass = isSim
    ? 'border-dashed border-amber-400 bg-[#fffdf7]'
    : isCrit
      ? 'border-red-300 bg-[#fef2f2]'
      : 'border-amber-300 bg-[#fffbeb]'
  const Icon = isSim ? AlertTriangle : ShieldAlert

  return (
    <motion.div
      initial={{ opacity: 0, y: 18, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, x: 24, scale: 0.96 }}
      transition={{ duration: 0.18 }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={`pointer-events-auto relative overflow-hidden rounded-xl border p-3 shadow-lg ${borderClass}`}
    >
      <div className="flex items-start gap-2.5">
        <span
          className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
            isSim
              ? 'bg-amber-500 text-white'
              : isCrit
                ? 'bg-red-600 text-white'
                : 'bg-amber-600 text-white'
          }`}
        >
          <Icon className="h-3.5 w-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`text-[10px] font-bold uppercase tracking-wide ${
                isSticky ? 'text-red-700' : 'text-amber-800'
              }`}
            >
              {isSim ? 'Simulation Alert' : `${t.severity} Alert`}
            </span>
            <span
              className={`rounded border px-1.5 py-0.5 text-[8.5px] font-semibold ${badge.className}`}
            >
              {badge.label}
            </span>
            {isSticky && (
              <span className="text-[8.5px] font-semibold text-red-700/80">PINNED</span>
            )}
          </div>
          <p className="mt-0.5 text-[12px] font-semibold text-[#1a1d1e]">
            {formatIncidentTitle(t.alert)}
          </p>
          <p className="mt-0.5 text-[10.5px] text-[#575248]">
            {formatZone(t.alert.zone)} · frame{' '}
            <code className="font-mono text-[#1b4d3e]">{t.alert.triggered_frame_id}</code>
          </p>
          <div className="mt-2 flex items-center gap-2">
            <button
              type="button"
              onClick={() => onInspect(t)}
              className={`rounded px-2 py-1 text-[10.5px] font-semibold text-white ${
                isSticky ? 'bg-red-700 hover:bg-red-800' : 'bg-[#1b4d3e] hover:bg-[#143a2e]'
              }`}
            >
              Inspect frame
            </button>
            <button
              type="button"
              onClick={() => onDismiss(t.toastId)}
              className="text-[10.5px] font-medium text-[#6e685e] hover:text-[#1a1d1e]"
            >
              {isSticky ? 'Acknowledge' : 'Dismiss'}
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onDismiss(t.toastId)}
          aria-label="Close notification"
          className="text-[#6e685e] hover:text-[#1a1d1e]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      {!isSticky && (
        <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-amber-200/60">
          <div
            className="h-full bg-amber-500 transition-[width] duration-100 ease-linear"
            style={{ width: `${Math.max(0, Math.min(100, progress))}%` }}
          />
        </div>
      )}
    </motion.div>
  )
}

export function NotificationToasts({ toasts, onInspect, onDismiss }) {
  if (!toasts.length) return null

  return (
    <div
      aria-live="assertive"
      aria-atomic="false"
      className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[calc(100vw-2rem)] max-w-[360px] flex-col gap-2"
    >
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <ToastItem key={t.toastId} toast={t} onInspect={onInspect} onDismiss={onDismiss} />
        ))}
      </AnimatePresence>
    </div>
  )
}
