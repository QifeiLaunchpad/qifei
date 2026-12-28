import { Link } from 'react-router-dom'
import { INDEXER, isFake } from './config'
import { ago, api, fmt, usePoll } from './lib'
import { useTr } from './i18n'

type Item = { kind: 'buy' | 'sell' | 'burn' | 'launch'; ts: number; tx: string; idx: number; token: string; trader: string; okb: number; tokens: number; symbol: string }
/** The latest real trades, launches and flywheel buybacks across every token. */
export function Feed() {
  const tr = useTr()
  const { data } = usePoll(() => (INDEXER ? api<Item[]>('feed') : Promise.resolve([])), [], 4000)
  const rows = (data ?? []).filter((i) => !isFake(i.token)).slice(0, 6)
  if (!rows.length) return null
  const verb = { buy: tr('bought', '买入'), sell: tr('sold', '卖出'), burn: tr('Flywheel burned', '飞轮销毁'), launch: tr('New token', '新币上线') }
  return <section className="page feed"><div className="head"><h2>{tr('Happening now', '实时动态')}</h2></div>
    <ul>{rows.map((i) => <li key={i.kind + i.tx + i.idx} className={i.kind}><Link to={`/token/${i.token}`}>
      <span>{(i.kind === 'buy' || i.kind === 'sell') && <span className="num hide-s">{i.trader.slice(0, 6)} </span>}<b>{verb[i.kind]}</b> {i.kind !== 'launch' && <span className="num hide-s">{fmt(i.tokens)} </span>}{i.symbol}</span>
      <span className="num amt">{i.kind === 'launch' ? '' : `${fmt(i.okb)} OKB`}</span><small className="num">{ago(i.ts)}</small></Link></li>)}</ul></section>
}
