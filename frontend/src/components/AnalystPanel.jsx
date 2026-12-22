import { useState } from 'react'
import { askAnalyst, fetchSummary } from '../api.js'

const SAMPLE_QUESTIONS = [
  'Did the blue Ford F150 enter twice today? Cite frame IDs.',
  'Summarize the midnight main gate incident and alert frame.',
  'Was the emergency exit blocked or just passed through?',
]

function renderInline(text, keyPrefix) {
  // Safely render **bold** and `code` inline tokens without dangerouslySetInnerHTML
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
  return tokens.map((tok, i) => {
    const key = `${keyPrefix}-${i}`
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return (
        <strong key={key} className="font-semibold text-white">
          {tok.slice(2, -2)}
        </strong>
      )
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code
          key={key}
          className="break-all rounded bg-slate-800/90 px-1 py-0.5 font-mono text-[11px] text-sky-300"
        >
          {tok.slice(1, -1)}
        </code>
      )
    }
    return tok
  })
}

function SafeMarkdown({ text }) {
  if (!text) return null
  const lines = String(text).replace(/\r\n/g, '\n').split('\n')
  const blocks = []
  let listItems = []

  const flushList = () => {
    if (listItems.length > 0) {
      blocks.push(
        <ul key={`ul-${blocks.length}`} className="my-1.5 list-disc space-y-1 pl-5">
          {listItems.map((item, idx) => (
            <li key={idx} className="break-words">
              {renderInline(item, `li-${blocks.length}-${idx}`)}
            </li>
          ))}
        </ul>,
      )
      listItems = []
    }
  }

  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i]
    const trimmed = raw.trim()
    if (!trimmed) {
      flushList()
      continue
    }
    if (/^[-*]\s+/.test(trimmed)) {
      listItems.push(trimmed.replace(/^[-*]\s+/, ''))
      continue
    }
    flushList()
    blocks.push(
      <p key={`p-${i}`} className="my-1.5 break-words leading-relaxed first:mt-0 last:mb-0">
        {renderInline(trimmed, `p-${i}`)}
      </p>,
    )
  }
  flushList()

  return <div className="min-w-0 max-w-full overflow-hidden break-words">{blocks}</div>
}

export default function AnalystPanel({ selectedScenario, aiConfigured, onCiteFrame }) {
  const [question, setQuestion] = useState('')
  const [asking, setAsking] = useState(false)
  const [summarizing, setSummarizing] = useState(false)
  const [summary, setSummary] = useState(null)
  const [answer, setAnswer] = useState(null)
  const [error, setError] = useState(null)

  async function handleSummarize() {
    setSummarizing(true)
    setError(null)
    try {
      const res = await fetchSummary(selectedScenario)
      setSummary(res)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate summary')
    } finally {
      setSummarizing(false)
    }
  }

  async function handleAsk(text) {
    const q = (text ?? question).trim()
    if (!q) return
    setQuestion(q)
    setAsking(true)
    setError(null)
    try {
      const res = await askAnalyst({
        question: q,
        scenario_id: selectedScenario || null,
      })
      setAnswer(res)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI analyst request failed')
    } finally {
      setAsking(false)
    }
  }

  return (
    <section className="mt-5 min-w-0 overflow-hidden rounded-xl border border-slate-800 bg-slate-900/60 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-indigo-300">
              AI Security Analyst (Read-Only · LangGraph + Gemini)
            </h2>
            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase ${
                aiConfigured
                  ? 'border-indigo-700/70 bg-indigo-950/60 text-indigo-300'
                  : 'border-slate-700 bg-slate-800 text-slate-400'
              }`}
            >
              {aiConfigured ? 'Gemini Ready' : 'Fallback Mode (No Key)'}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Uses 3 read-only tools (search events, get evidence, summarize) and cites exact frame
            IDs. Never decides alerts.
          </p>
        </div>
        <button
          type="button"
          onClick={handleSummarize}
          disabled={summarizing}
          className="rounded-lg border border-indigo-600/70 bg-indigo-950/60 px-3 py-1.5 text-xs font-semibold text-indigo-200 hover:bg-indigo-900/60 disabled:opacity-50"
        >
          {summarizing ? 'Summarizing…' : 'One-Sentence Summary'}
        </button>
      </div>

      {summary && (
        <div className="mt-3 min-w-0 overflow-hidden rounded-lg border border-indigo-900/70 bg-slate-950/70 p-3 text-xs text-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-indigo-300">
              {summary.ai_used ? 'Gemini Summary' : 'Deterministic Fallback Summary'}
            </span>
            {summary.cited_frame_ids?.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {summary.cited_frame_ids.map((fid) => (
                  <button
                    key={fid}
                    type="button"
                    onClick={() => onCiteFrame?.(fid)}
                    className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-sky-300 hover:border-sky-500"
                  >
                    {fid}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="mt-1.5">
            <SafeMarkdown text={summary.summary} />
          </div>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault()
          handleAsk()
        }}
        className="mt-3 flex flex-wrap gap-2"
      >
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask a follow-up question (e.g., Show truck visits with frame IDs)…"
          className="min-w-[240px] flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={asking || !question.trim()}
          className="rounded-lg bg-indigo-500 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
        >
          {asking ? 'Thinking…' : 'Ask Analyst'}
        </button>
      </form>

      <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px]">
        <span className="text-slate-500">Try:</span>
        {SAMPLE_QUESTIONS.map((sq) => (
          <button
            key={sq}
            type="button"
            onClick={() => handleAsk(sq)}
            disabled={asking}
            className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-1 text-slate-300 hover:border-indigo-500 hover:text-indigo-200 disabled:opacity-50"
          >
            {sq}
          </button>
        ))}
      </div>

      {error && (
        <div className="mt-3 rounded-lg border border-rose-800 bg-rose-950/50 p-3 text-xs break-words text-rose-200">
          {error}
        </div>
      )}

      {answer && (
        <div className="mt-3 min-w-0 overflow-hidden rounded-lg border border-slate-700/80 bg-slate-950/70 p-3.5 text-xs text-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
            <span className={answer.ai_used ? 'text-indigo-300' : 'text-amber-300'}>
              {answer.ai_used
                ? `Gemini (${answer.model}) · Tools: ${answer.tools_called?.join(', ') || 'none'}`
                : 'AI Unavailable — Deterministic Fallback'}
            </span>
            {answer.cited_frame_ids?.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {answer.cited_frame_ids.map((fid) => (
                  <button
                    key={fid}
                    type="button"
                    onClick={() => onCiteFrame?.(fid)}
                    className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-sky-300 hover:border-sky-500"
                  >
                    {fid}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="mt-2">
            <SafeMarkdown text={answer.answer} />
          </div>
        </div>
      )}
    </section>
  )
}
