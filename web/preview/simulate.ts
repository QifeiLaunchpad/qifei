// Stands in for X Layer: same pool math and fee rules as the contracts, kept in memory.
import { decodeFunctionData, encodeAbiParameters, encodeEventTopics, formatEther, parseEther, toHex, zeroAddress, type Address, type Hex } from 'viem'
import { ADDR } from '../src/config'
import { client, flyAbi, hookAbi, padAbi, SUPPLY, tokenAbi } from '../src/lib'

const ME: Address = '0x10A7a2b3C4D5e6F708192a3b4C5d6e7F8091A2b3'.toLowerCase() as Address
const DEAD = '0x000000000000000000000000000000000000dead', TICK = 175_000, TOP = 1.0001 ** (TICK / 2), L = SUPPLY / TOP
let seed = 11
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const addr = () => ('0x' + Array.from({ length: 40 }, () => Math.floor(rnd() * 16).toString(16)).join('')) as Address
const PEOPLE = Array.from({ length: 14 }, addr)
const n = (x: bigint) => Number(formatEther(x)), w = (x: number) => parseEther(Math.max(0, x).toFixed(12))
const now = () => Math.floor(Date.now() / 1000)

type T = { a: Address; creator: Address; created: number; tax: number; share: number; name: string; symbol: string; meta: string; s: number; volume: number; rewards: number
  bal: Map<string, number>; due: Map<string, number>; trades: { ts: number; tx: string; idx: number; trader: Address; buy: number; okb: number; tokens: number; fee: number; price: number }[] }
const tokens = new Map<string, T>()
const creators = new Map<string, number>()
const fly = { pending: 0, cycles: 0, buyback: 0, burned: 0, holders: 0, treasury: 0 }
let mine = 25, main = '', count = 0

function reward(t: T, amount: number) {
  t.rewards += amount
  const h = [...t.bal].filter(([a]) => a !== DEAD), sum = h.reduce((x, [, b]) => x + b, 0)
  if (sum) h.forEach(([a, b]) => t.due.set(a, (t.due.get(a) ?? 0) + (amount * b) / sum))
}
function quote(t: T, buy: boolean, amt: number) {
  const f = (1 + t.tax) / 100
  if (buy) { const s = 1 / (1 / t.s + (amt * (1 - f)) / L); return { s, out: L * (t.s - s), gross: amt, fee: amt * f } }
  const s = Math.min(TOP, t.s + amt / L), gross = L * (1 / t.s - 1 / s)
  return { s, out: gross * (1 - f), gross, fee: gross * f }
}
function trade(t: T, who: Address, to: string, buy: boolean, amt: number, ts = now()) {
  const q = quote(t, buy, amt), tax = (q.fee * t.tax) / (1 + t.tax), toHolders = tax * t.share
  t.s = q.s; t.volume += q.gross; fly.pending += q.fee - tax
  creators.set(t.creator, (creators.get(t.creator) ?? 0) + tax - toHolders)
  if (toHolders) reward(t, toHolders)
  const k = buy ? to : who, b = (t.bal.get(k) ?? 0) + (buy ? q.out : -amt)
  if (b > 1e-6) t.bal.set(k, b); else t.bal.delete(k)
  const tokensMoved = buy ? q.out : amt
  t.trades.push({ ts, tx: '0x' + (++count).toString(16).padStart(64, '0'), idx: count, trader: who, buy: +buy, okb: q.gross, tokens: tokensMoved, fee: q.fee, price: 1 / (t.s * t.s) })
  return q.out
}
function create(creator: Address, name: string, symbol: string, meta: string, tax: number, share: number, created: number) {
  const a = addr()
  const t: T = { a, creator, created, tax, share, name, symbol, meta, s: TOP, volume: 0, rewards: 0, bal: new Map(), due: new Map(), trades: [] }
  tokens.set(a, t)
  return t
}
function picture(bg: string, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas'); c.width = c.height = 128
  const g = c.getContext('2d')!; g.fillStyle = bg; g.fillRect(0, 0, 128, 128); g.lineWidth = 6; g.strokeStyle = '#122033'; g.lineCap = g.lineJoin = 'round'; draw(g)
  return c.toDataURL('image/png')
}
const blob = (g: CanvasRenderingContext2D, fill: string, d: string) => { const p = new Path2D(d); g.fillStyle = fill; g.fill(p); g.stroke(p) }
const line = (g: CanvasRenderingContext2D, d: string) => g.stroke(new Path2D(d))
const eyes = (g: CanvasRenderingContext2D, x: number, y: number, gap: number) => { g.fillStyle = '#122033'; for (const k of [x, x + gap]) { g.beginPath(); g.arc(k, y, 5, 0, 7); g.fill() } }

const SAMPLES: [string, string, string, number, number, number, number, string][] = [
  ['Lontar', 'LONTAR', 'The launchpad’s own token. The flywheel buys and burns it.', 0, 0, 20, 78, picture('#F0502D', (g) => { line(g, 'M64 112V80M64 80C40 76 36 58 36 38M64 80C88 76 92 58 92 38'); blob(g, '#FFC53D', 'M46 38a18 18 0 1 0 36 0a18 18 0 1 0-36 0') })],
  ['Mango Season', 'MANGO', 'Ripe for about nine days a year.', 3, 1, 16, 46, picture('#BFE3C0', (g) => { blob(g, '#FFB22E', 'M36 78C30 44 66 28 88 44C108 62 96 104 66 104C48 104 38 94 36 78Z'); blob(g, '#2E9E5B', 'M80 40C82 22 98 18 108 20C106 36 96 42 80 40Z'); eyes(g, 56, 72, 24) })],
  ['Komodo Nap', 'KMDO', 'Slow until lunch.', 5, 0.6, 13, 38, picture('#F6D9A8', (g) => { blob(g, '#6C9A5B', 'M18 78C22 50 52 42 82 50C104 54 116 68 112 82C94 92 40 96 18 78Z'); line(g, 'M34 78H104'); line(g, 'M80 64Q87 70 94 64') })],
  ['Layangan', 'LYGN', 'A kite with commitment issues.', 0, 0, 9, 20, picture('#A9D6F0', (g) => { blob(g, '#E8475B', 'M64 16L98 56L64 98L30 56Z'); line(g, 'M64 16V98M30 56H98M64 98Q50 108 66 118') })],
  ['Kopi Tubruk', 'KOPI', 'Let the grounds settle first.', 2, 0.5, 5, 26, picture('#F3E9DC', (g) => { blob(g, '#fff', 'M28 50H88V84Q88 106 58 106Q28 106 28 84Z'); blob(g, '#6B3E26', 'M28 50H88V62H28Z'); line(g, 'M88 60Q108 60 106 74Q104 88 88 86M46 36Q40 28 48 20M68 36Q62 28 70 20') })],
  ['Becak Racer', 'BECAK', 'Three wheels, no brakes.', 1, 1, 2, 14, picture('#FFD9E0', (g) => { blob(g, '#3E7BD6', 'M24 78V48Q44 28 66 48V78Z'); line(g, 'M66 70H94L88 44M88 44H100'); blob(g, '#fff', 'M22 92a14 14 0 1 0 28 0a14 14 0 1 0-28 0'); blob(g, '#fff', 'M80 92a14 14 0 1 0 28 0a14 14 0 1 0-28 0') })],
]
for (const [name, symbol, description, tax, share, hours, trades, image] of SAMPLES) {
  const start = now() - hours * 3600, t = create(PEOPLE[Math.floor(rnd() * 14)], name, symbol, JSON.stringify({ image, description }), tax, share, start)
  if (!main) main = t.a
  for (let i = 0; i < trades; i++) auto(t, start + Math.floor(((i + rnd()) / trades) * hours * 3590))
}
function auto(t: T, ts?: number) {
  const who = PEOPLE[Math.floor(rnd() * 14)], held = t.bal.get(who) ?? 0
  if (held && rnd() < 0.44) trade(t, who, who, false, held * (0.2 + rnd() * 0.6), ts)
  else trade(t, who, who, true, 0.05 + rnd() * 2.2, ts)
}
// Someone else trades every few seconds, so the page feels alive.
setInterval(() => { const l = [...tokens.values()]; if (!document.hidden) auto(l[Math.floor(rnd() * rnd() * l.length)]) }, 7000)

function runFlywheel() {
  const pot = fly.pending, t = tokens.get(main)!
  fly.pending = 0
  const burned = trade(t, ADDR.flywheel, DEAD, true, pot / 2)
  reward(t, pot * 0.3)
  fly.cycles++; fly.buyback += pot / 2; fly.burned += burned; fly.holders += pot * 0.3; fly.treasury += pot * 0.2; mine += pot * 0.2
}
{ const keep = mine; runFlywheel(); mine = keep; auto(tokens.get(main)!) }

const raw = (t: T) => ({ token: t.a, creator: t.creator, createdAt: BigInt(t.created), taxBps: t.tax * 100, holderShareBps: t.share * 10_000, name: t.name, symbol: t.symbol,
  sqrtPriceX96: BigInt(Math.floor(t.s * 2 ** 40)) * 2n ** 56n, volume: w(t.volume), burned: w(t.bal.get(DEAD) ?? 0), totalRewards: w(t.rewards), metadata: t.meta })
const get = (a: string) => { const t = tokens.get(a.toLowerCase()); if (!t) throw new Error('UnknownToken'); return t }

function read(address: string, fn: string, args: readonly any[] = []): unknown {
  switch (fn) {
    case 'tokenCount': return BigInt(tokens.size)
    case 'getTokens': return [...tokens.values()].reverse().slice(Number(args[0]), Number(args[0] + args[1])).map(raw)
    case 'getToken': return raw(get(args[0]))
    case 'startTick': return TICK
    case 'balanceOf': return w(get(address).bal.get(args[0].toLowerCase()) ?? 0)
    case 'claimable': return w(get(address).due.get(args[0].toLowerCase()) ?? 0)
    case 'allowance': return 2n ** 255n
    case 'creatorOwed': return w(creators.get(args[0].toLowerCase()) ?? 0)
    case 'mainToken': return main || zeroAddress
    case 'keeper': return ME
    case 'pending': return w(fly.pending)
    case 'cycles': return BigInt(fly.cycles)
    case 'totalBuyback': return w(fly.buyback)
    case 'totalBurned': return w(fly.burned)
    case 'totalToHolders': return w(fly.holders)
    case 'totalToTreasury': return w(fly.treasury)
  }
  throw new Error('Not simulated: ' + fn)
}
const receipts = new Map<string, unknown>()
function execute(to: string, data: Hex, value: number) {
  const { functionName: fn, args = [] } = decodeFunctionData({ abi: [...padAbi, ...tokenAbi, ...hookAbi, ...flyAbi], data }) as { functionName: string; args?: readonly any[] }
  if (value > mine) throw new Error('insufficient funds')
  const logs: unknown[] = []
  if (fn === 'launch') {
    const t = create(ME, args[0], args[1], args[2], args[3] / 100, args[4] / 10_000, now())
    if (value) { mine -= value; trade(t, ME, ME, true, value) }
    logs.push({ address: ADDR.launchpad, topics: encodeEventTopics({ abi: padAbi, eventName: 'Launched', args: { token: t.a, creator: ME } }),
      data: encodeAbiParameters([{ type: 'string' }, { type: 'string' }, { type: 'uint16' }, { type: 'uint16' }], [args[0], args[1], args[3], args[4]]) })
  } else if (fn === 'buy') { mine -= value; trade(get(args[0]), ME, ME, true, value) }
  else if (fn === 'sell') { const t = get(args[0]); mine += trade(t, ME, ME, false, Math.min(n(args[1]), t.bal.get(ME) ?? 0)) }
  else if (fn === 'claim') { const t = get(to); mine += t.due.get(ME) ?? 0; t.due.delete(ME) }
  else if (fn === 'claimCreator') { mine += creators.get(ME) ?? 0; creators.delete(ME) }
  else if (fn === 'execute') runFlywheel()
  const hash = '0x' + (++count).toString(16).padStart(64, '0')
  receipts.set(hash, { status: 'success', logs })
  return hash
}

Object.assign(client, {
  readContract: async (p: any) => read(p.address, p.functionName, p.args),
  simulateContract: async (p: any) => ({ request: { ...p, chain: null, gas: 1n },
    result: p.functionName === 'quote' ? w(quote(get(p.args[0]), p.args[1], n(p.args[2])).out) : undefined }),
  getBalance: async () => w(mine),
  waitForTransactionReceipt: async ({ hash }: { hash: string }) => { await new Promise((r) => setTimeout(r, 900)); return receipts.get(hash) },
})

const real = window.fetch.bind(window)
window.fetch = (async (u: string, o?: RequestInit) => {
  const m = /^sim:\/\/x\/(\w+)\/?(0x\w+)?(?:\?tf=(\d+))?/.exec(String(u))
  if (!m) return real(u, o)
  const t = m[2] ? get(m[2]) : null
  let out: unknown
  if (m[1] === 'stats') out = { okbUsd: null, tokens: Object.fromEntries([...tokens.values()].map((t) => {
    const d = t.trades.filter((x) => x.ts > now() - 86400), sp = t.trades.slice(-40).map((x) => x.price * SUPPLY)
    return [t.a, { volume24h: d.reduce((x, y) => x + y.okb, 0), trades24h: d.length, change24h: sp.length ? (sp.at(-1)! / (t.trades[0].price * SUPPLY) - 1) * 100 : 0, holders: t.bal.size, spark: sp }]
  })) }
  else if (m[1] === 'token') { const h = [...t!.bal].filter(([a]) => a !== DEAD).sort((a, b) => b[1] - a[1]); out = { okbUsd: null, trades: t!.trades.slice(-100).reverse(), holderCount: h.length, holders: h.slice(0, 25).map(([account, amount]) => ({ account, amount })) } }
  else {
    const tf = Number(m[3]), cs: any[] = []
    for (const r of t!.trades) {
      const time = r.ts - (r.ts % tf), p = r.price * SUPPLY, c = cs.at(-1)
      if (c?.time === time) { c.high = Math.max(c.high, p); c.low = Math.min(c.low, p); c.close = p; c.volume += r.okb }
      else { const open = c?.close ?? p; cs.push({ time, open, high: Math.max(open, p), low: Math.min(open, p), close: p, volume: r.okb }) }
    }
    out = cs
  }
  return new Response(JSON.stringify(out))
}) as typeof fetch

const provider = {
  async request({ method, params }: { method: string; params?: any[] }) {
    if (method === 'eth_requestAccounts' || method === 'eth_accounts') return [ME]
    if (method === 'eth_chainId') return toHex(196)
    if (method === 'eth_sendTransaction') { await new Promise((r) => setTimeout(r, 400)); const t = params![0]; return execute(t.to, t.data, t.value ? n(BigInt(t.value)) : 0) }
    return null
  },
  on() {}, removeListener() {},
}
addEventListener('eip6963:requestProvider', () => dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail: { info: { uuid: 'practice', name: 'Practice wallet (25 OKB)', icon: '', rdns: 'practice' }, provider } })))
