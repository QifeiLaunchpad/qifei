import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTr } from './i18n'
import { DEPLOYED, INDEXER, isFake, isOfficial } from './config'
import { ago, api, fetchTokens, fmt, money, usePoll, type Stats, type Token } from './lib'

export function Avatar({ t, size = 44 }: { t: { symbol: string; meta: { image?: string } }; size?: number }) {
  return t.meta.image ? <img className="av" src={t.meta.image} alt="" width={size} height={size} />
    : <span className="av" style={{ width: size, height: size, fontSize: size * 0.38 }}>{t.symbol.slice(0, 2).toUpperCase()}</span>
}
export function Spark({ pts }: { pts: number[] }) {
  if (pts.length < 2) return <span className="mute">–</span>
  const lo = Math.min(...pts), hi = Math.max(...pts), k = hi - lo || 1
  const d = pts.map((p, i) => `${(i / (pts.length - 1)) * 96 + 2},${30 - ((p - lo) / k) * 26}`).join(' ')
  return <svg className={pts.at(-1)! >= pts[0] ? 'up' : 'down'} width="100" height="34" aria-hidden="true"><polyline points={d} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" /></svg>
}
export const Change = ({ v }: { v?: number }) => v === undefined ? <span className="mute">–</span> : <span className={v >= 0 ? 'up' : 'down'}>{v >= 0 ? '+' : ''}{v.toFixed(Math.abs(v) > 100 ? 0 : 2)}%</span>

const SORTS = ['Trending', 'New', 'Top', 'Pays holders'] as const
const SORTS_ZH = { Trending: '热门', New: '最新', Top: '市值', 'Pays holders': '持币分红' }
export function TokenList({ limit, search }: { limit?: number; search?: boolean }) {
  const tr = useTr()
  const { data, failed } = usePoll(() => (DEPLOYED ? fetchTokens() : Promise.resolve([] as Token[])), [], 8000)
  const { data: stats } = usePoll(() => (INDEXER ? api<Stats>('stats') : Promise.resolve(null)), [], 8000)
  const [sort, setSort] = useState<(typeof SORTS)[number]>('Trending')
  const [term, setTerm] = useState('')
  const usd = stats?.okbUsd
  const st = (t: Token) => stats?.tokens[t.address.toLowerCase()]
  const rows = useMemo(() => {
    const k = term.trim().toLowerCase()
    let r = (data ?? []).filter((t) => !isFake(t.address) || t.address.toLowerCase() === k).filter((t) => !k || t.name.toLowerCase().includes(k) || t.symbol.toLowerCase().includes(k) || t.address.toLowerCase() === k)
    if (sort === 'Pays holders') r = r.filter((t) => t.tax > 0 && t.holderShare > 0).sort((a, b) => b.rewards - a.rewards)
    if (sort === 'Top') r = [...r].sort((a, b) => b.mcap - a.mcap)
    if (sort === 'Trending') r = [...r].sort((a, b) => (st(b)?.volume24h ?? b.volume) - (st(a)?.volume24h ?? a.volume))
    return limit ? r.slice(0, limit) : r
  }, [data, stats, sort, term, limit])
  return (
    <>
      <div className="bar">
        <div className="seg" role="group" aria-label={tr('Sort', '排序')}>{SORTS.map((s) => <button key={s} aria-pressed={s === sort} onClick={() => setSort(s)}>{tr<string>(s, SORTS_ZH[s])}</button>)}</div>
        {search && <input type="search" value={term} onChange={(e) => setTerm(e.target.value)} placeholder={tr('Name, symbol or address', '名称、符号或地址')} aria-label={tr('Search tokens', '搜索代币')} />}
      </div>
      {rows.length > 0 ? (
        <div className="scroll"><table className="list">
          <thead><tr><th>{tr('Token', '代币')}</th><th>{tr('Market cap', '市值')}</th><th className="hide-s">{tr('24h volume', '24 小时交易量')}</th><th>{tr('24h', '24 小时')}</th><th className="hide-m">{tr('Trend', '走势')}</th><th className="hide-m">{tr('Trading fee', '交易费')}</th><th className="hide-s">{tr('Age', '时长')}</th></tr></thead>
          <tbody>{rows.map((t) => { const s = st(t); return (
            <tr key={t.address}>
              <td><Link to={`/token/${t.address}`} className="who"><Avatar t={t} /><span><b>{t.name}</b><small>{t.symbol}</small></span>{isOfficial(t.address) && <span className="tag">{tr('official', '官方')}</span>}</Link></td>
              <td className="num">{money(t.mcap, usd)}</td><td className="num hide-s">{s ? fmt(s.volume24h) + ' OKB' : '–'}</td><td className="num"><Change v={s?.change24h} /></td>
              <td className="hide-m"><Spark pts={s?.spark ?? []} /></td>
              <td className="hide-m"><span className="num">{1 + t.tax}%</span>{t.tax > 0 && t.holderShare > 0 && <span className="tag">{tr('pays holders', '持币分红')}</span>}</td><td className="num hide-s">{ago(t.createdAt)}</td>
            </tr>) })}</tbody>
        </table></div>
      ) : <div className="empty">
        {failed && !data ? tr('Could not reach X Layer. Retrying…', '无法连接 X Layer，正在重试…') : !data ? tr('Loading tokens…', '正在加载代币…') : term || sort === 'Pays holders' ? tr('No tokens match.', '没有符合条件的代币。') : <><p>{tr('No tokens yet.', '还没有代币起飞。')}</p><Link className="btn" to="/launch">{tr('Launch the first token', '发行第一个代币')}</Link></>}
      </div>}
    </>
  )
}
