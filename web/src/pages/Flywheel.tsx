import { Link } from 'react-router-dom'
import { formatEther, zeroAddress } from 'viem'
import { ADDR, BRAND, DEPLOYED } from '../config'
import { client, fetchToken, flyAbi, fmt, padAbi, SUPPLY, usePoll } from '../lib'
import { useTr } from '../i18n'
import { useWallet } from '../wallet'

export function Flywheel() {
  const tr = useTr()
  const { account, send, busy } = useWallet()
  const { data: d, refresh } = usePoll(async () => {
    if (!DEPLOYED) return null
    const r = <F extends 'pending' | 'cycles' | 'totalBuyback' | 'totalBurned' | 'totalToHolders' | 'totalToTreasury'>(functionName: F) => client.readContract({ address: ADDR.flywheel, abi: flyAbi, functionName }) as Promise<bigint>
    const a = <F extends 'mainToken' | 'keeper'>(functionName: F) => client.readContract({ address: ADDR.flywheel, abi: flyAbi, functionName }) as Promise<`0x${string}`>
    const [pending, cycles, buyback, burned, holders, treasury, main, keeper] = await Promise.all([r('pending'), r('cycles'), r('totalBuyback'), r('totalBurned'), r('totalToHolders'), r('totalToTreasury'), a('mainToken'), a('keeper')])
    return { pending, cycles, buyback, burned, holders, treasury, keeper, main: main === zeroAddress ? null : await fetchToken(main) }
  }, [], 6000)
  const o = (x?: bigint) => (x === undefined ? 0 : Number(formatEther(x)))
  const isKeeper = !!account && d?.keeper.toLowerCase() === account.toLowerCase()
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
        <small>{d?.main ? tr(`${d.cycles} ${d.cycles === 1n ? 'run' : 'runs'} so far`, `已执行 ${d.cycles} 次`) : tr(`$${BRAND.ticker} is not connected to the flywheel yet. Fees keep collecting until it is.`, `$${BRAND.ticker} 尚未接入飞轮，在此之前费用会持续累积。`)}</small></div>
      <div className="thirds">
        <div className="panel" style={{ flexGrow: 50 }}><h2><span className="num">50%</span> {tr('burn', '销毁')}</h2><b className="num">{fmt(o(d?.burned))}</b><p>{tr(`${BRAND.ticker} burned, ${((o(d?.burned) / SUPPLY) * 100).toFixed(3)}% of supply, bought with ${fmt(o(d?.buyback))} OKB`, `枚 ${BRAND.ticker} 已销毁，占供应量 ${((o(d?.burned) / SUPPLY) * 100).toFixed(3)}%，回购花费 ${fmt(o(d?.buyback))} OKB`)}</p></div>
        <div className="panel" style={{ flexGrow: 30 }}><h2><span className="num">30%</span> {tr('holders', '持有者')}</h2><b className="num">{fmt(o(d?.holders))} OKB</b><p>{tr(`paid to ${BRAND.ticker} holders`, `已分给 ${BRAND.ticker} 持有者`)}</p></div>
        <div className="panel" style={{ flexGrow: 20 }}><h2><span className="num">20%</span> {tr('treasury', '金库')}</h2><b className="num">{fmt(o(d?.treasury))} OKB</b><p>{tr('for running the platform', '用于平台运营')}</p></div>
      </div>
      {d?.main && <Link className="btn" to={`/token/${d.main.address}`}>{tr('Trade', '交易')} {d.main.symbol}</Link>}
    </div>
  )
}
