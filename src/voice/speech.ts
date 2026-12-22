/** Thin wrapper over the browser's speech APIs. Safe to import and call where they do not exist. */

// Minimal local types: the DOM lib does not reliably include speech recognition.
interface RecognitionResult { readonly isFinal: boolean; readonly length: number; readonly [i: number]: { readonly transcript: string } | undefined }
interface RecognitionEvent { readonly results: { readonly length: number; readonly [i: number]: RecognitionResult | undefined } }
interface Recognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  onresult: ((e: RecognitionEvent) => void) | null
  onerror: ((e: { readonly error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}
type RecognitionConstructor = new () => Recognition

export type EndReason = 'done' | 'no-speech' | 'not-allowed' | 'network' | 'error'
export interface ListenCallbacks {
  onPartial(t: string): void
  onFinal(t: string): void
  onEnd(reason: EndReason): void
}

/** Some Android versions never send `end`. This is how long to wait for it. */
const END_TIMEOUT_MS = 1200

function recognitionConstructor(): RecognitionConstructor | undefined {
  if (typeof window === 'undefined') return undefined
  const w = window as unknown as { SpeechRecognition?: RecognitionConstructor; webkitSpeechRecognition?: RecognitionConstructor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

export function speechSupported(): boolean {
  return recognitionConstructor() !== undefined
}

/** Android Chrome repeats itself: each result can hold everything said so far. Keep the longest, join only what is new. */
function transcriptOf(e: RecognitionEvent): string {
  let text = ''
  for (let i = 0; i < e.results.length; i++) {
    const part = (e.results[i]?.[0]?.transcript ?? '').trim()
    if (!part) continue
    const a = text.toLowerCase()
    const b = part.toLowerCase()
    if (b === a || b.startsWith(`${a} `) || !a) text = part
    else if (!a.startsWith(`${b} `)) text += ` ${part}`
  }
  return text
}

export function listen(cb: ListenCallbacks): { stop(): void; cancel(): void } {
  let ended = false
  let stopped = false
  let text = ''
  let timer: ReturnType<typeof setTimeout> | undefined
  let rec: Recognition | undefined

  const finish = (reason: EndReason) => {
    if (ended) return
    ended = true
    clearTimeout(timer)
    if (rec) rec.onresult = rec.onerror = rec.onend = null
    // The final text is sent here, once, because earlier "final" results may still grow.
    // Text that was heard but never marked final counts too.
    // After a failure the text may be cut short, so nothing is logged from it.
    const usable = text && (reason === 'done' || reason === 'no-speech')
    if (usable) cb.onFinal(text)
    cb.onEnd(usable ? 'done' : reason)
  }
  const finishSoon = () => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      const r = rec
      finish(stopped ? 'done' : 'no-speech')
      try { r?.abort() } catch { /* already stopped */ }
    }, END_TIMEOUT_MS)
  }

  const Ctor = recognitionConstructor()
  try {
    if (!Ctor) throw new Error('Speech recognition is not available')
    rec = new Ctor()
    rec.lang = 'en-US'
    rec.continuous = false
    rec.interimResults = true
    rec.maxAlternatives = 1
    rec.onresult = (e) => {
      const heard = transcriptOf(e)
      if (!heard) return
      if (heard !== text) { text = heard; cb.onPartial(text) }
      if (e.results[e.results.length - 1]?.isFinal) finishSoon()
      else clearTimeout(timer)
    }
    rec.onerror = ({ error }) => {
      if (error === 'not-allowed' || error === 'service-not-allowed') finish('not-allowed')
      else if (error === 'no-speech' || error === 'network') finish(error)
      else finish(error === 'aborted' && stopped ? 'done' : 'error')
    }
    rec.onend = () => finish(stopped ? 'done' : 'no-speech')
    rec.start()
  } catch {
    // Later, so the caller has its handle before the end is reported.
    queueMicrotask(() => finish('error'))
  }

  return {
    stop() {
      if (ended || stopped) return
      stopped = true
      try { rec?.stop() } catch { /* not started */ }
      finishSoon()
    },
    /** Walk away: whatever was heard is dropped and no callback runs. */
    cancel() {
      if (ended) return
      ended = true
      clearTimeout(timer)
      if (rec) rec.onresult = rec.onerror = rec.onend = null
      try { rec?.abort() } catch { /* not started */ }
    },
  }
}

export function speak(text: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') return
  try {
    window.speechSynthesis.cancel()
    if (!text.trim()) return
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = 'en-US'
    window.speechSynthesis.speak(utterance)
  } catch { /* speech is a bonus: the text is on screen */ }
}
