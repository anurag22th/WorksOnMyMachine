import React, { createContext, useContext, useState } from 'react'
import { LANGUAGES, getLanguage, storeLanguage, t } from '../i18n'

const LanguageContext = createContext(null)

export function LanguageProvider({ children }) {
  const [lang, setLang] = useState(getLanguage)
  const changeLanguage = (code) => {
    storeLanguage(code)
    setLang(code)
  }
  return <LanguageContext.Provider value={{ lang, changeLanguage }}>{children}</LanguageContext.Provider>
}

export const useLanguage = () => useContext(LanguageContext)

export function LanguageSwitcher({ className = '' }) {
  const { lang, changeLanguage } = useLanguage()
  return (
    <select
      className={`lang-switcher ${className}`}
      value={lang}
      onChange={(e) => changeLanguage(e.target.value)}
      aria-label={t('Language')}
    >
      {LANGUAGES.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
    </select>
  )
}
