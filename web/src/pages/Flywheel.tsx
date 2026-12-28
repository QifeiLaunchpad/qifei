import { lazy, Suspense } from 'react'
import { Link } from 'react-router-dom'
import { formatEther, parseEther, zeroAddress, type Address } from 'viem'
import { ADDR, BRAND, DEPLOYED, EXPLORER, INDEXER } from '../config'
import { ago, api, client, fetchToken, flyAbi, fmt, padAbi, SUPPLY, usePoll } from '../lib'
import { useTr } from '../i18n'
import { useWallet } from '../wallet'

const BurnChart = lazy(() => import('../BurnChart'))
type Runs = { runs: { id: number; ts: number; tx: string; buyback: number; burned: number; holders: number; treasury: number }[]; burned: [number, number][] }
type Robot = { address: Address; threshold: string; okb: string; error: string | null }
/** The server's robot, which runs the flywheel by itself once the owner makes it the keeper. */
const fetchRobot = async (): Promise<Robot | null> => {
  if (!INDEXER) return null
  try { return (await (await fetch(`${INDEXER}/health`)).json()).flywheel ?? null } catch { return null }
}

export function Flywheel() {
  const tr = useTr()
  const { account, send, busy } = useWallet()
  const { data: d, refresh } = usePoll(async () => {
    if (!DEPLOYED) return null
    const r = <F extends 'pending' | 'cycles' | 'totalBuyback' | 'totalBurned' | 'totalToHolders' | 'totalToTreasury'>(functionName: F) => client.readContract({ address: ADDR.flywheel, abi: flyAbi, functionName }) as Promise<bigint>
    const a = <F extends 'mainToken' | 'keeper' | 'owner'>(functionName: F) => client.readContract({ address: ADDR.flywheel, abi: flyAbi, functionName }) as Promise<`0x${string}`>
    const [pending, cycles, buyback, burned, holders, treasury, main, keeper, owner, robot] = await Promise.all([r('pending'), r('cycles'), r('totalBuyback'), r('totalBurned'), r('totalToHolders'), r('totalToTreasury'), a('mainToken'), a('keeper'), a('owner'), fetchRobot()])
    return { pending, cycles, buyback, burned, holders, treasury, keeper, owner, robot, main: main === zeroAddress ? null : await fetchToken(main) }
  }, [], 6000)
  const { data: log } = usePoll(() => (INDEXER ? api<Runs>('flywheel') : Promise.resolve(null)), [], 8000)
  const o = (x?: bigint) => (x === undefined ? 0 : Number(formatEther(x)))
  const same = (a?: string, b?: string) => !!a && !!b && a.toLowerCase() === b.toLowerCase()
  const isOwner = same(d?.owner, account), isKeeper = isOwner || same(d?.keeper, account)
  const robot = d?.robot, auto = same(robot?.address, d?.keeper)
  const low = !!robot && Number(robot.okb) < 0.002
  const setKeeper = async (k: Address, label: string) => {
    if (await send(label, (w, a) => w.writeContract({ address: ADDR.flywheel, abi: flyAbi, functionName: 'setKeeper', args: [k], account: a, chain: w.chain }))) refresh()
  }
  const automate = async () => {
    if (!robot) return
    if (low && !(await send(tr('Gas for the robot', '机器人 Gas'), (w, a) => w.sendTransaction({ to: robot.address, value: parseEther('0.005'), account: a, chain: w.chain })))) return
    if (!auto) await setKeeper(robot.address, tr('Automatic flywheel', '自动飞轮'))
    else refresh()
  }
  const run = async () => {
    const main = d?.main
    if (!main) return
    const ok = await send(tr('Flywheel', '飞轮执行'), async (w, a) => {
      const q = await client.simulateContract({ address: ADDR.launchpad, abi: padAbi, functionName: 'quote', args: [main.address, true, d.pending / 2n] })
      return w.writeContract({ address: ADDR.flywheel, abi: flyAbi, functionName: 'execute', args: [(q.result * 97n) / 100n], account: a, chain: w.chain })
    })
    if (ok) refresh()
  }
  return (
    <div className="page"><h1>{tr('Flywheel', '飞轮')}</h1><p className="lead">{tr(`The 1% base fee from every token on ${BRAND.name} collects here, then buys and burns $${BRAND.ticker} and pays the people who hold it.`, `${BRAND.hanzi}上所有代币的 1% 基础费汇集于此，用于回购并销毁 $${BRAND.ticker}，并分给其持有者。`)}</p>
      <div className="pot"><span>{tr('Waiting in the pot', '待分配金额')}</span><b className="num">{fmt(o(d?.pending), 6)} OKB</b>
        {isKeeper && <button className="btn" disabled={!!busy || !d?.main || !d.pending} onClick={run}>{tr('Run flywheel', '启动飞轮')}</button>}
        <small>{d?.main ? tr(`${d.cycles} ${d.cycles === 1n ? 'run' : 'runs'} so far`, `已执行 ${d.cycles} 次`) : tr(`$${BRAND.ticker} is not connected to the flywheel yet. Fees keep collecting until it is.`, `$${BRAND.ticker} 尚未接入飞轮，在此之前费用会持续累积。`)}{auto && robot && <> · {tr(`runs by itself at ${robot.threshold} OKB`, `累积到 ${robot.threshold} OKB 自动执行`)}</>}</small>
        {auto && robot && d && <div className="gauge" role="progressbar" aria-label={tr('Progress to the next run', '距下次执行进度')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round((o(d.pending) / Number(robot.threshold)) * 100))}><i style={{ width: `${Math.min(100, (o(d.pending) / Number(robot.threshold)) * 100)}%` }} /></div>}
        {isOwner && robot && <div className="auto"><small>{tr('Robot wallet', '机器人钱包')} <span className="num">{robot.address}</span> · {fmt(Number(robot.okb), 5)} OKB</small>
          {(!auto || low) && <button className="btn" disabled={!!busy} onClick={automate}>{auto ? tr('Send the robot 0.005 OKB', '为机器人充值 0.005 OKB') : tr('Turn on automatic runs', '开启自动执行')}</button>}
          {auto && account && <button className="btn" disabled={!!busy} onClick={() => setKeeper(account, tr('Automatic runs off', '关闭自动执行'))}>{tr('Turn off', '关闭自动')}</button>}</div>}</div>
      <div className="thirds">
        <div className="panel" style={{ flexGrow: 50 }}><h2><span className="num">50%</span> {tr('burn', '销毁')}</h2><b className="num">{fmt(o(d?.burned))}</b><p>{tr(`${BRAND.ticker} burned, ${((o(d?.burned) / SUPPLY) * 100).toFixed(3)}% of supply, bought with ${fmt(o(d?.buyback))} OKB`, `枚 ${BRAND.ticker} 已销毁，占供应量 ${((o(d?.burned) / SUPPLY) * 100).toFixed(3)}%，回购花费 ${fmt(o(d?.buyback))} OKB`)}</p></div>
        <div className="panel" style={{ flexGrow: 30 }}><h2><span className="num">30%</span> {tr('holders', '持有者')}</h2><b className="num">{fmt(o(d?.holders))} OKB</b><p>{tr(`paid to ${BRAND.ticker} holders`, `已分给 ${BRAND.ticker} 持有者`)}</p></div>
        <div className="panel" style={{ flexGrow: 20 }}><h2><span className="num">20%</span> {tr('treasury', '金库')}</h2><b className="num">{fmt(o(d?.treasury))} OKB</b><p>{tr('for running the platform', '用于平台运营')}</p></div>
      </div>
      {!!log?.runs.length && <>
        <section className="panel burn"><h2>{tr(`${BRAND.ticker} burned over time`, `${BRAND.ticker} 累计销毁`)}</h2><Suspense fallback={<div className="burn-box" />}><BurnChart points={log.burned} /></Suspense></section>
        <section className="panel burn"><h2>{tr('Every run', '执行记录')}</h2><div className="scroll runs"><table><thead><tr><th>#</th><th>{tr('Burned', '销毁')}</th><th>{tr('Buyback', '回购')}</th><th className="hide-s">{tr('To holders', '分给持有者')}</th><th>{tr('Age', '时间')}</th><th>{tr('Proof', '链上记录')}</th></tr></thead>
          <tbody>{log.runs.map((r) => <tr key={r.id}><td className="num">{r.id}</td><td className="num">{fmt(r.burned)}</td><td className="num">{fmt(r.buyback)} OKB</td><td className="num hide-s">{fmt(r.holders)} OKB</td><td className="num">{ago(r.ts)}</td><td><a href={`${EXPLORER}/tx/${r.tx}`} target="_blank" rel="noreferrer">{tr('View', '查看')}</a></td></tr>)}</tbody></table></div></section></>}
      {d?.main && <Link className="btn" to={`/token/${d.main.address}`}>{tr('Trade', '交易')} {d.main.symbol}</Link>}
    </div>
  )
}
