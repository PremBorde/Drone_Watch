import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowUp, ArrowUpRight, Bot, FileText, RotateCcw } from 'lucide-react'
import { askAnalyst, fetchSummary } from '../api.js'

const SUGGESTED_PROMPTS = [
  'Did the blue Ford F150 enter twice?',
  'Summarize the midnight alert.',
  'Was the emergency exit blocked?',
]

function renderInline(text, keyPrefix) {
  const tokens = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g)
  return tokens.map((tok, i) => {
    const key = `${keyPrefix}-${i}`
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return (
        <strong key={key} className="font-semibold text-[#1a1d1e]">
          {tok.slice(2, -2)}
        </strong>
      )
    }
    if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
      return (
        <em key={key} className="italic text-[#6e685e]">
          {tok.slice(1, -1)}
        </em>
      )
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code
          key={key}
          className="break-all rounded bg-[#ebe3d3]/80 px-1 py-0.5 font-mono text-[11px] text-[#1b4d3e]"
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
        <ul key={`ul-${blocks.length}`} className="my-1.5 list-disc space-y-1 pl-4">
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
    const trimmed = lines[i].trim()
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
  const [busy, setBusy] = useState(false)
  const [messages, setMessages] = useState([])
  const [activeScenarioKey, setActiveScenarioKey] = useState(selectedScenario || '')
  const endRef = useRef(null)
  const idRef = useRef(0)

  const currentScenarioKey = selectedScenario || ''
  if (currentScenarioKey !== activeScenarioKey) {
    setActiveScenarioKey(currentScenarioKey)
    setMessages([])
    setQuestion('')
  }

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [messages, busy])

  function pushMessage(msg) {
    idRef.current += 1
    setMessages((prev) => [...prev, { id: idRef.current, ...msg }])
  }

  async function handleSummarize() {
    if (busy) return
    pushMessage({ role: 'user', text: 'Give me a one-sentence summary.' })
    setBusy(true)
    try {
      const res = await fetchSummary(selectedScenario)
      pushMessage({
        role: 'assistant',
        text: res.summary,
        cited_frame_ids: res.cited_frame_ids || [],
        meta: res.ai_used ? 'Gemini summary' : 'Deterministic summary',
      })
    } catch (err) {
      pushMessage({
        role: 'error',
        text: err instanceof Error ? err.message : 'Unable to generate summary.',
      })
    } finally {
      setBusy(false)
    }
  }

  async function handleAsk(text) {
    const q = (text ?? question).trim()
    if (!q || busy) return
    const history = messages
      .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.text)
      .slice(-8)
      .map((m) => ({
        role: m.role,
        content: String(m.text).slice(0, 1000),
      }))
    setQuestion('')
    pushMessage({ role: 'user', text: q })
    setBusy(true)
    try {
      const res = await askAnalyst({
        question: q,
        scenario_id: selectedScenario || null,
        history,
      })
      pushMessage({
        role: 'assistant',
        text: res.answer,
        cited_frame_ids: res.cited_frame_ids || [],
        meta: res.ai_used
          ? res.tools_called?.length
            ? `Read via ${res.tools_called.join(', ')}`
            : 'Gemini'
          : 'Fallback mode',
      })
    } catch (err) {
      pushMessage({
        role: 'error',
        text: err instanceof Error ? err.message : 'Analyst request failed.',
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section
      id="analyst-section"
      aria-label="Ask the analyst"
      className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-[#dbd0bd] bg-[#fafaf7]"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[#ebe3d3] px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1b4d3e] text-[#fafaf7]">
            <Bot className="h-4 w-4" />
          </span>
          <div>
            <div className="flex items-center gap-1.5">
              <h2 className="text-sm font-semibold leading-tight text-[#1a1d1e]">Analyst</h2>
              <span
                className={`h-1.5 w-1.5 rounded-full ${aiConfigured ? 'bg-[#16a34a]' : 'bg-[#c8bca6]'}`}
                title={aiConfigured ? 'Gemini connected' : 'Fallback mode'}
              />
            </div>
            <p className="text-[11px] text-[#6e685e]">
              {aiConfigured ? 'Read-only · cites frames' : 'Fallback mode · read-only'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleSummarize}
            disabled={busy}
            className="inline-flex items-center gap-1 rounded-full border border-[#dbd0bd] bg-[#f5f1e8] px-2.5 py-1 text-[11px] font-medium text-[#1a1d1e] hover:bg-[#ebe3d3] disabled:opacity-40"
          >
            <FileText className="h-3 w-3 text-[#1b4d3e]" />
            Summary
          </button>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => setMessages([])}
              disabled={busy}
              aria-label="Clear conversation"
              title="Clear conversation"
              className="flex h-7 w-7 items-center justify-center rounded-full text-[#6e685e] hover:bg-[#ebe3d3] hover:text-[#1a1d1e] disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Chat Thread Body */}
      <div className="min-h-[190px] max-h-[340px] flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#e6f0ec] text-[#1b4d3e]">
                <Bot className="h-3.5 w-3.5" />
              </span>
              <div className="rounded-2xl rounded-tl-sm border border-[#ebe3d3] bg-[#f5f1e8] px-3.5 py-2.5 text-xs leading-relaxed text-[#3a3c3d]">
                Ask me about vehicle visits, alerts, or frame evidence. Every claim links back to
                an indexed frame ID.
              </div>
            </div>

            <div className="space-y-1.5 pl-8">
              {SUGGESTED_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => handleAsk(prompt)}
                  disabled={busy}
                  className="group flex w-full items-center justify-between gap-2 rounded-lg border border-[#dbd0bd] bg-white px-3 py-2 text-left text-xs font-medium text-[#3a3c3d] hover:border-[#1b4d3e]/50 hover:bg-[#f5f1e8] hover:text-[#1a1d1e] disabled:opacity-40"
                >
                  <span>{prompt}</span>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#a39782] transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#1b4d3e]" />
                </button>
              ))}
            </div>
          </div>
        ) : (
          <AnimatePresence initial={false}>
            {messages.map((m) => (
              <motion.div
                key={m.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className={m.role === 'user' ? 'flex justify-end' : 'flex items-start gap-2.5'}
              >
                {m.role === 'user' ? (
                  <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-[#1b4d3e] px-3.5 py-2 text-xs leading-relaxed text-[#fafaf7]">
                    {m.text}
                  </div>
                ) : m.role === 'error' ? (
                  <>
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-700">
                      <Bot className="h-3.5 w-3.5" />
                    </span>
                    <div className="max-w-[88%] rounded-2xl rounded-tl-sm border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-800">
                      {m.text}
                    </div>
                  </>
                ) : (
                  <>
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#e6f0ec] text-[#1b4d3e]">
                      <Bot className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0 max-w-[88%] space-y-2">
                      <div className="rounded-2xl rounded-tl-sm border border-[#dbd0bd] bg-[#f5f1e8] px-3.5 py-2.5 text-xs text-[#1a1d1e]">
                        <SafeMarkdown text={m.text} />
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 px-1">
                        {m.meta && (
                          <span className="text-[10px] font-medium text-[#6e685e]">{m.meta}</span>
                        )}
                        {m.cited_frame_ids?.length > 0 &&
                          m.cited_frame_ids.map((fid) => (
                            <button
                              key={fid}
                              type="button"
                              onClick={() => onCiteFrame?.(fid)}
                              className="rounded border border-[#dbd0bd] bg-white px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#1b4d3e] hover:border-[#1b4d3e] hover:bg-[#e6f0ec]"
                            >
                              {fid}
                            </button>
                          ))}
                      </div>
                    </div>
                  </>
                )}
              </motion.div>
            ))}
          </AnimatePresence>
        )}

        {busy && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex items-center gap-2.5"
          >
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#e6f0ec] text-[#1b4d3e]">
              <Bot className="h-3.5 w-3.5" />
            </span>
            <div className="flex items-center gap-1 rounded-2xl rounded-tl-sm border border-[#ebe3d3] bg-[#f5f1e8] px-3.5 py-2.5">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#1b4d3e]/70" />
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#1b4d3e]/50 [animation-delay:150ms]" />
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#1b4d3e]/30 [animation-delay:300ms]" />
            </div>
          </motion.div>
        )}

        <div ref={endRef} />
      </div>

      {/* Anchored Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          handleAsk()
        }}
        className="border-t border-[#ebe3d3] bg-[#fafaf7] p-3"
      >
        <div className="flex items-center gap-2 rounded-full border border-[#dbd0bd] bg-white py-1.5 pl-4 pr-1.5 focus-within:border-[#1b4d3e]">
          <label htmlFor="analyst-question" className="sr-only">
            Ask a question
          </label>
          <input
            id="analyst-question"
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Message analyst…"
            className="min-w-0 flex-1 bg-transparent text-xs text-[#1a1d1e] placeholder-[#6e685e] focus:outline-none"
          />
          <button
            type="submit"
            disabled={busy || !question.trim()}
            aria-label="Send message"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#1b4d3e] text-[#fafaf7] hover:bg-[#143a2e] disabled:bg-[#ebe3d3] disabled:text-[#a39782]"
          >
            <ArrowUp className="h-3.5 w-3.5" />
          </button>
        </div>
      </form>
    </section>
  )
}
