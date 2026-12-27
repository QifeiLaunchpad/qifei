import { Link } from 'react-router-dom'
import { formatEther } from 'viem'
import { ADDR, DEPLOYED } from '../config'
import { client, fetchTokens, fmt, hookAbi, SUPPLY, tokenAbi, usePoll } from '../lib'
import { Avatar } from '../TokenList'
import { useWallet } from '../wallet'

export function Portfolio() {
  const { account, connect, send, busy } = useWallet()
  const { data: d, refresh, failed } = usePoll(async () => {
    if (!account || !DEPLOYED) return null
    const [tokens, creator] = await Promise.all([fetchTokens(), client.readContract({ address: ADDR.hook, abi: hookAbi, functionName: 'creatorOwed', args: [account] })])
    const rows = await Promise.all(tokens.map(async (t) => {
      const [bal, due] = await Promise.all((['balanceOf', 'claimable'] as const).map((functionName) => client.readContract({ address: t.address, abi: tokenAbi, functionName, args: [account] })))
      return { t, bal: Number(formatEther(bal)), due }
    }))
    return { creator, mine: tokens.filter((t) => t.creator.toLowerCase() === account.toLowerCase()), rows: rows.filter((r) => r.bal > 0 || r.due > 0n) }
  }, [account], 10_000)
  if (!account) return <div className="page"><h1>Portfolio</h1><div className="empty"><p>Connect a wallet to see your tokens and claim what you earned.</p><button className="btn" onClick={connect}>Connect wallet</button></div></div>
  return (
    <div className="page"><h1>Portfolio</h1>
      {d && (d.creator > 0n || d.mine.length > 0) && <div className="pot"><span>Creator earnings from {d.mine.length} {d.mine.length === 1 ? 'launch' : 'launches'}</span><b className="num">{fmt(Number(formatEther(d.creator)), 6)} OKB</b>
        <button className="btn" disabled={!!busy || !d.creator} onClick={async () => { if (await send('Claim', (w, a) => w.writeContract({ address: ADDR.hook, abi: hookAbi, functionName: 'claimCreator', account: a, chain: w.chain }))) refresh() }}>Claim earnings</button></div>}
      {d?.rows.length ? <div className="scroll"><table className="list"><thead><tr><th>Token</th><th>Balance</th><th className="hide-s">Value</th><th>Rewards</th><th /></tr></thead><tbody>{d.rows.map(({ t, bal, due }) => (
        <tr key={t.address}><td><Link className="who" to={`/token/${t.address}`}><Avatar t={t} /><span><b>{t.name}</b><small>{t.symbol}</small></span></Link></td><td className="num">{fmt(bal)}</td><td className="num hide-s">{fmt((bal * t.mcap) / SUPPLY)} OKB</td><td className="num">{fmt(Number(formatEther(due)), 6)} OKB</td>
          <td><button className="btn small" disabled={!!busy || !due} onClick={async () => { if (await send('Claim', (w, a) => w.writeContract({ address: t.address, abi: tokenAbi, functionName: 'claim', account: a, chain: w.chain }))) refresh() }}>Claim</button></td></tr>))}</tbody></table></div>
        : <div className="empty">{d === undefined && !failed ? 'Loading your tokens…' : failed && !d ? 'Could not reach X Layer. Retrying…' : <><p>No tokens here yet.</p><Link className="btn" to="/explore">Explore tokens</Link></>}</div>}
    </div>
  )
}
