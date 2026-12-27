// Runs the flywheel once enough fees have collected. The wallet made here can only do that:
// the contract's owner names it as keeper, and it holds a little OKB for gas.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { createWalletClient, defineChain, formatEther, http, parseAbi, parseEther, publicActions } from 'viem'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'

const abi = parseAbi([
  'function pending() view returns (uint256)', 'function keeper() view returns (address)', 'function mainToken() view returns (address)',
  'function execute(uint256 minBurn)', 'function quote(address token, bool isBuy, uint256 amountIn) returns (uint256)',
])
const SLIPPAGE = 97n // percent of the quoted burn that must come out

export function flywheelRobot({ rpc, dep, dir, min = '0.1', every = 30_000, pause = 600_000 }) {
  const file = path.join(dir, 'flywheel-keeper.key')
  if (!existsSync(file)) writeFileSync(file, generatePrivateKey(), { mode: 0o600 })
  const account = privateKeyToAccount(readFileSync(file, 'utf8').trim()), MIN = parseEther(min)
  const chain = defineChain({ id: dep.chainId, name: 'X Layer', nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 }, rpcUrls: { default: { http: [rpc] } } })
  const c = createWalletClient({ account, chain, transport: http(rpc, { retryCount: 3 }) }).extend(publicActions)
  const state = { address: account.address, threshold: min, active: false, okb: '0', pending: '0', last: null, error: null }
  const read = (functionName) => c.readContract({ address: dep.flywheel, abi, functionName })
  let sent = null, notBefore = 0

  async function tick() {
    // A transaction that was sent is settled before another is considered.
    if (sent) {
      const r = await c.waitForTransactionReceipt({ hash: sent, timeout: 60_000 })
      state.last = { tx: sent, at: Date.now(), ok: r.status === 'success' }
      sent = null
      if (r.status !== 'success') { notBefore = Date.now() + pause; throw new Error('flywheel run failed on-chain') }
    }
    const [pot, keeper, okb] = await Promise.all([read('pending'), read('keeper'), c.getBalance({ address: account.address })])
    Object.assign(state, { active: keeper.toLowerCase() === account.address.toLowerCase(), okb: formatEther(okb), pending: formatEther(pot) })
    if (!state.active || pot < MIN || Date.now() < notBefore) return false
    const { result } = await c.simulateContract({ address: dep.launchpad, abi, functionName: 'quote', args: [await read('mainToken'), true, pot / 2n] })
    const { request } = await c.simulateContract({ account, address: dep.flywheel, abi, functionName: 'execute', args: [(result * SLIPPAGE) / 100n] })
    sent = await c.writeContract(request)
    console.log('flywheel', formatEther(pot), 'OKB', sent)
    return true
  }
  async function loop() {
    let again = false
    try { again = await tick(); state.error = null } catch (e) {
      state.error = (e.shortMessage ?? e.message).slice(0, 160)
      console.error(new Date().toISOString(), 'flywheel', state.error)
      if (!sent) notBefore = Math.max(notBefore, Date.now() + Math.min(pause, 60_000))
    }
    setTimeout(loop, again ? 2000 : every)
  }
  return { state, tick, start: loop }
}
