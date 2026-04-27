import type { AppLocale } from '../types'

/** BCP-47 或 `app.getLocale()` 形式 → 应用内语言 */
export function resolveLocaleFromTag(tag: string | undefined | null): AppLocale {
  const t = (tag ?? 'en').toLowerCase()
  if (t.startsWith('zh')) return 'zh'
  return 'en'
}
