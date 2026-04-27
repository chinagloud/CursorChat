import i18n from 'i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import { initReactI18next } from 'react-i18next'
import { en } from './en'
import { zh } from './zh'

void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: { en: { translation: en }, zh: { translation: zh } },
    fallbackLng: 'en',
    supportedLngs: ['en', 'zh'],
    load: 'languageOnly',
    nonExplicitSupportedLngs: true,
    interpolation: { escapeValue: false },
    detection: {
      order: ['navigator', 'htmlTag'],
      caches: [] as const,
    },
  })

i18n.on('languageChanged', (lng) => {
  if (typeof document !== 'undefined') {
    const htmlLang = String(lng).toLowerCase().startsWith('zh') ? 'zh-Hans' : 'en'
    document.documentElement.lang = htmlLang
  }
})
if (typeof document !== 'undefined') {
  const initial = (i18n.resolvedLanguage ?? 'en').toString()
  document.documentElement.lang = initial.toLowerCase().startsWith('zh') ? 'zh-Hans' : 'en'
}

export default i18n
