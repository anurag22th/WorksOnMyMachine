// Lightweight translations: English text is the key, so anything untranslated falls back to English.
import hi from './hi.json'
import mr from './mr.json'

export const LANGUAGES = [
  ['en', 'English'],
  ['hi', 'हिन्दी'],
  ['mr', 'मराठी'],
]

const DICTIONARIES = { hi, mr }
const STORAGE_KEY = 'scholarone_lang'

let current = 'en'
try {
  const saved = localStorage.getItem(STORAGE_KEY)
  if (LANGUAGES.some(([code]) => code === saved)) current = saved
} catch {
  // storage unavailable
}
if (typeof document !== 'undefined') document.documentElement.lang = current

export const getLanguage = () => current

export function storeLanguage(code) {
  current = code
  document.documentElement.lang = code
  try {
    localStorage.setItem(STORAGE_KEY, code)
  } catch {
    // storage unavailable
  }
}

export const getLocale = () => `${current}-IN`

// t('Due in {n} days', { n: 3 })
export function t(text, values) {
  if (typeof text !== 'string') return text
  const [, lead, core, trail] = text.match(/^(\s*)([\s\S]*?)(\s*)$/)
  let out = DICTIONARIES[current]?.[core] ?? core
  if (values) out = out.replace(/\{(\w+)\}/g, (match, name) => values[name] ?? match)
  return lead + out + trail
}
