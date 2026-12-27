import { useSyncExternalStore } from 'react'

export type Lang = 'en' | 'zh'
const subs = new Set<() => void>()
/** Chinese unless the visitor picked English before. */
let lang: Lang = localStorage.lang === 'en' ? 'en' : 'zh'
const mark = () => {
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'
  document.title = lang === 'zh' ? '起飞 Qifei：X Layer 代币发射平台' : 'Qifei 起飞: token launchpad on X Layer'
}
mark()

export const getLang = () => lang
export function setLang(l: Lang) { lang = l; localStorage.lang = l; mark(); subs.forEach((f) => f()) }
/** Picks the text for the current language. Inside components, use useTr so they update on a switch. */
export const tr = <T,>(en: T, zh: T): T => (lang === 'zh' ? zh : en)
export function useTr() {
  useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, getLang)
  return tr
}
