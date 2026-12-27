import { Link } from 'react-router-dom'
import { formatEther, zeroAddress } from 'viem'
import { ADDR, BRAND, DEPLOYED } from '../config'
import { client, fetchToken, flyAbi, fmt, padAbi, SUPPLY, usePoll } from '../lib'
import { useWallet } from '../wallet'

export function Flywheel() {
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
    const ok = await send('Flywheel', async (w, a) => {
      const q = await client.simulateContract({ address: ADDR.launchpad, abi: padAbi, functionName: 'quote', args: [main.address, true, d.pending / 2n] })
      return w.writeContract({ address: ADDR.flywheel, abi: flyAbi, functionName: 'execute', args: [(q.result * 97n) / 100n], account: a, chain: w.chain })
    })
    if (ok) refresh()
  }
  return (
    <div className="page"><h1>Flywheel</h1><p className="lead">The 1% base fee from every token on {BRAND.name} collects here, then buys and burns ${BRAND.ticker} and pays the people who hold it.</p>
      <div className="pot"><span>Waiting in the pot</span><b className="num">{fmt(o(d?.pending), 6)} OKB</b>
        {isKeeper && <button className="btn" disabled={!!busy || !d?.main || !d.pending} onClick={run}>Run flywheel</button>}
        <small>{d?.main ? `${d.cycles} runs so far` : `$${BRAND.ticker} has not launched yet. Fees keep collecting until it does.`}</small></div>
      <div className="thirds">
        <div className="panel" style={{ flexGrow: 50 }}><h2><span className="num">50%</span> burn</h2><b className="num">{fmt(o(d?.burned))}</b><p>{BRAND.ticker} burned, {((o(d?.burned) / SUPPLY) * 100).toFixed(3)}% of supply, bought with {fmt(o(d?.buyback))} OKB</p></div>
        <div className="panel" style={{ flexGrow: 30 }}><h2><span className="num">30%</span> holders</h2><b className="num">{fmt(o(d?.holders))} OKB</b><p>paid to {BRAND.ticker} holders</p></div>
        <div className="panel" style={{ flexGrow: 20 }}><h2><span className="num">20%</span> treasury</h2><b className="num">{fmt(o(d?.treasury))} OKB</b><p>for running the platform</p></div>
      </div>
      {d?.main && <Link className="btn" to={`/token/${d.main.address}`}>Trade {d.main.symbol}</Link>}
    </div>
  )
}
