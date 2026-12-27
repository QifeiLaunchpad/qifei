import { Link } from 'react-router-dom'
import { formatEther } from 'viem'
import { ADDR, DEPLOYED } from '../config'
import { client, fetchTokens, fmt, hookAbi, SUPPLY, tokenAbi, usePoll } from '../lib'
import { Avatar } from '../TokenList'
import { useTr } from '../i18n'
import { useWallet } from '../wallet'

export function Portfolio() {
  const tr = useTr()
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
  if (!account) return <div className="page"><h1>{tr('Portfolio', '资产')}</h1><div className="empty"><p>{tr('Connect a wallet to see your tokens and claim what you earned.', '连接钱包即可查看您的代币并领取收益。')}</p><button className="btn" onClick={connect}>{tr('Connect wallet', '连接钱包')}</button></div></div>
  return (
    <div className="page"><h1>{tr('Portfolio', '资产')}</h1>
      {d && (d.creator > 0n || d.mine.length > 0) && <div className="pot"><span>{tr(`Creator earnings from ${d.mine.length} ${d.mine.length === 1 ? 'launch' : 'launches'}`, `${d.mine.length} 次发币的创建者收益`)}</span><b className="num">{fmt(Number(formatEther(d.creator)), 6)} OKB</b>
        <button className="btn" disabled={!!busy || !d.creator} onClick={async () => { if (await send(tr('Claim', '领取'), (w, a) => w.writeContract({ address: ADDR.hook, abi: hookAbi, functionName: 'claimCreator', account: a, chain: w.chain }))) refresh() }}>{tr('Claim earnings', '领取收益')}</button></div>}
      {d?.rows.length ? <div className="scroll"><table className="list folio"><thead><tr><th>{tr('Token', '代币')}</th><th>{tr('Balance', '余额')}</th><th className="hide-s">{tr('Value', '价值')}</th><th>{tr('Rewards', '奖励')}</th><th /></tr></thead><tbody>{d.rows.map(({ t, bal, due }) => (
        <tr key={t.address}><td><Link className="who" to={`/token/${t.address}`}><Avatar t={t} /><span><b>{t.name}</b><small>{t.symbol}</small></span></Link></td><td className="num">{fmt(bal)}</td><td className="num hide-s">{fmt((bal * t.mcap) / SUPPLY)} OKB</td><td className="num" data-label={tr('Rewards', '奖励')}>{fmt(Number(formatEther(due)), 6)} OKB</td>
          <td><button className="btn small" disabled={!!busy || !due} onClick={async () => { if (await send(tr('Claim', '领取'), (w, a) => w.writeContract({ address: t.address, abi: tokenAbi, functionName: 'claim', account: a, chain: w.chain }))) refresh() }}>{tr('Claim', '领取')}</button></td></tr>))}</tbody></table></div>
        : <div className="empty">{d === undefined && !failed ? tr('Loading your tokens…', '正在加载您的代币…') : failed && !d ? tr('Could not reach X Layer. Retrying…', '无法连接 X Layer，正在重试…') : <><p>{tr('No tokens here yet.', '这里还没有代币。')}</p><Link className="btn" to="/explore">{tr('Explore tokens', '浏览代币')}</Link></>}</div>}
    </div>
  )
}
