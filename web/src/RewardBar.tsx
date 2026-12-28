import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { formatEther } from 'viem'
import { ADDR, DEPLOYED } from './config'
import { client, fetchTokens, fmt, hookAbi, tokenAbi, usePoll } from './lib'
import { useTr } from './i18n'
import { useWallet } from './wallet'

const FLOOR = 10n ** 14n // under 0.0001 OKB is not worth interrupting anyone for
/** Tells a connected holder, on any page, that OKB is waiting to be claimed. */
export function RewardBar() {
  const tr = useTr(), { account } = useWallet(), { pathname } = useLocation(), [hidden, setHidden] = useState('')
  const { data: due = 0n } = usePoll(async () => {
    if (!account || !DEPLOYED) return 0n
    const [tokens, creator] = await Promise.all([fetchTokens(), client.readContract({ address: ADDR.hook, abi: hookAbi, functionName: 'creatorOwed', args: [account] })])
    const each = await Promise.all(tokens.map((t) => client.readContract({ address: t.address, abi: tokenAbi, functionName: 'claimable', args: [account] })))
    return each.reduce((a, b) => a + b, creator)
  }, [account, pathname === '/portfolio'], 30_000)
  if (!account || due < FLOOR || pathname === '/portfolio' || hidden === account) return null
  return <aside className="rewardbar"><span>{tr('You have', '您有')} <b className="num">{fmt(Number(formatEther(due)), 6)} OKB</b> {tr('waiting', '奖励待领取')}</span>
    <Link className="btn small" to="/portfolio">{tr('Claim', '去领取')}</Link>
    <button className="icon" onClick={() => setHidden(account)} aria-label={tr('Hide', '关闭')}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg></button></aside>
}
