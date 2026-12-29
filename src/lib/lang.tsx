import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Lang } from './data'

export const LANGS: { value: Lang; label: string }[] = [
  { value: 'en', label: 'English' }, { value: 'hi', label: 'हिन्दी' }, { value: 'ta', label: 'தமிழ்' }, { value: 'as', label: 'অসমীয়া' },
]
const read = (): Lang => { try { return (localStorage.getItem('ids.lang') as Lang) || 'en' } catch { return 'en' } }
const LangCtx = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({ lang: 'en', setLang: () => {} })
export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, set] = useState<Lang>(read)
  useEffect(() => { document.documentElement.lang = lang }, [lang])
  const setLang = (l: Lang) => { set(l); try { localStorage.setItem('ids.lang', l) } catch { /* storage unavailable */ } }
  return <LangCtx.Provider value={{ lang, setLang }}>{children}</LangCtx.Provider>
}
export const useLang = () => useContext(LangCtx)
