import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { formatEther, parseEther, parseEventLogs } from 'viem'
import { ADDR, chain, DEPLOYED } from '../config'
import { client, estimateFirstBuy, fmt, padAbi, SUPPLY } from '../lib'
import { Avatar } from '../TokenList'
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
    if (value === null) return notify({ text: 'Enter the first buy as a number, like 0.5.', bad: true })
    const meta = JSON.stringify(Object.fromEntries(Object.entries({ image, description: f.description.trim(), x: f.x.trim(), telegram: f.telegram.trim(), website: f.website.trim() }).filter(([, v]) => v)))
    if (new TextEncoder().encode(meta).length > 16_384) return notify({ text: 'The picture and text are too large together. Shorten the description.', bad: true })
    const minOut = parseEther((est * 0.97).toFixed(6))
    const r = await send('Launch', async (w, a) => {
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
      <h1>Launch a token</h1>
      <form className="create" onSubmit={submit}>
        <div className="form">
          <fieldset><legend>Identity</legend>
            <div className="idrow">
              <label className="drop">{image ? <img src={image} alt="Token picture preview" /> : <span>Add picture</span>}
                <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" aria-label="Token picture" onChange={async (e) => { const x = e.target.files?.[0]; if (x) try { setImage(await shrink(x)) } catch { notify({ text: 'That picture could not be used. Try a simpler PNG or JPG.', bad: true }) } }} /></label>
              <div className="grow"><label>Name<input required maxLength={40} value={f.name} onChange={set('name')} /></label>
                <label>Symbol<input required maxLength={12} value={f.symbol} onChange={set('symbol')} style={{ textTransform: 'uppercase' }} /></label></div>
            </div>
            <label>Description<textarea maxLength={500} rows={3} value={f.description} onChange={set('description')} /></label>
            <details><summary>Add links</summary>{(['website', 'x', 'telegram'] as const).map((k) => <label key={k}>{k === 'x' ? 'X' : k[0].toUpperCase() + k.slice(1)}<input type="url" pattern="https://.+" placeholder="https://" value={f[k]} onChange={set(k)} /></label>)}</details>
          </fieldset>
          <fieldset><legend>Your tax on every trade</legend>
            <div className="seg wide">{TAXES.map((t) => <button type="button" key={t} aria-pressed={t === tax} onClick={() => setTax(t)}>{t ? t + '%' : 'None'}</button>)}</div>
            <p className="hint">Traders also pay the 1% base fee, so {1 + tax}% in total.</p>
            {tax > 0 && <label>Who gets the {tax}%<input type="range" min={0} max={100} step={5} value={share} onChange={(e) => setShare(+e.target.value)} />
              <span className="ends"><span>Holders <b className="num">{share}%</b></span><span>You <b className="num">{100 - share}%</b></span></span></label>}
          </fieldset>
          <fieldset><legend>Your first buy</legend>
            <label>Amount in OKB (optional)<input inputMode="decimal" value={first} placeholder="0" onChange={(e) => setFirst(e.target.value.replace(',', '.'))} /></label>
            <div className="chips">{['0.1', '0.5', '1', '5'].map((v) => <button type="button" key={v} onClick={() => setFirst(v)}>{v} OKB</button>)}</div>
            {est > 0 && <p className="hint">About <b className="num">{fmt(est)}</b> tokens, {((est / SUPPLY) * 100).toFixed(2)}% of supply. Runs inside the launch, so nobody can buy before you.</p>}
          </fieldset>
        </div>
        <aside className="ticket">
          <div className="who"><Avatar t={{ symbol: f.symbol || '?', meta: { image } }} size={64} /><span><b>{f.name || 'Your token'}</b><small>{(f.symbol || 'symbol').toUpperCase()}</small></span></div>
          <dl><dt>Supply</dt><dd className="num">1,000,000,000</dd><dt>Opening market cap</dt><dd className="num">{fmt(mcap)} OKB</dd><dt>Total trading fee</dt><dd className="num">{1 + tax}%</dd>
            <dt>To holders</dt><dd className="num">{(tax * share) / 100}%</dd><dt>To you</dt><dd className="num">{+((tax * (100 - share)) / 100).toFixed(2)}%</dd><dt>Liquidity</dt><dd>Locked for good</dd><dt>Network</dt><dd>{chain.name}</dd></dl>
          <label className="check"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} />I understand none of this can be changed after launch.</label>
          <button className="btn big full" disabled={!DEPLOYED || !!busy || (!!account && (!ok || !!short))}>{busy ? 'Launching…' : !account ? 'Connect wallet' : short ? 'Not enough OKB' : 'Launch token'}</button>
        </aside>
      </form>
    </div>
  )
}
