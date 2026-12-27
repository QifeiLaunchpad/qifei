import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { createWalletClient, custom, numberToHex, type Address, type EIP1193Provider, type WalletClient } from 'viem'
import { useTr } from './i18n'
import { chain, RPC, EXPLORER } from './config'
import { client, explain } from './lib'

type Found = { info: { uuid: string; name: string; icon: string; rdns: string }; provider: EIP1193Provider }
type Toast = { text: string; bad?: boolean }
type Ctx = {
  account?: Address; balance: bigint; connect: () => void; disconnect: () => void; refresh: () => void
  /** Runs a transaction on the right chain, waits for it, reports the outcome. */
  send: (label: string, fn: (w: WalletClient, a: Address) => Promise<`0x${string}`>) => Promise<Awaited<ReturnType<typeof client.waitForTransactionReceipt>> | null>
  busy: string | null; notify: (t: Toast) => void
}
const C = createContext<Ctx>(null!)
export const useWallet = () => useContext(C)

export function WalletProvider({ children }: { children: ReactNode }) {
  const tr = useTr()
  const [found, setFound] = useState<Found[]>([])
  const [active, setActive] = useState<Found>()
  const [account, setAccount] = useState<Address>()
  const [balance, setBalance] = useState(0n)
  const [busy, setBusy] = useState<string | null>(null)
  const [toast, notify] = useState<Toast | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<Found>).detail
      setFound((f) => (f.some((x) => x.info.uuid === d.info.uuid) ? f : [...f, d]))
    }
    addEventListener('eip6963:announceProvider', on)
    dispatchEvent(new Event('eip6963:requestProvider'))
    const legacy = (window as { ethereum?: EIP1193Provider }).ethereum
    const t = setTimeout(() => legacy && setFound((f) => (f.length ? f : [{ info: { uuid: 'legacy', name: 'Browser wallet', icon: '', rdns: 'legacy' }, provider: legacy }])), 400)
    return () => { removeEventListener('eip6963:announceProvider', on); clearTimeout(t) }
  }, [])

  // Quiet reconnect to the wallet used last time.
  useEffect(() => {
    const last = found.find((f) => f.info.rdns === localStorage.wallet)
    if (!last || active) return
    last.provider.request({ method: 'eth_accounts' }).then((a) => { if (a[0]) { setActive(last); setAccount(a[0]) } }, () => {})
  }, [found, active])

  useEffect(() => {
    if (!active?.provider.on) return
    const on = (a: Address[]) => setAccount(a[0])
    active.provider.on('accountsChanged', on)
    return () => active.provider.removeListener('accountsChanged', on)
  }, [active])

  const refresh = useCallback(() => {
    if (account) client.getBalance({ address: account }).then(setBalance, () => {})
    else setBalance(0n)
  }, [account])
  useEffect(() => { refresh(); const t = setInterval(refresh, 10_000); return () => clearInterval(t) }, [refresh])
  useEffect(() => { if (toast) { const t = setTimeout(() => notify(null), 7000); return () => clearTimeout(t) } }, [toast])

  async function pick(f: Found) {
    dialog.current?.close()
    try {
      const a = await f.provider.request({ method: 'eth_requestAccounts' })
      setActive(f); setAccount(a[0]); localStorage.wallet = f.info.rdns
    } catch (e) { notify({ text: explain(e), bad: true }) }
  }
  async function ensureChain(p: EIP1193Provider) {
    const chainId = numberToHex(chain.id)
    if (Number(await p.request({ method: 'eth_chainId' })) === chain.id) return
    try { await p.request({ method: 'wallet_switchEthereumChain', params: [{ chainId }] }) } catch (e) {
      if ((e as { code?: number }).code === 4001) throw e
      await p.request({ method: 'wallet_addEthereumChain', params: [{ chainId, chainName: chain.name, nativeCurrency: chain.nativeCurrency, rpcUrls: [RPC], blockExplorerUrls: [EXPLORER] }] })
    }
  }
  const send: Ctx['send'] = async (label, fn) => {
    if (!active || !account) { dialog.current?.showModal(); return null }
    setBusy(label)
    try {
      await ensureChain(active.provider)
      const hash = await fn(createWalletClient({ account, chain, transport: custom(active.provider) }), account)
      const r = await client.waitForTransactionReceipt({ hash })
      if (r.status !== 'success') throw new Error(tr(`${label} failed on-chain. Only gas was spent.`, `${label}在链上失败，仅消耗了 Gas。`))
      notify({ text: tr(`${label} confirmed`, `${label}成功`) })
      refresh()
      return r
    } catch (e) { notify({ text: explain(e), bad: true }); return null } finally { setBusy(null) }
  }

  return (
    <C.Provider value={{ account, balance, busy, refresh, send, notify, connect: () => dialog.current?.showModal(),
      disconnect: () => { setAccount(undefined); setActive(undefined); localStorage.removeItem('wallet') } }}>
      {children}
      <dialog ref={dialog} className="dialog" onClick={(e) => e.target === dialog.current && dialog.current?.close()}>
        <div className="dialog-in">
          <h2>{tr('Connect a wallet', '连接钱包')}</h2>
          {found.map((f) => (
            <button key={f.info.uuid} className="wallet" onClick={() => pick(f)}>
              {f.info.icon.startsWith('data:image/') && <img src={f.info.icon} alt="" width={28} height={28} />}{f.info.name}
            </button>
          ))}
          {!found.length && <p>{tr('No wallet found in this browser. Install OKX Wallet or MetaMask, or open this site from your wallet app’s browser.', '此浏览器中未检测到钱包。请安装 OKX Wallet 或 MetaMask，或在钱包 App 的浏览器中打开本站。')}</p>}
          <button className="btn ghost" onClick={() => dialog.current?.close()}>{tr('Close', '关闭')}</button>
        </div>
      </dialog>
      <div role="status" aria-live="polite">{toast && <div className={'toast' + (toast.bad ? ' bad' : '')}>{toast.text}</div>}</div>
    </C.Provider>
  )
}
