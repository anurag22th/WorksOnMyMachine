// Voice input and read-aloud using the browser's Web Speech API.

export const Recognition = typeof window !== 'undefined'
  ? window.SpeechRecognition || window.webkitSpeechRecognition
  : undefined

export const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window

// Remove markdown and link addresses so they are not read out.
export function toSpokenText(text) {
  return text
    .replace(/\[([^\]]+)\]\(https?:\/\/[^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\*+|`|^\s*#+\s*|📎/gm, '')
    .replace(/(^|\s)_([^_]+)_(?!\w)/g, '$1$2')
    .replace(/^\s*[-•]\s+/gm, '')
}

// Some browsers cut off long utterances, so speak one sentence-sized piece at a time.
export function splitForSpeech(text, limit = 180) {
  const parts = []
  for (const sentence of text.split(/(?<=[.!?।])\s+|\n+/)) {
    let rest = sentence.trim()
    while (rest.length > limit) {
      const space = rest.lastIndexOf(' ', limit)
      const cut = space > 0 ? space : limit
      parts.push(rest.slice(0, cut))
      rest = rest.slice(cut).trim()
    }
    if (rest) parts.push(rest)
  }
  return parts
}

// Marathi voices are often missing; a Hindi voice can read the same script.
function pickVoice(lang) {
  const voices = window.speechSynthesis.getVoices()
  const find = (code) => voices.find((v) => v.lang.replace('_', '-') === code)
    || voices.find((v) => v.lang.startsWith(code.slice(0, 2)))
  return find(lang) || (lang === 'mr-IN' ? find('hi-IN') : undefined)
}

export function speak(text, locale, onDone) {
  window.speechSynthesis.cancel()
  const spoken = toSpokenText(text)
  const lang = /[\u0900-\u097F]/.test(spoken) && locale === 'en-IN' ? 'hi-IN' : locale
  const voice = pickVoice(lang)
  const parts = splitForSpeech(spoken)
  if (!parts.length) return onDone()
  parts.forEach((part, i) => {
    const utterance = new window.SpeechSynthesisUtterance(part)
    utterance.lang = voice?.lang || lang
    if (voice) utterance.voice = voice
    if (i === parts.length - 1) utterance.onend = onDone
    utterance.onerror = onDone
    window.speechSynthesis.speak(utterance)
  })
}

export const stopSpeaking = () => { if (canSpeak) window.speechSynthesis.cancel() }
