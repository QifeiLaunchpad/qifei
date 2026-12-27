import { useCallback, useEffect, useState } from 'react'
import { createPublicClient, formatEther, http, parseAbi, type Address } from 'viem'
import { ADDR, chain, INDEXER, RPC } from './config'
import { tr } from './i18n'

export const client = createPublicClient({ chain, transport: http(RPC, { batch: { batchSize: 8 } }), pollingInterval: 1500 })

export const padAbi = parseAbi([
  'struct V { address token; address creator; uint64 createdAt; uint16 taxBps; uint16 holderShareBps; string name; string symbol; uint160 sqrtPriceX96; uint256 volume; uint256 burned; uint256 totalRewards; string metadata; }',
  'function getTokens(uint256 offset, uint256 limit) view returns (V[])',
  'function getToken(address token) view returns (V)',
  'function tokenCount() view returns (uint256)',
  'function startTick() view returns (int24)',
  'function launch(string name, string symbol, string metadata, uint16 taxBps, uint16 holderShareBps, uint256 minTokensOut) payable returns (address)',
  'function buy(address token, address to, uint256 minOut, uint256 deadline) payable returns (uint256)',
  'function sell(address token, uint256 amount, uint256 minOut, uint256 deadline) returns (uint256)',
  'function quote(address token, bool isBuy, uint256 amount) returns (uint256)',
  'event Launched(address indexed token, address indexed creator, string name, string symbol, uint16 taxBps, uint16 holderShareBps)',
  'error Slippage()', 'error Expired()', 'error BadInput()', 'error UnknownToken()',
])
export const tokenAbi = parseAbi([
  'function balanceOf(address) view returns (uint256)',
  'function allowance(address,address) view returns (uint256)',
  'function approve(address,uint256) returns (bool)',
  'function claimable(address) view returns (uint256)',
  'function claim() returns (uint256)',
])
export const hookAbi = parseAbi([
  'function creatorOwed(address) view returns (uint256)',
  'function claimCreator() returns (uint256)',
])
export const flyAbi = parseAbi([
  'function pending() view returns (uint256)', 'function mainToken() view returns (address)', 'function keeper() view returns (address)',
  'function cycles() view returns (uint256)', 'function totalBuyback() view returns (uint256)', 'function totalBurned() view returns (uint256)',
  'function totalToHolders() view returns (uint256)', 'function totalToTreasury() view returns (uint256)', 'function execute(uint256 minBurn)', 'function owner() view returns (address)', 'function setKeeper(address k)',
])

export const SUPPLY = 1e9
export type Meta = { image?: string; description?: string; x?: string; telegram?: string; website?: string }
export type Token = {
  address: Address; creator: Address; createdAt: number; tax: number; holderShare: number
  name: string; symbol: string; mcap: number; volume: number; burned: number; rewards: number; meta: Meta
}
export type Stat = { volume24h: number; trades24h: number; change24h: number; holders: number; spark: number[] }
export type Trade = { ts: number; tx: string; idx: number; trader: Address; buy: number; okb: number; tokens: number; fee: number }

const n18 = (x: bigint) => Number(formatEther(x))
const https = (u: unknown) => (typeof u === 'string' && /^https:\/\/[^\s"'<>]+$/i.test(u) ? u : undefined)

/** Metadata is written by strangers, so only known-safe shapes get through. */
export function parseMeta(raw: string): Meta {
  try {
    const m = JSON.parse(raw)
    return {
      image: typeof m.image === 'string' && /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(m.image) ? m.image : undefined,
      description: typeof m.description === 'string' ? m.description.slice(0, 500) : undefined,
      x: https(m.x), telegram: https(m.telegram), website: https(m.website),
    }
  } catch { return {} }
}
type Raw = { token: Address; creator: Address; createdAt: bigint; taxBps: number; holderShareBps: number; name: string; symbol: string; sqrtPriceX96: bigint; volume: bigint; burned: bigint; totalRewards: bigint; metadata: string }
function toToken(v: Raw): Token {
  const r = Number(v.sqrtPriceX96) / 2 ** 96
  return {
    address: v.token, creator: v.creator, createdAt: Number(v.createdAt), tax: v.taxBps / 100, holderShare: v.holderShareBps / 100,
    name: v.name, symbol: v.symbol, mcap: SUPPLY / (r * r), volume: n18(v.volume), burned: n18(v.burned), rewards: n18(v.totalRewards), meta: parseMeta(v.metadata),
  }
}
const pad = { address: ADDR.launchpad, abi: padAbi } as const
export async function fetchTokens(): Promise<Token[]> {
  const total = Number(await client.readContract({ ...pad, functionName: 'tokenCount' }))
  const size = 40, pages = Math.ceil(Math.min(total, 400) / size)
  const res = await Promise.all(Array.from({ length: pages }, (_, i) =>
    client.readContract({ ...pad, functionName: 'getTokens', args: [BigInt(i * size), BigInt(size)] })))
  return res.flat().map(toToken)
}
export const fetchToken = async (a: Address) => toToken(await client.readContract({ ...pad, functionName: 'getToken', args: [a] }))
export async function api<T>(path: string): Promise<T> {
  if (!INDEXER) throw new Error('no indexer')
  const r = await fetch(`${INDEXER}/${path}`)
  if (!r.ok) throw new Error(`indexer ${r.status}`)
  return r.json()
}
export type Stats = { okbUsd: number | null; tokens: Record<string, Stat> }

/** Poll a loader. Keeps the last good value when a refresh fails. */
export function usePoll<T>(load: () => Promise<T>, deps: unknown[], ms = 5000) {
  const [data, setData] = useState<T>()
  const [failed, setFailed] = useState(false)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const fn = useCallback(load, deps)
  const refresh = useCallback(async () => {
    try { setData(await fn()); setFailed(false) } catch { setFailed(true) }
  }, [fn])
  useEffect(() => {
    let live = true
    setData(undefined); setFailed(false)
    const run = () => fn().then((d) => { if (live) { setData(d); setFailed(false) } }, () => live && setFailed(true))
    run()
    const t = setInterval(() => document.hidden || run(), ms)
    return () => { live = false; clearInterval(t) }
  }, [fn, ms])
  return { data, failed, refresh }
}

export function fmt(x: number, d = 4): string {
  if (!isFinite(x)) return '0'
  const a = Math.abs(x)
  if (a >= 1e9) return (x / 1e9).toFixed(2) + 'B'
  if (a >= 1e6) return (x / 1e6).toFixed(2) + 'M'
  if (a >= 1e4) return (x / 1e3).toFixed(1) + 'K'
  if (a >= 1) return x.toLocaleString('en-US', { maximumFractionDigits: 2 })
  if (a === 0) return '0'
  if (a < 10 ** -d) return '<' + (10 ** -d).toFixed(d)
  return x.toFixed(d).replace(/0+$/, '')
}
export const money = (okb: number, usd?: number | null) => (usd ? '$' + fmt(okb * usd, 2) : fmt(okb) + ' OKB')
export const short = (a: string) => a.slice(0, 6) + '…' + a.slice(-4)
export function ago(ts: number) {
  const s = Math.max(0, Math.floor(Date.now() / 1000) - ts)
  const [n, en, zh] = s < 60 ? [s, 's', '秒'] : s < 3600 ? [s / 60, 'm', '分钟'] : s < 86400 ? [s / 3600, 'h', '小时'] : [s / 86400, 'd', '天']
  return Math.floor(n) + tr(en, zh)
}
/** First-buy estimate for a pool that does not exist yet. Same math as the single-range v4 position. */
export function estimateFirstBuy(okb: number, tick: number, taxPct: number) {
  const net = okb * (1 - (1 + taxPct) / 100)
  const top = 1.0001 ** (tick / 2)
  const L = SUPPLY / top
  return L * (top - 1 / (1 / top + net / L))
}
export function explain(e: unknown): string {
  const s = String((e as { shortMessage?: string })?.shortMessage ?? (e as Error)?.message ?? e)
  if (/reject|denied/i.test(s)) return tr('You cancelled the request in your wallet.', '您已在钱包中取消请求。')
  if (/Slippage/.test(s)) return tr('The price moved past your slippage limit. Try again or raise the limit.', '价格变动超出滑点上限，请重试或调高上限。')
  if (/Expired/.test(s)) return tr('The transaction took too long and expired. Try again.', '交易等待过久已过期，请重试。')
  if (/insufficient funds|exceeds the balance/i.test(s)) return tr('Not enough OKB for this amount plus gas.', 'OKB 余额不足以支付该金额和 Gas。')
  return s.split('\n')[0].slice(0, 180)
}
