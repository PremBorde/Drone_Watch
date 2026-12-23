import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowUp,
  ArrowUpRight,
  Bot,
  FileText,
  KeyRound,
  Loader2,
  Maximize2,
  Mic,
  MicOff,
  RotateCcw,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { askAnalyst, fetchSummary } from '../api.js'
import { useVoiceControls } from '../hooks/useVoiceControls.js'

const CUSTOM_KEY_STORAGE = 'dronewatch_reviewer_gemini_key_v1'

function loadSessionApiKey() {
  try {
    return window.sessionStorage.getItem(CUSTOM_KEY_STORAGE) || ''
  } catch {
    return ''
  }
}

const DEFAULT_PROMPTS = [
  'Did the blue Ford F150 enter twice?',
  'Summarize the midnight alert.',
  'Was the emergency exit blocked?',
]

function getSuggestedPrompts(scenarioId) {
  if (!scenarioId) return DEFAULT_PROMPTS
  if (scenarioId === 'sim-blue-f150-twice') {
    return [
      'Did the blue Ford F150 enter twice?',
      'When was the second visit?',
      'Show me the evidence for that visit.',
    ]
  }
  if (scenarioId === 'sim-midnight-loitering') {
    return [
      'Why does the midnight loitering scenario trigger an alert?',
      'What frame triggered the alert?',
      'What security rules are currently implemented?',
    ]
  }
  if (scenarioId === 'sim-blocked-exit') {
    return [
      'Why does the blocked emergency exit scenario trigger an alert?',
      'Was any vehicle just passing through?',
      'Show me the trigger frame evidence.',
    ]
  }
  if (scenarioId.startsWith('clip-')) {
    return [
      'What security rules are currently implemented?',
      'Why did this clip trigger zero alerts?',
      'Does the system detect unauthorized intrusion?',
    ]
  }
  return DEFAULT_PROMPTS
}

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

export default function AnalystPanel({
  selectedScenario,
  aiConfigured,
  onCiteFrame,
  messages: controlledMessages,
  onPushMessage,
  onClear,
  question: controlledQuestion,
  setQuestion: controlledSetQuestion,
  busy: controlledBusy,
  setBusy: controlledSetBusy,
  variant = 'compact',
  onExpand,
}) {
  const [localQuestion, setLocalQuestion] = useState('')
  const [localBusy, setLocalBusy] = useState(false)
  const [localMessages, setLocalMessages] = useState([])
  const [activeScenarioKey, setActiveScenarioKey] = useState(selectedScenario || '')
  const [customApiKey, setCustomApiKey] = useState(loadSessionApiKey)
  const [keyDraft, setKeyDraft] = useState('')
  const [showKeyBox, setShowKeyBox] = useState(false)
  const endRef = useRef(null)
  const idRef = useRef(0)

  const voice = useVoiceControls({
    onTranscribed: (transcript) => {
      setQuestion(transcript)
    },
  })

  function handleSaveKey(e) {
    e.preventDefault()
    const trimmed = keyDraft.trim()
    if (!trimmed) return
    setCustomApiKey(trimmed)
    try {
      window.sessionStorage.setItem(CUSTOM_KEY_STORAGE, trimmed)
    } catch {
      // Ignore storage errors
    }
    setKeyDraft('')
    setShowKeyBox(false)
  }

  function handleClearKey() {
    setCustomApiKey('')
    setKeyDraft('')
    try {
      window.sessionStorage.removeItem(CUSTOM_KEY_STORAGE)
    } catch {
      // Ignore storage errors
    }
  }

  const isControlled = Array.isArray(controlledMessages) && typeof onPushMessage === 'function'
  const messages = isControlled ? controlledMessages : localMessages
  const question = typeof controlledQuestion === 'string' ? controlledQuestion : localQuestion
  const setQuestion = controlledSetQuestion || setLocalQuestion
  const busy = typeof controlledBusy === 'boolean' ? controlledBusy : localBusy
  const setBusy = controlledSetBusy || setLocalBusy
  const isWorkspace = variant === 'workspace'
  const prompts = getSuggestedPrompts(selectedScenario)

  const currentScenarioKey = selectedScenario || ''
  if (!isControlled && currentScenarioKey !== activeScenarioKey) {
    setActiveScenarioKey(currentScenarioKey)
    setLocalMessages([])
    setLocalQuestion('')
  }

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [messages, busy])

  function pushMessage(msg) {
    if (isControlled) {
      onPushMessage(msg)
      return
    }
    idRef.current += 1
    setLocalMessages((prev) => [...prev, { id: idRef.current, ...msg }])
  }

  function handleClear() {
    if (onClear) {
      onClear()
      return
    }
    setLocalMessages([])
    setLocalQuestion('')
  }

  async function handleSummarize() {
    if (busy) return
    pushMessage({ role: 'user', text: 'Give me a one-sentence summary.' })
    setBusy(true)
    try {
      const res = await fetchSummary(selectedScenario, customApiKey)
      pushMessage({
        role: 'assistant',
        text: res.summary,
        cited_frame_ids: res.cited_frame_ids || [],
        meta: res.ai_used ? 'Gemini summary' : 'Deterministic summary',
      })
      if (!res.ai_used) setShowKeyBox(true)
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
      const res = await askAnalyst(
        {
          question: q,
          scenario_id: selectedScenario || null,
          history,
        },
        customApiKey,
      )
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
      if (!res.ai_used) setShowKeyBox(true)
      if (voice.autoSpeak && voice.ttsAvailable && res.answer) {
        idRef.current += 1
        voice.speakText(`auto-${idRef.current}`, res.answer)
      }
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
      id={isWorkspace ? 'analyst-workspace-panel' : 'analyst-section'}
      aria-label="Ask the analyst"
      className={`flex min-w-0 flex-col overflow-hidden rounded-lg border border-[#dbd0bd] bg-[#fafaf7] ${
        isWorkspace ? 'h-full' : ''
      }`}
    >
      {/* Header */}
      <div
        className={`flex items-center justify-between gap-2 border-b border-[#ebe3d3] ${
          isWorkspace ? 'px-5 py-3' : 'px-3.5 py-2.5'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#1b4d3e] text-[#fafaf7]">
            <Bot className="h-3.5 w-3.5" />
          </span>
          <div>
            <div className="flex items-center gap-1.5">
              <h2 className="text-[13px] font-semibold leading-tight text-[#1a1d1e]">
                {isWorkspace ? 'AI Security Analyst' : 'Analyst'}
              </h2>
              <span
                className={`h-1.5 w-1.5 rounded-full ${aiConfigured ? 'bg-[#16a34a]' : 'bg-[#c8bca6]'}`}
                title={aiConfigured ? 'Gemini connected' : 'Fallback mode'}
              />
            </div>
            <p className="text-[10.5px] text-[#6e685e]">
              {aiConfigured
                ? 'Read-only · cites frames & live rules'
                : 'Fallback mode · read-only'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {voice.ttsAvailable && (
            <button
              type="button"
              onClick={() => {
                if (voice.speakingMsgId) voice.stopPlayback()
                voice.setAutoSpeak((v) => !v)
              }}
              aria-label={voice.autoSpeak ? 'Mute voice responses' : 'Enable voice responses'}
              title={voice.autoSpeak ? 'Auto-speak ON (local Piper TTS)' : 'Auto-speak OFF'}
              className={`flex h-7 w-7 items-center justify-center rounded-md border transition ${
                voice.autoSpeak
                  ? 'border-emerald-300 bg-emerald-50 text-[#1b4d3e]'
                  : 'border-[#dbd0bd] bg-white text-[#575248] hover:bg-[#ebe3d3] hover:text-[#1b4d3e]'
              }`}
            >
              {voice.autoSpeak ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowKeyBox((v) => !v)}
            aria-label="Use your own Gemini API key"
            title={customApiKey ? 'Using your session Gemini key' : 'Add your own Gemini key (assessment fallback)'}
            className={`flex h-7 w-7 items-center justify-center rounded-md border transition ${
              customApiKey
                ? 'border-emerald-300 bg-emerald-50 text-[#1b4d3e]'
                : 'border-[#dbd0bd] bg-white text-[#575248] hover:bg-[#ebe3d3] hover:text-[#1b4d3e]'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleSummarize}
            disabled={busy}
            className="inline-flex items-center gap-1 rounded-md border border-[#dbd0bd] bg-[#f5f1e8] px-2 py-1 text-[11px] font-medium text-[#1a1d1e] hover:bg-[#ebe3d3] disabled:opacity-40"
          >
            <FileText className="h-3 w-3 text-[#1b4d3e]" />
            Summary
          </button>
          {!isWorkspace && onExpand && (
            <button
              type="button"
              onClick={onExpand}
              aria-label="Expand AI Analyst workspace"
              title="Open full AI Analyst workspace"
              className="flex h-7 w-7 items-center justify-center rounded-md border border-[#dbd0bd] bg-white text-[#575248] hover:bg-[#ebe3d3] hover:text-[#1b4d3e]"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          )}
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleClear}
              disabled={busy}
              aria-label="New conversation"
              title="New conversation"
              className="flex h-7 w-7 items-center justify-center rounded-md text-[#6e685e] hover:bg-[#ebe3d3] hover:text-[#1a1d1e] disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Assessment-only BYO Gemini API key fallback drawer */}
      {(showKeyBox || (!aiConfigured && !customApiKey)) && (
        <form
          onSubmit={handleSaveKey}
          className="border-b border-[#ebe3d3] bg-[#f5f1e8] px-3.5 py-2.5 text-[11px]"
        >
          <p className="leading-snug text-[#575248]">
            <strong className="text-[#1a1d1e]">Assessment fallback only:</strong> The demo Gemini
            API key has limited quota that expires. If it fails, enter your own Gemini key (stays
            in this browser session only, never stored or logged on the server).
          </p>
          <div className="mt-2 flex items-center gap-1.5">
            <input
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={keyDraft}
              onChange={(e) => setKeyDraft(e.target.value)}
              placeholder={customApiKey ? 'Session key active — paste new key to replace' : 'Paste Gemini API key (AIza… or AQ.…)'}
              className="min-w-0 flex-1 rounded-md border border-[#dbd0bd] bg-white px-2.5 py-1 font-mono text-[11px] text-[#1a1d1e] focus:border-[#1b4d3e] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!keyDraft.trim()}
              className="shrink-0 rounded-md bg-[#1b4d3e] px-2.5 py-1 text-[11px] font-medium text-[#fafaf7] hover:bg-[#143a2e] disabled:opacity-40"
            >
              Use key
            </button>
            {customApiKey && (
              <button
                type="button"
                onClick={handleClearKey}
                className="shrink-0 rounded-md border border-[#dbd0bd] bg-white px-2 py-1 text-[11px] font-medium text-[#575248] hover:bg-[#ebe3d3]"
              >
                Clear
              </button>
            )}
          </div>
        </form>
      )}

      {/* Chat Thread Body */}
      <div
        className={`flex-1 space-y-3 overflow-y-auto ${
          isWorkspace ? 'px-5 py-5' : 'min-h-[190px] max-h-[340px] px-3.5 py-3'
        }`}
      >
        <div className={isWorkspace ? 'mx-auto w-full max-w-3xl space-y-3' : 'space-y-3'}>
        {messages.length === 0 ? (
          <div className="flex h-full flex-col justify-between gap-4">
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#e6f0ec] text-[#1b4d3e]">
                <Bot className="h-3.5 w-3.5" />
              </span>
              <div className="rounded-xl rounded-tl-sm border border-[#ebe3d3] bg-[#f5f1e8] px-3.5 py-2.5 text-xs leading-relaxed text-[#3a3c3d]">
                Ask me about vehicle visits, deterministic security rules, alerts, or frame
                evidence. Every factual claim cites indexed frame IDs.
              </div>
            </div>

            <div className={isWorkspace ? 'grid gap-2 pl-8 sm:grid-cols-2' : 'space-y-1.5 pl-8'}>
              {prompts.map((prompt) => (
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
                    <div className="min-w-0 max-w-[88%] space-y-1.5">
                      <div className="rounded-2xl rounded-tl-sm border border-[#dbd0bd] bg-[#f5f1e8] px-3.5 py-2.5 text-xs text-[#1a1d1e]">
                        <SafeMarkdown text={m.text} />
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 px-1">
                        {voice.ttsAvailable && (
                          <button
                            type="button"
                            onClick={() =>
                              voice.speakingMsgId === m.id
                                ? voice.stopPlayback()
                                : voice.speakText(m.id, m.text)
                            }
                            disabled={voice.loadingSpeechId === m.id}
                            aria-label={voice.speakingMsgId === m.id ? 'Stop playback' : 'Play response'}
                            title={voice.speakingMsgId === m.id ? 'Stop playback' : 'Speak response locally'}
                            className="inline-flex items-center gap-1 rounded border border-[#dbd0bd] bg-white px-1.5 py-0.5 text-[10px] font-medium text-[#3a3c3d] hover:border-[#1b4d3e] hover:text-[#1b4d3e] disabled:opacity-40"
                          >
                            {voice.loadingSpeechId === m.id ? (
                              <Loader2 className="h-2.5 w-2.5 animate-spin" />
                            ) : voice.speakingMsgId === m.id ? (
                              <Square className="h-2.5 w-2.5" />
                            ) : (
                              <Volume2 className="h-2.5 w-2.5" />
                            )}
                            {voice.speakingMsgId === m.id ? 'Stop' : 'Speak'}
                          </button>
                        )}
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
      </div>

      {/* Anchored Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          handleAsk()
        }}
        className="border-t border-[#ebe3d3] bg-[#fafaf7] p-3"
      >
        {(voice.voiceError || voice.recording || voice.transcribing) && (
          <div
            className={`mb-2 flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-[10.5px] ${
              isWorkspace ? 'mx-auto max-w-3xl' : ''
            } ${
              voice.voiceError
                ? 'border-red-200 bg-red-50 text-red-800'
                : 'border-[#cbe0d7] bg-[#e6f0ec] text-[#143a2e]'
            }`}
          >
            <span className="flex items-center gap-1.5">
              {voice.recording && <span className="h-2 w-2 animate-pulse rounded-full bg-red-600" />}
              {voice.transcribing && <Loader2 className="h-3 w-3 animate-spin" />}
              {voice.voiceError
                ? voice.voiceError
                : voice.recording
                  ? 'Listening… click mic to stop and transcribe locally.'
                  : 'Transcribing locally with Faster-Whisper…'}
            </span>
            {voice.voiceError && (
              <button
                type="button"
                onClick={() => voice.setVoiceError(null)}
                className="font-semibold underline"
              >
                Dismiss
              </button>
            )}
          </div>
        )}
        <div
          className={`flex items-center gap-2 rounded-full border border-[#dbd0bd] bg-white py-1.5 pl-4 pr-1.5 focus-within:border-[#1b4d3e] ${
            isWorkspace ? 'mx-auto max-w-3xl' : ''
          }`}
        >
          <label htmlFor={isWorkspace ? 'analyst-ws-question' : 'analyst-question'} className="sr-only">
            Ask a question
          </label>
          <input
            id={isWorkspace ? 'analyst-ws-question' : 'analyst-question'}
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={voice.transcribing ? 'Transcribing speech…' : 'Message analyst…'}
            className="min-w-0 flex-1 bg-transparent text-xs text-[#1a1d1e] placeholder-[#6e685e] focus:outline-none"
          />
          {voice.sttAvailable && (
            <button
              type="button"
              disabled={busy || voice.transcribing}
              onClick={() => (voice.recording ? voice.stopRecording() : voice.startRecording())}
              aria-label={voice.recording ? 'Stop recording' : 'Record voice question'}
              title={voice.recording ? 'Stop recording' : 'Speak question (offline Faster-Whisper)'}
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition disabled:opacity-40 ${
                voice.recording
                  ? 'border-red-600 bg-red-600 text-white'
                  : 'border-[#dbd0bd] bg-[#f5f1e8] text-[#1b4d3e] hover:bg-[#ebe3d3]'
              }`}
            >
              {voice.recording ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
            </button>
          )}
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
