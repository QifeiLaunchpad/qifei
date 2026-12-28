import { Fragment } from 'react'
import { ADDR, BRAND, chain, DEPLOYED, EXPLORER } from '../config'
import { useTr } from '../i18n'

export function Docs() {
  const tr = useTr()
  const T = '$' + BRAND.ticker
  const sections: [string, string, string[]][] = [
    ['launch', tr('Launching', '发币'), tr([
      'One transaction creates an ERC-20 with a fixed supply of 1,000,000,000 and places all of it in a Uniswap v4 pool against OKB. The creator receives no free tokens. To hold some, the creator buys them at the opening price in the same transaction.',
      'The position covers every price above the opening one. Buying moves the price up along that range and selling moves it back down. There is no bonding curve to finish and no migration.',
      'The picture, description and links are stored on-chain with the token.'], [
      '一笔交易即可创建固定供应量为 1,000,000,000 的 ERC-20 代币，并全部放入以 OKB 计价的 Uniswap v4 池。创建者不会获得任何免费代币；如需持有，须在同一笔交易中按开盘价买入。',
      '该仓位覆盖开盘价以上的全部价格区间。买入推高价格，卖出则使价格回落。没有需要完成的联合曲线，也无需迁移。',
      '图片、简介和链接都与代币一起存储在链上。'])],
    ['fees', tr('Fees', '费用'), tr([
      'Each trade pays a 1% base fee plus the creator’s tax of 0 to 5%. A Uniswap v4 hook collects both in OKB, so they apply no matter which app or router makes the trade. Sending tokens between wallets is free of tax.'], [
      '每笔交易支付 1% 基础费，外加 0 至 5% 的创建者税。两者均由 Uniswap v4 hook 以 OKB 收取，因此无论通过哪个应用或路由交易都同样适用。钱包之间转账不收税。'])],
    ['rewards', tr('Holder rewards', '持有者奖励'), tr([
      'The holders’ part of the tax is shared among all holders in proportion to their balance at the time of each trade. Tokens in the pool and burned tokens do not count. Tokens you deposit in another contract earn for that contract, not for you.'], [
      '税款中属于持有者的部分，按每笔交易发生时的持仓比例分给所有持有者。池中的代币和已销毁的代币不参与分配。存入其他合约的代币，其奖励归该合约所有，而不是归您。'])],
    ['flywheel', tr('Flywheel', '飞轮'), tr([
      `The base fee goes to the flywheel: 50% buys ${T} and burns it, 30% goes to ${T} holders, and 20% goes to the treasury. The split is written into the contract. A keeper wallet runs it, because an open call would let bots profit from the buyback.`], [
      `基础费进入飞轮：50% 用于回购并销毁 ${T}，30% 分给 ${T} 持有者，20% 归入金库。该比例写死在合约中。飞轮由专用的 keeper 钱包执行，因为若任何人都能调用，机器人就可能从回购中套利。`])],
    ['control', tr('Who controls what', '权限说明'), tr([
      'The team can change the opening price for future launches, the treasury address and the keeper. Each change needs two approvals: the owner wallet and a quantum-safe ML-DSA-65 signature. The flywheel token is permanent. The team cannot touch launched tokens, their fees, their liquidity, or OKB owed to holders and creators.'], [
      '团队可以更改今后发币的开盘价、金库地址和 keeper，每次更改都需要双重授权：所有者钱包，加上一份抗量子的 ML-DSA-65 签名。飞轮代币已永久固定。团队无法触碰已发行的代币、其费率、流动性，以及应付给持有者和创建者的 OKB。'])],
    ['risks', tr('Risks', '风险'), tr([
      'Anyone can launch a token, with any name and picture. A listing is not an endorsement. Prices can fall to almost nothing within minutes, and early buyers can sell on later ones. Contracts can contain bugs. Nothing here is financial advice.'], [
      '任何人都可以用任意名称和图片发币，在此展示不代表我们认可。价格可能在几分钟内几乎归零，早期买家也可能向后来者抛售。合约可能存在漏洞。本站内容均不构成投资建议。'])],
  ]
  return (
    <div className="page docs">
      <nav aria-label={tr('On this page', '本页目录')}>{sections.map(([id, h]) => <a key={id} href={'#' + id}>{h}</a>)}<a href="#contracts">{tr('Contracts', '合约')}</a></nav>
      <article><h1>{tr(`How ${BRAND.hanzi} ${BRAND.name} works`, `${BRAND.hanzi}如何运作`)}</h1>
        {sections.map(([id, h, ps]) => <Fragment key={id}><h2 id={id}>{h}</h2>{ps.map((p) => <p key={p}>{p}</p>)}</Fragment>)}
        <h2 id="contracts">{tr('Contracts', '合约')}</h2>{DEPLOYED ? <dl>{Object.entries(ADDR).map(([k, a]) => <Fragment key={k}><dt>{k[0].toUpperCase() + k.slice(1)}</dt><dd><a className="num" href={`${EXPLORER}/address/${a}`} target="_blank" rel="noreferrer">{a}</a></dd></Fragment>)}</dl>
          : <p>{tr(`Addresses appear here after deployment to ${chain.name}.`, `部署到 ${chain.name} 后，合约地址会显示在这里。`)}</p>}
      </article>
    </div>
  )
}
