import { useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { CandlestickSeries, createChart, HistogramSeries, type IChartApi, type ISeriesApi, type UTCTimestamp } from 'lightweight-charts'
import { formatEther, isAddress, parseEther, type Address } from 'viem'
import { ADDR, DEPLOYED, EXPLORER, INDEXER, isFake, isOfficial } from '../config'
import { ago, api, client, explain, fetchToken, fmt, money, padAbi, short, SUPPLY, tokenAbi, usePoll, type Token, type Trade } from '../lib'
import { Avatar } from '../TokenList'
import { Share } from '../ShareCard'
import { useTr } from '../i18n'
import { useWallet } from '../wallet'

type Candle = { time: UTCTimestamp; open: number; high: number; low: number; close: number; volume: number }
type Info = { okbUsd: number | null; trades: Trade[]; holderCount: number; holders: { account: Address; amount: number }[] }
const TF: [string, number][] = [['1m', 60], ['5m', 300], ['15m', 900], ['1h', 3600], ['4h', 14400], ['1D', 86400]]

function Chart({ token }: { token: string }) {
  const tr = useTr()
  const box = useRef<HTMLDivElement>(null)
  const refs = useRef<{ c: IChartApi; k: ISeriesApi<'Candlestick'>; v: ISeriesApi<'Histogram'> }>(null)
  const [tf, setTf] = useState(60)
  const { data } = usePoll(() => (INDEXER ? api<Candle[]>(`candles/${token}?tf=${tf}`) : Promise.resolve([])), [token, tf], 4000)
  useEffect(() => {
    const css = () => { const s = getComputedStyle(document.documentElement); return (n: string) => s.getPropertyValue(n).trim() }
    const c = createChart(box.current!, { autoSize: true, layout: { background: { color: 'transparent' }, fontFamily: 'Spline Sans Mono' }, timeScale: { timeVisible: true, borderVisible: false }, rightPriceScale: { borderVisible: false } })
    const k = c.addSeries(CandlestickSeries, { borderVisible: false, priceFormat: { type: 'custom', formatter: (p: number) => fmt(p), minMove: 0.0001 } })
    const v = c.addSeries(HistogramSeries, { priceScaleId: 'vol', priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false })
    v.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } })
    const paint = () => { const g = css(); c.applyOptions({ layout: { textColor: g('--mute') }, grid: { vertLines: { color: g('--line') }, horzLines: { color: g('--line') } } }); k.applyOptions({ upColor: g('--up'), downColor: g('--down'), wickUpColor: g('--up'), wickDownColor: g('--down') }); v.applyOptions({ color: g('--line2') }) }
    paint()
    const o = new MutationObserver(paint); o.observe(document.documentElement, { attributeFilter: ['data-theme'] })
    refs.current = { c, k, v }
    return () => { o.disconnect(); c.remove(); refs.current = null }
  }, [])
  const fitted = useRef('')
  useEffect(() => {
    const r = refs.current
    if (!r || !data) return
    r.k.setData(data); r.v.setData(data.map((d) => ({ time: d.time, value: d.volume })))
    if (data.length && fitted.current !== token + tf) { fitted.current = token + tf; if (data.length > 40) r.c.timeScale().fitContent(); else r.c.timeScale().setVisibleLogicalRange({ from: -4, to: 44 }) }
  }, [data, token, tf])
  return (
    <div className="panel chart"><div className="bar"><div className="seg" role="group" aria-label={tr('Candle size', 'K 线周期')}>{TF.map(([l, s]) => <button key={s} aria-pressed={s === tf} onClick={() => setTf(s)}>{l}</button>)}</div><span className="mute">{tr('Market cap in OKB', '市值（OKB）')}</span></div>
      <div className="chart-box" ref={box} />{data?.length === 0 && <p className="chart-note">{INDEXER ? tr('No trades yet. The first one draws the chart.', '暂无交易，首笔成交后显示图表。') : tr('Charts appear once the indexer is running.', '索引器运行后将显示图表。')}</p>}</div>
  )
}

function TradeBox({ t, onDone }: { t: Token; onDone: () => void }) {
  const tr = useTr()
  const { account, balance, connect, send, busy } = useWallet()
  const [buy, setBuy] = useState(true)
  const [amt, setAmt] = useState('')
  const [slip, setSlip] = useState(3)
  const [q, setQ] = useState<{ out?: bigint; err?: string }>({})
  const { data: held = 0n, refresh } = usePoll(() => (account ? client.readContract({ address: t.address, abi: tokenAbi, functionName: 'balanceOf', args: [account] }) : Promise.resolve(0n)), [account, t.address], 6000)
  let value: bigint | null = null
  try { value = amt ? parseEther(amt) : 0n } catch { /* half-typed number */ }
  const have = buy ? balance : held
  useEffect(() => {
    setQ({})
    if (!value) return
    let live = true
    const run = () => client.simulateContract({ address: ADDR.launchpad, abi: padAbi, functionName: 'quote', args: [t.address, buy, value] })
      .then((r) => live && setQ({ out: r.result }), (e) => live && setQ({ err: explain(e) }))
    const d = setTimeout(run, 250), i = setInterval(run, 5000)
    return () => { live = false; clearTimeout(d); clearInterval(i) }
  }, [value, buy, t.address])
  const tooMuch = !!account && value !== null && value > have
  async function go() {
    if (!account) return connect()
    if (!value || q.out === undefined) return
    const amount = value, min = (q.out * BigInt(Math.round((100 - slip) * 100))) / 10_000n
    const deadline = () => BigInt(Math.floor(Date.now() / 1000) + 600)
    if (!buy) {
      const allowed = await client.readContract({ address: t.address, abi: tokenAbi, functionName: 'allowance', args: [account, ADDR.launchpad] })
      if (allowed < amount && !(await send(tr('Approval', '授权'), (w, a) => w.writeContract({ address: t.address, abi: tokenAbi, functionName: 'approve', args: [ADDR.launchpad, amount], account: a, chain: w.chain })))) return
    }
    const r = await send(buy ? tr('Buy', '买入') : tr('Sell', '卖出'), async (w, a) => {
      if (buy) { const { request } = await client.simulateContract({ address: ADDR.launchpad, abi: padAbi, functionName: 'buy', args: [t.address, a, min, deadline()], value: amount, account: a }); return w.writeContract(request) }
      const { request } = await client.simulateContract({ address: ADDR.launchpad, abi: padAbi, functionName: 'sell', args: [t.address, amount, min, deadline()], account: a }); return w.writeContract(request)
    })
    if (r) { setAmt(''); refresh(); onDone() }
  }
  const out = q.out === undefined ? 0 : Number(formatEther(q.out)), inn = value ? Number(formatEther(value)) : 0
  const px = out ? (buy ? inn * (1 - (1 + t.tax) / 100) / out : out / (1 - (1 + t.tax) / 100) / inn) * SUPPLY : 0
  const impact = px ? Math.abs(px / t.mcap - 1) * 100 : 0
  return (
    <div className="panel trade">
      <div className="seg wide" role="group" aria-label={tr('Side', '方向')}><button aria-pressed={buy} onClick={() => { setBuy(true); setAmt('') }}>{tr('Buy', '买入')}</button><button aria-pressed={!buy} onClick={() => { setBuy(false); setAmt('') }}>{tr('Sell', '卖出')}</button></div>
      <label>{buy ? tr('You pay, in OKB', '支付（OKB）') : tr(`You sell, in ${t.symbol}`, `卖出（${t.symbol}）`)}<input className="amount num" inputMode="decimal" placeholder="0" value={amt} onChange={(e) => setAmt(e.target.value.replace(',', '.'))} /></label>
      <div className="chips">{buy ? ['0.1', '0.5', '1', '5'].map((v) => <button key={v} onClick={() => setAmt(v)}>{v}</button>)
        : [25, 50, 100].map((p) => <button key={p} disabled={!held} onClick={() => setAmt(formatEther((held * BigInt(p)) / 100n))}>{p}%</button>)}</div>
      <p className="hint">{tr('You have', '余额')} <span className="num">{fmt(Number(formatEther(have)))}</span> {buy ? 'OKB' : t.symbol}</p>
      <dl><dt>{tr('You get about', '预计获得')}</dt><dd className="num">{fmt(out)} {buy ? t.symbol : 'OKB'}</dd><dt>{tr('Fee, included', '手续费（已含）')}</dt><dd className="num">{1 + t.tax}%</dd>
        <dt>{tr('Price impact', '价格影响')}</dt><dd className={'num' + (impact > 15 ? ' down' : '')}>{out ? impact.toFixed(2) + '%' : '–'}</dd>
        <dt><label htmlFor="slip">{tr('Max slippage', '最大滑点')}</label></dt><dd><select id="slip" value={slip} onChange={(e) => setSlip(+e.target.value)}>{[1, 3, 5, 10, 20].map((s) => <option key={s} value={s}>{s}%</option>)}</select></dd></dl>
      {q.err && <p className="err">{q.err}</p>}
      <button className={'btn big full' + (buy ? '' : ' sell')} disabled={!!busy || (!!account && (!value || q.out === undefined || tooMuch))} onClick={go}>
        {busy ? `${busy}…` : !account ? tr('Connect wallet', '连接钱包') : tooMuch ? tr(`Not enough ${buy ? 'OKB' : t.symbol}`, `${buy ? 'OKB' : t.symbol} 不足`) : `${buy ? tr('Buy', '买入') : tr('Sell', '卖出')} ${t.symbol}`}</button>
    </div>
  )
}

export default function TokenPage() {
  const tr = useTr()
  const address = (useParams().address ?? '') as Address
  const valid = isAddress(address) && DEPLOYED
  const { account, send, busy, notify } = useWallet()
  const { data: t, failed, refresh } = usePoll(() => (valid ? fetchToken(address) : Promise.reject()), [address], 4000)
  const { data: info, refresh: refreshInfo } = usePoll(() => (INDEXER && valid ? api<Info>(`token/${address}`) : Promise.resolve(null)), [address], 4000)
  const { data: due = 0n, refresh: refreshDue } = usePoll(() => (account && valid ? client.readContract({ address, abi: tokenAbi, functionName: 'claimable', args: [account] }) : Promise.resolve(0n)), [address, account], 6000)
  const [tab, setTab] = useState<'Trades' | 'Holders'>('Trades')
  if (!t) return <p className="empty">{failed || !valid ? tr('This token was not launched here, or the network is unreachable.', '该代币不是在此发行的，或网络无法连接。') : tr('Loading token…', '正在加载代币…')}</p>
  const usd = info?.okbUsd
  const links = ([[tr('Website', '官网'), t.meta.website], ['X', t.meta.x], ['Telegram', t.meta.telegram]] as const).filter(([, u]) => u)
  return (
    <div className="page">
      {isFake(t.address) && <p className="fake" role="alert"><b>{tr('This is not an official Qifei token.', '这不是起飞官方代币。')}</b> {tr('Someone else launched it with our name and logo. Do not buy it. If you already hold some, you can still sell here.', '他人冒用我们的名称和标志发行，请勿购买。如已持有，仍可在此卖出。')}</p>}
      <div className="tok-head"><Avatar t={t} size={72} /><div><h1>{t.name} <small>{t.symbol}</small>{isOfficial(t.address) && <span className="tag">{tr('official', '官方')}</span>}</h1>
        <p className="meta"><button className="link num" onClick={() => navigator.clipboard.writeText(t.address).then(() => notify({ text: tr('Address copied', '地址已复制') }))}>{short(t.address)}</button>
          <a href={`${EXPLORER}/address/${t.address}`} target="_blank" rel="noreferrer">{tr('Explorer', '区块浏览器')}</a>{links.map(([l, u]) => <a key={l} href={u} target="_blank" rel="noreferrer nofollow ugc">{l}</a>)}<span>{tr('by', '创建者')} <span className="num">{short(t.creator)}</span>{tr(`, ${ago(t.createdAt)} ago`, `，${ago(t.createdAt)}前`)}</span></p></div>{!isFake(t.address) && <Share t={t} holders={info?.holderCount} usd={usd} />}</div>
      <dl className="stats"><div><dt>{tr('Market cap', '市值')}</dt><dd className="num">{money(t.mcap, usd)}</dd></div><div><dt>{tr('Total volume', '总交易量')}</dt><dd className="num">{fmt(t.volume)} OKB</dd></div><div><dt>{tr('Holders', '持有者')}</dt><dd className="num">{info?.holderCount ?? '–'}</dd></div><div><dt>{tr('Paid to holders', '已分给持有者')}</dt><dd className="num">{fmt(t.rewards)} OKB</dd></div></dl>
      <div className="tok">
        <div className="tok-l"><Chart token={t.address} />
          <div className="panel"><div className="seg" role="group" aria-label={tr('View', '视图')}>{(['Trades', 'Holders'] as const).map((x) => <button key={x} aria-pressed={x === tab} onClick={() => setTab(x)}>{x === 'Trades' ? tr('Trades', '成交') : tr('Holders', '持有者')}</button>)}</div>
            <div className="scroll">{tab === 'Trades' ? <table><thead><tr><th>{tr('Trader', '交易者')}</th><th>{tr('Side', '方向')}</th><th>OKB</th><th>{t.symbol}</th><th className="hide-s">{tr('Fee', '手续费')}</th><th>{tr('Age', '时间')}</th></tr></thead><tbody>
              {info?.trades.map((r) => <tr key={r.tx + r.idx}><td><a className="num" href={`${EXPLORER}/tx/${r.tx}`} target="_blank" rel="noreferrer">{short(r.trader)}</a></td><td className={r.buy ? 'up' : 'down'}>{r.buy ? tr('Buy', '买入') : tr('Sell', '卖出')}</td><td className="num">{fmt(r.okb)}</td><td className="num">{fmt(r.tokens)}</td><td className="num hide-s">{fmt(r.fee)}</td><td className="num">{ago(r.ts)}</td></tr>)}</tbody></table>
              : <table><thead><tr><th>{tr('Holder', '持有者')}</th><th>{tr('Amount', '数量')}</th><th>{tr('Share', '占比')}</th></tr></thead><tbody>{info?.holders.map((h) => <tr key={h.account}><td className="num">{short(h.account)}{h.account === t.creator.toLowerCase() && <span className="tag">{tr('creator', '创建者')}</span>}</td><td className="num">{fmt(h.amount)}</td><td className="num">{((h.amount / SUPPLY) * 100).toFixed(2)}%</td></tr>)}</tbody></table>}</div>
            {!info?.trades.length && <p className="empty">{INDEXER ? tr('No trades yet.', '暂无交易。') : tr('Trades and holders appear once the indexer is running.', '索引器运行后将显示成交和持有者。')}</p>}</div></div>
        <div className="tok-r"><TradeBox key={t.address} t={t} onDone={() => { refresh(); setTimeout(refreshInfo, 1500); refreshDue() }} />
          {due > 0n && <div className="panel due"><p>{tr('Your rewards', '您的奖励')}</p><b className="num">{fmt(Number(formatEther(due)), 6)} OKB</b><button className="btn full" disabled={!!busy} onClick={async () => { if (await send(tr('Claim', '领取'), (w, a) => w.writeContract({ address, abi: tokenAbi, functionName: 'claim', account: a, chain: w.chain }))) refreshDue() }}>{tr('Claim', '领取')}</button></div>}
          <div className="panel"><h2>{tr('About', '关于')}</h2>{t.meta.description && <p className="desc">{t.meta.description}</p>}<dl><dt>{tr('Creator’s tax', '创建者税')}</dt><dd className="num">{t.tax}%</dd>{t.tax > 0 && <><dt>{tr('Tax to holders', '归持有者的税')}</dt><dd className="num">{t.holderShare}%</dd></>}<dt>{tr('Burned', '已销毁')}</dt><dd className="num">{fmt(t.burned)}</dd><dt>{tr('Liquidity', '流动性')}</dt><dd>{tr('Locked for good', '永久锁定')}</dd></dl></div></div>
      </div>
    </div>
  )
}
