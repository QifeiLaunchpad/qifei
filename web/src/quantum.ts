import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js'
import { bytesToHex, encodeAbiParameters, hexToBytes, keccak256, type Hex } from 'viem'
/** A recovery code is the 32-byte key seed plus a 4-byte checksum. It never leaves the browser. */
const TAG = 'qifei-quantum-'
const check = (seed: Uint8Array) => keccak256(seed).slice(2, 10)
export const newSeed = () => crypto.getRandomValues(new Uint8Array(32))
export const toCode = (seed: Uint8Array) => TAG + bytesToHex(seed).slice(2) + check(seed)
export function fromCode(code: string): Uint8Array | null {
  const m = /^qifei-quantum-([0-9a-f]{64})([0-9a-f]{8})$/.exec(code.trim().toLowerCase())
  if (!m) return null
  const seed = hexToBytes(`0x${m[1]}`)
  return check(seed) === m[2] ? seed : null
}
export const keys = (seed: Uint8Array) => ml_dsa65.keygen(seed)
export const hashOf = (seed: Uint8Array) => keccak256(keys(seed).publicKey)
export function sign(seed: Uint8Array, digest: Hex): { pk: Hex; sig: Hex } {
  const k = keys(seed), sig = ml_dsa65.sign(hexToBytes(digest), k.secretKey)
  k.secretKey.fill(0)
  return { pk: bytesToHex(k.publicKey), sig: bytesToHex(sig) }
}
export function download(code: string) {
  const text = `起飞 Qifei\n\n量子恢复码 / Quantum recovery code:\n${code}\n\n平台设置需要此码和所有者钱包共同授权。请离线保存，不要发给任何人。\nPlatform settings need this code together with the owner wallet. Keep it offline and never send it to anyone.\n`
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' })); a.download = 'qifei-quantum-code.txt'; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
