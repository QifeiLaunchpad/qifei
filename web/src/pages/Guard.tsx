import { useState, type FormEvent } from 'react'
import { encodeAbiParameters, encodeFunctionData, isAddress, keccak256, parseAbi, toBytes, type Address, type Hex } from 'viem'
import { ADDR, chain, EXPLORER, TRIAL } from '../config'
import { client, flyAbi, usePoll } from '../lib'
import { useTr } from '../i18n'
import { useWallet } from '../wallet'
import { download, fromCode, hashOf, newSeed, sign, toCode } from '../quantum'

export const guardAbi = parseAbi([
  'function wallet() view returns (address)', 'function keyHash() view returns (bytes32)', 'function nonce() view returns (uint256)', 'function pendingAt() view returns (uint256)',
  'function digest(uint256 n, address target, bytes data) view returns (bytes32)',
  'function execute(address target, bytes data, bytes key, bytes signature) returns (bytes)',
  'function rejectRecovery(address newWallet, bytes key, bytes signature)',
  'error Unauthorized()', 'error BadKey()', 'error BadSignature()', 'error NotReady()',
])
const same = (a?: string, b?: string) => !!a && a.toLowerCase() === b?.toLowerCase()

/** Reads the guard from the flywheel's owner. Null while an ordinary wallet still owns it. */
async function fetchGuard() {
  const r = <F extends 'owner' | 'keeper' | 'treasury'>(functionName: F) => client.readContract({ address: ADDR.flywheel, abi: [...flyAbi, ...parseAbi(['function treasury() view returns (address)'])], functionName }) as Promise<Address>
  const [address, keeper, treasury] = await Promise.all([r('owner'), r('keeper'), r('treasury')])
  if (!(await client.getCode({ address }))) return null
  const g = <F extends 'wallet' | 'keyHash' | 'nonce' | 'pendingAt'>(functionName: F) => client.readContract({ address, abi: guardAbi, functionName })
  const [wallet, keyHash, pendingAt] = await Promise.all([g('wallet'), g('keyHash'), g('pendingAt')])
  return { address, keeper, treasury, wallet, keyHash, pendingAt }
}

function NewKey() {
  const tr = useTr(), [k, setK] = useState<{ code: string; print: Hex }>(), [saved, setSaved] = useState(false)
  const make = () => { const s = newSeed(); setSaved(false); setK({ code: toCode(s), print: hashOf(s) }) }
  return <section className="panel"><h2>{tr('Make a quantum key', '生成量子密钥')}</h2>
    <p>{tr('The key is made in this browser and is not sent anywhere. Save the file, then share only the fingerprint.', '密钥在本浏览器中生成，不会发送到任何地方。请保存文件，只分享指纹。')}</p>
    {!k ? <button className="btn" onClick={make}>{tr('Make a key', '生成密钥')}</button> : <>
      <button className="btn" onClick={() => { download(k.code); setSaved(true) }}>{tr('Save the recovery code', '保存恢复码')}</button>
      {saved && <p className="print"><small>{tr('Fingerprint, safe to share', '指纹，可以公开')}</small><b className="num">{k.print}</b></p>}</>}</section>
}

export default function Guard() {
  const tr = useTr(), { account, send, busy, connect, notify } = useWallet()
  const { data: g, refresh } = usePoll(fetchGuard, [], 15_000)
  const [what, setWhat] = useState('setTreasury'), [to, setTo] = useState(''), [code, setCode] = useState('')
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!g) return
    if (!account) return connect()
    const bad = (text: string) => notify({ text, bad: true })
    if (!isAddress(to)) return bad(tr('That is not a valid address.', '地址无效。'))
    const seed = fromCode(code)
    if (!seed) return bad(tr('That recovery code is not complete.', '恢复码不完整。'))
    if (hashOf(seed) !== g.keyHash) return bad(tr('This code belongs to another key.', '此恢复码属于另一个密钥。'))
    const guard = { address: g.address, abi: guardAbi } as const, reject = what === 'reject'
    if (!reject && !same(account, g.wallet)) return bad(tr('Connect the owner wallet first.', '请先连接所有者钱包。'))
    const ok = await send(tr('Platform settings', '平台设置'), async (w, a) => {
      const nonce = await client.readContract({ ...guard, functionName: 'nonce' })
      if (reject) {
        const d = keccak256(encodeAbiParameters([{ type: 'string' }, { type: 'uint256' }, { type: 'address' }, { type: 'uint256' }, { type: 'address' }], ['QIFEI_REJECT_V1', BigInt(chain.id), g.address, nonce, to]))
        const s = sign(seed, d)
        return w.writeContract({ ...guard, functionName: 'rejectRecovery', args: [to, s.pk, s.sig], account: a, chain: w.chain })
      }
      const data = encodeFunctionData({ abi: parseAbi(['function setTreasury(address)', 'function setKeeper(address)']), functionName: what as 'setTreasury', args: [to] })
      // Hashed here, not read from the RPC, so a dishonest node cannot swap what gets signed.
      const d = keccak256(encodeAbiParameters([{ type: 'string' }, { type: 'uint256' }, { type: 'address' }, { type: 'uint256' }, { type: 'address' }, { type: 'bytes32' }], ['QIFEI_GUARD_V1', BigInt(chain.id), g.address, nonce, ADDR.flywheel, keccak256(toBytes(data))]))
      const s = sign(seed, d)
      const { request } = await client.simulateContract({ ...guard, functionName: 'execute', args: [ADDR.flywheel, data, s.pk, s.sig], account: a })
      return w.writeContract({ ...request, account: a, chain: w.chain })
    })
    if (ok) { setCode(''); setTo(''); refresh() }
  }
  const row = (k: string, v: string) => <div key={k}><dt>{k}</dt><dd className="num">{v}</dd></div>
  return <div className="page narrow guard"><h1>{tr('Quantum-safe keys', '抗量子密钥')}</h1>
    <p className="lead">{g ? tr('Platform settings need two approvals: the owner wallet and an ML-DSA-65 signature, the quantum-safe standard NIST published as FIPS 204.', '平台设置需要双重授权：所有者钱包，加上一份 ML-DSA-65 签名。这是 NIST 发布的抗量子标准（FIPS 204）。') : g === null ? tr('We are testing a guard that will require two approvals for platform settings: an ordinary wallet and an ML-DSA-65 signature, the quantum-safe standard NIST published as FIPS 204. It is not active yet, so an ordinary wallet still owns the settings.', '我们正在测试一个守护合约：平台设置将需要双重授权，即普通钱包加上一份 ML-DSA-65 签名，这是 NIST 发布的抗量子标准（FIPS 204）。目前尚未启用，平台设置仍由普通钱包持有。') : tr('Loading…', '加载中…')}</p>
    {g && !!g.pendingAt && <p className="warn">{tr(`Someone asked to replace the quantum key. It can happen after ${new Date(Number(g.pendingAt) * 1000).toLocaleString()}. If that was not you, stop it below.`, `有人申请更换量子密钥，最早可在 ${new Date(Number(g.pendingAt) * 1000).toLocaleString()} 生效。如非本人操作，请在下方阻止。`)}</p>}
    {g && <dl className="panel keys">{[row(tr('Guard contract', '守护合约'), g.address), row(tr('Owner wallet', '所有者钱包'), g.wallet), row(tr('Key fingerprint', '密钥指纹'), g.keyHash), row(tr('Treasury', '金库'), g.treasury), row(tr('Flywheel keeper', '飞轮执行钱包'), g.keeper)]}</dl>}
    {g && (same(account, g.wallet) || !!g.pendingAt) && <form className="panel" onSubmit={submit}><h2>{tr('Change a setting', '更改设置')}</h2>
      <label>{tr('Setting', '设置项')}<select id="gw" value={what} onChange={(e) => setWhat(e.target.value)}><option value="setTreasury">{tr('Treasury address', '金库地址')}</option><option value="setKeeper">{tr('Flywheel keeper', '飞轮执行钱包')}</option>{!!g.pendingAt && <option value="reject">{tr('Stop the key change and name a new owner wallet', '阻止更换密钥，并指定新的所有者钱包')}</option>}</select></label>
      <label>{tr('New address', '新地址')}<input id="gt" required value={to} onChange={(e) => setTo(e.target.value.trim())} placeholder="0x" autoComplete="off" spellCheck={false} /></label>
      <label>{tr('Quantum recovery code', '量子恢复码')}<input id="gc" type="password" required value={code} onChange={(e) => setCode(e.target.value)} placeholder="qifei-quantum-…" autoComplete="off" /></label>
      <p className="hint">{tr('Used in this browser only. This is not a wallet seed phrase; never type that here.', '仅在本浏览器中使用。它不是钱包助记词，切勿在此输入助记词。')}</p>
      <button className="btn" disabled={!!busy}>{tr('Sign with both keys', '双重签名并提交')}</button></form>}
    {g === null && <section className="panel"><h2>{tr('Test on X Layer mainnet', 'X Layer 主网测试')}</h2>
      <p>{tr('The test contract accepted a change signed with both keys. It refused another wallet, another quantum key, an altered signature and a reused one.', '测试合约接受了双重签名的更改，并拒绝了其他钱包、其他量子密钥、被篡改的签名和重复使用的签名。')}</p>
      <div className="row"><a className="btn small ghost" href={`${EXPLORER}/address/${TRIAL.guard}`} target="_blank" rel="noreferrer">{tr('Test contract', '测试合约')}</a><a className="btn small ghost" href={`${EXPLORER}/tx/${TRIAL.tx}`} target="_blank" rel="noreferrer">{tr('Signed change', '双重签名交易')}</a></div></section>}
    <section><h2>{tr('What it does not cover', '它不能保护什么')}</h2><p>{tr('Your own wallet and X Layer still use ordinary signatures, so this does not protect the tokens or OKB you hold. No quantum computer is involved. The guard has not been audited.', '您的钱包和 X Layer 仍使用普通签名，因此它无法保护您持有的代币或 OKB。这里没有使用量子计算机。守护合约尚未审计。')}</p></section>
    {g === null && <details className="own"><summary>{tr('For the platform owner', '平台所有者专用')}</summary><NewKey /></details>}</div>
}
