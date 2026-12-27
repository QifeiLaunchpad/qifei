import { useSyncExternalStore } from 'react'

export type Lang = 'en' | 'zh'
const subs = new Set<() => void>()
let lang: Lang = localStorage.lang === 'zh' || localStorage.lang === 'en' ? localStorage.lang : navigator.language.toLowerCase().startsWith('zh') ? 'zh' : 'en'
const mark = () => { document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en' }
mark()

export const getLang = () => lang
export function setLang(l: Lang) { lang = l; localStorage.lang = l; mark(); subs.forEach((f) => f()) }
/** Picks the text for the current language. Inside components, use useTr so they update on a switch. */
export const tr = <T,>(en: T, zh: T): T => (lang === 'zh' ? zh : en)
export function useTr() {
  useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, getLang)
  return tr
}
