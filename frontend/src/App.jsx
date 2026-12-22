import { useEffect, useState } from 'react'

export default function App() {
  const [health, setHealth] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    async function checkHealth() {
      try {
        const res = await fetch('/api/health')
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`)
        }
        const data = await res.json()
        if (active) {
          setHealth(data)
          setError(null)
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to reach backend')
        }
      } finally {
        if (active) {
          setLoading(false)
        }
      }
    }
    checkHealth()
    return () => {
      active = false
    }
  }, [])

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto max-w-4xl px-6 py-12">
        <header className="mb-10 border-b border-slate-800 pb-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-sky-400">
                FlytBase Assignment Prototype
              </p>
              <h1 className="mt-1 text-3xl font-semibold tracking-tight text-white">
                DroneWatch AI
              </h1>
              <p className="mt-2 text-sm text-slate-400">
                Drone Security Analyst Agent — Milestone 1 deployable skeleton
              </p>
            </div>
            <span
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${
                loading
                  ? 'border-slate-700 bg-slate-900 text-slate-300'
                  : health
                    ? 'border-emerald-700/60 bg-emerald-950/60 text-emerald-300'
                    : 'border-rose-700/60 bg-rose-950/60 text-rose-300'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  loading ? 'bg-slate-400' : health ? 'bg-emerald-400' : 'bg-rose-400'
                }`}
              />
              {loading ? 'Checking API…' : health ? 'Backend Healthy' : 'Backend Unreachable'}
            </span>
          </div>
        </header>

        <main className="grid gap-6 md:grid-cols-2">
          <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-6">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
              System Health (/api/health)
            </h2>
            {loading && <p className="mt-4 text-sm text-slate-400">Loading status…</p>}
            {error && (
              <p className="mt-4 rounded-lg border border-rose-800 bg-rose-950/50 p-3 text-sm text-rose-300">
                Error contacting backend: {error}
              </p>
            )}
            {health && (
              <dl className="mt-4 space-y-2 text-sm">
                <div className="flex justify-between gap-4 border-b border-slate-800/80 pb-2">
                  <dt className="text-slate-400">Service</dt>
                  <dd className="font-medium text-white">
                    {health.service} v{health.version}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-slate-800/80 pb-2">
                  <dt className="text-slate-400">Environment</dt>
                  <dd className="font-mono text-xs text-sky-300">{health.environment}</dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-slate-800/80 pb-2">
                  <dt className="text-slate-400">Timezone</dt>
                  <dd className="font-mono text-xs text-slate-200">{health.timezone}</dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-slate-800/80 pb-2">
                  <dt className="text-slate-400">AI Analyst</dt>
                  <dd className="text-slate-200">
                    {health.ai_configured ? 'Configured' : 'Not configured (rule-only)'}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-400">Server Time</dt>
                  <dd className="font-mono text-xs text-slate-300">{health.timestamp}</dd>
                </div>
              </dl>
            )}
          </section>

          <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-6">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
              Configured Deterministic Thresholds
            </h2>
            <p className="mt-2 text-xs text-slate-400">
              All alerts are decided by deterministic rules—never by the LLM.
            </p>
            {health?.thresholds ? (
              <dl className="mt-4 space-y-2 text-sm">
                <div className="flex justify-between gap-4 border-b border-slate-800/80 pb-2">
                  <dt className="text-slate-400">Loitering Alert</dt>
                  <dd className="font-mono text-amber-300">
                    {health.thresholds.loitering_seconds} s
                  </dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-slate-800/80 pb-2">
                  <dt className="text-slate-400">Blocked Emergency Exit</dt>
                  <dd className="font-mono text-amber-300">
                    {health.thresholds.blocked_exit_seconds} s
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-400">Presence Gap Cutoff</dt>
                  <dd className="font-mono text-slate-200">
                    {health.thresholds.presence_gap_seconds} s
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="mt-4 text-sm text-slate-500">Waiting for backend configuration…</p>
            )}
          </section>
        </main>

        <section className="mt-6 rounded-xl border border-slate-800 bg-slate-900/40 p-6">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
            Pipeline Modules Ready
          </h2>
          <p className="mt-2 text-sm text-slate-400">
            Milestone 1 provides the deployed skeleton and modular backend layout. Milestone 2
            will add simulated telemetry &amp; frames, SQLite frame-by-frame indexing, visit
            tracking, loitering &amp; blocked-exit alerts, search, and tests.
          </p>
        </section>
      </div>
    </div>
  )
}
