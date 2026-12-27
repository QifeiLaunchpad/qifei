import { defineChain, type Address } from 'viem'

/** Everything brand-related lives here, in public/logo.svg, and in the colors at the top of styles.css. */
export const BRAND = {
  name: 'Qifei',
  hanzi: '起飞',
  ticker: 'QIFEI',
  x: '', // e.g. https://x.com/yourhandle. Links show up once filled in.
  telegram: '',
}

const env = import.meta.env
const id = Number(env.VITE_CHAIN_ID || 196)
export const RPC: string = env.VITE_RPC_URL || 'https://rpc.xlayer.tech'
export const INDEXER: string = (env.VITE_INDEXER_URL || '').replace(/\/$/, '')
export const ADDR = {
  launchpad: (env.VITE_LAUNCHPAD || '') as Address,
  hook: (env.VITE_HOOK || '') as Address,
  flywheel: (env.VITE_FLYWHEEL || '') as Address,
}
export const DEPLOYED = Boolean(ADDR.launchpad && ADDR.hook && ADDR.flywheel)
export const EXPLORER = 'https://www.oklink.com/x-layer'
export const chain = defineChain({
  id,
  name: id === 196 ? 'X Layer' : 'Local test chain',
  nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 },
  rpcUrls: { default: { http: [RPC] } },
  blockExplorers: { default: { name: 'OKLink', url: EXPLORER } },
})
