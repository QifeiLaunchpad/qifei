import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { formatEther, parseEther, parseEventLogs } from 'viem'
import { ADDR, chain, DEPLOYED } from '../config'
import { client, estimateFirstBuy, fmt, padAbi, SUPPLY } from '../lib'
import { Avatar } from '../TokenList'
import { useTr } from '../i18n'
import { useWallet } from '../wallet'

/** Shrinks any picture to a square small enough to store on-chain (about 10 KB). */
async function shrink(file: File): Promise<string> {
  const bmp = await createImageBitmap(file)
  const s = Math.min(bmp.width, bmp.height)
  for (const size of [256, 192, 128, 96]) {
    const c = document.createElement('canvas')
    c.width = c.height = size
    c.getContext('2d')!.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, size, size)
    for (const q of [0.85, 0.7, 0.5]) for (const type of ['image/webp', 'image/jpeg']) {
      const url = c.toDataURL(type, q)
      if (url.startsWith(`data:${type}`) && url.length < 11_000) return url
    }
  }
  throw new Error('too detailed')
}
const TAXES = [0, 1, 2, 3, 5]
const okbValue = (s: string) => { try { return s ? parseEther(s) : 0n } catch { return null } }

export function Create() {
  const tr = useTr()
  const { account, balance, connect, send, busy, notify } = useWallet()
  const nav = useNavigate()
  const [f, setF] = useState({ name: '', symbol: '', description: '', x: '', telegram: '', website: '' })
  const [image, setImage] = useState<string>()
  const [tax, setTax] = useState(1)
  const [share, setShare] = useState(100)
  const [first, setFirst] = useState('')
  const [tick, setTick] = useState(175_000)
  const [ok, setOk] = useState(false)
  useEffect(() => { if (DEPLOYED) client.readContract({ address: ADDR.launchpad, abi: padAbi, functionName: 'startTick' }).then(setTick, () => {}) }, [])
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })
  const value = okbValue(first)
  const est = value ? estimateFirstBuy(Number(formatEther(value)), tick, tax) : 0
  const short = value !== null && account && value > balance

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!account) return connect()
    if (value === null) return notify({ text: tr('Enter the first buy as a number, like 0.5.', '请输入数字作为首次买入金额，例如 0.5。'), bad: true })
    const meta = JSON.stringify(Object.fromEntries(Object.entries({ image, description: f.description.trim(), x: f.x.trim(), telegram: f.telegram.trim(), website: f.website.trim() }).filter(([, v]) => v)))
    if (new TextEncoder().encode(meta).length > 16_384) return notify({ text: tr('The picture and text are too large together. Shorten the description.', '图片和文字合计过大，请缩短简介。'), bad: true })
    const minOut = parseEther((est * 0.97).toFixed(6))
    const r = await send(tr('Launch', '发币'), async (w, a) => {
      const { request } = await client.simulateContract({ address: ADDR.launchpad, abi: padAbi, functionName: 'launch', account: a, value: value,
        args: [f.name.trim(), f.symbol.trim().toUpperCase(), meta, tax * 100, tax ? share * 100 : 0, minOut] })
      return w.writeContract(request)
    })
    const log = r && parseEventLogs({ abi: padAbi, logs: r.logs, eventName: 'Launched' })[0]
    if (log) nav(`/token/${log.args.token}`)
  }
  const mcap = SUPPLY / 1.0001 ** tick
  return (
    <div className="page">
      <h1>{tr('Launch a token', '发币')}</h1>
      <form className="create" onSubmit={submit}>
        <div className="form">
          <fieldset><legend>{tr('Identity', '基本信息')}</legend>
            <div className="idrow">
              <label className="drop">{image ? <img src={image} alt={tr('Token picture preview', '代币图片预览')} /> : <span>{tr('Add picture', '添加图片')}</span>}
                <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" aria-label={tr('Token picture', '代币图片')} onChange={async (e) => { const x = e.target.files?.[0]; if (x) try { setImage(await shrink(x)) } catch { notify({ text: tr('That picture could not be used. Try a simpler PNG or JPG.', '无法使用该图片，请换一张更简单的 PNG 或 JPG。'), bad: true }) } }} /></label>
              <div className="grow"><label>{tr('Name', '名称')}<input required maxLength={40} value={f.name} onChange={set('name')} /></label>
                <label>{tr('Symbol', '符号')}<input required maxLength={12} value={f.symbol} onChange={set('symbol')} style={{ textTransform: 'uppercase' }} /></label></div>
            </div>
            <label>{tr('Description', '简介')}<textarea maxLength={500} rows={3} value={f.description} onChange={set('description')} /></label>
            <details><summary>{tr('Add links', '添加链接')}</summary>{(['website', 'x', 'telegram'] as const).map((k) => <label key={k}>{{ website: tr('Website', '官网'), x: 'X', telegram: 'Telegram' }[k]}<input type="url" pattern="https://.+" placeholder="https://" value={f[k]} onChange={set(k)} /></label>)}</details>
          </fieldset>
          <fieldset><legend>{tr('Your tax on every trade', '每笔交易的税率')}</legend>
            <div className="seg wide">{TAXES.map((t) => <button type="button" key={t} aria-pressed={t === tax} onClick={() => setTax(t)}>{t ? t + '%' : tr('None', '无')}</button>)}</div>
            <p className="hint">{tr(`Traders also pay the 1% base fee, so ${1 + tax}% in total.`, `交易者还需支付 1% 基础费，合计 ${1 + tax}%。`)}</p>
            {tax > 0 && <label>{tr(`Who gets the ${tax}%`, `${tax}% 的税归谁`)}<input type="range" min={0} max={100} step={5} value={share} onChange={(e) => setShare(+e.target.value)} />
              <span className="ends"><span>{tr('Holders', '持有者')} <b className="num">{share}%</b></span><span>{tr('You', '您')} <b className="num">{100 - share}%</b></span></span></label>}
          </fieldset>
          <fieldset><legend>{tr('Your first buy', '首次买入')}</legend>
            <label>{tr('Amount in OKB (optional)', 'OKB 金额（可选）')}<input inputMode="decimal" value={first} placeholder="0" onChange={(e) => setFirst(e.target.value.replace(',', '.'))} /></label>
            <div className="chips">{['0.1', '0.5', '1', '5'].map((v) => <button type="button" key={v} onClick={() => setFirst(v)}>{v} OKB</button>)}</div>
            {est > 0 && <p className="hint">{tr(`About ${fmt(est)} tokens, ${((est / SUPPLY) * 100).toFixed(2)}% of supply. Runs inside the launch, so nobody can buy before you.`, `约 ${fmt(est)} 枚代币，占供应量的 ${((est / SUPPLY) * 100).toFixed(2)}%。与发币在同一笔交易中执行，没有人能抢在您之前买入。`)}</p>}
          </fieldset>
        </div>
        <aside className="ticket">
          <div className="who"><Avatar t={{ symbol: f.symbol || '?', meta: { image } }} size={64} /><span><b>{f.name || tr('Your token', '您的代币')}</b><small>{(f.symbol || tr('symbol', '符号')).toUpperCase()}</small></span></div>
          <dl><dt>{tr('Supply', '供应量')}</dt><dd className="num">1,000,000,000</dd><dt>{tr('Opening market cap', '开盘市值')}</dt><dd className="num">{fmt(mcap)} OKB</dd><dt>{tr('Total trading fee', '总交易费')}</dt><dd className="num">{1 + tax}%</dd>
            <dt>{tr('To holders', '归持有者')}</dt><dd className="num">{(tax * share) / 100}%</dd><dt>{tr('To you', '归您')}</dt><dd className="num">{+((tax * (100 - share)) / 100).toFixed(2)}%</dd><dt>{tr('Liquidity', '流动性')}</dt><dd>{tr('Locked for good', '永久锁定')}</dd><dt>{tr('Network', '网络')}</dt><dd>{chain.name}</dd></dl>
          <label className="check"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} />{tr('I understand none of this can be changed after launch.', '我了解发币后以上内容均无法更改。')}</label>
          <button className="btn big full" disabled={!DEPLOYED || !!busy || (!!account && (!ok || !!short))}>{busy ? tr('Launching…', '发币中…') : !account ? tr('Connect wallet', '连接钱包') : short ? tr('Not enough OKB', 'OKB 不足') : tr('Launch token', '发币')}</button>
        </aside>
      </form>
    </div>
  )
}
