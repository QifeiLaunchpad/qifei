import { defineChain, type Address } from 'viem'

/** Everything brand-related lives here, in public/logo.svg, and in the colors at the top of styles.css. */
export const BRAND = {
  name: 'Qifei',
  hanzi: '起飞',
  ticker: 'QIFEIPAD',
  x: 'https://x.com/qifeipadfun', // Links show up once filled in.
  telegram: '',
}

const env = import.meta.env
const id = Number(env.VITE_CHAIN_ID || 196)
export const RPC: string = env.VITE_RPC_URL || 'https://rpc.xlayer.tech'
/** The live X Layer deployment, used unless .env.local says otherwise. */
const LIVE = id === 196 ? { launchpad: '0x5A585191EEcc481D1E491dA96bA8e434c0Dc6B10', hook: '0xe20913EC37D5e612D6cdd0526C7AecDc2Cb0A8CC', flywheel: '0xEe8D4FED9F9a5d299595F87445624C375026C3a6' } : { launchpad: '', hook: '', flywheel: '' }
export const ADDR = {
  launchpad: (env.VITE_LAUNCHPAD || LIVE.launchpad) as Address,
  hook: (env.VITE_HOOK || LIVE.hook) as Address,
  flywheel: (env.VITE_FLYWHEEL || LIVE.flywheel) as Address,
}
/** Charts, trades, holders and volume. The live indexer only knows the live contracts. */
const LIVE_INDEXER = ADDR.launchpad && ADDR.launchpad === LIVE.launchpad ? 'https://qifei-production-12ffd09c.up.railway.app' : ''
export const INDEXER: string = (env.VITE_INDEXER_URL || LIVE_INDEXER).replace(/\/$/, '')
export const DEPLOYED = Boolean(ADDR.launchpad && ADDR.hook && ADDR.flywheel)
export const EXPLORER = 'https://www.oklink.com/x-layer'
export const chain = defineChain({
  id,
  name: id === 196 ? 'X Layer' : 'Local test chain',
  nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 },
  rpcUrls: { default: { http: [RPC] } },
  blockExplorers: { default: { name: 'OKLink', url: EXPLORER } },
})
/** Handover to the quantum-safe guard, then a change signed with both keys, for each contract. */
export const PROOF = { flywheel: '0x1925ba1207e81d81a004b34a3469b6e88bd2320d85885f92764c12046a8f3474', launchpad: '0xc71939169d695784b312a4f677020bc01ba86d5c6387e60db1224444ba12c683' }
/** Our own token. */
export const OFFICIAL = '0x3da7aa8c3f5F74d63d3537Dc449E5cFe01637B38'
export const isOfficial = (a: string) => a.toLowerCase() === OFFICIAL.toLowerCase()
/** Impostors using our name or logo. Kept out of the public lists; the page still opens, with a warning, so holders can sell. */
export const FAKES = ['0x781e1cdc8680c538a7e8db96a208e35338dfb0fd']
export const isFake = (a: string) => FAKES.includes(a.toLowerCase())
