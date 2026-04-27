import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

type Props = {
  paths: string[]
}

export function UserEmbeddedImages({ paths }: Props) {
  const { t } = useTranslation()
  const [byPath, setByPath] = useState<Record<string, string>>({})
  const [failed, setFailed] = useState<Set<string>>(() => new Set())

  useEffect(() => {
    let cancelled = false
    setByPath({})
    setFailed(new Set())
    void (async () => {
      const next: Record<string, string> = {}
      const bad = new Set<string>()
      for (const p of paths) {
        const dataUrl = await window.api.readImageDataUrl(p)
        if (cancelled) return
        if (dataUrl) next[p] = dataUrl
        else bad.add(p)
      }
      if (!cancelled) {
        setByPath(next)
        setFailed(bad)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [paths])

  return (
    <div className="user-embedded-images">
      {paths.map((p) => {
        const src = byPath[p]
        if (failed.has(p)) {
          return (
            <div key={p} className="user-image-fail hint" title={p}>
              {t('images.loadFail')}
              <div className="mono-inline user-image-path">{p}</div>
            </div>
          )
        }
        if (!src) {
          return (
            <div key={p} className="user-image-loading hint">
              {t('images.loading')}
            </div>
          )
        }
        return <img key={p} src={src} alt="" className="user-embedded-img" title={p} />
      })}
    </div>
  )
}
