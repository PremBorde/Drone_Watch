import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchVoiceStatus, synthesizeSpeechBlob, transcribeAudioBlob } from '../api.js'

const MAX_RECORD_MS = 30000 // 30s cap to keep local audio fast and safe

export function useVoiceControls({ onTranscribed }) {
  const [voiceStatus, setVoiceStatus] = useState({ stt_available: false, tts_available: false })
  const [recording, setRecording] = useState(false)
  const [transcribing, setTranscribing] = useState(false)
  const [speakingMsgId, setSpeakingMsgId] = useState(null)
  const [loadingSpeechId, setLoadingSpeechId] = useState(null)
  const [autoSpeak, setAutoSpeak] = useState(false)
  const [voiceError, setVoiceError] = useState(null)

  const mediaRecorderRef = useRef(null)
  const streamRef = useRef(null)
  const chunksRef = useRef([])
  const recordTimerRef = useRef(null)
  const audioRef = useRef(null)
  const audioUrlRef = useRef(null)

  useEffect(() => {
    let active = true
    fetchVoiceStatus()
      .then((res) => {
        if (active && res) {
          setVoiceStatus({
            stt_available: Boolean(res.stt_available),
            tts_available: Boolean(res.tts_available),
          })
        }
      })
      .catch(() => {
        // Optional feature: leave disabled silently if unavailable
      })
    return () => {
      active = false
      if (recordTimerRef.current) clearTimeout(recordTimerRef.current)
      streamRef.current?.getTracks().forEach((t) => t.stop())
      audioRef.current?.pause()
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current)
    }
  }, [])

  const stopPlayback = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.currentTime = 0
      audioRef.current = null
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current)
      audioUrlRef.current = null
    }
    setSpeakingMsgId(null)
  }, [])

  const stopRecording = useCallback(() => {
    if (recordTimerRef.current) {
      clearTimeout(recordTimerRef.current)
      recordTimerRef.current = null
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop()
    }
    setRecording(false)
  }, [])

  const startRecording = useCallback(async () => {
    setVoiceError(null)
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setVoiceError('Microphone recording is not supported in this browser.')
      return
    }
    stopPlayback()
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      chunksRef.current = []
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : ''
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      mediaRecorderRef.current = recorder

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data)
      }
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop())
        streamRef.current = null
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' })
        chunksRef.current = []
        if (blob.size < 400) {
          setVoiceError('Recording was too short. Please try again.')
          return
        }
        setTranscribing(true)
        try {
          const ext = blob.type.includes('ogg') ? 'ogg' : blob.type.includes('mp4') ? 'm4a' : 'webm'
          const res = await transcribeAudioBlob(blob, `recording.${ext}`)
          const text = (res?.text || '').trim()
          if (!text) {
            setVoiceError('No speech detected. Please speak clearly and try again.')
          } else {
            onTranscribed?.(text)
          }
        } catch (err) {
          setVoiceError(err instanceof Error ? err.message : 'Local transcription failed.')
        } finally {
          setTranscribing(false)
        }
      }

      recorder.start()
      setRecording(true)
      recordTimerRef.current = setTimeout(() => {
        stopRecording()
      }, MAX_RECORD_MS)
    } catch (err) {
      const msg =
        err?.name === 'NotAllowedError'
          ? 'Microphone permission denied. Allow mic access in your browser to use voice input.'
          : err instanceof Error
            ? err.message
            : 'Unable to access microphone.'
      setVoiceError(msg)
      setRecording(false)
    }
  }, [onTranscribed, stopPlayback, stopRecording])

  const speakText = useCallback(
    async (msgId, text) => {
      if (!voiceStatus.tts_available || !text) return
      setVoiceError(null)
      stopPlayback()
      setLoadingSpeechId(msgId)
      try {
        const blob = await synthesizeSpeechBlob(text)
        const url = URL.createObjectURL(blob)
        audioUrlRef.current = url
        const audio = new Audio(url)
        audioRef.current = audio
        audio.onended = () => stopPlayback()
        audio.onerror = () => {
          stopPlayback()
          setVoiceError('Unable to play synthesized audio.')
        }
        setSpeakingMsgId(msgId)
        await audio.play()
      } catch (err) {
        stopPlayback()
        setVoiceError(err instanceof Error ? err.message : 'Local speech synthesis failed.')
      } finally {
        setLoadingSpeechId(null)
      }
    },
    [stopPlayback, voiceStatus.tts_available],
  )

  return {
    sttAvailable: voiceStatus.stt_available,
    ttsAvailable: voiceStatus.tts_available,
    recording,
    transcribing,
    speakingMsgId,
    loadingSpeechId,
    autoSpeak,
    setAutoSpeak,
    voiceError,
    setVoiceError,
    startRecording,
    stopRecording,
    speakText,
    stopPlayback,
  }
}
