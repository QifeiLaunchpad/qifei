// Reads Trade and Transfer events into SQLite and serves charts, trades, holders and 24h stats.
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { createPublicClient, http as rpc, parseAbi } from 'viem'
import { flywheelRobot } from './flywheel.mjs'

const env = process.env
const dep = JSON.parse(readFileSync(env.DEPLOYMENT ?? '../contracts/deployments/196.json', 'utf8'))
const RPC = env.RPC_URL ?? 'https://rpc.xlayer.tech'
const CHUNK = BigInt(env.CHUNK ?? 100) // public RPCs cap eth_getLogs ranges
const LAG = BigInt(env.CONFIRMATIONS ?? 3)
const POLL = Number(env.POLL_MS ?? 2000)
const PORT = Number(env.PORT ?? 8787)
const SUPPLY = 1e9
const ZERO = '0x0000000000000000000000000000000000000000'

const client = createPublicClient({ transport: rpc(RPC, { batch: { batchSize: 5 }, retryCount: 5 }) })
const abi = parseAbi([
  'event Trade(address indexed token, address indexed trader, bool isBuy, uint256 okb, uint256 tokens, uint256 fee, uint160 sqrtPriceX96)',
  'event Transfer(address indexed from, address indexed to, uint256 value)',
  'event Launched(address indexed token, address indexed creator, string name, string symbol, uint16 taxBps, uint16 holderShareBps)',
  'event Cycle(uint256 indexed id, uint256 buyback, uint256 burned, uint256 toHolders, uint256 toTreasury)',
])
const [tradeEvent, transferEvent, launchedEvent, cycleEvent] = abi

const db = new DatabaseSync(env.DB ?? `qifei-${dep.chainId}.db`)
db.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS tokens(token TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS trades(block INT, idx INT, ts INT, tx TEXT, token TEXT, trader TEXT, buy INT, okb REAL, tokens REAL, fee REAL, price REAL, PRIMARY KEY(block, idx));
CREATE INDEX IF NOT EXISTS trades_token ON trades(token, block, idx);
CREATE TABLE IF NOT EXISTS balances(token TEXT, account TEXT, amount TEXT, PRIMARY KEY(token, account));
CREATE INDEX IF NOT EXISTS trades_block ON trades(block, idx);
CREATE TABLE IF NOT EXISTS cycles(id INTEGER PRIMARY KEY, ts INT, tx TEXT, buyback REAL, burned REAL, holders REAL, treasury REAL);
CREATE INDEX IF NOT EXISTS cycles_tx ON cycles(tx);
CREATE TABLE IF NOT EXISTS launches(token TEXT PRIMARY KEY, block INT, ts INT, tx TEXT, creator TEXT, name TEXT, symbol TEXT);`)
const q = {
  get: db.prepare('SELECT v FROM meta WHERE k=?'),
  set: db.prepare('INSERT INTO meta VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v'),
  addToken: db.prepare('INSERT OR IGNORE INTO tokens VALUES(?)'),
  tokens: db.prepare('SELECT token FROM tokens'),
  addTrade: db.prepare('INSERT OR IGNORE INTO trades VALUES(?,?,?,?,?,?,?,?,?,?,?)'),
  bal: db.prepare('SELECT amount FROM balances WHERE token=? AND account=?'),
  setBal: db.prepare('INSERT INTO balances VALUES(?,?,?) ON CONFLICT(token,account) DO UPDATE SET amount=excluded.amount'),
}
const fork = `${dep.launchpad}`.toLowerCase()
if (q.get.get('launchpad') && q.get.get('launchpad').v !== fork) throw new Error('Database belongs to another deployment. Set DB to a new file.')
q.set.run('launchpad', fork)

const lower = (s) => s.toLowerCase()
const num = (x) => Number(x) / 1e18
const priceOf = (s) => { const r = Number(s) / 2 ** 96; return 1 / (r * r) } // OKB per token

async function step() {
  const head = (await client.getBlockNumber({ cacheTime: 0 })) - LAG
  let from = BigInt(q.get.get('next')?.v ?? dep.startBlock)
  while (from <= head) {
    const to = from + CHUNK - 1n < head ? from + CHUNK - 1n : head
    const launches = await client.getLogs({ address: dep.launchpad, event: launchedEvent, fromBlock: from, toBlock: to })
    const tokens = new Set(q.tokens.all().map((r) => r.token))
    launches.forEach((l) => tokens.add(lower(l.args.token)))
    const list = [...tokens]
    const batches = [client.getLogs({ address: dep.hook, event: tradeEvent, fromBlock: from, toBlock: to })]
    for (let i = 0; i < list.length; i += 200)
      batches.push(client.getLogs({ address: list.slice(i, i + 200), event: transferEvent, fromBlock: from, toBlock: to }))
    const [trades, ...tr] = await Promise.all(batches)
    const ts = new Map()
    const blocks = [...new Set(trades.map((t) => t.blockNumber))]
    for (let i = 0; i < blocks.length; i += 5) // the public RPC rejects large batches, so busy ranges go a few blocks at a time
      await Promise.all(blocks.slice(i, i + 5).map(async (b) => ts.set(b, Number((await client.getBlock({ blockNumber: b })).timestamp))))
    // One transaction per range, so a crash never double-counts a transfer.
    db.exec('BEGIN')
    try {
      launches.forEach((l) => q.addToken.run(lower(l.args.token)))
      for (const { args: a, ...l } of trades)
        q.addTrade.run(Number(l.blockNumber), l.logIndex, ts.get(l.blockNumber), l.transactionHash, lower(a.token), lower(a.trader),
          a.isBuy ? 1 : 0, num(a.okb), num(a.tokens), num(a.fee), priceOf(a.sqrtPriceX96))
      for (const { address, args: a } of tr.flat()) {
        const t = lower(address)
        const move = (who, d) => {
          who = lower(who)
          if (who !== ZERO) q.setBal.run(t, who, String(BigInt(q.bal.get(t, who)?.amount ?? 0) + d))
        }
        move(a.from, -a.value); move(a.to, a.value)
      }
      q.set.run('next', String(to + 1n))
      db.exec('COMMIT')
    } catch (e) { db.exec('ROLLBACK'); throw e }
    from = to + 1n
  }
}
// Flywheel runs and launches keep their own cursor, so an existing database fills them in without a full re-read.
async function stepExtras() {
  const head = (await client.getBlockNumber({ cacheTime: 0 })) - LAG
  let from = BigInt(q.get.get('extras')?.v ?? dep.startBlock)
  while (from <= head) {
    const spans = []
    for (let a = from; a <= head && spans.length < 2; a += CHUNK) spans.push([a, a + CHUNK - 1n < head ? a + CHUNK - 1n : head])
    const logs = (await Promise.all(spans.map(([fromBlock, toBlock]) => client.getLogs({ address: [dep.flywheel, dep.launchpad], events: [cycleEvent, launchedEvent], fromBlock, toBlock })))).flat()
    const rows = []
    for (const l of logs) rows.push([l, Number((await client.getBlock({ blockNumber: l.blockNumber })).timestamp)])
    db.exec('BEGIN')
    try {
      for (const [{ eventName, args: a, ...l }, ts] of rows) {
        if (eventName === 'Cycle') db.prepare('INSERT OR REPLACE INTO cycles VALUES(?,?,?,?,?,?,?)').run(Number(a.id), ts, l.transactionHash, num(a.buyback), num(a.burned), num(a.toHolders), num(a.toTreasury))
        else db.prepare('INSERT OR REPLACE INTO launches VALUES(?,?,?,?,?,?,?)').run(lower(a.token), Number(l.blockNumber), ts, l.transactionHash, lower(a.creator), a.name, a.symbol)
      }
      from = spans.at(-1)[1] + 1n
      q.set.run('extras', String(from))
      db.exec('COMMIT')
    } catch (e) { db.exec('ROLLBACK'); throw e }
  }
}
async function loopExtras() {
  try { await stepExtras() } catch (e) { console.error(new Date().toISOString(), 'extras', e.shortMessage ?? e.message) }
  setTimeout(loopExtras, POLL * 2)
}
async function loop() {
  try { await step() } catch (e) { console.error(new Date().toISOString(), e.shortMessage ?? e.message) }
  setTimeout(loop, POLL)
}

// The robot's wallet must outlive a redeploy, so without a volume it stays off.
const dir = path.dirname(path.resolve(env.DB ?? '.')), mount = env.RAILWAY_VOLUME_MOUNT_PATH
const durable = !env.RAILWAY_ENVIRONMENT_ID || (!!mount && !path.relative(mount, dir).startsWith('..'))
const robot = env.FLYWHEEL === '1' && durable ? flywheelRobot({ rpc: RPC, dep, dir, min: env.FLYWHEEL_MIN }) : null

let okbUsd = null
async function usd() {
  try {
    const r = await fetch('https://www.okx.com/api/v5/market/ticker?instId=OKB-USDT', { signal: AbortSignal.timeout(8000) })
    okbUsd = Number((await r.json()).data[0].last) || null
  } catch { okbUsd = null } // the site falls back to OKB-only prices
}

const EXCLUDED = [dep.poolManager, dep.launchpad, '0x000000000000000000000000000000000000dead'].map(lower)
const holdersOf = (t) => db.prepare(`SELECT account, amount FROM balances WHERE token=? AND amount!='0' AND account NOT IN (${EXCLUDED.map(() => '?')})`)
  .all(t, ...EXCLUDED).map((r) => ({ account: r.account, amount: num(r.amount) })).sort((a, b) => b.amount - a.amount)

const routes = {
  stats() {
    const since = Math.floor(Date.now() / 1000) - 86400
    const out = {}
    for (const { token } of q.tokens.all()) {
      const v = db.prepare('SELECT COALESCE(SUM(okb),0) v, COUNT(*) n FROM trades WHERE token=? AND ts>=?').get(token, since)
      const before = db.prepare('SELECT price FROM trades WHERE token=? AND ts<? ORDER BY block DESC, idx DESC LIMIT 1').get(token, since)
        ?? db.prepare('SELECT price FROM trades WHERE token=? ORDER BY block, idx LIMIT 1').get(token)
      const spark = db.prepare('SELECT price FROM trades WHERE token=? ORDER BY block DESC, idx DESC LIMIT 40').all(token).map((r) => r.price * SUPPLY).reverse()
      const last = spark.at(-1)
      out[token] = { volume24h: v.v, trades24h: v.n, change24h: last && before ? (last / (before.price * SUPPLY) - 1) * 100 : 0, holders: holdersOf(token).length, spark }
    }
    return { okbUsd, tokens: out }
  },
  token(t) {
    const trades = db.prepare('SELECT ts, tx, idx, trader, buy, okb, tokens, fee, price FROM trades WHERE token=? ORDER BY block DESC, idx DESC LIMIT 100').all(t)
    const h = holdersOf(t)
    return { okbUsd, trades, holderCount: h.length, holders: h.slice(0, 25) }
  },
  candles(t, url) {
    const tf = Math.min(86400, Math.max(60, Number(url.searchParams.get('tf')) || 300))
    const rows = db.prepare('SELECT ts, price, okb FROM trades WHERE token=? ORDER BY block DESC, idx DESC LIMIT 20000').all(t).reverse()
    const out = []
    for (const r of rows) {
      const time = r.ts - (r.ts % tf), p = r.price * SUPPLY
      const c = out.at(-1)
      if (c?.time === time) { c.high = Math.max(c.high, p); c.low = Math.min(c.low, p); c.close = p; c.volume += r.okb }
      else { const open = c?.close ?? p; out.push({ time, open, high: Math.max(open, p), low: Math.min(open, p), close: p, volume: r.okb }) }
    }
    return out.slice(-1000)
  },
  flywheel() {
    const all = db.prepare('SELECT id, ts, tx, buyback, burned, holders, treasury FROM cycles ORDER BY id').all()
    let sum = 0
    return { runs: all.slice(-50).reverse(), burned: all.map((r) => [r.ts, (sum += r.burned)]).slice(-2000) }
  },
  feed() {
    const trades = db.prepare(`SELECT t.ts, t.tx, t.idx, t.token, t.trader, t.buy, t.okb, t.tokens, l.symbol, c.id run FROM trades t
      JOIN launches l ON l.token=t.token LEFT JOIN cycles c ON c.tx=t.tx ORDER BY t.block DESC, t.idx DESC LIMIT 40`).all()
    return trades.map(({ run, ...t }) => ({ kind: run ? 'burn' : t.buy ? 'buy' : 'sell', ...t }))
      .concat(db.prepare("SELECT 'launch' kind, ts, tx, 0 idx, token, creator trader, 0 buy, 0 okb, 0 tokens, symbol FROM launches ORDER BY block DESC LIMIT 5").all())
      .sort((a, b) => b.ts - a.ts).slice(0, 40)
  },
  health: () => ({ ok: true, nextBlock: q.get.get('next')?.v ?? null, durable, flywheel: robot?.state ?? null }),
}
http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x')
  const [name, arg = ''] = url.pathname.slice(1).split('/')
  const needsToken = name === 'token' || name === 'candles'
  const ok = req.method === 'GET' && Object.hasOwn(routes, name) && (!needsToken || /^0x[0-9a-fA-F]{40}$/.test(arg))
  res.writeHead(ok ? 200 : 404, { 'content-type': 'application/json', 'access-control-allow-origin': env.CORS_ORIGIN ?? '*', 'cache-control': 'public, max-age=2' })
  try { res.end(JSON.stringify(ok ? routes[name](lower(arg), url) : { error: 'not found' })) }
  catch (e) { console.error(e); res.end('{"error":"internal"}') }
}).listen(PORT, () => console.log(`indexer on :${PORT}, chain ${dep.chainId}`))
usd(); setInterval(usd, 60_000); loop(); loopExtras(); robot?.start()
// Node ignores SIGTERM when it is a container's main process, so stop on it here.
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { db.close(); process.exit(0) })
